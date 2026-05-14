import { Router, Request, Response } from 'express';
import { PrismaClient, Prisma, LoanType } from '@chennai-finance/database';
import { authMiddleware, AuthRequest } from '../lib/auth';
import { z } from 'zod';
import { CreateLoanSchema } from '../validators';

const router = Router();
const prisma = new PrismaClient();

// Loan calculation helpers
function calculateDailyLoan(principal: number, interestRate: number, tenureDays: number) {
    const interestAmount = (principal * interestRate) / 100;
    const disbursedAmount = principal - interestAmount; // Interest deducted upfront
    const dailyCollection = principal / tenureDays;
    const totalAmount = principal;

    return {
        disbursedAmount,
        dailyCollection,
        totalAmount,
        emiAmount: null
    };
}

function calculateMonthlyLoan(principal: number, interestRate: number, tenureMonths: number) {
    // Simple interest, interest deducted upfront
    const totalInterest = (principal * interestRate / 100) * (tenureMonths / 12);
    const totalAmount = principal + totalInterest;
    const emiAmount = totalAmount / tenureMonths;

    return {
        disbursedAmount: principal,
        dailyCollection: null,
        totalAmount,
        emiAmount
    };
}

// Scheme 3: Interest-Only — full principal disbursed, customer pays interest monthly
// When customer makes a principal payment, EMI is recalculated on the remaining balance.
function calculateInterestOnlyLoan(principal: number, interestRate: number) {
    const monthlyRate = interestRate / 100 / 12;
    const emiAmount = principal * monthlyRate; // interest-only monthly payment
    return {
        disbursedAmount: principal,    // full principal given to customer
        totalAmount: principal,        // open-ended — track principal only
        emiAmount,
        dailyCollection: null
    };
}

function calculateEndDate(startDate: Date, tenureDays?: number, tenureMonths?: number): Date {
    const endDate = new Date(startDate);
    if (tenureDays) {
        endDate.setDate(endDate.getDate() + tenureDays);
    } else if (tenureMonths) {
        endDate.setMonth(endDate.getMonth() + tenureMonths);
    }
    return endDate;
}

function optionalNumber(value: unknown): number | undefined {
    if (value === undefined || value === null || value === '') return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
}

function nullableInt(value: unknown): number | null | undefined {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.round(parsed) : undefined;
}

function decimal(value: number) {
    return new Prisma.Decimal(Number.isFinite(value) ? value : 0);
}

function startOfDay(value: string | Date) {
    const date = new Date(value);
    date.setHours(0, 0, 0, 0);
    return date;
}

function expandRequestedStatuses(status: string) {
    const statuses = status.split(',').map(item => item.trim()).filter(Boolean);
    const expanded = new Set<string>();
    for (const item of statuses) {
        expanded.add(item);
        if (item === 'ACTIVE') expanded.add('OVERDUE');
    }
    return Array.from(expanded);
}

async function addEffectiveAgents(loans: any[], effectiveDate?: string) {
    if (!effectiveDate || loans.length === 0) return loans;

    const date = startOfDay(effectiveDate);
    const customerIds = Array.from(new Set(loans.map(l => l.customerId).filter(Boolean)));
    const histories = await (prisma as any).agentAssignmentHistory.findMany({
        where: { customerId: { in: customerIds }, assignmentType: 'PERMANENT' },
        include: {
            fromAgent: { select: { id: true, username: true } },
            toAgent: { select: { id: true, username: true } },
        },
        orderBy: { effectiveFrom: 'asc' },
    });
    const tempAssignments = await (prisma as any).temporaryAgentAssignment.findMany({
        where: {
            customerId: { in: customerIds },
            status: 'ACTIVE',
            startDate: { lte: date },
            endDate: { gte: date },
        },
        include: { temporaryAgent: { select: { id: true, username: true } } },
        orderBy: { createdAt: 'desc' },
    });

    const tempByCustomer = new Map<string, any>();
    for (const assignment of tempAssignments) {
        if (!tempByCustomer.has(assignment.customerId)) tempByCustomer.set(assignment.customerId, assignment);
    }
    const historyByCustomer = new Map<string, any[]>();
    for (const history of histories) {
        const list = historyByCustomer.get(history.customerId) || [];
        list.push(history);
        historyByCustomer.set(history.customerId, list);
    }

    return loans.map((loan: any) => {
        const temp = tempByCustomer.get(loan.customerId);
        const history = historyByCustomer.get(loan.customerId) || [];
        let permanentAgent = loan.customer?.agent || null;
        if (history.length > 0) {
            const first = history[0];
            if (date < new Date(first.effectiveFrom)) {
                permanentAgent = first.fromAgent || null;
            } else {
                const active = history.filter(h => new Date(h.effectiveFrom) <= date).slice(-1)[0];
                permanentAgent = active?.toAgent || null;
            }
        }
        const effectiveAgent = temp?.temporaryAgent || permanentAgent;
        return {
            ...loan,
            customer: {
                ...loan.customer,
                effectiveAgentId: effectiveAgent?.id || null,
                effectiveAgent,
                temporaryAssignment: temp ? {
                    id: temp.id,
                    startDate: temp.startDate,
                    endDate: temp.endDate,
                    reason: temp.reason,
                } : null,
            }
        };
    });
}

