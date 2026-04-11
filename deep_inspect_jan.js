/**
 * DEEP RAW INSPECTION of January 2026 files
 * Reads every sheet, every column, dumps headers and sample rows
 */
const XLSX = require('./node_modules/xlsx');
const path = require('path');

const JAN_DIR = path.join(__dirname, 'January Data chennai FInance');
const CF_FILES = [
  'CF JANUARY 2026 (1).xlsx',
  'CF JANUARY 2026  (2).xlsx',
  'CF JANUARY 2026 (3).xlsx'
];

function parseSheet(ws) { return XLSX.utils.sheet_to_json(ws, { header: 1, defval: null }); }

for (const file of CF_FILES) {
  const full = path.join(JAN_DIR, file);
  let wb;
  try { wb = XLSX.readFile(full); } catch(e) { console.log('ERROR:', e.message); continue; }

  console.log(`\n${'#'.repeat(70)}`);
  console.log(`FILE: ${file}`);
  console.log(`Sheets: ${wb.SheetNames.join(' | ')}`);
  console.log('#'.repeat(70));

  for (const shName of wb.SheetNames) {
    const rows = parseSheet(wb.Sheets[shName]);
    if (!rows || rows.length < 2) { console.log(`  [${shName}] empty`); continue; }

    // Show first 10 rows raw
    const preview = rows.slice(0, 10);
    let hasData = false;

    // check if any cell in entire sheet has a non-null, non-zero, non-empty value
    for (const row of rows.slice(0, 30)) {
      if (!row) continue;
      for (const cell of row) {
        const v = cell;
        if (v !== null && v !== '' && v !== 0 && v !== undefined) { hasData = true; break; }
      }
      if (hasData) break;
    }

    if (!hasData) { console.log(`  [${shName}] — all empty/zero in first 30 rows, skipping`); continue; }

    console.log(`\n  ═══ Sheet: "${shName}" (${rows.length} rows) ═══`);
    console.log(`  Header preview (rows 0-9):`);
    for (let i = 0; i < Math.min(10, preview.length); i++) {
      const r = preview[i];
      if (!r || r.every(c => c === null || c === '' || c === 0)) continue;
      console.log(`    Row[${i}]: ${JSON.stringify(r.slice(0, 12))}`);
    }

    // Find first numeric value in the sheet to confirm data type
    let firstNumRow = null;
    let firstNumIdx = -1;
    for (let ri = 0; ri < rows.length; ri++) {
      const row = rows[ri];
      if (!row) continue;
      for (const cell of row) {
        if (typeof cell === 'number' && cell > 100) { // avoid small index numbers
          firstNumRow = row.slice(0, 12);
          firstNumIdx = ri;
          break;
        }
      }
      if (firstNumRow) break;
    }
    if (firstNumRow) {
      console.log(`  First row with numbers (row ${firstNumIdx}): ${JSON.stringify(firstNumRow)}`);
    }

    // Count rows with different value patterns
    let zeroRows = 0, nonZeroRows = 0;
    const colTotals = {};
    for (const row of rows) {
      if (!row) continue;
      let rowHasValue = false;
      for (let ci = 0; ci < row.length; ci++) {
        const v = parseFloat(String(row[ci] || '')) || 0;
        if (v > 100) { // meaningful numbers only (avoid row indices)
          rowHasValue = true;
          colTotals[ci] = (colTotals[ci] || 0) + v;
        }
      }
      if (rowHasValue) nonZeroRows++; else zeroRows++;
    }

    if (Object.keys(colTotals).length > 0) {
      console.log(`  Column totals (cols with values > 100):`);
      for (const [ci, total] of Object.entries(colTotals).sort((a,b)=>Number(a[0])-Number(b[0]))) {
        console.log(`    Col ${ci}: total=₹${total.toLocaleString('en-IN')}`);
      }
    } else {
      console.log(`  NO significant numeric data found`);
    }
  }
}
console.log('\n\nDEEP INSPECTION DONE.\n');
