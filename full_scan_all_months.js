/**
 * FULL SCAN: All sheets in all Excel files for Jan/Feb/March
 * Finds where actual collection data lives (ignoring GRAND TOTAL rows)
 */
const XLSX = require('./node_modules/xlsx');
const path = require('path');

const DIRS = {
  'January': path.join(__dirname, 'January Data chennai FInance'),
  'February': path.join(__dirname, 'Feb Data Chennai Finance'),
  'March': path.join(__dirname, 'March Data Chennai Finance'),
};

const FILES = {
  'January': ['CF JANUARY 2026 (1).xlsx', 'CF JANUARY 2026  (2).xlsx', 'CF JANUARY 2026 (3).xlsx'],
  'February': ['CF FEBRUARY 2026 (1).xlsx', 'CF FEBRUARY 2026  (2).xlsx', 'CF FEBRUARY 2026 (3).xlsx'],
  'March':    ['CF MARCH 2026 (1).xlsx', 'CF MARCH 2026  (2).xlsx', 'CF MARCH 2026 (3).xlsx'],
};

const JUNK_NAMES = ['GRAND TOTAL', 'GRAND', 'TOTAL'];
function isJunk(name) {
  if (!name) return false;
  const u = String(name).trim().toUpperCase();
  return JUNK_NAMES.some(p => u === p || u.startsWith(p + ' ') || u.startsWith(p + '-'));
}

function parseSheet(sheet) {
  return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
}

function findHeaderRow(rows) {
  for (let i = 0; i < Math.min(10, rows.length); i++) {
    const row = rows[i];
    for (let j = 0; j < Math.min(8, row.length); j++) {
      const t = String(row[j]).toLowerCase().trim();
      if (t.includes('name') || t.includes('s.no') || t === 'sno') return i;
    }
  }
  return 3;
}

function findColByKeyword(header, ...keywords) {
  for (const kw of keywords) {
    for (let i = 0; i < header.length; i++) {
      const t = String(header[i]).toLowerCase().trim();
      if (t === kw || (t.includes(kw) && kw.length > 2)) return i;
    }
  }
  return -1;
}

for (const [month, dir] of Object.entries(DIRS)) {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`  ${month.toUpperCase()} 2026`);
  console.log('='.repeat(60));

  for (const file of FILES[month]) {
    let wb;
    try { wb = XLSX.readFile(path.join(dir, file)); }
    catch(e) { console.log(`  [SKIP] ${file}: ${e.message}`); continue; }

    console.log(`\n  FILE: ${file}`);
    console.log(`  Sheets (${wb.SheetNames.length}): ${wb.SheetNames.join(', ')}`);

    let fileTotal = 0;

    for (const shName of wb.SheetNames) {
      const rows = parseSheet(wb.Sheets[shName]);
      if (!rows || rows.length < 3) continue;

      const hdrIdx = findHeaderRow(rows);
      const header = rows[hdrIdx] || [];
      const dataRows = rows.slice(hdrIdx + 1);

      const nameCol = findColByKeyword(header, 'name');
      const amtCol  = findColByKeyword(header, 'amount', 'amt');

      if (amtCol === -1) continue; // no amount column, skip

      let nonZero = 0;
      let sheetTotal = 0;
      const sampleRows = [];

      for (const row of dataRows) {
        if (!row || row.length < 2) continue;
        const custName = nameCol >= 0 ? String(row[nameCol] || '').trim() : '';
        if (isJunk(custName)) continue;

        const amt = parseFloat(String(row[amtCol] || '')) || 0;
        if (amt > 0) {
          nonZero++;
          sheetTotal += amt;
          if (sampleRows.length < 2) sampleRows.push({ name: custName, amount: amt });
        }
      }

      if (nonZero > 0) {
        fileTotal += sheetTotal;
        console.log(`    Sheet "${shName}": ${nonZero} rows with amounts, total=₹${sheetTotal.toLocaleString('en-IN')}`);
        for (const s of sampleRows) {
          console.log(`      → "${s.name}" = ₹${s.amount}`);
        }
      }
    }

    if (fileTotal > 0) {
      console.log(`  => File total from all sheets: ₹${fileTotal.toLocaleString('en-IN')}`);
    } else {
      console.log(`  => [NO AMOUNT DATA FOUND in this file]`);
    }
  }
}

console.log('\n\nDONE. Cross-check complete.\n');
