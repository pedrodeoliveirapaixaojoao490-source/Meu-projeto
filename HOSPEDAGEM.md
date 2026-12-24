# Como colocar o CARCARÁ no ar

O jogo é **um processo Node.js** que serve o site e as partidas (Socket.IO) na mesma porta, mais um banco **PostgreSQL**. As tabelas são criadas sozinhas no primeiro início.

A hospedagem precisa manter o processo sempre ligado. Funções sob demanda (serverless) não seguram conexões de jogo: nesse caso, use a opção C.

## Variáveis

| Nome | Obrigatória | Para que serve |
| --- | --- | --- |
| `DATABASE_URL` | sim | Endereço do PostgreSQL |
| `GAME_SECRET` | recomendada | Assina a entrada nas partidas. 16 caracteres ou mais: `openssl rand -hex 32` |
| `NEXT_PUBLIC_SITE_URL` | não | Endereço público, usado nos cartões de compartilhamento |
| `MAX_ROOMS` | não | Salas simultâneas (padrão 80) |

`PORT` é definida pela própria hospedagem. Não coloque senhas reais no `.env` do repositório: cadastre as variáveis no painel.

## Opção A: Render, sem mexer em servidor

1. Envie o projeto para um repositório no GitHub.
2. No Render, crie um **Postgres** e copie a *Internal Database URL*.
3. Crie um **Web Service** ligado ao repositório:

   | Campo | Valor |
   | --- | --- |
   | Language | Node |
   | Build Command | `npm ci --include=dev && npm run build` |
   | Start Command | `npm run start` |
   | Health Check Path | `/api/health` |

4. Cadastre `DATABASE_URL`, `GAME_SECRET` e `NEXT_PUBLIC_SITE_URL` e publique.

Cuidados:

- **Mantenha uma instância só.** As salas vivem na memória do processo, e o Render espalha as conexões ao acaso entre instâncias.
- **O plano grátis serve para testar.** O serviço dorme após 15 minutos sem tráfego, leva cerca de um minuto para acordar, e o banco grátis expira em 30 dias.

## Opção B: VPS, com o menor ping para o Brasil

Escolha um datacenter em São Paulo (Vultr e Hostinger têm). Recomendo 2 GB de memória ou mais, por causa do build.

1. Aponte o domínio (registro A) para o IP do servidor e libere as portas 80 e 443.
2. Instale o Docker: `curl -fsSL https://get.docker.com | sh`
3. Baixe o projeto no servidor e, na pasta dele, crie as senhas:

   ```bash
   cat > .env.hospedagem <<EOF
   DOMINIO=seudominio.com
   SENHA_BANCO=$(openssl rand -hex 16)
   GAME_SECRET=$(openssl rand -hex 32)
   EOF
   ```

4. Suba tudo (jogo, banco e HTTPS automático):

   ```bash
   docker compose --env-file .env.hospedagem up -d --build
   ```

O mesmo comando, depois de um `git pull`, publica uma versão nova. Cópia de segurança do banco:

```bash
docker compose --env-file .env.hospedagem exec -T banco pg_dump -U carcara carcara > copia.sql
```

## Opção C: site em um lugar, partidas em outro

Use quando o site ficar em hospedagem serverless.

- **Servidor de partidas** (Render, VPS ou outro Node): mesmo projeto, instalado com `npm ci`, iniciado com `npx tsx server/index.ts`. Variáveis: `DATABASE_URL`, `GAME_SECRET` e `CORS_ORIGIN=https://seudominio.com`. A saúde aparece em `/health`.
- **Site:** o mesmo `DATABASE_URL`, o mesmo `GAME_SECRET` e `NEXT_PUBLIC_GAME_SERVER_URL=https://partidas.seudominio.com`. Essa última vale na hora do build: mudou, publique de novo.

## Conferir se a hospedagem aguenta

De qualquer computador com o projeto, usando o `GAME_SECRET` e o `DATABASE_URL` do servidor:

```bash
npx tsx scripts/carga.ts https://seudominio.com 50 60
```

O teste coloca 50 jogadores simulados em uma partida e apaga as contas no fim. Espere perto de 20 quadros por segundo no pior jogador e nenhuma correção de posição.

## Capacidade medida

| Cenário | Processador | Memória | Internet (saída) |
| --- | --- | --- | --- |
| 1 partida com 50 jogadores reais | 10% de um núcleo | 150 MB | 2,3 a 2,6 Mbps, cerca de 1 GB por hora |
| 10 partidas com 1 jogador e 49 bots | 14% de um núcleo | | |

Cada jogador consome cerca de 50 kbps. Os números são do servidor de partidas na máquina de desenvolvimento, e o seu processador pode variar.

## Bom saber

- **HTTPS é necessário** para compartilhar convites, manter a tela do Android acesa e instalar o jogo na tela inicial.
- **Publicar uma versão nova encerra as partidas em andamento.** Os jogadores reconectam sozinhos e voltam à praça.
