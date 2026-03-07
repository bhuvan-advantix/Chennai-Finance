# Database Backup & Restore Guide

## Export from Local Machine

```bash
# Full database dump (schema + data)
pg_dump -U postgres -d chennai_finance -F c -f chennai_finance_backup.dump

# Schema only (no data)
pg_dump -U postgres -d chennai_finance --schema-only -f schema_only.sql

# Data only (requires schema to exist)
pg_dump -U postgres -d chennai_finance --data-only -F c -f data_only.dump
```

## Import to VPS (Docker)

```bash
# 1. Copy backup file to VPS
scp chennai_finance_backup.dump root@YOUR_VPS_IP:/root/deploy/

# 2. Copy into the running container
docker cp chennai_finance_backup.dump chennai-finance-db:/tmp/

# 3. Restore
docker exec -i chennai-finance-db pg_restore \
  -U postgres -d chennai_finance \
  --clean --if-exists \
  /tmp/chennai_finance_backup.dump
```

## Quick SQL Import

```bash
# If you have a plain .sql file instead
docker exec -i chennai-finance-db psql -U postgres -d chennai_finance < backup.sql
```

## Verify

```bash
docker exec -i chennai-finance-db psql -U postgres -d chennai_finance \
  -c "SELECT count(*) FROM \"Customer\"; SELECT count(*) FROM \"Loan\";"
```
