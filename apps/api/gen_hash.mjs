import bcrypt from 'bcrypt';
async function run() {
    const hash1 = await bcrypt.hash('admin123', 10);
    const hash2 = await bcrypt.hash('password123', 10);

    console.log(`
INSERT INTO "User" (id, username, "passwordHash", role, "createdAt", "updatedAt")
VALUES ('admin-seed-001', 'admin', '${hash1}', 'ADMIN', NOW(), NOW())
ON CONFLICT (username) DO UPDATE SET "passwordHash" = '${hash1}';

INSERT INTO "User" (id, username, "passwordHash", role, "createdAt", "updatedAt")
VALUES ('vudo-admin-001', 'vudo_admin', '${hash2}', 'ADMIN', NOW(), NOW())
ON CONFLICT (username) DO UPDATE SET "passwordHash" = '${hash2}';
`);
}
run();
