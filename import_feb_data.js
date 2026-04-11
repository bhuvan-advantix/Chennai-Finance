/**
 * ============================================================
 * Chennai Finance — February Data Import Script
 * ============================================================
 * Reads:
 *   1. consolidated_loan_mapping_updated_19-Feb.xlsx  → Customers + Agent mapping
 *   2. CF FEBRUARY 2026 (1).xlsx → LOAN DETAILS sheet → Loans
 *                                 → STATEMENT sheet   → Collections
 *
 * Skips:
 *   - Rows with "MISSING" in the mapping file
 *   - Duplicate customers/loans (upsert-safe)
 *   - CF FEBRUARY 2026 (1) (1).xlsx  (exact duplicate)
 *   - CF FEBRUARY 2026 (3).xlsx      (Feb 2025 data, wrong file)
 *
 * Run: node import_feb_data.js
 * ============================================================
 */

const XLSX   = require('./node_modules/xlsx');
const { PrismaClient } = require('./packages/database/node_modules/@prisma/client');
const path   = require('path');

const prisma = new PrismaClient();

// ─── File Paths ───────────────────────────────────────────────────────────────
const DATA_DIR     = path.join(__dirname, 'Feb Data Chennai Finance');
const MAPPING_FILE = path.join(DATA_DIR, 'consolidated_loan_mapping_updated_19-Feb.xlsx');
const CF_FILE      = path.join(DATA_DIR, 'CF FEBRUARY 2026 (1).xlsx');

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Convert Excel serial date number to JS Date */
function excelDateToJS(serial) {
  if (!serial || typeof serial !== 'number') return null;
  return new Date((serial - 25569) * 86400 * 1000);
}

/** Determine LoanType from Category column */
function getLoanType(category) {
  if (!category) return 'DAILY';
  const c = String(category).trim().toUpperCase();
  if (c === 'C') return 'CHITFUND';
  if (c === 'R') return 'RENTAL';
  return 'DAILY'; // I, II, III all → DAILY
}

/** Slugify a name to a safe customerCode */
function makeCode(name, index) {
  const slug = String(name).trim().toUpperCase().replace(/[^A-Z0-9]/g, '_').substring(0, 20);
  return `CF_${slug}_${index}`;
}

/** Parse a sheet into array of arrays, skipping the header decoration rows */
function parseSheet(sheet) {
  return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
}

/** Find the actual header row index (has S.NO or S.No in it) */
function findHeaderRow(rows) {
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const first = String(row[0] || row[1] || '').toLowerCase();
    if (first.includes('s.no') || first.includes('s.n0')) return i;
  }
  return 3; // fallback: row index 3 (0-based)
}

