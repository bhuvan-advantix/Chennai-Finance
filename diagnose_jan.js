  /**
 * Diagnose January 2026 import — check Excel sheets vs DB
 */
require('dotenv').config();
const XLSX = require('./node_modules/xlsx');
const { PrismaClient } = require('./packages/database/node_modules/@prisma/client');
const path = require('path');

const prisma = new PrismaClient();
const JAN_DIR = path.join(__dirname, 'January Data chennai FInance');
const CF_FILES = [
  'CF JANUARY 2026 (1).xlsx',
  'CF JANUARY 2026  (2).xlsx',
  'CF JANUARY 2026 (3).xlsx'
];

function parseSheet(sheet) {
  return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
}

function findHeaderRow(rows) {
  for (let i = 0; i < Math.min(10, rows.length); i++) {
    const row = rows[i];
    for (let j = 0; j < Math.min(5, row.length); j++) {
      const text = String(row[j]).toLowerCase();
      if (text.includes('name') || text.includes('s.no') || text.includes('s.n0')) return i;
    }
  }
  return 3;
}

async function main() {
  await prisma.$connect();

  // Check what collections exist for Jan 2026
  const janStart = new Date(Date.UTC(2026, 0, 1));
  const janEnd   = new Date(Date.UTC(2026, 1, 1));
  const janColls = await prisma.collection.count({
    where: { collectedAt: { gte: janStart, lt: janEnd } }
  });
  console.log(`\n=== DB: January 2026 collection records: ${janColls} ===\n`);

  for (const file of CF_FILES) {
    console.log(`\n======== ${file} ========`);
    let wb;
    try {
      wb = XLSX.readFile(path.join(JAN_DIR, file));
    } catch (e) {
      console.log('  [ERROR] Cannot read file:', e.message);
      continue;
    }

    console.log('  Sheets:', wb.SheetNames.join(', '));

    // --- Check LOAN DETAILS sheet ---
    const loanSheet = wb.SheetNames.find(s => s.toUpperCase().includes('LOAN')) || wb.SheetNames[0];
    const loanRows  = parseSheet(wb.Sheets[loanSheet]);
    const loanHdrIdx = findHeaderRow(loanRows);
    const loanDataRows = loanRows.slice(loanHdrIdx + 1).filter(r => r.some(c => c !== ''));
    console.log(`  LOAN sheet "${loanSheet}": header row=${loanHdrIdx}, data rows=${loanDataRows.length}`);

    // Sample first 3 data rows
    for (let i = 0; i < Math.min(3, loanDataRows.length); i++) {
      console.log(`    row[${i}]:`, JSON.stringify(loanDataRows[i].slice(0, 8)));
    }

    // --- Check STATEMENT sheet ---
    const stmtSheet = wb.SheetNames.find(s => s.toUpperCase().includes('STATEMENT'));
    if (!stmtSheet) {
      console.log('  [WARNING] No STATEMENT sheet found!');
      continue;
    }
    const stmtRows   = parseSheet(wb.Sheets[stmtSheet]);
    const stmtHdrIdx = findHeaderRow(stmtRows);
    const stmtHeader = stmtRows[stmtHdrIdx] || [];
    const stmtDataRows = stmtRows.slice(stmtHdrIdx + 1).filter(r => r.some(c => c !== ''));
    console.log(`  STATEMENT sheet "${stmtSheet}": header row=${stmtHdrIdx}, data rows=${stmtDataRows.length}`);
    console.log(`  Statement header (first 10 cols):`, JSON.stringify(stmtHeader.slice(0, 10)));

    // Count non-zero collection cells
    let nonZeroCells = 0;
    for (const row of stmtDataRows) {
      for (let c = 5; c < Math.min(37, row.length); c++) {
        const val = parseFloat(String(row[c])) || 0;
        if (val > 0) nonZeroCells++;
      }
    }
    console.log(`  Non-zero collection cells in STATEMENT: ${nonZeroCells}`);
    
    // Sample 2 statement rows
    for (let i = 0; i < Math.min(2, stmtDataRows.length); i++) {
      console.log(`    stmt_row[${i}]:`, JSON.stringify(stmtDataRows[i].slice(0, 12)));
    }
  }

  await prisma.$disconnect();
}

main().catch(async e => {
  console.error(e);
  await prisma.$disconnect();
});
