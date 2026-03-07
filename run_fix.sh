#!/bin/bash
docker exec -i chennai-finance-db psql -U postgres -d chennai_finance << 'EOF'
UPDATE "User" SET "passwordHash" = '$2b$10$LV9BUyBzUx8ETsmlmFSGdeHu0DA1p5pRgOEEuTyiVVEjf0BTKJQBe' WHERE username = 'admin';
INSERT INTO "User" (id, username, "passwordHash", role, "createdAt", "updatedAt")
VALUES ('admin-seed-001', 'admin', '$2b$10$LV9BUyBzUx8ETsmlmFSGdeHu0DA1p5pRgOEEuTyiVVEjf0BTKJQBe', 'ADMIN', NOW(), NOW())
ON CONFLICT (username) DO UPDATE SET "passwordHash" = '$2b$10$LV9BUyBzUx8ETsmlmFSGdeHu0DA1p5pRgOEEuTyiVVEjf0BTKJQBe';

INSERT INTO "User" (id, username, "passwordHash", role, "createdAt", "updatedAt")
VALUES ('vudo-admin-001', 'vudo_admin', '$2b$10$e8V1lFtrU1r00fidHRLWV5urr5nFptZxektT1d.6d1yNcU.X2WXtXu', 'ADMIN', NOW(), NOW())
ON CONFLICT (username) DO UPDATE SET "passwordHash" = '$2b$10$e8V1lFtrU1r00fidHRLWV5urr5nFptZxektT1d.6d1yNcU.X2WXtXu';

SELECT id, username, role, length("passwordHash") FROM "User";
EOF
