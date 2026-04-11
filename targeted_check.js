/**
 * Targeted January check — finds actual daily payment data vs loan balance data
 */
const XLSX = require('./node_modules/xlsx');
const path = require('path');

const JAN_DIR = path.join(__dirname, 'January Data chennai FInance');
const FEB_DIR = path.join(__dirname, 'Feb Data Chennai Finance');
const MAR_DIR = path.join(__dirname, 'March Data Chennai Finance');

const FILES = {
  January: { dir: JAN_DIR, files: ['CF JANUARY 2026 (1).xlsx','CF JANUARY 2026  (2).xlsx','CF JANUARY 2026 (3).xlsx'], month: 0, year: 2026 },
  February:{ dir: FEB_DIR, files: ['CF FEBRUARY 2026 (1).xlsx','CF FEBRUARY 2026  (2).xlsx','CF FEBRUARY 2026 (3).xlsx'], month: 1, year: 2026 },
  March:   { dir: MAR_DIR, files: ['CF MARCH 2026 (1).xlsx','CF MARCH 2026  (2).xlsx','CF MARCH 2026 (3).xlsx'], month: 2, year: 2026 }
};

const JUNK = ['GRAND TOTAL','GRAND','TOTAL'];
function isJunk(n) { if(!n) return false; const u=String(n).trim().toUpperCase(); return JUNK.some(p=>u===p||u.startsWith(p+' ')||u.startsWith(p+'-')); }

function parseSheet(sheet) { return XLSX.utils.sheet_to_json(sheet,{header:1,defval:''}); }
function findHeaderRow(rows) {
  for(let i=0;i<Math.min(10,rows.length);i++){
    const row=rows[i];
    for(let j=0;j<Math.min(8,row.length);j++){
      const t=String(row[j]).toLowerCase().trim();
      if(t.includes('name')||t.includes('s.no')||t==='sno') return i;
    }
  }
  return 3;
}