// GET /api/v1/loans - List loans
router.get('/', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const { customerId, status, page = '1', limit = '20', collectionMonth, month, effectiveDate, agentId } = req.query;
    const skip = (parseInt(page as string) - 1) * parseInt(limit as string);
    const limitNumber = parseInt(limit as string);
    const needsEffectiveAgent = Boolean(effectiveDate);

    const where: Prisma.LoanWhereInput = {};
    if (customerId) where.customerId = customerId as string;
    if (status) {
        const statuses = expandRequestedStatuses(status as string);
        if (statuses.length > 1) {
            where.status = { in: statuses as any };
        } else {
            where.status = status as any;
        }
    }

    // 'month' param  (YYYY-MM): show loans that were active DURING the selected month.
    // A loan is "in" a month if:
    //   - It started before the end of the month (startDate < end), AND
    //   - It is currently ACTIVE/OVERDUE, OR it was CLOSED during or after the month started.
    // INACTIVE loans are excluded from all month views.
    // Each loan's endDate controls visibility: a CLOSED loan with endDate=2025-10-31
    // appears in Oct (endDate >= Oct 1) but NOT in Nov (endDate < Nov 1).
    const activeMonth = (month || collectionMonth) as string | undefined;
    if (activeMonth) {
        const [year, mon] = activeMonth.split('-').map(Number);
        if (year && mon) {
            // Enforce IST (UTC+5:30) boundaries strictly regardless of server timezone
            const startStr = `${year}-${String(mon).padStart(2, '0')}-01T00:00:00+05:30`;
            const endStr = mon === 12
                ? `${year + 1}-01-01T00:00:00+05:30`
                : `${year}-${String(mon + 1).padStart(2, '0')}-01T00:00:00+05:30`;
                
            const start = new Date(startStr);
            const end   = new Date(endStr);

            where.startDate = { lt: end };
            where.OR = [
                // All currently-active/overdue loans
                { status: { in: ['ACTIVE', 'OVERDUE'] } },
                // CLOSED loans whose endDate is on or after the month start
                // (i.e. the loan was still active at the start of this month)
                { status: 'CLOSED', endDate: { gte: start } },
                // CLOSED loans with no endDate (rare edge case)
                { status: 'CLOSED', endDate: null },
                // CLOSED loans that received a payment IN this month — catches late payers
                // who paid past their endDate, and early payers who closed before endDate.
                // The actual collection date (not endDate) determines which month they close in.
                { status: 'CLOSED', collections: { some: { collectedAt: { gte: start, lt: end } } } },
            ];
        }
    }

    // Filter by agent if applicable
    if (req.user?.role === 'AGENT' && !needsEffectiveAgent) {
        where.customer = {
            agentId: req.user.id
        };
    }

    const [rawLoans, rawTotal] = await Promise.all([
        prisma.loan.findMany({
            where,
            skip: needsEffectiveAgent ? undefined : skip,
            take: needsEffectiveAgent ? undefined : limitNumber,
            include: {
                customer: {
                    include: {
                        agent: { select: { id: true, username: true } }
                    }
                }
            },
            orderBy: { createdAt: 'desc' },
        }),
        prisma.loan.count({ where }),
    ]);

    let loans = await addEffectiveAgents(rawLoans, effectiveDate as string | undefined);
    let total = rawTotal;
    if (needsEffectiveAgent) {
        const targetAgentId = req.user?.role === 'AGENT' ? req.user.id : agentId as string | undefined;
        if (targetAgentId) loans = loans.filter((loan: any) => loan.customer?.effectiveAgentId === targetAgentId);
        total = loans.length;
        loans = loans.slice(skip, skip + limitNumber);
    }

    // For month-filtered views, return BOTH:
    //   openingBalance = start-of-month balance (BALANCE column in Excel)
    //   balance        = end-of-month balance   (BALANCE AMOUNT RECEIVABLE in Excel)
    // The closing balance = opening balance - that month's collections.
    if (activeMonth) {
        const [yr, mn] = (activeMonth as string).split('-').map(Number);
        if (yr && mn) {
            // Enforce IST (UTC+5:30) boundaries strictly regardless of server timezone
            const monthStartStr = `${yr}-${String(mn).padStart(2, '0')}-01T00:00:00+05:30`;
            const monthEndStr = mn === 12
                ? `${yr + 1}-01-01T00:00:00+05:30`
                : `${yr}-${String(mn + 1).padStart(2, '0')}-01T00:00:00+05:30`;
                
            const monthStart = new Date(monthStartStr);
            const monthEnd   = new Date(monthEndStr);
            const loanIds = loans.map((l: any) => l.id);

            // Collect all amounts owed AFTER monthStart (= opening balance offset)
            const openingRows = await prisma.collection.groupBy({
                by: ['loanId'],
                where: { loanId: { in: loanIds }, collectedAt: { gte: monthStart } },
                _sum: { amount: true },
            });
            const openingMap = new Map(openingRows.map((c: any) => [c.loanId, Number(c._sum.amount || 0)]));

            // Collect all amounts owed AFTER monthEnd (= closing balance offset)
            const closingRows = await prisma.collection.groupBy({
                by: ['loanId'],
                where: { loanId: { in: loanIds }, collectedAt: { gte: monthEnd } },
                _sum: { amount: true },
            });
            const closingMap = new Map(closingRows.map((c: any) => [c.loanId, Number(c._sum.amount || 0)]));

            const collectionSums = await prisma.collection.groupBy({
                by: ['loanId'],
                where: { loanId: { in: loanIds } },
                _sum: { amount: true },
            });
            const totalCollectedMap = new Map(
                collectionSums.map((c: any) => [c.loanId, Number(c._sum.amount || 0)])
            );

            loans = loans.map((loan: any) => {
                const totalAmount = Number(loan.totalAmount || loan.principal || 0);
                const totalCollected = totalCollectedMap.get(loan.id) || 0;
                let cur = Number(loan.balance);

                if (loan.status === 'CLOSED' && totalCollected >= totalAmount && totalAmount > 0) {
                    cur = 0;
                }

                const opening = cur + (openingMap.get(loan.id) || 0);
                const closing = cur + (closingMap.get(loan.id) || 0);
                return { ...loan, openingBalance: opening, balance: closing };
            });
        }
    } else {
        // No month filter: compute true balance from actual collections
        // (principal - totalCollected). This correctly surfaces negative balances
        // for overpaid/closed loans instead of the DB-clamped 0.
        const loanIds = loans.map((l: any) => l.id);
        if (loanIds.length > 0) {
            const collectionSums = await prisma.collection.groupBy({
                by: ['loanId'],
                where: { loanId: { in: loanIds } },
                _sum: { amount: true },
            });
            const collectedMap = new Map(
                collectionSums.map((c: any) => [c.loanId, Number(c._sum.amount || 0)])
            );
            loans = loans.map((loan: any) => {
                const totalAmount = Number(loan.totalAmount || loan.principal || 0);
                const totalCollected = collectedMap.get(loan.id) || 0;
                
                // Use the REAL database balance to preserve manual overrides and interest calculations!
                let trueBalance = Number(loan.balance || 0);
                
                // CLOSED loans that have been fully collected must have balance = 0.
                // The DB balance field can become stale (e.g. ₹100 when ₹10,000 was fully repaid)
                // which cascades into wrong April closing calculations.
                if (loan.status === 'CLOSED' && totalCollected >= totalAmount && totalAmount > 0) {
                    trueBalance = 0;
                }
                
                // If the DB clamped to 0 but they actually overpaid, surface the negative amount
                if (trueBalance === 0 && totalCollected > totalAmount) {
                    trueBalance = totalAmount - totalCollected;
                }
                
                return { ...loan, balance: trueBalance, totalCollected };
            });
        }
    }

    res.json({ data: loans, pagination: { page: parseInt(page as string), limit: limitNumber, total } });
});

