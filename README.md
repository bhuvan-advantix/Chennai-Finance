# Chennai Finance - Easy Local Setup Guide

This guide explains how to run the Chennai Finance project on a local computer.

Read this first:

- The code is in this GitHub project.
- The database data is separate from the code.
- To get all customers, loans, and collections locally, you need the database dump file.
- The local database is only a copy. Production data can change later.
- Local changes do not affect production.

## 1. What To Install First

Install these two apps:

1. Git
2. Docker Desktop

After installing Docker Desktop, open it once and wait until Docker is running.

You do not need to install PostgreSQL separately.
You do not need to install Node.js separately if you run with Docker.

## 2. Important Files

These files are important:

```text
docker-compose.yml
```

Starts the local database, API, and web app.

```text
.env
```

Local private settings. This has database password, JWT secret, and local URLs.

```text
.env.production
```

Production/private settings template. Do not share real secrets publicly.

```text
database/latest_data.dump
```

This is the database copy file. It contains the customer, loan, collection, and user data.

```text
packages/database/prisma/schema.prisma
```

This is the database structure.

```text
packages/database/prisma/migrations/
```

These files create/update database tables.

```text
apps/api/
```

Backend API code.

```text
apps/web/
```

Main web app code.

```text
apps/mobile/
```

Mobile app and mobile web code.

## 3. Very Important Database Note

Production database and local database are not the same thing.

Production database:

```text
Real live data on the server.
```

Local database:

```text
A copy restored on your computer.
```

If production changes tomorrow, your local database will not update automatically.

To update local data again, you need a new dump file:

```text
database/latest_data.dump
```

Restoring data locally does not change production.

## 4. First Time Run - Windows CMD

Open Command Prompt.

Go to the folder where you want the project.

Run:

```cmd
git clone https://github.com/bhuvan-advantix/Chennai-Finance.git
cd Chennai-Finance
```

If `.env` is missing, create it:

```cmd
copy .env.production .env
```

Now start the local database:

```cmd
docker compose up -d postgres
```

Now restore the database data:

```cmd
docker cp database/latest_data.dump chennai-finance-db:/tmp/latest_data.dump
docker exec chennai-finance-db pg_restore -U postgres -d chennai_finance --clean --if-exists --no-owner --no-acl /tmp/latest_data.dump
```

Now start the app:

```cmd
docker compose up -d api web
```

Check if everything is running:

```cmd
docker compose ps
```

Check API:

```cmd
curl http://localhost:4000/health
```

Open this in browser:

```text
http://localhost:8080
```

## 5. First Time Run - PowerShell

Open PowerShell.

Run:

```powershell
git clone https://github.com/bhuvan-advantix/Chennai-Finance.git
cd Chennai-Finance
Copy-Item .env.production .env
docker compose up -d postgres
docker cp database/latest_data.dump chennai-finance-db:/tmp/latest_data.dump
docker exec chennai-finance-db pg_restore -U postgres -d chennai_finance --clean --if-exists --no-owner --no-acl /tmp/latest_data.dump
docker compose up -d api web
docker compose ps
Invoke-WebRequest -UseBasicParsing http://localhost:4000/health
```

Open this in browser:

```text
http://localhost:8080
```

## 6. Local Website Links

Main web app:

```text
http://localhost:8080
```

API health check:

```text
http://localhost:4000/health
```

Database:

```text
localhost:5432
```

## 7. If The Database Dump File Is Missing

If this file is missing:

```text
database/latest_data.dump
```

then full customer data will not be restored.

The app may start, but it will not have all customers, loans, and collections.

In that case, ask the manager for the latest database dump file.

The file must be placed here:

```text
database/latest_data.dump
```

Then run the restore command again:

```cmd
docker cp database/latest_data.dump chennai-finance-db:/tmp/latest_data.dump
docker exec chennai-finance-db pg_restore -U postgres -d chennai_finance --clean --if-exists --no-owner --no-acl /tmp/latest_data.dump
```

## 8. How To Check Database Data

Check users:

```cmd
docker exec -i chennai-finance-db psql -U postgres -d chennai_finance -c "SELECT count(*) FROM ""User"";"
```

Check customers:

```cmd
docker exec -i chennai-finance-db psql -U postgres -d chennai_finance -c "SELECT count(*) FROM ""Customer"";"
```

Check loans:

```cmd
docker exec -i chennai-finance-db psql -U postgres -d chennai_finance -c "SELECT count(*) FROM ""Loan"";"
```

Check collections:

```cmd
docker exec -i chennai-finance-db psql -U postgres -d chennai_finance -c "SELECT count(*) FROM ""Collection"";"
```

## 9. Normal Daily Commands

Start everything:

```cmd
docker compose up -d
```

Stop everything:

```cmd
docker compose down
```

Restart API:

```cmd
docker compose restart api
```

See API logs:

```cmd
docker compose logs -f api
```

See web logs:

```cmd
docker compose logs -f web
```

See database logs:

```cmd
docker compose logs -f postgres
```

Rebuild after code changes:

```cmd
docker compose up -d --build
```

## 10. Reset Local Database

This deletes only the local Docker database.

It does not touch production.

```cmd
docker compose down -v
docker compose up -d postgres
docker cp database/latest_data.dump chennai-finance-db:/tmp/latest_data.dump
docker exec chennai-finance-db pg_restore -U postgres -d chennai_finance --clean --if-exists --no-owner --no-acl /tmp/latest_data.dump
docker compose up -d api web
```

## 11. Production Details

Production server login should not be written inside README.

Use this format when sharing through a secure password manager:

```text
SSH user:     root
SSH host:     <production-server-ip-or-domain>
SSH password: <stored in password manager>
```

Never put real production passwords in GitHub.

Never put real database passwords in GitHub.

Never put JWT secrets in GitHub.

## 12. What To Send To A New Developer

Send these:

```text
https://github.com/bhuvan-advantix/Chennai-Finance.git
database/latest_data.dump
.env file or safe local env values
this README
```

Tell them:

```text
Install Git.
Install Docker Desktop.
Clone repo.
Put latest_data.dump inside database folder.
Run the commands from section 4 or section 5.
Open http://localhost:8080.
```

## 13. Quick Full Command List For CMD

Use this after Git and Docker Desktop are installed:

```cmd
git clone https://github.com/bhuvan-advantix/Chennai-Finance.git
cd Chennai-Finance
copy .env.production .env
docker compose up -d postgres
docker cp database/latest_data.dump chennai-finance-db:/tmp/latest_data.dump
docker exec chennai-finance-db pg_restore -U postgres -d chennai_finance --clean --if-exists --no-owner --no-acl /tmp/latest_data.dump
docker compose up -d api web
docker compose ps
curl http://localhost:4000/health
```

Then open:

```text
http://localhost:8080
```

## 14. Quick Full Command List For PowerShell

Use this after Git and Docker Desktop are installed:

```powershell
git clone https://github.com/bhuvan-advantix/Chennai-Finance.git
cd Chennai-Finance
Copy-Item .env.production .env
docker compose up -d postgres
docker cp database/latest_data.dump chennai-finance-db:/tmp/latest_data.dump
docker exec chennai-finance-db pg_restore -U postgres -d chennai_finance --clean --if-exists --no-owner --no-acl /tmp/latest_data.dump
docker compose up -d api web
docker compose ps
Invoke-WebRequest -UseBasicParsing http://localhost:4000/health
```

Then open:

```text
http://localhost:8080
```
