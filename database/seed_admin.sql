-- ============================================================
-- Chennai Finance — Admin User Seed Script
-- ============================================================
-- Run this AFTER Prisma migrations to create the initial admin.
--
-- Usage:
--   docker exec -i chennai-finance-db psql -U postgres -d chennai_finance < database/seed_admin.sql
--
-- The default password is "admin123" (bcrypt hash below).
-- CHANGE THIS IMMEDIATELY after first login.
-- ============================================================

-- Insert admin user (password: admin123)
-- Hash generated with bcrypt rounds=10
INSERT INTO
    "User" (
        id,
        username,
        "passwordHash",
        role,
        "createdAt",
        "updatedAt"
    )
VALUES (
        'admin-seed-001',
        'admin',
        '$2b$10$8K1p/a0dL1LXMIgoEDFrwOehBXHKwaKOr5RDqBxeEu8wSYiXEyAXy',
        'ADMIN',
        NOW(),
        NOW()
    ) ON CONFLICT (username) DO NOTHING;

-- Verify
SELECT id, username, role FROM "User" WHERE username = 'admin';