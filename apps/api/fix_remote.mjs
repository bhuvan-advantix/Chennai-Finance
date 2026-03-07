import bcrypt from 'bcrypt';
import pg from 'pg';

const client = new pg.Client({
    host: '148.230.66.82',
    port: 5432,
    user: 'postgres',
    password: 'CHANGE_ME_TO_A_STRONG_PASSWORD',
    database: 'chennai_finance'
});

async function run() {
    await client.connect();
    const hash1 = await bcrypt.hash('admin123', 10);
    const hash2 = await bcrypt.hash('password123', 10);

    await client.query(`
    INSERT INTO "User" (id, username, "passwordHash", role, "createdAt", "updatedAt")
    VALUES ('admin-seed-001', 'admin', $1, 'ADMIN', NOW(), NOW())
    ON CONFLICT (username) DO UPDATE SET "passwordHash" = $1;
  `, [hash1]);

    await client.query(`
    INSERT INTO "User" (id, username, "passwordHash", role, "createdAt", "updatedAt")
    VALUES ('vudo-admin-001', 'vudo_admin', $2, 'ADMIN', NOW(), NOW())
    ON CONFLICT (username) DO UPDATE SET "passwordHash" = $2;
  `, [hash2]);

    console.log('✅ Passwords updated in the PostgreSQL database on the remote server!');
    await client.end();
}
run().catch(console.error);
