
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import Image from 'next/image';

type Player = {   id: string;   nickname: string;   score: number;   is_host: boolean;  avatar_id: string | null; };
type Room = {
  id: string;
  code: string;
  host_id: string;
  status: 'lobby' | 'playing' | 'finished';
  current_player_id: string | null;
  card_id: number | null;
  clue_index: number;
  answer_revealed: boolean;
  winner_player_id: string | null;
  round_points: number;
  max_rounds: number;        // ✅ ADICIONA AQUI
  selected_deck: string;     // ✅ ADICIONA AQUI
};
type Card = { id: number; category: string; answer: string | null; clues: string[] };
type Guess = { id: string; room_id: string; card_id: number; player_id: string; clue_index: number; guess: string; is_correct: boolean };

// 🎮 Avatares em pixel art
// 🎮 Avatares
const avatares = [
  { id: "curioso", name: "Curioso", image: "/avatars/curioso.png" },
  { id: "oraculo", name: "Oráculo", image: "/avatars/oraculo.png" },
  { id: "lunara", name: "Lunara", image: "/avatars/lunara.png" },
  { id: "tempora", name: "Tempora", image: "/avatars/tempora.png" },
];

type Avatar = typeof avatares[number];

const demoCards: Card[] = [
  { id: 1, category: 'PERSONAGEM', answer: 'Sonic', clues: ['Sou conhecido pela minha velocidade.', 'Minha cor mais marcante é azul.', 'Sou um personagem de videogame.', 'Coleciono anéis dourados.', 'Meu maior rival é o Dr. Eggman.'] },
  { id: 2, category: 'LUGAR', answer: 'Torre Eiffel', clues: ['Fico em uma capital europeia.', 'Sou uma estrutura de metal.', 'Fui construída no século XIX.', 'Sou um dos símbolos da França.', 'Estou em Paris.'] },
  { id: 3, category: 'OBJETO', answer: 'Controle de videogame', clues: ['Posso ter botões e direcionais.', 'Sou usado em jogos digitais.', 'Tenho versões com fio e sem fio.', 'Posso vibrar durante uma partida.', 'Sirvo para controlar jogos.'] },
  { id: 4, category: 'ANIMAL', answer: 'Pinguim', clues: ['Vivo em regiões frias ou temperadas.', 'Sou uma ave que não voa.', 'Tenho corpo adaptado para nadar.', 'Ando de um jeito engraçado.', 'Meu corpo costuma ser preto e branco.'] },
  { id: 5, category: 'PERSONAGEM', answer: 'Mario', clues: ['Sou um herói dos videogames.', 'Uso um boné com uma letra.', 'Tenho um irmão chamado Luigi.', 'Costumo salvar uma princesa.', 'Sou um encanador famoso da Nintendo.'] },
  { id: 6, category: 'PROFISSÃO', answer: 'Bombeiro', clues: ['Meu trabalho envolve situações de risco.', 'Uso equipamentos de proteção.', 'Posso atuar em resgates.', 'Combato incêndios.', 'Minha profissão está no meu nome.'] },
  { id: 7, category: 'COMIDA', answer: 'Pizza', clues: ['Sou muito compartilhada em reuniões.', 'Posso ter vários sabores.', 'Geralmente sou redonda.', 'Tenho massa, molho e cobertura.', 'Sou um clássico dos rodízios.'] },
  { id: 8, category: 'FILME', answer: 'Toy Story', clues: ['Minha história mistura aventura e amizade.', 'Meus protagonistas são brinquedos.', 'Um cowboy e um astronauta são personagens centrais.', 'Tenho vários filmes.', 'Sou uma animação da Pixar.'] },
];

const makeCode = () => Math.random().toString(36).slice(2, 8).toUpperCase();
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const pointsForClue = (clueIndex: number) => Math.max(1, 15 - clueIndex);

