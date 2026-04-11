/**
 * ============================================================
 * Chennai Finance — Cleanup: Remove GRAND TOTAL Entries
 * ============================================================
 * Deletes all customers whose name matches "GRAND TOTAL" or
 * similar Excel summary row labels, along with their loans
 * and collections (cascaded).
 *
 * Run: node cleanup_grand_total.js
 * ============================================================
 */

require('dotenv').config();
const { PrismaClient } = require('./packages/database/node_modules/@prisma/client');
const prisma = new PrismaClient();

const JUNK_PATTERNS = [
  'GRAND TOTAL',
  'GRAND',
  'TOTAL',
];

function isJunkName(name) {
  if (!name) return false;
  const upper = String(name).trim().toUpperCase();
  return JUNK_PATTERNS.some(p => upper === p || upper.startsWith(p + ' ') || upper.startsWith(p + '-'));
}

async function main() {
  await prisma.$connect();
  console.log('\n============================================================');
  console.log(' Chennai Finance — Cleanup: GRAND TOTAL Removal');
  console.log('============================================================\n');

  // Find all junk customers
  const allCustomers = await prisma.customer.findMany({ select: { id: true, name: true } });
  const junkCustomers = allCustomers.filter(c => isJunkName(c.name));

  if (junkCustomers.length === 0) {
    console.log('✅ No GRAND TOTAL customers found. Database is clean!');
    await prisma.$disconnect();
    return;
  }

  console.log(`⚠️  Found ${junkCustomers.length} junk customer(s):`);
  junkCustomers.forEach(c => console.log(`   - [${c.id}] "${c.name}"`));
  console.log('');

  let totalCollDeleted = 0;
  let totalLoanDeleted = 0;

  for (const cust of junkCustomers) {
    // Find all loans for this customer
    const loans = await prisma.loan.findMany({ where: { customerId: cust.id }, select: { id: true } });

    for (const loan of loans) {
      // Delete collections first (FK constraint)
      const { count: collCount } = await prisma.collection.deleteMany({ where: { loanId: loan.id } });
      totalCollDeleted += collCount;
    }

    // Delete loans
    const { count: loanCount } = await prisma.loan.deleteMany({ where: { customerId: cust.id } });
    totalLoanDeleted += loanCount;

    // Delete the customer
    await prisma.customer.delete({ where: { id: cust.id } });

    console.log(`🗑️  Deleted customer "${cust.name}" + ${loanCount} loan(s) + ${totalCollDeleted} collection(s)`);
  }

  console.log('\n============================================================');
  console.log(` ✅ CLEANUP COMPLETE`);
  console.log(`    Customers deleted : ${junkCustomers.length}`);
  console.log(`    Loans deleted     : ${totalLoanDeleted}`);
  console.log(`    Collections del.  : ${totalCollDeleted}`);
  console.log('============================================================\n');

  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error('\n❌ Cleanup failed:', e.message);
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
