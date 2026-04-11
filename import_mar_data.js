/**
 * ============================================================
 * Chennai Finance — March Data Import Script (DYNAMIC COLUMNS)
 * ============================================================
 */
require('dotenv').config();
const XLSX   = require('./node_modules/xlsx');
const { PrismaClient } = require('./packages/database/node_modules/@prisma/client');
const path   = require('path');
const fs     = require('fs');

let stdoutContent = "";
const oldLog = console.log;
console.log = function(...args) {
    stdoutContent += args.join(' ') + '\n';
    oldLog.apply(console, args);
}

const prisma = new PrismaClient();
const FEB_DATA_DIR = path.join(__dirname, 'Feb Data Chennai Finance');
const MAR_DATA_DIR = path.join(__dirname, 'March Data Chennai Finance');
const MAPPING_FILE = path.join(FEB_DATA_DIR, 'consolidated_loan_mapping_updated_19-Feb.xlsx');
const CF_FILES = ['CF MARCH 2026 (1).xlsx', 'CF MARCH 2026  (2).xlsx', 'CF MARCH 2026 (3).xlsx'];

const IMPORT_YEAR = 2026;
const IMPORT_MONTH = 2; // March is month 2

function excelDateToJS(serial) {
  if (!serial || typeof serial !== 'number') return null;
  return new Date((serial - 25569) * 86400 * 1000);
}

function getLoanType(category) {
  if (!category) return 'DAILY';
  const c = String(category).trim().toUpperCase();
  if (c === 'C') return 'CHITFUND';
  return c === 'R' ? 'RENTAL' : 'DAILY';
}

function makeCode(name, index) {
  const slug = String(name).trim().toUpperCase().replace(/[^A-Z0-9]/g, '_').substring(0, 20);
  return `CF_MAR_${slug}_${index}`;
}

function parseSheet(sheet) {
  return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
}

function findHeaderRow(rows) {
  for (let i = 0; i < Math.min(10, rows.length); i++) {
    const row = rows[i];
    for(let j=0; j<Math.min(5, row.length); j++){
      const text = String(row[j]).toLowerCase();
      if (text.includes('name') || text.includes('s.no') || text.includes('s.n0')) return i;
    }
  }
  return 3; 
}

function findCol(headerArray, keyword) {
    for (let i=0; i<headerArray.length; i++) {
        const text = String(headerArray[i]).toLowerCase().trim();
        if (text === keyword || (text.includes(keyword) && keyword.length > 3)) return i;
    }
    return -1;
}

