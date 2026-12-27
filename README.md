# Perfil Online — MVP multiplayer

Jogo de adivinhação em salas privadas, feito com Next.js 15, React 19, Supabase Auth anônimo, Postgres e Realtime. O nome e a identidade visual continuam provisórios enquanto a marca é validada.

## Regras implementadas

- Todos os jogadores disputam a mesma carta ao mesmo tempo.
- Cada jogador pode enviar **1 palpite por dica**. Um palpite errado bloqueia novas tentativas até a próxima dica.
- O primeiro palpite correto encerra a rodada e dá os pontos ao vencedor.
- A pontuação começa em **15 pontos** na primeira dica e diminui 1 ponto por dica, até 1 ponto na 15ª.
- Cada carta aceita de 1 a 15 dicas.
- Se todos tentarem na 15ª dica sem acertar, a resposta é revelada sem pontuação. O anfitrião também pode revelar a resposta antes.
- Apenas o anfitrião inicia a partida, libera dicas, revela manualmente e avança para a próxima carta.

## Estado do projeto

- Projeto Supabase `perfil-online`, região `sa-east-1`.
- Tabelas: `rooms`, `players`, `cards`, `card_answers` e `room_guesses`.
- RLS habilitado. As respostas ficam em `card_answers` e só podem ser consultadas pelos participantes depois que a rodada é revelada.
- O navegador não tem permissão para editar placares, vencedor ou pontuação da rodada diretamente. O banco valida os palpites, registra a primeira resposta correta e atualiza a pontuação dentro de transação.
- As tabelas `rooms`, `players` e `room_guesses` estão publicadas no Realtime.
- O banco foi validado com testes transacionais para: entrada de convidado, tentativa única por dica, nova tentativa após liberar outra dica, pontuação decrescente, resposta oculta antes do encerramento e bloqueio de um segundo vencedor. O Security Advisor do Supabase não reportou alertas no último check.
- O frontend foi atualizado para usar essas regras, mas ainda precisa de instalação de dependências, build e teste manual em dois navegadores. Não há deploy público neste momento.

## Configuração no Supabase

1. Em **Authentication → Sign In / Providers**, habilite **Anonymous Sign-Ins**. O app usa uma identidade anônima persistida no navegador.
2. Confirme que Realtime está habilitado para `public.rooms`, `public.players` e `public.room_guesses` em **Database → Publications**.
3. O banco do projeto já recebeu as alterações de gameplay. `supabase/gameplay.sql` reúne a extensão de banco para referência/reprodução após o esquema base. O `supabase.sql` original documenta o esquema inicial. Não execute novamente scripts no banco já configurado sem revisar a versão atual.

## Variáveis de ambiente

Crie `.env.local` na raiz do projeto:

```env
NEXT_PUBLIC_SUPABASE_URL=https://jzawrpprskndggqraadb.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=SUA_CHAVE_PUBLICAVEL_SUPABASE
```

A chave `sb_publishable_...` pode ser usada nessa variável no navegador. **Nunca use `service_role` ou uma chave secreta em variáveis `NEXT_PUBLIC_`.**

## Rodar localmente

1. Instale Node.js 20 ou superior.
2. Extraia o projeto e abra a pasta no terminal.
3. Execute `npm install`.
4. Crie `.env.local` com as variáveis acima.
5. Execute `npm run dev` e abra `http://localhost:3000`.

Sem as variáveis do Supabase, o site abre uma prévia local de um jogador, útil para conferir a interface. Essa prévia não simula multiplayer entre navegadores.

## Limitações atuais

- Ainda não há editor de cartas/baralhos, histórico de partidas, cronômetro, remoção de jogadores ou rotação de anfitrião.
- A seleção de cartas evita repetir imediatamente a carta anterior, mas ainda não controla um baralho sem repetição até esgotar todas as cartas.
- O anfitrião controla a liberação das dicas e pode revelar a resposta; isso é intencional para o formato casual atual.
- A lista de salas e os apelidos/placares ficam acessíveis a usuários autenticados para permitir entrada por código. Use apelidos e não insira dados pessoais.
