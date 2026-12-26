# Deployment Guide — Crypto AI Wars

Target: a single VPS running Docker. Public traffic terminates at Traefik over
HTTPS; PostgreSQL and internal services stay on a private Docker network and are
never published.

```
Participants → HTTPS → Traefik → Next.js (frontend) ─┐
                                 └→ FastAPI (/api)   ─┴→ PostgreSQL (private)
```

## 1. Prerequisites
- Docker Engine + Docker Compose v2.
- A DNS A/AAAA record pointing your domain (e.g. `ctf.example.com`) at the VPS.
- Ports 80/443 reachable (for Let's Encrypt and traffic).

## 2. Configure
```bash
cp .env.example .env
# Generate each secret:
openssl rand -hex 32   # -> SESSION_SECRET, FLAG_SECRET, CSRF_SECRET (unique each)
openssl rand -hex 16   # -> POSTGRES_PASSWORD
```
Set `DOMAIN`, `ACME_EMAIL`, and `SEED_ON_START=true` (first boot). The backend
**refuses to start** in production if any secret is unset, the placeholder, or
shorter than 32 chars.

## 3. Deploy

### 3a. This stack provides Traefik
```bash
docker compose --profile with-traefik up -d --build
```
Traefik obtains Let's Encrypt certs via TLS-ALPN and redirects HTTP→HTTPS.

### 3b. Reuse an existing Traefik on the VPS
Do **not** start a second Traefik (port conflict). Instead:
1. Omit the profile: `docker compose up -d --build` (starts frontend, backend, postgres).
2. Attach your existing Traefik to this project's public network:
   ```bash
   docker network connect crypto-ai-wars_caw-public <your-traefik-container>
   ```
3. The `frontend`/`backend` services already carry Traefik labels (router rules
   on `${DOMAIN}`, `/api` → backend, everything else → frontend). Confirm your
   Traefik has a `letsencrypt` certresolver, or edit the labels to match yours.

Separate container names, project name (`crypto-ai-wars`), network, volumes and
DB credentials keep this isolated from other apps on the host.

## 4. Initialize
```bash
# migrations + seed run automatically on backend start (SEED_ON_START=true).
# Create the first admin:
docker compose exec backend python -m scripts.init_admin --email you@org.com --name "Organizer"
# (omit --password to get a generated one printed once)
```
Re-seed after editing challenges: `docker compose exec backend python -m scripts.seed_challenges`.

## 5. Operate
```bash
docker compose ps                      # status
docker compose logs -f backend         # logs
docker compose exec backend curl -fsS localhost:8000/readyz   # readiness
docker compose up -d --build backend   # update backend
docker compose down                    # stop (keeps volumes/data)
```

## 6. Backups & disaster recovery
Enable the nightly sidecar: add `--profile with-backup` to the up command.
```bash
# Manual backup:
docker compose exec postgres sh -c 'pg_dump -U $POSTGRES_USER $POSTGRES_DB | gzip' > backup_$(date +%F).sql.gz
# Verify a restore into a SEPARATE test DB BEFORE trusting it:
docker compose exec postgres sh /restore.sh /backups/caw_<stamp>.sql.gz
```
A backup is not "done" until a restore has been verified (row counts sane).
Take a backup immediately **before** and **after** the live event.

## 7. TLS & hardening notes
- Cookies are `HttpOnly`, `Secure`, `SameSite=Lax`; CSRF uses a double-submit token.
- Security headers (CSP, X-Frame-Options DENY, nosniff) are set on API responses.
- PostgreSQL is on an `internal: true` network — no host port, no egress.
- Containers run as non-root. Review image CVEs before public exposure and bump
  patched base images as needed (versions in requirements/Dockerfiles are the
  tested baseline).

## 8. Rollback
```bash
docker compose down
git checkout <previous-tag>
docker compose up -d --build
# If a migration must be reverted: docker compose exec backend alembic downgrade -1
```

Do **not** deploy to the real VPS or modify existing production services until
you have the server details and explicit authorization to deploy.
