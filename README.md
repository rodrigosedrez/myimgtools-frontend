# MyImgTools — Frontend de Produção (Cloudflare Workers)

Repositório independente do front-end da plataforma **MyImgTools**, configurado para publicação direta no **Cloudflare Workers** com Static Assets (`wrangler.jsonc`) e **GitHub Actions**.

## Desenvolvimento / Teste Local
1. Copie `.env.example` para `.env` (o `.env` está no `.gitignore` e nunca vai para o Git):
   ```bash
   cp .env.example .env
   ```
2. Instale dependências e rode:
   ```bash
   npm ci
   npm run build
   npx wrangler dev
   ```

## Publicação no Cloudflare Workers
Você pode publicar de **duas formas**:

### Opção A — Via GitHub Actions (já configurado)
Em **Settings → Secrets and variables → Actions** do repositório no GitHub, adicione:
- `CLOUDFLARE_API_TOKEN` — API Token com permissão **Edit Cloudflare Workers**
- `CLOUDFLARE_ACCOUNT_ID` — ID da sua conta Cloudflare
- `VITE_API_BASE_URL` — URL pública do seu backend (ex.: `https://api.myimgtools.net`)

Todo `git push` na branch `main` fará `npm ci`, `npm run build` e `wrangler deploy` automaticamente.

### Opção B — Diretamente pela Cloudflare Workers Git Integration
1. No painel da Cloudflare: **Workers & Pages → Create → Import a repository** e conecte este repositório.
2. Configure:
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy`
   - **Environment variable (Build):** `VITE_API_BASE_URL=https://api.myimgtools.net`