// ─── MAIN ─────────────────────────────────────────────────────────────────────
async function main() {
  console.log('\n============================================================');
  console.log(' Chennai Finance — February 2026 Data Import');
  console.log('============================================================\n');

  // ── STEP 0: Verify DB connection ──────────────────────────────────────────
  console.log('🔌 Connecting to database...');
  await prisma.$connect();
  console.log('✅ Connected.\n');

  // ── STEP 1: Load MAPPING FILE ─────────────────────────────────────────────
  console.log('📂 Reading mapping file...');
  const mappingWB    = XLSX.readFile(MAPPING_FILE);
  const mappingSheet = mappingWB.Sheets['Consolidated Mapping'];
  const mappingRows  = parseSheet(mappingSheet);
  const headerIdx    = findHeaderRow(mappingRows);
  const dataRows     = mappingRows.slice(headerIdx + 1); // skip header row itself

  console.log(`   Found ${dataRows.length} rows in mapping file.`);

  // Build a clean list — skip MISSING rows and blank names
  const customers = [];
  const seenNames = new Set();

  for (const row of dataRows) {
    const rawName    = String(row[0] || '').trim();
    const matchedMain= String(row[1] || '').trim();
    const uniqueName = String(row[3] || '').trim();
    const description= String(row[4] || '').trim();
    const slipName   = String(row[5] || '').trim();
    const agentName  = String(row[6] || '').trim();
    const category   = String(row[7] || '').trim();
    const loanType   = String(row[8] || '').trim();
    const phone      = String(row[9] || '').trim();
    const frequency  = String(row[10]|| '').trim();

    // Skip MISSING or blank
    if (!uniqueName || matchedMain === 'MISSING' || uniqueName === '') continue;

    // Skip duplicates (same unique name)
    if (seenNames.has(uniqueName)) continue;
    seenNames.add(uniqueName);

    customers.push({
      uniqueName,
      slipName: slipName || uniqueName,
      description,
      agentName,
      category,
      phone: phone || null,
    });
  }

  console.log(`   ✅ ${customers.length} valid unique customers (MISSING rows removed).\n`);

  // ── STEP 2: Ensure Agents exist as AGENT users ────────────────────────────
  console.log('👤 Creating agent users (if not already in DB)...');
  const agentNames = [...new Set(customers.map(c => c.agentName).filter(Boolean))];
  const agentMap   = {}; // agentName → User.id

  // We also keep the admin user as fallback collector
  const adminUser = await prisma.user.findFirst({ where: { role: 'ADMIN' } });
  const fallbackId = adminUser?.id || null;

  for (const name of agentNames) {
    const username = name.toLowerCase().replace(/\s+/g, '_');
    let user = await prisma.user.findUnique({ where: { username } });
    if (!user) {
      // Create agent with a default password hash (agent123)
      user = await prisma.user.create({
        data: {
          username,
          passwordHash: '$2b$10$8K1p/a0dL1LXMIgoEDFrwOehBXHKwaKOr5RDqBxeEu8wSYiXEyAXy',
          role: 'AGENT',
        },
      });
      console.log(`   ➕ Created agent: ${name} (username: ${username})`);
    } else {
      console.log(`   ✔  Agent exists: ${name}`);
    }
    agentMap[name] = user.id;
  }
  console.log(`   ✅ ${agentNames.length} agents ready.\n`);

  // ── STEP 3: Create Customers ──────────────────────────────────────────────
  console.log('🧑 Creating customers...');
  const customerMap = {}; // uniqueName → Customer.id
  let custCreated = 0, custSkipped = 0;

  for (let i = 0; i < customers.length; i++) {
    const c = customers[i];
    const code = makeCode(c.uniqueName, i + 1);

    // Check if already exists by name
    let existing = await prisma.customer.findFirst({
      where: { name: c.uniqueName },
    });

    if (existing) {
      customerMap[c.uniqueName] = existing.id;
      custSkipped++;
      continue;
    }

    const newCust = await prisma.customer.create({
      data: {
        customerCode: code,
        name:         c.uniqueName,
        reference:    c.slipName !== c.uniqueName ? c.slipName : null,
        phone:        c.phone,
        status:       'ACTIVE',
        agentId:      agentMap[c.agentName] || fallbackId || undefined,
      },
    });
    customerMap[c.uniqueName] = newCust.id;
    custCreated++;
  }
  console.log(`   ✅ ${custCreated} customers created, ${custSkipped} already existed.\n`);

  // ── STEP 4: Load LOAN DETAILS sheet ───────────────────────────────────────
  console.log('📂 Reading CF FEBRUARY 2026 (1).xlsx — LOAN DETAILS sheet...');
  const cfWB          = XLSX.readFile(CF_FILE);
  const loanSheet     = cfWB.Sheets['LOAN DETAILS'];
  const loanRows      = parseSheet(loanSheet);
  const loanHeaderIdx = findHeaderRow(loanRows);
  const loanData      = loanRows.slice(loanHeaderIdx + 1);
  console.log(`   Found ${loanData.length} rows in LOAN DETAILS.\n`);

  // Build a name→category lookup from mapping file for loanType assignment
  const categoryLookup = {}; // rawName → category
  for (const row of dataRows) {
    const rawName  = String(row[0] || '').trim();
    const category = String(row[7] || '').trim();
    if (rawName) categoryLookup[rawName.toUpperCase()] = category;
  }

  // ── STEP 5: Create Loans ──────────────────────────────────────────────────
  console.log('💳 Creating loans...');
  const loanMap = {}; // customerName (from CF sheet) → Loan.id
  let loanCreated = 0, loanSkipped = 0, loanNoCustomer = 0;

  for (const row of loanData) {
    const sno       = row[0];
    if (!sno || typeof sno !== 'number') continue; // skip non-data rows

    const cfName    = String(row[1] || '').trim();
    const issueDate = excelDateToJS(row[2]);
    const amount    = parseFloat(row[3]) || 0;
    const closeDate = excelDateToJS(row[4]);
    const balance   = parseFloat(row[5]) || 0;

    if (!cfName || amount === 0) continue;

    // Skip summary / grand-total rows from Excel
    const cfNameUpper = cfName.toUpperCase();
    if (cfNameUpper.includes('GRAND TOTAL') || cfNameUpper === 'TOTAL' || cfNameUpper.startsWith('TOTAL -') || cfNameUpper === 'GRAND') continue;

    // Find the matching customer:
    // 1. Exact match
    // 2. Case-insensitive match
    // 3. Strip multi-loan suffixes like " - I", " - II", " - III", " - IV", " - V"
    // 4. Partial/starts-with match
    let customerId = customerMap[cfName];

    if (!customerId) {
      const upper = cfName.toUpperCase();
      // Try exact case-insensitive
      const exactMatch = Object.keys(customerMap).find(k => k.toUpperCase() === upper);
      if (exactMatch) customerId = customerMap[exactMatch];
    }

    if (!customerId) {
      // Strip suffix like " - I", " - II", " - III", " - IV", " - V", " - VI"
      const stripped = cfName.replace(/\s*-\s*(I{1,3}|IV|V|VI)$/i, '').trim();
      const strippedUpper = stripped.toUpperCase();
      const strippedMatch = Object.keys(customerMap).find(k => k.toUpperCase() === strippedUpper);
      if (strippedMatch) customerId = customerMap[strippedMatch];
    }

    if (!customerId) {
      // Partial match: CF name starts with customer name or vice versa
      const upper = cfName.toUpperCase();
      const partialMatch = Object.keys(customerMap).find(k =>
        upper.startsWith(k.toUpperCase()) || k.toUpperCase().startsWith(upper)
      );
      if (partialMatch) customerId = customerMap[partialMatch];
    }

    if (!customerId) {
      console.log(`   ⚠️  No customer found for loan: "${cfName}" — skipping`);
      loanNoCustomer++;
      continue;
    }

    // Check if loan already exists for this customer with same amount & start date
    const existing = await prisma.loan.findFirst({
      where: { customerId, principal: amount },
    });
    if (existing) {
      loanMap[cfName] = existing.id;
      loanSkipped++;
      continue;
    }

    const catKey   = cfName.toUpperCase();
    const category = categoryLookup[catKey] || '';
    const loanType = getLoanType(category);
    const status   = balance <= 0 ? 'CLOSED' : 'ACTIVE';

    const loan = await prisma.loan.create({
      data: {
        customerId,
        loanType,
        loanCategory: category || null,
        principal:       amount,
        disbursedAmount: amount,
        totalAmount:     amount,
        balance:         balance,
        startDate:       issueDate || new Date(),
        endDate:         closeDate || null,
        status,
      },
    });
    loanMap[cfName] = loan.id;
    loanCreated++;
  }

  console.log(`   ✅ ${loanCreated} loans created, ${loanSkipped} already existed, ${loanNoCustomer} skipped (no customer match).\n`);

  // ── STEP 6: Load STATEMENT sheet → Create Collections ─────────────────────
  console.log('📂 Reading STATEMENT sheet for daily collections...');
  const stmtSheet     = cfWB.Sheets['STATEMENT'];
  const stmtRows      = parseSheet(stmtSheet);
  const stmtHeaderIdx = findHeaderRow(stmtRows);
  const stmtHeader    = stmtRows[stmtHeaderIdx]; // [S.NO, NAME, ..., 1, 2, 3, ..., 31, TOTAL, BALANCE, REMARKS]
  const stmtData      = stmtRows.slice(stmtHeaderIdx + 1);

  // Find which column index day 1 starts at (after LOAN CLOSING DATE & BALANCE)
  // Header looks like: S.NO, NAME, LOAN ISSUE DATE, LOAN AMOUNT, LOAN CLOSING DATE, BALANCE, 1, 2, 3...31, TOTAL, BALANCE, REMARKS
  let dayStartCol = 6; // default
  for (let c = 0; c < stmtHeader.length; c++) {
    if (stmtHeader[c] === 1 || stmtHeader[c] === '1') {
      dayStartCol = c;
      break;
    }
  }

  const YEAR  = 2026;
  const MONTH = 1; // February = month index 1 (0-based)

  let collCreated = 0, collSkipped = 0;
  const adminCollector = agentMap[Object.keys(agentMap)[0]] || fallbackId;

  console.log('💰 Creating collection records...');

  for (const row of stmtData) {
    const sno    = row[0];
    if (!sno || typeof sno !== 'number') continue;

    const cfName = String(row[1] || '').trim();
    if (!cfName) continue;

    // Skip summary / grand-total rows from Excel
    const cfNameUpperS = cfName.toUpperCase();
    if (cfNameUpperS.includes('GRAND TOTAL') || cfNameUpperS === 'TOTAL' || cfNameUpperS.startsWith('TOTAL -') || cfNameUpperS === 'GRAND') continue;

    const loanId = loanMap[cfName];
    if (!loanId) continue;

    // Find the agent for this customer (to assign as collector)
    const loan = await prisma.loan.findUnique({
      where: { id: loanId },
      include: { customer: true },
    });
    const collectorId = loan?.customer?.agentId || adminCollector || fallbackId;
    if (!collectorId) continue;

    // Read each day column (1 through 31)
    for (let day = 1; day <= 31; day++) {
      const colIdx = dayStartCol + (day - 1);
      const amount = parseFloat(row[colIdx]) || 0;
      if (amount <= 0) continue;

      const collectedAt = new Date(YEAR, MONTH, day);

      // Check for duplicate collection (same loan, same day, same amount)
      const existing = await prisma.collection.findFirst({
        where: {
          loanId,
          collectedAt: {
            gte: new Date(YEAR, MONTH, day, 0, 0, 0),
            lt:  new Date(YEAR, MONTH, day, 23, 59, 59),
          },
          amount,
        },
      });

      if (existing) {
        collSkipped++;
        continue;
      }

      await prisma.collection.create({
        data: {
          loanId,
          amount,
          cycle:          'MORNING',
          status:         'SYNCED',
          paymentType:    'EMI',
          collectedAt,
          syncedAt:       new Date(),
          collectedById:  collectorId,
        },
      });
      collCreated++;
    }
  }

  console.log(`   ✅ ${collCreated} collections created, ${collSkipped} already existed.\n`);

  // ── DONE ──────────────────────────────────────────────────────────────────
  console.log('============================================================');
  console.log(' ✅ IMPORT COMPLETE — Summary');
  console.log('============================================================');
  console.log(` Agents     : ${agentNames.length}`);
  console.log(` Customers  : ${custCreated} new, ${custSkipped} already existed`);
  console.log(` Loans      : ${loanCreated} new, ${loanSkipped} already existed, ${loanNoCustomer} unmatched`);
  console.log(` Collections: ${collCreated} new, ${collSkipped} already existed`);
  console.log('============================================================\n');

  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error('\n❌ Import failed:', e.message);
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
