# CARCARÁ

Battle royale 3D original para navegador: 50 jogadores, uma ilha do sertão ao mar, online, em salas de amigos ou contra bots. Next.js, Three.js, Socket.IO, PostgreSQL e Drizzle.

Para publicar, leia [HOSPEDAGEM.md](HOSPEDAGEM.md).

## Rodar no computador

```bash
npm install
npm run dev      # site e partidas em http://localhost:3000
```

Precisa de um PostgreSQL no endereço de `DATABASE_URL` (arquivo `.env`).

## Onde fica cada coisa

| Pasta | Papel |
| --- | --- |
| `src/game/brand.ts` | Nome, slogan e termos do jogo. Para rebatizar, mude só aqui. |
| `src/game/shared` | Núcleo em TypeScript puro, usado no navegador e no servidor: regras, armas, física, bots, partida e mapa (`world/`). |
| `src/game/client` | Motor, câmera, controles, áudio sintetizado e telas 3D (`render/`). |
| `src/server` | Contas, perfil e servidor de partidas. |
| `src/components` | Interface: entrada, praça, salas, loja, HUD e controles de toque. |
| `src/db` | Esquema e criação automática das tabelas. |

## Multiplayer

| Arquivo | Papel |
| --- | --- |
| `src/game/shared/net.ts` | Contrato do Socket.IO: eventos, salas e versão do protocolo |
| `src/game/shared/codec.ts` | Posições e itens em binário |
| `src/server/socket.ts` | Liga o Socket.IO, confere a credencial e limita abusos |
| `src/server/rooms.ts` | Salas, fila rápida, relógio das partidas e vagas de quem caiu |
| `src/server/attach.ts` | Une o Socket.IO ao `next start`, na mesma porta |
| `server/index.ts` | Servidor de partidas separado, opcional |
| `src/game/client/net.ts` | Conexão do jogador, reconexão e retomada da partida |

Como funciona:

- **O servidor manda.** A mesma classe `Match` do modo offline roda a 20 passos por segundo no servidor, que decide vida, dano, itens, zona e eliminação, e valida movimento e cadência de tiro.
- **Tiros são julgados no tempo de quem atirou.** O servidor guarda as últimas posições de cada jogador e confere distância e parede no instante do disparo.
- **Dois canais.** Posições vão em pacotes binários descartáveis. Tiros, vida e itens vão com entrega garantida, só quando mudam.
- **A vaga é da conta.** Quem cai tem 60 segundos para voltar à partida (30 na sala), mesmo recarregando a página. Enquanto isso, o servidor abre o paraquedas e mantém o corpo parado.
- **Rede ruim.** Se o WebSocket for bloqueado, o Socket.IO usa HTTP. O atraso de exibição se ajusta à oscilação da conexão.

As salas vivem na memória do processo: use uma única instância do servidor.

## Ajustes comuns

- Tempo da fila e da contagem: `QUICK` e `COUNTDOWN` em `server/rooms.ts`
- Prazo para reconectar: `GRACE` em `shared/net.ts`
- Ritmo da zona e dificuldade dos bots: `ZONE_PHASES` e `DIFFICULTY` em `shared/rules.ts`
- Armas: `shared/weapons.ts` (números) e `client/render/arsenal.ts` (modelos)
- Loja: `shared/catalog.ts`
- Qualidade gráfica por nível: `client/render/quality.ts`