// POST /api/v1/loans - Create loan
router.post('/', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const {
        customerId,
        principal,
        interestRate,
        loanType,
        tenureDays,
        tenureMonths,
        startDate,
        emiDueDate,
        loanCategory: manualCategory,
        collectionStartDate,
        followUpDays,
        // Rental-specific
        rentalAmount,
        rentalDueDate,
        propertyReference,
        leaseStartDate,
        leaseEndDate,
        rentalAdvanceDeposit,
        // Chit Fund-specific
        chitValue,
        monthlyContribution,
        chitDueDate,
        chitGroupId,
        // Overrides
        overrideTotalAmount,
        overrideEmiAmount
    } = req.body;

    if (!customerId || !loanType) {
        res.status(400).json({ error: 'customerId and loanType are required' });
        return;
    }

    // Auto-calculate loan category
    let loanCategory: string;
    if (manualCategory) {
        loanCategory = String(manualCategory);
    } else if (loanType === 'RENTAL') {
        loanCategory = 'R';
    } else if (loanType === 'CHITFUND') {
        loanCategory = 'C';
    } else {
        // Auto from principal: I (<5L), II (>=5L)
        loanCategory = Number(principal) >= 500000 ? 'II' : 'I';
    }

    const startDateObj = startDate ? new Date(startDate) : new Date();

    // Fetch customer for account code generation
    const customer = await prisma.customer.findUnique({
        where: { id: customerId },
        select: { customerCode: true, name: true }
    });

    if (!customer) {
        res.status(400).json({ error: 'Customer not found' });
        return;
    }

    const loanCount = await prisma.loan.count({ where: { customerId } });
    const typeCodes: Record<string, string> = {
        DAILY: 'DL', MONTHLY: 'ML', RENTAL: 'RL', CHITFUND: 'CF'
    };
    const typeCode = typeCodes[loanType] || 'LN';
    const seq = String(loanCount + 1).padStart(2, '0');

    let accountCode: string;
    if (customer.customerCode) {
        // Normal path: CID exists
        accountCode = `${customer.customerCode}-${typeCode}${seq}`;
    } else {
        // Fallback: customer was imported without a CID — derive code from name
        const nameCode = (customer.name || 'CUST').replace(/[^A-Z0-9]/gi, '').substring(0, 6).toUpperCase();
        accountCode = `CF1-${nameCode}-${typeCode}${seq}`;
        // Also persist a customerCode so future loans work properly
        await prisma.customer.update({
            where: { id: customerId },
            data: { customerCode: `CF1-${nameCode}` }
        });
    }

    // Build create data based on loan type
    const data: any = {
        customerId,
        accountCode,
        loanType: loanType as LoanType,
        loanCategory,
        startDate: startDateObj,
        collectionStartDate: collectionStartDate ? Number(collectionStartDate) : null,
        followUpDays: followUpDays ? Number(followUpDays) : null,
    };

    if (loanType === 'RENTAL') {
        // Rental: no traditional loan math
        data.rentalAmount = rentalAmount ? new Prisma.Decimal(rentalAmount) : null;
        data.rentalDueDate = rentalDueDate ? Number(rentalDueDate) : null;
        data.propertyReference = propertyReference || null;
        data.leaseStartDate = leaseStartDate ? new Date(leaseStartDate) : null;
        data.leaseEndDate = leaseEndDate ? new Date(leaseEndDate) : null;
        data.rentalAdvanceDeposit = rentalAdvanceDeposit ? new Prisma.Decimal(rentalAdvanceDeposit) : null;
        // Set required Decimal fields to 0 for Rental
        data.principal = new Prisma.Decimal(0);
        data.interestRate = new Prisma.Decimal(0);
        data.totalAmount = new Prisma.Decimal(0);
        data.disbursedAmount = new Prisma.Decimal(0);
        data.balance = new Prisma.Decimal(0);
        data.emiAmount = rentalAmount ? new Prisma.Decimal(rentalAmount) : new Prisma.Decimal(0);
    } else if (loanType === 'CHITFUND') {
        // Chit Fund: no traditional loan math
        data.chitValue = chitValue ? new Prisma.Decimal(chitValue) : null;
        data.monthlyContribution = monthlyContribution ? new Prisma.Decimal(monthlyContribution) : null;
        data.chitDueDate = chitDueDate ? Number(chitDueDate) : null;
        data.chitGroupId = chitGroupId || null;
        data.auctionWon = false;
        // Set required Decimal fields
        data.principal = chitValue ? new Prisma.Decimal(chitValue) : new Prisma.Decimal(0);
        data.interestRate = new Prisma.Decimal(0);
        data.totalAmount = chitValue ? new Prisma.Decimal(chitValue) : new Prisma.Decimal(0);
        data.disbursedAmount = new Prisma.Decimal(0);
        data.balance = chitValue ? new Prisma.Decimal(chitValue) : new Prisma.Decimal(0);
        data.emiAmount = monthlyContribution ? new Prisma.Decimal(monthlyContribution) : new Prisma.Decimal(0);
    } else if (loanType === 'INTEREST_ONLY') {
        if (principal === undefined || principal === null || interestRate === undefined || interestRate === null) {
            res.status(400).json({ error: 'principal and interestRate are required for INTEREST_ONLY loans' });
            return;
        }
        const calculation = calculateInterestOnlyLoan(Number(principal), Number(interestRate));
        data.principal = new Prisma.Decimal(principal);
        data.interestRate = new Prisma.Decimal(interestRate);
        data.totalAmount = new Prisma.Decimal(calculation.totalAmount);
        data.disbursedAmount = new Prisma.Decimal(calculation.disbursedAmount);
        data.emiAmount = new Prisma.Decimal(calculation.emiAmount);
        data.dailyCollection = null;
        data.tenureDays = null;
        data.tenureMonths = tenureMonths ? Number(tenureMonths) : null;
        data.endDate = null; // Open-ended — closes when balance hits 0
        data.balance = new Prisma.Decimal(principal); // Full principal outstanding
        data.emiDueDate = emiDueDate ? Number(emiDueDate) : null;
    } else {
        // DAILY or MONTHLY — traditional loan calculation
        if (principal === undefined || principal === null || interestRate === undefined || interestRate === null) {
            res.status(400).json({ error: 'principal and interestRate are required for DAILY/MONTHLY loans' });
            return;
        }

        let calculation;
        if (loanType === 'DAILY') {
            calculation = calculateDailyLoan(Number(principal), Number(interestRate), Number(tenureDays));
        } else {
            calculation = calculateMonthlyLoan(Number(principal), Number(interestRate), Number(tenureMonths));
        }

        const endDate = calculateEndDate(startDateObj, tenureDays, tenureMonths);

        data.principal = new Prisma.Decimal(principal);
        data.interestRate = new Prisma.Decimal(interestRate);
        data.totalAmount = overrideTotalAmount !== undefined && overrideTotalAmount !== null ? new Prisma.Decimal(overrideTotalAmount) : new Prisma.Decimal(calculation.totalAmount);
        data.disbursedAmount = new Prisma.Decimal(calculation.disbursedAmount);
        
        if (loanType === 'DAILY') {
             data.dailyCollection = overrideEmiAmount !== undefined && overrideEmiAmount !== null ? new Prisma.Decimal(overrideEmiAmount) : (calculation.dailyCollection ? new Prisma.Decimal(calculation.dailyCollection) : null);
             data.emiAmount = data.dailyCollection; // sync emiAmount to dailyCollection just in case
        } else {
             data.emiAmount = overrideEmiAmount !== undefined && overrideEmiAmount !== null ? new Prisma.Decimal(overrideEmiAmount) : (calculation.emiAmount ? new Prisma.Decimal(calculation.emiAmount) : null);
        }

        data.tenureDays = tenureDays ? Number(tenureDays) : null;
        data.tenureMonths = tenureMonths ? Number(tenureMonths) : null;
        data.endDate = endDate;
        data.balance = data.totalAmount; // Initial balance is the total amount
        data.emiDueDate = emiDueDate ? Number(emiDueDate) : null;
    }

    const loan = await prisma.loan.create({
        data,
        include: { customer: { select: { id: true, name: true, customerCode: true } } }
    });

    // When a new loan is created, increment monthly_stats.json principal so the summary banner updates
    if (principal !== undefined && Number(principal) > 0) {
        const delta = Number(principal);
        try {
            const fs = require('fs');
            const path = require('path');
            const statsPath = path.join(__dirname, '..', 'monthly_stats.json');
            if (fs.existsSync(statsPath)) {
                const stats = JSON.parse(fs.readFileSync(statsPath, 'utf8'));
                for (const key of Object.keys(stats)) {
                    if (stats[key] && typeof stats[key].principal === 'number') {
                        stats[key].principal += delta;
                    }
                }
                fs.writeFileSync(statsPath, JSON.stringify(stats, null, 2));
            }
        } catch (e) {
            console.error('Failed to update monthly_stats.json', e);
        }
    }

    res.status(201).json(loan);
});

