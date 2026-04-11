require('dotenv').config();
const { PrismaClient } = require('./packages/database/node_modules/@prisma/client');
const prisma = new PrismaClient();

async function main() {
  await prisma.$connect();

  // ── Loan start dates ─────────────────────────────────────────────────────
  const loans = await prisma.loan.findMany({
    select: { startDate: true, principal: true, customer: { select: { name: true } } },
    take: 5000
  });

  const monthCounts = {};
  for (const l of loans) {
    const d = new Date(l.startDate);
    const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    if (!monthCounts[key]) monthCounts[key] = { count: 0, total: 0 };
    monthCounts[key].count++;
    monthCounts[key].total += Number(l.principal);
  }
  console.log('=== LOAN START DATE DISTRIBUTION ===');
  for (const [k, v] of Object.entries(monthCounts).sort()) {
    console.log(`  ${k}  |  ${v.count} loans  |  principal total: ${v.total}`);
  }

  // ── Collection months ────────────────────────────────────────────────────
  const colls = await prisma.collection.findMany({
    select: { collectedAt: true, amount: true },
    take: 20000
  });

  const cMonths = {};
  for (const c of colls) {
    const d = new Date(c.collectedAt);
    const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    if (!cMonths[key]) cMonths[key] = { count: 0, total: 0 };
    cMonths[key].count++;
    cMonths[key].total += Number(c.amount);
  }
  console.log('\n=== COLLECTION MONTH DISTRIBUTION ===');
  for (const [k, v] of Object.entries(cMonths).sort()) {
    console.log(`  ${k}  |  ${v.count} records  |  amount total: ${v.total}`);
  }

  // ── Sample loans with 2026-03 startDate ──────────────────────────────────
  console.log('\n=== SAMPLE LOANS WITH startDate in 2026-03 (first 5) ===');
  const mar26 = loans.filter(l => {
    const d = new Date(l.startDate);
    return d.getFullYear() === 2026 && d.getMonth() === 2;
  }).slice(0, 5);
  for (const l of mar26) {
    console.log(`  ${l.customer.name}  |  principal: ${l.principal}  |  startDate: ${l.startDate}`);
  }

  console.log('\n=== TOTAL LOANS IN DB:', loans.length);
  console.log('=== TOTAL COLLECTIONS IN DB:', colls.length);

  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
