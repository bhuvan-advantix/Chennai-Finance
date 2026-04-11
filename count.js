const { Client } = require('pg');

async function check() {
  const client = new Client({
    connectionString: 'postgresql://postgres:postgres123@localhost:5432/chennai_finance'
  });
  
  await client.connect();
  const res = await client.query('SELECT * FROM "Customer" WHERE name ILIKE \'%GRAND TOTAL%\'');
  const ids = res.rows.map(r => `'${r.id}'`).join(',');
  if (ids) {
     const loans = await client.query(`SELECT count(*) FROM "Loan" WHERE "customerId" IN (${ids})`);
     console.log('LOANS FOR GRAND TOTAL:', loans.rows[0].count);
  }
  await client.end();
}

check().catch(console.error);
