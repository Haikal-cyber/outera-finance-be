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