// GET /api/v1/loans/:id
router.get('/:id', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const loan = await prisma.loan.findUnique({
        where: { id: String(req.params.id) },
        include: { customer: true, collections: { orderBy: { collectedAt: 'desc' } } },
    });

    if (!loan) {
        res.status(404).json({ error: 'Loan not found' });
        return;
    }

    res.json(loan);
});

// PUT /api/v1/loans/:id - Update loan (status, EMI, principal, etc)
router.put('/:id', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const { 
        status, emiAmount, emiDueDate, loanCategory, collectionStartDate, followUpDays,
        principal, balance, accountCode, startDate, endDate, loanType,
        interestRate, interestAmount, totalAmount, disbursedAmount, tenureDays, tenureMonths,
        remarks
    } = req.body;
    console.log(`Update Loan [${req.params.id}]:`, req.body);

    const loan = await prisma.loan.findUnique({ where: { id: String(req.params.id) } });
    if (!loan) {
        res.status(404).json({ error: 'Loan not found' });
        return;
    }

    const updateData: any = {};
    if (status !== undefined && status !== "") updateData.status = status;
    if (loanCategory !== undefined) updateData.loanCategory = loanCategory === "" ? null : loanCategory;
    if (emiAmount !== undefined) {
        console.log(`Updating EMI to: ${emiAmount} for loan type: ${loan.loanType}`);
        updateData.emiAmount = decimal(Number(emiAmount));
        updateData.emiOverridden = true;

        if (loan.loanType === 'DAILY') {
            updateData.dailyCollection = decimal(Number(emiAmount));
        }
    }
    if (emiDueDate !== undefined) updateData.emiDueDate = emiDueDate;
    if (collectionStartDate !== undefined) updateData.collectionStartDate = collectionStartDate === "" || collectionStartDate === null ? null : Number(collectionStartDate);
    if (followUpDays !== undefined) updateData.followUpDays = followUpDays === "" || followUpDays === null ? null : Number(followUpDays);
    if (principal !== undefined) {
        const oldPrincipal = Number(loan.principal || 0);
        const newPrincipal = Number(principal);
        const delta = newPrincipal - oldPrincipal;
        updateData.principal = new Prisma.Decimal(newPrincipal);
        // Shift balance by the same delta — preserves any collections already made
        const newBalance = Math.max(0, Number(loan.balance || 0) + delta);
        updateData.balance = new Prisma.Decimal(newBalance);
        if (newBalance <= 0 && status === undefined) updateData.status = 'CLOSED';
        // Guard: if totalAmount < disbursedAmount (corrupted/negative interest scenario),
        // self-heal by resetting totalAmount to the new principal value.
        const currentTotal = Number(loan.totalAmount || 0);
        const currentDisbursed = Number(loan.disbursedAmount || 0);
        if (currentTotal < currentDisbursed) {
            updateData.totalAmount = new Prisma.Decimal(newPrincipal);
        }
    }
    if (balance !== undefined && principal === undefined) {
        const newBalance = Math.max(0, Number(balance));
        updateData.balance = new Prisma.Decimal(newBalance);
        if (newBalance <= 0 && status === undefined) updateData.status = 'CLOSED';
    }
    const nextLoanType = (loanType || loan.loanType) as LoanType;
    const nextPrincipal = optionalNumber(principal) ?? Number(loan.principal || 0);
    const explicitRate = optionalNumber(interestRate);
    const explicitInterest = optionalNumber(interestAmount);
    const explicitTotal = optionalNumber(totalAmount);
    const explicitDisbursed = optionalNumber(disbursedAmount);
    const explicitEmi = optionalNumber(emiAmount);
    const nextTenureDays = nullableInt(tenureDays);
    const nextTenureMonths = nullableInt(tenureMonths);
    const effectiveTenureDays = nextTenureDays !== undefined ? nextTenureDays : loan.tenureDays;
    const effectiveTenureMonths = nextTenureMonths !== undefined ? nextTenureMonths : loan.tenureMonths;
    const hasFinanceEdit = [
        principal,
        interestRate,
        interestAmount,
        totalAmount,
        disbursedAmount,
        tenureDays,
        tenureMonths,
        loanType
    ].some(value => value !== undefined);

    if (hasFinanceEdit) {
        const oldTotal = Number(loan.totalAmount || 0);
        let nextRate = explicitRate ?? Number(loan.interestRate || 0);
        let nextTotal = explicitTotal ?? Number(loan.totalAmount || 0);
        let nextDisbursed = explicitDisbursed ?? Number(loan.disbursedAmount || 0);
        let nextEmi = explicitEmi ?? Number(loan.emiAmount || 0);
        let nextDailyCollection = explicitEmi ?? Number(loan.dailyCollection || 0);
        let calculatedTenureDays = nextTenureDays;
        let calculatedTenureMonths = nextTenureMonths;

        if (nextLoanType === 'DAILY') {
            let interest = explicitInterest ?? (nextPrincipal * nextRate / 100);
            if (explicitDisbursed !== undefined) {
                interest = Math.max(0, nextPrincipal - explicitDisbursed);
            }
            if ((explicitInterest !== undefined || explicitDisbursed !== undefined) && nextPrincipal > 0) {
                nextRate = (interest / nextPrincipal) * 100;
            }
            nextTotal = explicitTotal ?? nextPrincipal;
            nextDisbursed = explicitDisbursed ?? Math.max(0, nextPrincipal - interest);
            const days = calculatedTenureDays ?? effectiveTenureDays ?? 0;
            nextDailyCollection = explicitEmi ?? (days > 0 ? nextTotal / days : nextDailyCollection);
            nextEmi = nextDailyCollection;
        } else if (nextLoanType === 'MONTHLY') {
            const months = calculatedTenureMonths ?? effectiveTenureMonths ?? 0;
            const interest = explicitInterest ?? (nextPrincipal * nextRate / 100) * (months / 12);
            if (explicitInterest !== undefined && nextPrincipal > 0 && months > 0) {
                nextRate = (explicitInterest * 100 * 12) / (nextPrincipal * months);
            } else if (explicitTotal !== undefined && nextPrincipal > 0 && months > 0) {
                nextRate = (Math.max(0, explicitTotal - nextPrincipal) * 100 * 12) / (nextPrincipal * months);
            }
            nextTotal = explicitTotal ?? (nextPrincipal + interest);
            nextDisbursed = explicitDisbursed ?? nextPrincipal;
            nextEmi = explicitEmi ?? (months > 0 ? nextTotal / months : nextEmi);
        } else if (nextLoanType === 'INTEREST_ONLY') {
            const monthlyInterest = explicitInterest ?? (nextPrincipal * nextRate / 100 / 12);
            if (explicitInterest !== undefined && nextPrincipal > 0) nextRate = (explicitInterest * 100 * 12) / nextPrincipal;
            nextTotal = explicitTotal ?? nextPrincipal;
            nextDisbursed = explicitDisbursed ?? nextPrincipal;
            nextEmi = explicitEmi ?? monthlyInterest;
            nextDailyCollection = 0;
        }

        updateData.principal = decimal(nextPrincipal);
        updateData.interestRate = decimal(nextRate);
        updateData.totalAmount = decimal(nextTotal);
        updateData.disbursedAmount = decimal(nextDisbursed);
        updateData.emiAmount = decimal(nextEmi);
        updateData.loanType = nextLoanType;
        updateData.dailyCollection = nextLoanType === 'DAILY' ? decimal(nextDailyCollection) : null;
        if (calculatedTenureDays !== undefined) updateData.tenureDays = calculatedTenureDays;
        if (calculatedTenureMonths !== undefined) updateData.tenureMonths = calculatedTenureMonths;
        if (['DAILY', 'MONTHLY'].includes(nextLoanType) && (startDate !== undefined || tenureDays !== undefined || tenureMonths !== undefined || explicitTotal !== undefined)) {
            const effectiveStart = startDate ? new Date(startDate) : new Date(loan.startDate);
            const endTenureDays = (calculatedTenureDays ?? effectiveTenureDays) || undefined;
            const endTenureMonths = (calculatedTenureMonths ?? effectiveTenureMonths) || undefined;
            updateData.endDate = calculateEndDate(effectiveStart, endTenureDays, endTenureMonths);
        }
        if (balance === undefined) {
            const balanceDelta = nextTotal - oldTotal;
            const nextBalance = Math.max(0, Number(loan.balance || 0) + balanceDelta);
            updateData.balance = decimal(nextBalance);
            if (nextBalance <= 0 && status === undefined) updateData.status = 'CLOSED';
        }
        if (explicitEmi !== undefined) updateData.emiOverridden = true;
    }

    if (accountCode !== undefined) updateData.accountCode = accountCode === "" ? null : accountCode;
    if (startDate !== undefined) updateData.startDate = startDate === "" || startDate === null ? null : new Date(startDate);
    if (endDate !== undefined) updateData.endDate = endDate === "" || endDate === null ? null : new Date(endDate);
    if (loanType !== undefined && loanType !== "") updateData.loanType = loanType as LoanType;
    if (remarks !== undefined) updateData.remarks = remarks === "" ? null : remarks;

    const updated = await prisma.loan.update({
        where: { id: String(req.params.id) },
        data: updateData,
        include: { customer: { select: { id: true, name: true, customerCode: true } } }
    });

    // When principal changes, patch monthly_stats.json by the exact delta so the
    // banner total updates instantly without any hardcoded values.
    if (principal !== undefined) {
        const delta = Number(principal) - Number(loan.principal || 0);
        if (delta !== 0) {
            try {
                const fs = require('fs');
                const path = require('path');
                const statsPath = path.join(__dirname, '..', 'monthly_stats.json');
                if (fs.existsSync(statsPath)) {
                    const stats = JSON.parse(fs.readFileSync(statsPath, 'utf8'));
                    for (const key of Object.keys(stats)) {
                        if (stats[key] && typeof stats[key].principal === 'number') {
                            stats[key].principal += delta;
                        }
                    }
                    fs.writeFileSync(statsPath, JSON.stringify(stats, null, 2));
                }
            } catch(e) {
                console.error('monthly_stats sync failed:', e);
            }
        }
    }

    res.json(updated);
});


