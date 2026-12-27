# Validação desta versão

## Banco Supabase

As alterações foram aplicadas no projeto `perfil-online` (região `sa-east-1`) nas migrações:

- `simultaneous_guessing_engine`
- `harden_guess_flow_and_card_answers`
- `serialize_room_join_and_start`
- `protect_scores_and_round_winner`

Testes transacionais executados com rollback:

- Criar sala e iniciar partida.
- Entrada de convidado antes do início e bloqueio de entrada fora do lobby.
- Um palpite por jogador por dica; segundo palpite na mesma dica bloqueado.
- Nova tentativa permitida depois que o anfitrião libera outra dica.
- Pontuação decrescente (15 pontos na primeira dica e 14 na segunda).
- Primeiro acerto encerra a rodada; tentativa concorrente posterior não pontua.
- Resposta da carta não pode ser consultada antes da revelação.
- Pontuação e vencedor não podem ser alterados diretamente pelo cliente.
- Próxima carta limpa vencedor e pontos da rodada, preservando o placar acumulado.

O último Security/Performance/Health check do Supabase não retornou alertas.

## Frontend

- Arquivos TS/TSX passaram por verificação de sintaxe com o compilador TypeScript.
- `npm install` não concluiu dentro do tempo disponível neste ambiente; por isso `npm run build`, lint e testes em navegador ainda não foram executados.
- O teste de multiplayer real com duas sessões/navegadores continua pendente.

## Publicação

Ainda não existe deploy público. Não considerar o jogo pronto para compartilhar com jogadores até concluir build, teste em dois navegadores e publicação.