async function main() {
  await prisma.$connect();
  const mappingWB = XLSX.readFile(MAPPING_FILE);
  const mappingRows = parseSheet(mappingWB.Sheets['Consolidated Mapping'] || mappingWB.Sheets[mappingWB.SheetNames[0]]);
  
  const rawToUnique = {};
  const uniqueToData = {};
  for (let i = 4; i < mappingRows.length; i++) {
    const row = mappingRows[i];
    const rawName = String(row[0] || '').trim().toUpperCase();
    const matchedMain = String(row[1] || '').trim();
    const uniqueName = String(row[3] || '').trim().toUpperCase();
    if (!uniqueName || matchedMain === 'MISSING') continue;
    if (rawName) rawToUnique[rawName] = uniqueName;
    if (!uniqueToData[uniqueName]) uniqueToData[uniqueName] = { uniqueName, category: String(row[7] || '').trim(), phone: String(row[9] || '').trim(), agentName: String(row[6] || '').trim() };
  }

  const agentNames = [...new Set(Object.values(uniqueToData).map(c => c.agentName).filter(Boolean))];
  const agentMap = {}; 
  const adminUser = await prisma.user.findFirst({ where: { role: 'ADMIN' } });
  
  for (const name of agentNames) {
    const username = name.toLowerCase().replace(/\s+/g, '_');
    let user = await prisma.user.findUnique({ where: { username } });
    if (!user) user = await prisma.user.create({ data: { username, passwordHash: '$2b$10$8K1p', role: 'AGENT' }});
    agentMap[name] = user.id;
  }

  let allDbCustomers = await prisma.customer.findMany();
  const uniqueToCustomerId = {}; 
  
  let index = 1;
  for (const uniqueName of Object.keys(uniqueToData)) {
    let existing = allDbCustomers.find(db => db.name.toUpperCase() === uniqueName);
    if (existing) {
      uniqueToCustomerId[uniqueName] = existing.id;
    } else {
      const newCust = await prisma.customer.create({
        data: {
          customerCode: makeCode(uniqueName, index++), name: uniqueName, phone: uniqueToData[uniqueName].phone, status: 'ACTIVE', agentId: agentMap[uniqueToData[uniqueName].agentName] || adminUser?.id || 1
        }
      });
      uniqueToCustomerId[uniqueName] = newCust.id;
      allDbCustomers.push(newCust); 
    }
  }

  let totalCollImported = 0;

  for (const file of CF_FILES) {
      console.log(`\n▶▶▶ TRULY PROCESSING FILE: ${file} ◀◀◀`);
      let cfWB;
      try { 
          cfWB = XLSX.readFile(path.join(MAR_DATA_DIR, file)); 
      } catch(err) { 
          console.log(`   --> [ERROR] File not found or unreadable: ${file}`);
          continue; 
      }
      
      let loanSheetName = cfWB.SheetNames.find(s => s.toUpperCase().includes('LOAN DETAILS')) || cfWB.SheetNames[0];
      const loanRows = parseSheet(cfWB.Sheets[loanSheetName]);
      const loanHeaderIdx = findHeaderRow(loanRows);
      const loanHeader = loanRows[loanHeaderIdx];
      const nameCol = findCol(loanHeader, 'name');
      const amtCol = findCol(loanHeader, 'amount');
      const balCol = findCol(loanHeader, 'balance');
      
      const loanMap = {};
      let loanCreated = 0, loanSkipped = 0, loanNoCustomer = 0;
      
      for (const row of loanRows.slice(loanHeaderIdx + 1)) {
        if (!row || row.length < 2) continue;
        const cfName = String(row[nameCol === -1 ? 1 : nameCol] || '').trim();
        if (!cfName || typeof cfName !== 'string' || cfName === '') continue;
        // Skip summary / grand-total rows from Excel
        const cfNameUpper = cfName.toUpperCase();
        if (cfNameUpper.includes('GRAND TOTAL') || cfNameUpper === 'TOTAL' || cfNameUpper.startsWith('TOTAL -') || cfNameUpper === 'GRAND') continue;
        
        const amount = parseFloat(row[amtCol === -1 ? 3 : amtCol]) || 0;
        const balance = parseFloat(row[balCol === -1 ? 5 : balCol]) || 0;
        
        const upperCfName = cfName.toUpperCase();
        let uniqueName = rawToUnique[upperCfName];
        let customerId = uniqueName ? uniqueToCustomerId[uniqueName] : undefined;
        
        if (!customerId) {
           const match = allDbCustomers.find(k => {
               const dbn = k.name.toUpperCase();
               if(upperCfName === dbn) return true;
               if(upperCfName.replace(/\s*-\s*(I{1,3}|IV|V|VI)$/i, '').trim() === dbn) return true;
               return upperCfName.startsWith(dbn) || dbn.startsWith(upperCfName);
           });
           if (match) customerId = match.id;
        }

        if (!customerId) {
            const newCust = await prisma.customer.create({
                data: {
                    customerCode: makeCode(upperCfName, 900 + loanNoCustomer),
                    name: upperCfName,
                    phone: '',
                    status: 'ACTIVE',
                    agentId: adminUser?.id || 1
                }
            });
            customerId = newCust.id;
            allDbCustomers.push(newCust);
            loanNoCustomer++;
        }

        if (amount === 0) {
            let existingForZero = await prisma.loan.findFirst({ where: { customerId } });
            if (!existingForZero) {
                existingForZero = await prisma.loan.create({
                    data: { customerId, loanType: 'DAILY', principal: balance || 1, disbursedAmount: balance || 1, totalAmount: balance || 1, balance, startDate: new Date(Date.UTC(IMPORT_YEAR, IMPORT_MONTH, 1)), status: balance <= 0 ? 'CLOSED' : 'ACTIVE' }
                });
            }
            loanMap[cfName] = existingForZero.id; 
            loanSkipped++;
            continue;
        }
        
        const existing = await prisma.loan.findFirst({ where: { customerId, principal: amount } });
        if (existing) { loanMap[cfName] = existing.id; loanSkipped++; continue; }
        
        const loan = await prisma.loan.create({
          data: { customerId, loanType: getLoanType(uniqueToData[uniqueName]?.category), principal: amount, disbursedAmount: amount, totalAmount: amount, balance, startDate: new Date(), status: balance <= 0 ? 'CLOSED' : 'ACTIVE' }
        });
        loanMap[cfName] = loan.id;
        loanCreated++;
      }
      console.log(`   Loans: ${loanCreated} new created, ${loanSkipped} mapped to existing, ${loanNoCustomer} unmapped newly created.`);
      
      let stmtSheetName = cfWB.SheetNames.find(s => s.toUpperCase().includes('STATEMENT'));
      if (!stmtSheetName) continue;
      const stmtRows = parseSheet(cfWB.Sheets[stmtSheetName]);
      const stmtHeaderIdx = findHeaderRow(stmtRows);
      const stmtHeader = stmtRows[stmtHeaderIdx] || [];
      const sNameCol = findCol(stmtHeader, 'name');
      
      let dayStartCol = -1;
      for (let c = 0; c < stmtHeader.length; c++) {
        const text = String(stmtHeader[c]).trim();
        if (text === '1' || text === '1.0' || text === '01') { dayStartCol = c; break; }
      }
      if (dayStartCol === -1) {
          dayStartCol = sNameCol !== -1 ? sNameCol + 5 : (file.includes('(2)') ? 7 : 6);
      }
      const actualNameCol = sNameCol !== -1 ? sNameCol : (file.includes('(2)') ? 2 : 1);
      
      let collCreated = 0;
      for (const row of stmtRows.slice(stmtHeaderIdx + 1)) {
        if (!row || row.length < 2) continue;
        const cfName = String(row[actualNameCol] || '').trim();
        if (!cfName) continue;
        // Skip summary / grand-total rows from Excel
        const cfNameUpperS = cfName.toUpperCase();
        if (cfNameUpperS.includes('GRAND TOTAL') || cfNameUpperS === 'TOTAL' || cfNameUpperS.startsWith('TOTAL -') || cfNameUpperS === 'GRAND') continue;
        
        const loanId = loanMap[cfName];
        if (!loanId) continue;
        
        for (let day = 1; day <= 31; day++) {
             const colIdx = dayStartCol + (day - 1);
             const amount = parseFloat(row[colIdx]) || 0;
             if (amount <= 0) continue;
             
             const collectedAt = new Date(Date.UTC(IMPORT_YEAR, IMPORT_MONTH, day, 4, 0, 0)); 
             const existing = await prisma.collection.findFirst({
               where: { loanId, amount, collectedAt: { gte: new Date(Date.UTC(IMPORT_YEAR, IMPORT_MONTH, day, 0,0,0)), lt: new Date(Date.UTC(IMPORT_YEAR, IMPORT_MONTH, day, 23,59,59)) } }
             });
             
             if (!existing) {
                 await prisma.collection.create({
                     data: { loanId, amount, cycle: 'MORNING', status: 'SYNCED', paymentType: 'EMI', collectedAt, syncedAt: new Date(), collectedById: adminUser?.id || 1 }
                 });
                 collCreated++;
             }
        }
      }
      console.log(`   Collections: ${collCreated} nicely imported!`);
      totalCollImported += collCreated;
  }
  let finalLog = `\n🎉 DONE! Total March Collections Imported: ${totalCollImported}\n`;
  console.log(finalLog);
  fs.writeFileSync('node_import_mar_log.txt', stdoutContent);
  await prisma.$disconnect();
}
main().catch(async (e) => { console.error(e); await prisma.$disconnect(); });