// PUT /api/v1/loans/:id/emi - Override EMI for monthly loans
router.put('/:id/emi', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const { emiAmount } = req.body;

    if (!emiAmount) {
        res.status(400).json({ error: 'emiAmount required' });
        return;
    }

    const loan = await prisma.loan.findUnique({ where: { id: String(req.params.id) } });

    if (!loan) {
        res.status(404).json({ error: 'Loan not found' });
        return;
    }

    if (loan.loanType !== 'MONTHLY') {
        res.status(400).json({ error: 'EMI override only for MONTHLY loans' });
        return;
    }

    const updated = await prisma.loan.update({
        where: { id: String(req.params.id) },
        data: {
            emiAmount: new Prisma.Decimal(emiAmount),
            emiOverridden: true
        }
    });

    res.json(updated);
});

// POST /api/v1/loans/:id/part-payment - Record part payment and recalculate EMI
router.post('/:id/part-payment', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const { amount } = req.body;

    if (!amount) {
        res.status(400).json({ error: 'amount required' });
        return;
    }

    const loan = await prisma.loan.findUnique({ where: { id: String(req.params.id) } });

    if (!loan) {
        res.status(404).json({ error: 'Loan not found' });
        return;
    }

    const newBalance = Number(loan.balance) - Number(amount);

    if (newBalance < 0) {
        res.status(400).json({ error: 'Part payment exceeds balance' });
        return;
    }

    // Calculate suggested new EMI if monthly loan
    let suggestedEmi = null;
    if (loan.loanType === 'MONTHLY' && loan.tenureMonths && loan.endDate) {
        const now = new Date();
        const endDate = new Date(loan.endDate);
        const remainingMonths = Math.ceil((endDate.getTime() - now.getTime()) / (30 * 24 * 60 * 60 * 1000));
        if (remainingMonths > 0) {
            suggestedEmi = newBalance / remainingMonths;
        }
    }

    const updated = await prisma.loan.update({
        where: { id: String(req.params.id) },
        data: {
            balance: new Prisma.Decimal(newBalance),
            status: newBalance <= 0 ? 'CLOSED' : 'ACTIVE'
        }
    });

    res.json({
        loan: updated,
        suggestedEmi,
        message: suggestedEmi ? `Suggested new EMI: ₹${suggestedEmi.toFixed(2)}. Use PUT /loans/:id/emi to override.` : null
    });
});
// DELETE /api/v1/loans/:id - Delete a loan and all related data safely
router.delete('/:id', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const loanId = String(req.params.id);

        const loan = await prisma.loan.findUnique({
            where: { id: loanId },
            include: { customer: { select: { id: true, name: true, customerCode: true } }, collections: true }
        });
        if (!loan) {
            res.status(404).json({ error: 'Loan not found' });
            return;
        }

        // Save full snapshot to AuditLog BEFORE deleting
        await (prisma as any).auditLog.create({
            data: {
                action: 'DELETE',
                entity: 'LOAN',
                entityId: loanId,
                entityName: loan.customer?.name || loanId,
                snapshot: JSON.parse(JSON.stringify(loan, (_, v) =>
                    typeof v === 'object' && v !== null && v.constructor?.name === 'Decimal' ? v.toString() : v
                )),
                deletedBy: req.user?.username || 'unknown',
            }
        });

        await prisma.$transaction(async (tx) => {
            // Find all collections
            const collections = await tx.collection.findMany({ where: { loanId }, select: { id: true } });
            const collectionIds = collections.map(c => c.id);

            // Cascade delete
            await tx.collectionEdit.deleteMany({ where: { collectionId: { in: collectionIds } } });
            await tx.collection.deleteMany({ where: { loanId } });
            await tx.disbursement.deleteMany({ where: { loanId } });

            // Finally delete loan
            await tx.loan.delete({ where: { id: loanId } });
        });

        // Deduct this loan's principal from monthly_stats.json so the banner stays accurate
        const loanPrincipal = Number(loan.principal || 0);
        if (loanPrincipal > 0) {
            try {
                const fs = require('fs');
                const path = require('path');
                const statsPath = path.join(__dirname, '..', 'monthly_stats.json');
                if (fs.existsSync(statsPath)) {
                    const stats = JSON.parse(fs.readFileSync(statsPath, 'utf8'));
                    for (const key of Object.keys(stats)) {
                        if (stats[key] && typeof stats[key].principal === 'number') {
                            stats[key].principal = Math.max(0, stats[key].principal - loanPrincipal);
                        }
                    }
                    fs.writeFileSync(statsPath, JSON.stringify(stats, null, 2));
                }
            } catch (e) {
                console.error('monthly_stats deduction failed:', e);
            }
        }

        res.json({ success: true, message: 'Loan deleted successfully' });
    } catch (error: any) {
        console.error('Failed to delete loan:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

export default router;
