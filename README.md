# Chennai Finance — Deployment Guide (Hostinger VPS)

## Prerequisites

- Hostinger VPS with Ubuntu 22.04+ (or similar Linux)
- SSH access to the VPS
- Domain name (optional but recommended)

---

## 0. Prepare Database (Local)

Before deploying, export your local database so you can upload the data to your VPS.

```bash
# From your local machine (where the app is currently running)
pg_dump -U postgres -d chennai_finance -F c -f chennai_finance_backup.dump
```

---

## 1. Upload Files to VPS

```bash
# From your local machine
scp -r deploy/ root@YOUR_VPS_IP:/root/chennai-finance/
```

Or use an SFTP client (FileZilla, Cyberduck) to upload the `deploy/` folder.

---

## 2. Install Docker on VPS

SSH into your VPS and run:

```bash
ssh root@YOUR_VPS_IP

# Install Docker
curl -fsSL https://get.docker.com -o get-docker.sh
sh get-docker.sh

# Install Docker Compose plugin
apt-get install docker-compose-plugin -y

# Verify
docker --version
docker compose version
```

---

## 3. Configure Environment

```bash
cd /root/chennai-finance

# Create .env from template
cp .env.production .env

# Edit with your values
nano .env
```

**Required changes in `.env`:**

| Variable       | What to set                                              |
| -------------- | -------------------------------------------------------- |
| `DB_PASSWORD`  | Strong random password                                   |
| `DATABASE_URL` | Update password in the connection string to match above  |
| `JWT_SECRET`   | Run `openssl rand -base64 64` and paste the output       |
| `API_URL`      | `http://YOUR_VPS_IP:4000/api/v1` or your domain          |
| `FRONTEND_URL` | `http://YOUR_VPS_IP` or your domain                      |

---

## 4. Build and Start

```bash
# Build and start all services
docker compose up -d --build
```

This will:

- Pull PostgreSQL 15 image
- Build the API from TypeScript source
- Build the Web app with Vite and serve via Nginx
- Start all 3 containers

---

## 5. Run Database Migrations

```bash
# Run Prisma migrations to create tables
docker exec chennai-finance-api sh -c "cd /app/packages/database && npx prisma migrate deploy"

# Seed the admin user
docker exec -i chennai-finance-db psql -U postgres -d chennai_finance < database/seed_admin.sql
```

---

## 6. Import Existing Data (Optional)

If you have a database dump from your local machine:

```bash
# Copy backup to VPS
scp chennai_finance_backup.dump root@YOUR_VPS_IP:/root/chennai-finance/

# Import
docker cp chennai_finance_backup.dump chennai-finance-db:/tmp/
docker exec -i chennai-finance-db pg_restore \
  -U postgres -d chennai_finance \
  --clean --if-exists \
  /tmp/chennai_finance_backup.dump
```

See `database/backup_restore_guide.md` for more options.

---

## 7. Verify Deployment

```bash
# Check containers are running
docker compose ps

# Check API health
curl http://localhost:4000/health

# Check web app
curl http://localhost:80

# Check database
docker exec -i chennai-finance-db psql -U postgres -d chennai_finance \
  -c "SELECT count(*) FROM \"User\";"
```

---

## 8. Mobile App Configuration

The mobile app (Expo/React Native) runs on user devices, not on the VPS.

Update `apps/mobile/lib/config.ts` with your VPS IP/domain:

```typescript
export const LOCAL_IP = 'YOUR_VPS_IP_OR_DOMAIN';

export const API_URL = Platform.OS === 'web'
    ? "http://YOUR_VPS_IP_OR_DOMAIN:4000/api/v1"
    : `http://${LOCAL_IP}:4000/api/v1`;
```

Then build the APK/IPA using Expo:

```bash
cd apps/mobile
npx expo prebuild
npx eas build --platform android  # or ios
```

---

## Common Commands

```bash
# View logs
docker compose logs -f api
docker compose logs -f web
docker compose logs -f postgres

# Restart a service
docker compose restart api

# Stop everything
docker compose down

# Stop and remove data volumes (CAUTION: deletes DB data)
docker compose down -v

# Rebuild after code changes
docker compose up -d --build
```

---

## Firewall Setup

Open the required ports on your VPS:

```bash
ufw allow 22    # SSH
ufw allow 80    # Web (HTTP)
ufw allow 443   # Web (HTTPS) — if using SSL
ufw allow 4000  # API (or close if proxying through Nginx)
ufw enable
```

> **Tip:** If you set up a domain with SSL (Let's Encrypt), you can close port 4000
> and route all API traffic through Nginx on port 443.
