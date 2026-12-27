-- Extensão do esquema inicial para o motor de partidas simultâneas.
-- Execute uma única vez depois do esquema base e das políticas iniciais.

create schema if not exists private;

alter table public.rooms
  add column if not exists winner_player_id uuid,
  add column if not exists round_points integer not null default 0;

alter table public.cards
  drop constraint if exists cards_clues_max_15,
  add constraint cards_clues_max_15
    check (jsonb_typeof(clues) = 'array' and jsonb_array_length(clues) between 1 and 15);

create table if not exists public.room_guesses (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  card_id bigint not null references public.cards(id),
  player_id uuid not null,
  clue_index integer not null check (clue_index between 0 and 14),
  guess text not null check (char_length(btrim(guess)) between 1 and 100),
  is_correct boolean not null default false,
  created_at timestamptz not null default now(),
  unique (room_id, card_id, player_id, clue_index)
);
create index if not exists room_guesses_room_card_clue_idx
  on public.room_guesses(room_id, card_id, clue_index);
alter table public.room_guesses enable row level security;

drop policy if exists "players read own guesses" on public.room_guesses;
create policy "players read own guesses"
  on public.room_guesses for select to authenticated
  using (
    player_id = (select auth.uid())
    and exists (
      select 1 from public.players p
      where p.room_id = room_guesses.room_id and p.id = (select auth.uid())
    )
  );
drop policy if exists "players submit own guesses" on public.room_guesses;
create policy "players submit own guesses"
  on public.room_guesses for insert to authenticated
  with check (
    player_id = (select auth.uid())
    and exists (
      select 1 from public.players p
      where p.room_id = room_guesses.room_id and p.id = (select auth.uid())
    )
    and exists (
      select 1 from public.rooms r
      where r.id = room_guesses.room_id and r.status = 'playing'
        and r.answer_revealed = false and r.winner_player_id is null
        and r.card_id = room_guesses.card_id and r.clue_index = room_guesses.clue_index
    )
  );
revoke all on table public.room_guesses from anon, authenticated;
grant select on table public.room_guesses to authenticated;
grant insert (room_id, card_id, player_id, clue_index, guess)
  on table public.room_guesses to authenticated;

-- Separa as respostas das dicas. A coluna cards.answer deixa de ser legível pelo cliente.
create table if not exists public.card_answers (
  card_id bigint primary key references public.cards(id) on delete cascade,
  answer text not null
);
insert into public.card_answers(card_id, answer)
select id, answer from public.cards
on conflict (card_id) do update set answer = excluded.answer;
alter table public.card_answers enable row level security;
drop policy if exists "members read revealed answers" on public.card_answers;
create policy "members read revealed answers"
  on public.card_answers for select to authenticated
  using (
    exists (
      select 1 from public.rooms r
      join public.players p on p.room_id = r.id
      where r.card_id = card_answers.card_id
        and r.answer_revealed = true and p.id = (select auth.uid())
    )
  );
revoke all on table public.card_answers from anon, authenticated;
grant select on table public.card_answers to authenticated;
revoke select on table public.cards from anon, authenticated;
grant select (id, category, clues) on table public.cards to authenticated;

-- O placar e o vencedor só podem ser alterados pelos gatilhos internos.
revoke update on table public.players from authenticated;
drop policy if exists "host manages players" on public.players;
revoke update on table public.rooms from authenticated;
grant update (status, card_id, clue_index, answer_revealed)
  on table public.rooms to authenticated;

create or replace function private.validate_and_score_guess()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_room public.rooms%rowtype;
  v_answer text;
  v_guess_norm text;
  v_answer_norm text;
  v_points integer;
