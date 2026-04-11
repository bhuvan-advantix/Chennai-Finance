/**
 * Inspect individual day sheets in January CF files
 */
const XLSX = require('./node_modules/xlsx');
const path = require('path');

const JAN_DIR = path.join(__dirname, 'January Data chennai FInance');
const CF_FILES = [
  'CF JANUARY 2026 (1).xlsx',
  'CF JANUARY 2026  (2).xlsx',
  'CF JANUARY 2026 (3).xlsx'
];

function parseSheet(sheet) {
  return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
}

for (const file of CF_FILES) {
  console.log(`\n======== ${file} ========`);
  let wb;
  try { wb = XLSX.readFile(path.join(JAN_DIR, file)); } catch(e) { console.log('ERROR:', e.message); continue; }

  // Check day sheets 1-31
  let totalNonZero = 0;
  for (let day = 1; day <= 31; day++) {
    const sheetName = String(day);
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;

    const rows = parseSheet(sheet);
    let dayNonZero = 0;
    let nameColGuess = -1;
    let amtColGuess  = -1;

    // Find header row and col indices
    for (let i = 0; i < Math.min(8, rows.length); i++) {
      const row = rows[i];
      for (let j = 0; j < Math.min(10, row.length); j++) {
        const t = String(row[j]).toLowerCase().trim();
        if (t === 'name' || t.includes('name')) nameColGuess = j;
        if (t === 'amount' || t.includes('amount')) amtColGuess = j;
      }
      if (nameColGuess !== -1 && amtColGuess !== -1) break;
    }

    // Count non-zero amounts
    for (const row of rows) {
      const a = parseFloat(String(row[amtColGuess] || '')) || 0;
      if (a > 0) dayNonZero++;
    }

    if (dayNonZero > 0) {
      totalNonZero += dayNonZero;
      console.log(`  Day ${day} sheet: nameCol=${nameColGuess}, amtCol=${amtColGuess}, nonZeroRows=${dayNonZero}`);
      // Sample row
      const sampleRow = rows.find(r => (parseFloat(String(r[amtColGuess])) || 0) > 0);
      if (sampleRow) console.log(`    Sample: name="${sampleRow[nameColGuess]}", amount="${sampleRow[amtColGuess]}"`);
    }
  }
  console.log(`  => TOTAL non-zero day-sheet cells: ${totalNonZero}`);
}
