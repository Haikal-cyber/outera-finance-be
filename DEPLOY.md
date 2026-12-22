# Deploy ke VPS (Docker Compose)

Struktur di server: dua repo berdampingan, misal `~/outera/backend` dan `~/outera/frontend`.
Semua service internal — tidak ada port yang dipublish ke host. Akses publik lewat Caddy
(`api-web-1`) di network `api_backend` → `outera-frontend:3000`.

## 1. Env

Buat `backend/.env` di server (tidak di-commit):

```env
POSTGRES_PASSWORD=<password-kuat>
JWT_SECRET=<random-64-char>
```

## 2. Backend dulu (membuat network `outera-net`)

```bash
cd ~/outera/backend
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml --profile migrate run --rm migrate
# seed opsional:
docker compose -f docker-compose.prod.yml --profile migrate run --rm migrate npx ts-node prisma/seed.ts
```

## 3. Frontend (butuh `outera-net` yang sudah ada)

```bash
cd ~/outera/frontend
docker compose -f docker-compose.prod.yml up -d --build
```

## 4. Caddy

Tambah di `~/api/caddy/Caddyfile` lalu reload:

```
outera.<domain> {
    reverse_proxy outera-frontend:3000
}
```

```bash
docker exec api-web-1 caddy reload --config /etc/caddy/Caddyfile
```

## Cek

```bash
docker exec outera-frontend wget -qO- http://backend:3000/docs   # Swagger HTML
docker exec api-web-1 wget -qO- http://outera-frontend:3000     # HTML Next.js
docker logs outera-backend
```

Akses langsung tanpa domain (opsional): tambah `ports: ["3010:3000"]` di service
`frontend` pada `frontend/docker-compose.prod.yml` — port 3000–3100 host sudah terpakai.

## 5. CI/CD (GitHub Actions → GHCR → VPS)

Workflow `.github/workflows/ci-cd.yml` di kedua repo:

- **`test`** — tiap push & PR (backend: eslint + jest; frontend: eslint + typecheck).
- **`build-and-push`** — hanya `main`: build image → push ke GHCR.
  `latest` + `sha-<commit>` (backend juga `:tools` untuk service `migrate`).
- **`deploy`** — SSH ke VPS → `docker compose pull` → migrate → `up -d`.

### Setup satu kali

Di VPS:

```bash
# PAT classic scope read:packages → https://github.com/settings/tokens
echo "<PAT>" | docker login ghcr.io -u Haikal-cyber --password-stdin

# SSH key khusus untuk GitHub Actions
ssh-keygen -t ed25519 -f ~/.ssh/github_deploy -N ""
cat ~/.ssh/github_deploy.pub >> ~/.ssh/authorized_keys
cat ~/.ssh/github_deploy   # private key → GitHub secret VPS_SSH_KEY
```

Di tiap repo GitHub — Settings → Secrets → Actions:

| Secret | Isi |
|---|---|
| `VPS_HOST` | IP VPS |
| `VPS_USER` | `root` |
| `VPS_PORT` | `22` |
| `VPS_SSH_KEY` | private key `github_deploy` |

### Deploy manual dari image GHCR (bypass CI)

```bash
cd ~/outera/backend
docker compose -f docker-compose.prod.yml pull backend migrate
docker compose -f docker-compose.prod.yml --profile migrate run --rm migrate
docker compose -f docker-compose.prod.yml up -d backend
```

### Rollback

Image lama tersimpan sebagai `sha-<commit>`:

```bash
# pin versi lama lalu up ulang
docker tag ghcr.io/haikal-cyber/outera-finance-be:sha-<commit-lama> \
           ghcr.io/haikal-cyber/outera-finance-be:latest
docker compose -f docker-compose.prod.yml up -d backend
```

(atau edit `image:` di compose ke tag `sha-*` yang diinginkan)