begin
  select * into v_room from public.rooms where id = new.room_id for update;
  if not found or v_room.status <> 'playing' or v_room.answer_revealed
     or v_room.winner_player_id is not null or v_room.card_id <> new.card_id
     or v_room.clue_index <> new.clue_index then
    raise exception 'Esta dica ou rodada já foi encerrada.';
  end if;
  if not exists (
    select 1 from public.players p
    where p.room_id = new.room_id and p.id = new.player_id
  ) then raise exception 'Jogador não participa desta sala.'; end if;

  select answer into v_answer from public.card_answers where card_id = new.card_id;
  if v_answer is null then raise exception 'Resposta da carta não cadastrada.'; end if;
  v_guess_norm := translate(
    lower(regexp_replace(btrim(new.guess), '[^[:alnum:]]', '', 'g')),
    'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'
  );
  v_answer_norm := translate(
    lower(regexp_replace(btrim(v_answer), '[^[:alnum:]]', '', 'g')),
    'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'
  );
  new.is_correct := v_guess_norm = v_answer_norm;
  if new.is_correct then
    v_points := greatest(1, 15 - v_room.clue_index);
    update public.rooms set winner_player_id = new.player_id,
      round_points = v_points, answer_revealed = true where id = new.room_id;
    update public.players set score = score + v_points
      where room_id = new.room_id and id = new.player_id;
  end if;
  return new;
end;
$$;

create or replace function private.close_round_after_last_clue()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_clue_count integer;
  v_player_count integer;
  v_guess_count integer;
  v_room public.rooms%rowtype;
begin
  if new.is_correct then return new; end if;
  select * into v_room from public.rooms where id = new.room_id;
  if not found or v_room.winner_player_id is not null or v_room.answer_revealed then return new; end if;
  select jsonb_array_length(clues) into v_clue_count from public.cards where id = new.card_id;
  select count(*) into v_player_count from public.players where room_id = new.room_id;
  select count(*) into v_guess_count from public.room_guesses
    where room_id = new.room_id and card_id = new.card_id and clue_index = new.clue_index;
  if new.clue_index >= least(v_clue_count, 15) - 1 and v_guess_count >= v_player_count then
    update public.rooms set answer_revealed = true where id = new.room_id;
  end if;
  return new;
end;
$$;

create or replace function private.reset_room_round_state()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.card_id is distinct from old.card_id then
    new.winner_player_id := null;
    new.round_points := 0;
    new.current_player_id := null;
  end if;
  return new;
end;
$$;

drop trigger if exists validate_and_score_room_guess on public.room_guesses;
create trigger validate_and_score_room_guess before insert on public.room_guesses
  for each row execute function private.validate_and_score_guess();
drop trigger if exists close_round_after_last_clue on public.room_guesses;
create trigger close_round_after_last_clue after insert on public.room_guesses
  for each row execute function private.close_round_after_last_clue();
drop trigger if exists reset_room_round_state_on_card_change on public.rooms;
create trigger reset_room_round_state_on_card_change before update of card_id on public.rooms
  for each row execute function private.reset_room_round_state();
revoke all on function private.validate_and_score_guess() from public, anon, authenticated;
revoke all on function private.close_round_after_last_clue() from public, anon, authenticated;
revoke all on function private.reset_room_round_state() from public, anon, authenticated;