for (const [mName, cfg] of Object.entries(FILES)) {
  console.log(`\n${'═'.repeat(60)}`);
  console.log(` ${mName.toUpperCase()} 2026`);
  console.log('═'.repeat(60));

  let totalLoanAmount     = 0;
  let totalStatementColls = 0;
  let totalDaySheetColls  = 0;
  let loanCount = 0;
  const daySheetNotes = {};

  for (const file of cfg.files) {
    let wb;
    try { wb = XLSX.readFile(path.join(cfg.dir, file)); }
    catch(e) { console.log(`  MISSING: ${file}`); continue; }

    const sheets = wb.SheetNames;
    const numberSheets = sheets.filter(s => /^\d+$/.test(s.trim()));

    // ── LOAN DETAILS sheet ─────────────────────────────────────────────────
    const lsName = sheets.find(s => s.toUpperCase().includes('LOAN')) || sheets[0];
    const lsRows = parseSheet(wb.Sheets[lsName]);
    const lsHdr  = lsRows[findHeaderRow(lsRows)] || [];
    let amtColL = -1;
    for(let i=0;i<lsHdr.length;i++){const t=String(lsHdr[i]).toLowerCase().trim();if(t.includes('amount')&&!t.includes('closing')) { amtColL=i; break; }}
    let nmColL  = -1;
    for(let i=0;i<lsHdr.length;i++){const t=String(lsHdr[i]).toLowerCase().trim();if(t.includes('name')) { nmColL=i; break; }}

    for (const row of lsRows.slice(findHeaderRow(lsRows)+1)) {
      if (!row || row.length < 2) continue;
      const nm = String(row[nmColL>=0?nmColL:1]||'').trim();
      if (isJunk(nm)||!nm) continue;
      const amt = parseFloat(String(row[amtColL>=0?amtColL:3]||'')) || 0;
      if (amt > 0) { totalLoanAmount += amt; loanCount++; }
    }

    // ── STATEMENT sheet (columns are days 1–31) ────────────────────────────
    const stName = sheets.find(s => s.toUpperCase().includes('STATEMENT'));
    if (stName) {
      const stRows = parseSheet(wb.Sheets[stName]);
      const hdrIdx = findHeaderRow(stRows);
      const stHdr  = stRows[hdrIdx] || [];
      // find where numeric day columns start (look for header cell == 1)
      let dayStart = -1;
      for(let c=0;c<stHdr.length;c++){if(stHdr[c]===1||stHdr[c]==='1'||stHdr[c]==='01'){dayStart=c;break;}}
      if (dayStart < 0) dayStart = 6; // fallback

      for (const row of stRows.slice(hdrIdx+1)) {
        if (!row || row.length < 2) continue;
        // find name col in this sheet
        const nmIdx = stHdr.findIndex(h=>String(h).toLowerCase().includes('name'));
        const nm = String(row[nmIdx>=0?nmIdx:1]||'').trim();
        if (isJunk(nm)||!nm) continue;
        for(let d=0;d<31;d++){
          const v = parseFloat(String(row[dayStart+d]||'')) || 0;
          if(v>0) totalStatementColls += v;
        }
      }
    }

    // ── Individual DAY sheets (check if they differ day-to-day) ───────────
    if (numberSheets.length > 0) {
      // Check day 1 vs day 15 to see if amounts vary (actual daily payments)
      // or are the same (loan balance — not real payments)
      const checkDays = ['1','5','15','25'].filter(d=>numberSheets.includes(d));
      const dayTotals = [];
      for (const d of checkDays) {
        const rows = parseSheet(wb.Sheets[d]);
        const hdrIdx = findHeaderRow(rows);
        const hdr = rows[hdrIdx]||[];
        let amtCol=-1;
        for(let i=0;i<hdr.length;i++){const t=String(hdr[i]).toLowerCase().trim();if(t.includes('amount')&&!t.includes('closing')){amtCol=i;break;}}
        if(amtCol<0) continue;
        let total=0;
        for(const row of rows.slice(hdrIdx+1)){
          if(!row||row.length<2) continue;
          const nmI=hdr.findIndex(h=>String(h).toLowerCase().includes('name'));
          const nm=String(row[nmI>=0?nmI:1]||'').trim();
          if(isJunk(nm)||!nm) continue;
          total += parseFloat(String(row[amtCol]||''))||0;
        }
        dayTotals.push({day:d,total});
      }
      // If all day totals are identical → it's loan amount, NOT daily payment
      const sameEveryDay = dayTotals.length>1 && dayTotals.every(dt=>dt.total===dayTotals[0].total);
      const note = sameEveryDay ? `[DAY SHEETS = LOAN BALANCE ONLY, not daily payments]` : `[DAY SHEETS have varying daily amounts]`;
      console.log(`  ${file.padEnd(35)} daySheets=${numberSheets.length}, ${note}`);
      for (const dt of dayTotals) console.log(`    Day ${dt.day} total: ₹${dt.total.toLocaleString('en-IN')}`);
      if (!sameEveryDay) {
        // Sum all day sheets as actual collection data
        for (const d of numberSheets) {
          const rows = parseSheet(wb.Sheets[d]);
          const hdrIdx=findHeaderRow(rows); const hdr=rows[hdrIdx]||[];
          let amtCol=-1;
          for(let i=0;i<hdr.length;i++){const t=String(hdr[i]).toLowerCase().trim();if(t.includes('amount')&&!t.includes('closing')){amtCol=i;break;}}
          if(amtCol<0) continue;
          for(const row of rows.slice(hdrIdx+1)){
            if(!row||row.length<2) continue;
            const nmI=hdr.findIndex(h=>String(h).toLowerCase().includes('name'));
            const nm=String(row[nmI>=0?nmI:1]||'').trim();
            if(isJunk(nm)||!nm) continue;
            totalDaySheetColls += parseFloat(String(row[amtCol]||''))||0;
          }
        }
      }
    }
  }

  console.log(`\n  ── SUMMARY for ${mName} 2026 ──`);
  console.log(`  Loan count (from LOAN DETAILS with non-zero amount): ${loanCount}`);
  console.log(`  Total loan principal (LOAN DETAILS):   ₹${totalLoanAmount.toLocaleString('en-IN')}`);
  console.log(`  Total STATEMENT collections (day cols): ₹${totalStatementColls.toLocaleString('en-IN')}`);
  if (totalDaySheetColls > 0)
    console.log(`  Total from DAY SHEET payments:          ₹${totalDaySheetColls.toLocaleString('en-IN')}`);
  console.log(`  Has real collection data? ${totalStatementColls>0||totalDaySheetColls>0 ? 'YES ✅' : 'NO — loan portfolio only ⚠️'}`);
}
console.log('\nDone.\n');