export default function Home() {
  const [name, setName] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState<Avatar | null>(null);

  const [code, setCode] = useState('');
  const [room, setRoom] = useState<Room | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [card, setCard] = useState<Card | null>(null);
  const [myGuess, setMyGuess] = useState<Guess | null>(null);
  const [guessText, setGuessText] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [playerId, setPlayerId] = useState('');
  const [localMode, setLocalMode] = useState(false);
  const [maxRounds, setMaxRounds] = useState(10);  // ✅ NOVO!
  const [selectedDeck, setSelectedDeck] = useState('padrao');
  
  const [allGuesses, setAllGuesses] = useState<Array<{
    id: string;
    player_id: string;
    player_nickname: string;
    guess: string;
    is_correct: boolean;
    clue_index: number;
  }>>([]);

  // ✅ Lê o código da sala direto do link
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const codigoSala = urlParams.get('sala');
    if (codigoSala) {
      setCode(codigoSala.toUpperCase());
    }
  }, []);

  const configured = !!supabase;
  const isHost = !!room && room.host_id === playerId;
  const winner = players.find((p) => p.id === room?.winner_player_id);
  const visibleClues = useMemo(() => card?.clues.slice(0, Math.min((room?.clue_index ?? -1) + 1, 15)) ?? [], [card, room?.clue_index]);
  const availablePoints = room ? pointsForClue(room.clue_index) : 0;

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!supabase) {
        if (alive) setPlayerId(crypto.randomUUID());
        return;
      }
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        if (alive) setPlayerId(session.user.id);
        return;
      }
      const { data, error } = await supabase.auth.signInAnonymously();
      if (error) {
        if (alive) setMessage(`Não foi possível iniciar sua sessão: ${error.message}`);
        return;
      }
      if (alive && data.user) setPlayerId(data.user.id);
    })();
    return () => { alive = false; };
  }, []);

  const refreshRoom = useCallback(async () => {
    if (!room || !supabase || localMode) return;
    const [{ data: roomData, error: roomError }, { data: playerData, error: playerError }] = await Promise.all([
      supabase.from('rooms').select('*').eq('id', room.id).single(),
      supabase.from('players').select('id,nickname,score,is_host,avatar_id').eq('room_id', room.id).order('created_at'),
    ]);
    if (roomError) { setMessage(`Falha ao atualizar a sala: ${roomError.message}`); return; }
    if (playerError) { setMessage(`Falha ao atualizar jogadores: ${playerError.message}`); return; }
    if (roomData) setRoom(roomData as Room);
    if (playerData) setPlayers(playerData as Player[]);

    if (roomData?.status === 'playing' && roomData.card_id) {
      const { data: safeCard, error: cardError } = await supabase
        .from('cards').select('id,category,clues').eq('id', roomData.card_id).single();
      if (cardError) { setMessage(`Falha ao carregar as dicas: ${cardError.message}`); return; }
      let revealedAnswer: string | null = null;
      if (roomData.answer_revealed) {
        const { data: answerData, error: answerError } = await supabase
          .from('card_answers').select('answer').eq('card_id', roomData.card_id).maybeSingle();
        if (answerError) { setMessage(`Falha ao carregar a resposta: ${answerError.message}`); return; }
        revealedAnswer = answerData?.answer ?? null;
      }

      // ✅ Busca TODOS os palpites da sala para esta carta e dica
      const { data: guessesData, error: guessesError } = await supabase
        .from('room_guesses')
        .select('id, player_id, player_nickname, guess, is_correct, clue_index')
        .eq('room_id', room.id)
        .eq('card_id', roomData.card_id)
        .order('created_at', { ascending: true });
      
      if (!guessesError) {
        setAllGuesses(guessesData);
      }

      if (safeCard) setCard({ ...(safeCard as Omit<Card, 'answer'>), answer: revealedAnswer });

      // ✅ Busca só o palpite do jogador atual
      const { data: myGuessData, error: myGuessError } = await supabase
        .from('room_guesses').select('id,room_id,card_id,player_id,clue_index,guess,is_correct')
        .eq('room_id', room.id).eq('card_id', roomData.card_id)
        .eq('player_id', playerId).eq('clue_index', roomData.clue_index).maybeSingle();
      if (!myGuessError) setMyGuess((myGuessData as Guess | null) ?? null);
    } else {
      setCard(null);
      setMyGuess(null);
      setAllGuesses([]);
    }
  }, [room?.id, localMode, playerId]);

  useEffect(() => {
    if (!room || !supabase || localMode) return;
    void refreshRoom();
    const channel = supabase.channel(`room-${room.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: `room_id=eq.${room.id}` }, () => { void refreshRoom(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${room.id}` }, () => { void refreshRoom(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_guesses', filter: `room_id=eq.${room.id}` }, () => { void refreshRoom(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [room?.id, localMode, refreshRoom]);

  async function createRoom() {
    if (!name.trim()) { setMessage('Digite seu nome para continuar.'); return; }
    if (!selectedAvatar) { setMessage('Escolha um avatar para continuar!'); return; }
    if (!playerId) { setMessage('Preparando sua sessão. Tente novamente em alguns segundos.'); return; }
    setBusy(true); setMessage('');
    if (!supabase) {
      const localRoom: Room = { 
  id: 'local', 
  code: makeCode(), 
  host_id: playerId, 
  status: 'lobby', 
  current_player_id: null, 
  card_id: null, 
  clue_index: 0, 
  answer_revealed: false, 
  winner_player_id: null, 
  round_points: 0,
  max_rounds: 10,        // ✅ FALTAVA ESSE!
  selected_deck: 'padrao' // ✅ FALTAVA ESSE!
};
      setRoom(localRoom);
      setPlayers([{ 
  id: playerId, 
  nickname: name.trim(), 
  score: 0, 
  is_host: true,
  avatar_id: selectedAvatar?.id ?? null
}]);

      setLocalMode(true);
      setBusy(false);
      return;
    }
    const { data, error } = await supabase.rpc('create_room', { 
  p_code: makeCode(), 
  p_nickname: name.trim(),
  p_max_rounds: maxRounds,
  p_avatar_id: selectedAvatar?.id,
  p_selected_deck: selectedDeck
});

    if (error) { setMessage(error.message); setBusy(false); return; }
    const { data: roomData, error: loadError } = await supabase.from('rooms').select('*').eq('id', data).single();
    if (loadError) setMessage(loadError.message); else setRoom(roomData as Room);
    setBusy(false);
  }

  async function joinRoom() {
    if (!name.trim() || !code.trim()) { setMessage('Informe seu nome e o código da sala.'); return; }
    if (!selectedAvatar) { setMessage('Escolha um avatar para continuar!'); return; }
    if (!playerId) { setMessage('Preparando sua sessão. Tente novamente em alguns segundos.'); return; }
    if (!supabase) { setMessage('A prévia local funciona apenas neste navegador. Configure o Supabase para entrar em salas online.'); return; }
    setBusy(true); setMessage('');
    const { data, error } = await supabase.rpc('join_room', { 
  p_code: code.trim().toUpperCase(), 
  p_nickname: name.trim(),
  p_avatar_id: selectedAvatar?.id
});
    if (error) setMessage(error.message);
    else {
      const { data: roomData, error: loadError } = await supabase.from('rooms').select('*').eq('id', data).single();
      if (loadError) setMessage(loadError.message); else setRoom(roomData as Room);
    }
    setBusy(false);
  }

  async function startGame() {
    if (!room || !isHost) return;
    setBusy(true); setMessage('');
    if (localMode) {
      const c = demoCards[Math.floor(Math.random() * demoCards.length)];
      setCard(c); setMyGuess(null); setAllGuesses([]);
      setRoom({ ...room, status: 'playing', card_id: c.id, clue_index: 0, answer_revealed: false, winner_player_id: null, round_points: 0 });
    } else {
      const { error } = await supabase!.rpc('start_room', { p_room_id: room.id });
      if (error) setMessage(error.message); else await refreshRoom();
    }
    setBusy(false);
  }

  async function advanceClue() {
    setMessage('');
    if (!room || !isHost || room.answer_revealed || room.winner_player_id) return;
    setBusy(true);
    if (localMode) {
      if (card && room.clue_index + 1 < card.clues.length && room.clue_index < 14) {
        setRoom({ ...room, clue_index: room.clue_index + 1 });
        setMyGuess(null);
        setGuessText('');
      } else {
        setRoom({ ...room, answer_revealed: true });
      }
    } else {
      const { error } = await supabase!.rpc('advance_room_clue', { p_room_id: room.id });
      if (error) setMessage(error.message); else await refreshRoom();
      setMyGuess(null);
      setGuessText('');
    }
    setBusy(false);
  }

  async function revealAnswer() {
    if (!room || !isHost) return;
    setBusy(true); setMessage('');
    if (localMode) setRoom({ ...room, answer_revealed: true });
    else {
      const { error } = await supabase!.rpc('reveal_room_answer', { p_room_id: room.id });
      if (error) setMessage(error.message); else await refreshRoom();
    }
    setBusy(false);
  }

  async function nextCard() {
    if (!room || !isHost || !room.answer_revealed) return;
    setBusy(true); setMessage('');
    if (localMode) {
      const options = demoCards.filter((c) => c.id !== room.card_id);
      const c = options[Math.floor(Math.random() * options.length)] ?? demoCards[0];
      setCard(c); setMyGuess(null); setGuessText(''); setAllGuesses([]);
      setRoom({ ...room, card_id: c.id, clue_index: 0, answer_revealed: false, winner_player_id: null, round_points: 0 });
    } else {
      const { error } = await supabase!.rpc('next_room_card', { p_room_id: room.id });
      if (error) setMessage(error.message); else await refreshRoom();
    }
    setBusy(false);
  }

 async function submitGuess() {
  if (!room || !card || !guessText.trim() || myGuess || room.answer_revealed || room.winner_player_id) return;
  setBusy(true); setMessage('');
    
  if (localMode) {
    const correct = normalize(guessText) === normalize(card.answer ?? '');
    const fakeGuess: Guess = { 
      id: crypto.randomUUID(), 
      room_id: room.id, 
      card_id: card.id, 
      player_id: playerId, 
      clue_index: room.clue_index, 
      guess: guessText.trim(), 
      is_correct: correct 
    };
    setMyGuess(fakeGuess);
    if (correct) {
      const points = pointsForClue(room.clue_index);
      setPlayers((current) => current.map((p) => p.id === playerId ? { ...p, score: p.score + points } : p));
      setRoom({ ...room, winner_player_id: playerId, round_points: points, answer_revealed: true });
    } else {
      setMessage('Palpite registrado. Aguarde a próxima dica para tentar novamente.');
    }
  } else {
    const { data, error } = await supabase!.from('room_guesses').insert({
      room_id: room.id,
      card_id: card.id,
      player_id: playerId,
      clue_index: room.clue_index,
      guess: guessText.trim(),
    }).select('is_correct').single();
      
    if (error) {
      if (error.code === '23505') {
        setMessage('⚠️ Esse palpite já foi tentado por alguém! Escolha outro.');
      } else {
        setMessage(error.message);
      }
    } else {
      if(data?.is_correct){
        setMessage(`✅ Acertou! Você ganhou ${pointsForClue(room.clue_index)} pontos!`);
      } else {
        setMessage('❌ Palpite enviado! Aguarde a próxima dica.');
      }
      await refreshRoom();
    }
  }
  setGuessText('');
  setBusy(false);
} // 👈 CHAVE DE FECHAMENTO AQUI!
async function leaveRoom() {
  if (!localMode && supabase && room) {
    await supabase.rpc('leave_room', { p_room_id: room.id, p_player_id: playerId });
  }
  setRoom(null);
  setCard(null);
  setPlayers([]);
  setMyGuess(null);
  setGuessText('');
  setLocalMode(false);
  setMessage('');
}

async function resetRoom() {
  if (!room || !isHost || !supabase) return;
  setBusy(true);
  setMessage('');
  const { error } = await supabase.rpc('reset_room', { p_room_id: room.id });
  if (error) {
    setMessage(error.message);
  } else {
    await refreshRoom();
  }
  setBusy(false);
}

return (
    <main>
     <header className="top">
 <div className="top">
 <div className="logo">
  <Image src="/logo.png" alt="Questou!" width={120} height={50} priority />
</div>
  {/* resto do código continua igual */}
</div>

  ...
</header>


      <section className="hero">
        <div className="eyebrow">A DIVERSÃO NÃO TEM DISTÂNCIA</div>
        <h1>Descubra.<br /><span>Conecte as pistas.</span></h1>
        <p>O jogo de adivinhação para reunir sua galera, mesmo cada um na sua casa.</p>
      </section>

      {!room ? (
        <section className="panel homepanel">
          <div className="paneltitle"><div><span className="eyebrow">VAMOS JOGAR?</span><h2>Entre na partida</h2></div><div className="spark">✦</div></div>
          <label>Seu apelido</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Como seus amigos vão te chamar?" maxLength={20} />
<div className="avatar-section">
  <label>Escolha seu avatar:</label>
  <div className="avatar-grid">
    {avatares.map((avatar) => (
      <button
        key={avatar.id}
        className={`avatar-option ${selectedAvatar?.id === avatar.id ? 'selected' : ''}`}
        onClick={() => setSelectedAvatar(avatar)}
        type="button"
      >
        <img src={avatar.image} alt={avatar.name} style={{width:"60px", height:"60px"}} />
      </button>
    ))}
  </div>
</div>
{/* 🃏 NOVO! ESCOLHA DO BARALHO — COLE AQUI! */}
<div className="deck-selector">
  <label>Escolha o baralho:</label>
  <div style={{display: 'flex', gap: '10px', marginTop: '8px'}}>
    <button 
      onClick={() => setSelectedDeck('padrao')}
      style={{
        padding: '8px 14px',
        backgroundColor: selectedDeck === 'padrao' ? '#22c55e' : '#e5e7eb',
        border: 'none',
        borderRadius: '8px',
        cursor: 'pointer'
      }}
    >
      🟢 Padrão
    </button>
    <button 
      onClick={() => setSelectedDeck('dificil')}
      style={{
        padding: '8px 14px',
        backgroundColor: selectedDeck === 'dificil' ? '#ef4444' : '#e5e7eb',
        border: 'none',
        borderRadius: '8px',
        cursor: 'pointer'
      }}
    >
      🔴 Difícil
    </button>
    <button 
      onClick={() => setSelectedDeck('completo')}
      style={{
        padding: '8px 14px',
        backgroundColor: selectedDeck === 'completo' ? '#eab308' : '#e5e7eb',
        border: 'none',
        borderRadius: '8px',
        cursor: 'pointer'
      }}
    >
      🟡 Completo
    </button>
  </div>
</div>

<div className="round-selector">
  <label>Limite de rodadas:</label>
  <select value={maxRounds} onChange={(e) => setMaxRounds(Number(e.target.value))}>
    <option value={5}>5 rodadas</option>
    <option value={10}>10 rodadas</option>
    <option value={15}>15 rodadas</option>
    <option value={20}>20 rodadas</option>
  </select>
</div>
          <div className="actions">
            <button className="primary" disabled={busy} onClick={createRoom}>＋ Criar sala</button>
            <div className="join"><input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="CÓDIGO" maxLength={6} /><button className="secondary" disabled={busy} onClick={joinRoom}>Entrar ↗</button></div>
          </div>
          <p className="hint">Crie uma sala e compartilhe o código com seus amigos.</p>
          {!configured && <p className="notice">Prévia local ativada. Configure o Supabase para criar partidas online.</p>}
          {message && <p className="error">{message}</p>}
        </section>
      ) : (
        <section className="game">
       <div className="roombar">
  <div><span className="eyebrow">SALA PRIVADA</span><h2>Código: <b>{room.code}</b></h2></div>
  <div style={{display: 'flex', gap: '8px'}}>
    <button className="secondary" onClick={() => {
      const linkCompleto = window.location.origin + `/?sala=${room.code}`;
      navigator.clipboard?.writeText(linkCompleto);
      alert('Link copiado! ✅');
    }}>🔗 Copiar link da sala</button>
    {isHost && <button className="secondary" disabled={busy} onClick={resetRoom}>🔄 Recomeçar sala</button>}
  </div>
</div>


        <div className="players">
            <h3>Jogadores <span>{players.length}</span></h3>
            <div className="players-grid">
              {[...players].sort((a, b) => b.score - a.score).map((p, index) => {
                const avatarObj = avatares.find(a => a.id === p.avatar_id);
                return (
                  <div className={`player-card ${index === 0 ? 'gold' : index === 1 ? 'silver' : index === 2 ? 'bronze' : ''}`} key={p.id}>
                    <span className="position">{index + 1}º</span>
                    <img 
                      src={avatarObj?.image ?? '/avatars/Estrela.png'} 
                      alt={p.nickname} 
                      style={{width:"70px", height:"70px", borderRadius:"50%"}} 
                    />
                    <span className="player-name">{p.nickname}{p.is_host ? ' 👑' : ''}</span>
                    <b className="player-score">{p.score} pts</b>
                  </div>
                );
              })}
            </div>
          </div>


        {room.status === 'lobby' ? (
  <div className="waiting">
    <div className="bigicon">🎲</div><h2>Esperando a galera chegar</h2>
    <p>Compartilhe o código da sala. Quando estiverem prontos, comece a partida.</p>
    {isHost && <button className="primary" disabled={busy} onClick={startGame}>Começar jogo →</button>}
  </div>
          ) : room.status === 'finished' ? null : (
            <div className="cardgame">
              <div className="roundtop"><span className="eyebrow">CARTA DA RODADA</span><span className="points-pill">{room.answer_revealed ? 'RODADA ENCERRADA' : `${availablePoints} PONTOS`}</span></div>
             <span className="categoria-destaque">{card?.category}</span>


              <h2>{room.answer_revealed ? (card?.answer ?? 'Resposta revelada') : 'Quem sou eu?'}</h2>
              <div className="clueprogress"><span>Dica {Math.min(room.clue_index + 1, card?.clues.length ?? 15)} de {Math.min(card?.clues.length ?? 15, 15)}</span><span>Acerto vale {availablePoints} pts</span></div>
              <div className="clues">{visibleClues.map((clue, index) => <div key={index}><span>{String(index + 1).padStart(2, '0')}</span>{clue}</div>)}</div>

              {room.winner_player_id ? (
                <div className="roundresult success"><strong>🏆 {winner?.nickname ?? 'Um jogador'} acertou primeiro!</strong><span>+{room.round_points} pontos nesta rodada.</span></div>
              ) : room.answer_revealed ? (
                <div className="roundresult"><strong>Ninguém acertou desta vez.</strong><span>A resposta foi revelada sem pontuação.</span></div>
              ) : (
                <>
                  <div className="guessbox">
                    <label htmlFor="guess">Seu palpite · 1 tentativa nesta dica</label>
                    <div className="guessrow"><input id="guess" value={guessText} onChange={(e) => setGuessText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void submitGuess(); }} placeholder="Digite sua resposta..." maxLength={100} disabled={!!myGuess || busy} /><button className="primary" disabled={!!myGuess || busy || !guessText.trim()} onClick={submitGuess}>Enviar palpite</button></div>
                    {myGuess && <p className="hint">Palpite enviado nesta dica. Aguarde a próxima pista.</p>}
                  </div>
                                 {allGuesses.length > 0 && (
                    <div className="guesses-history">
                      <h4>📝 Palpites da rodada</h4>
                      
                      <div className="guesses-status">
                        {(() => {
                          const guessesCurrentClue = allGuesses.filter(g => g.clue_index === room?.clue_index);
                          const uniquePlayersGuessed = [...new Set(guessesCurrentClue.map(g => g.player_id))];
                          const totalPlayers = players.length;
                          return (
                            <span>
                              📤 {uniquePlayersGuessed.length} de {totalPlayers} jogadores palpitaram nesta dica
                              {uniquePlayersGuessed.length === totalPlayers && totalPlayers > 0 && 
                                <span className="all-guessed"> ✅ TODOS JÁ RESPONDERAM!</span>
                              }
                            </span>
                          );
                        })()}
                      </div>
                      
                     {allGuesses
  .filter(g => g.clue_index === room?.clue_index) // ✅ SÓ MOSTRA OS DESTA DICA!
  .map((g) => (
    <div key={g.id} className={`guess-item ${g.is_correct ? 'correct' : ''}`}>
      <span className="player-name">
        {g.player_nickname || players.find(p => p.id === g.player_id)?.nickname || 'Jogador'}
      </span>
      <span className="guess-text">: {g.guess}</span>
      {g.is_correct && <span className="correct-badge">✅ ACERTOU!</span>}
    </div>
  ))}
                    </div>
                  )}

                 {isHost && <div className="actions hostactions"><button className="primary" disabled={busy} onClick={advanceClue}>Liberar próxima dica →</button><button className="secondary" disabled={busy} onClick={revealAnswer}>Revelar resposta</button></div>}
                </>
              )}

              {room.answer_revealed && isHost && <button className="primary nextcard" disabled={busy} onClick={nextCard}>Próxima carta →</button>}
            </div>
          )}
          {message && <p className="feedback">{message}</p>}
{/* ✅ PAINEL — FIM DE JOGO */}
{room.status === 'finished' && (
  <div style={{
    textAlign: 'center',
    padding: '2rem',
    background: 'linear-gradient(135deg, #4c1d95, #7c3aed)',
    borderRadius: '16px',
    margin: '1.5rem 0'
  }}>
    <h2 style={{ fontSize: '2rem', marginBottom: '1rem', color: 'white' }}>🏆 JOGO FINALIZADO!</h2>
    {players.length > 0 ? (
      <>
        {(() => {
          const sorted = [...players].sort((a, b) => b.score - a.score);
          return (
            <>
              <p style={{ fontSize: '1.3rem', marginBottom: '1rem', color: 'white' }}>
                🏆 <strong style={{color: '#fef08a'}}>{sorted[0].nickname}</strong> é o vencedor com <strong style={{color: '#fef08a'}}>{sorted[0].score} pontos!</strong>
              </p>
              <div style={{ marginTop: '1rem' }}>
                <h3 style={{color: 'white'}}>📋 Placar Final</h3>
                {sorted.map((p, i) => (
                  <div key={p.id} style={{
                    fontSize: '1.1rem',
                    padding: '0.4rem',
                    color: i === 0 ? '#fef08a' : 'white',
                    fontWeight: i === 0 ? 'bold' : 'normal'
                  }}>
                    {i + 1}º — {p.nickname}: {p.score} pts
                  </div>
                ))}
              </div>
            </>
          );
        })()}
      </>
    ) : (
      <p style={{color: 'white'}}>Nenhum jogador na partida.</p>
    )}
    {isHost && (
      <button 
        className="primary" 
        style={{ marginTop: '1.5rem', fontSize: '1.1rem', padding: '0.8rem 2rem' }}
        onClick={resetRoom}
      >
        🔄 Iniciar nova partida
      </button>
    )}
  </div>
)}

          <button className="leave" onClick={leaveRoom}>← Sair da sala</button>
        </section>
      )}
      <footer><span>- QUESTOU!</span><span>Feito para jogar junto ✦</span></footer>
    </main>
  );
}