create or replace function public.create_room(p_code text, p_nickname text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_room_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'Sessão inválida.'; end if;
  if char_length(btrim(coalesce(p_nickname, ''))) not between 1 and 20 then raise exception 'O apelido deve ter entre 1 e 20 caracteres.'; end if;
  if upper(btrim(coalesce(p_code, ''))) !~ '^[A-Z0-9]{4,6}$' then raise exception 'Código de sala inválido.'; end if;
  insert into public.rooms(code, host_id, status, clue_index)
    values (upper(btrim(p_code)), (select auth.uid()), 'lobby', 0) returning id into v_room_id;
  insert into public.players(id, room_id, nickname, score, is_host)
    values ((select auth.uid()), v_room_id, btrim(p_nickname), 0, true);
  return v_room_id;
end;
$$;

create or replace function public.join_room(p_code text, p_nickname text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_room public.rooms%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'Sessão inválida.'; end if;
  if char_length(btrim(coalesce(p_nickname, ''))) not between 1 and 20 then raise exception 'O apelido deve ter entre 1 e 20 caracteres.'; end if;
  select * into v_room from public.rooms where code = upper(btrim(coalesce(p_code, '')));
  if not found then raise exception 'Sala não encontrada.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_room.id::text, 0));
  select * into v_room from public.rooms where id = v_room.id;
  if v_room.status <> 'lobby' then raise exception 'Esta partida já começou e não aceita novos jogadores.'; end if;
  insert into public.players(id, room_id, nickname, score, is_host)
    values ((select auth.uid()), v_room.id, btrim(p_nickname), 0, false)
    on conflict (room_id, id) do nothing;
  return v_room.id;
end;
$$;

create or replace function public.start_room(p_room_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_room public.rooms%rowtype; v_card_id bigint;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_room_id::text, 0));
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found or v_room.host_id <> (select auth.uid()) then raise exception 'Somente o anfitrião pode iniciar a partida.'; end if;
  if v_room.status <> 'lobby' then raise exception 'A sala não está aguardando o início.'; end if;
  select id into v_card_id from public.cards order by random() limit 1;
  if v_card_id is null then raise exception 'Não há cartas cadastradas.'; end if;
  update public.rooms set status = 'playing', card_id = v_card_id, clue_index = 0, answer_revealed = false where id = p_room_id;
end;
$$;

create or replace function public.advance_room_clue(p_room_id uuid)
returns integer language plpgsql security invoker set search_path = '' as $$
declare v_room public.rooms%rowtype; v_clue_count integer; v_next integer;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found or v_room.host_id <> (select auth.uid()) then raise exception 'Somente o anfitrião pode liberar dicas.'; end if;
  if v_room.status <> 'playing' or v_room.answer_revealed or v_room.winner_player_id is not null or v_room.card_id is null then raise exception 'Esta carta não está recebendo palpites.'; end if;
  select jsonb_array_length(clues) into v_clue_count from public.cards where id = v_room.card_id;
  v_next := v_room.clue_index + 1;
  if v_next < v_clue_count and v_next < 15 then
    update public.rooms set clue_index = v_next where id = p_room_id;
    return v_next;
  end if;
  update public.rooms set answer_revealed = true where id = p_room_id;
  return v_room.clue_index;
end;
$$;

create or replace function public.reveal_room_answer(p_room_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_room public.rooms%rowtype;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found or v_room.host_id <> (select auth.uid()) then raise exception 'Somente o anfitrião pode revelar a resposta.'; end if;
  if v_room.status <> 'playing' then raise exception 'Não há uma carta em andamento.'; end if;
  update public.rooms set answer_revealed = true where id = p_room_id;
end;
$$;

create or replace function public.next_room_card(p_room_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_room public.rooms%rowtype; v_card_id bigint;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found or v_room.host_id <> (select auth.uid()) then raise exception 'Somente o anfitrião pode avançar a partida.'; end if;
  if v_room.status <> 'playing' or not v_room.answer_revealed then raise exception 'Revele a resposta antes de avançar.'; end if;
  select id into v_card_id from public.cards where id <> v_room.card_id order by random() limit 1;
  if v_card_id is null then select id into v_card_id from public.cards order by random() limit 1; end if;
  if v_card_id is null then raise exception 'Não há cartas cadastradas.'; end if;
  update public.rooms set card_id = v_card_id, clue_index = 0, answer_revealed = false where id = p_room_id;
end;
$$;

drop function if exists public.submit_room_guess(uuid, text);
drop function if exists public.get_room_card(uuid);
revoke all on function public.create_room(text,text) from public, anon;
revoke all on function public.join_room(text,text) from public, anon;
revoke all on function public.start_room(uuid) from public, anon;
revoke all on function public.advance_room_clue(uuid) from public, anon;
revoke all on function public.reveal_room_answer(uuid) from public, anon;
revoke all on function public.next_room_card(uuid) from public, anon;
grant execute on function public.create_room(text,text) to authenticated;
grant execute on function public.join_room(text,text) to authenticated;
grant execute on function public.start_room(uuid) to authenticated;
grant execute on function public.advance_room_clue(uuid) to authenticated;
grant execute on function public.reveal_room_answer(uuid) to authenticated;
grant execute on function public.next_room_card(uuid) to authenticated;

do $$ begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'room_guesses'
  ) then
    alter publication supabase_realtime add table public.room_guesses;
  end if;
end $$;
