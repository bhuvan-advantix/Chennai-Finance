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

// GET /api/v1/loans - List loans
router.get('/', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const { customerId, status, page = '1', limit = '20', collectionMonth, month } = req.query;
    const skip = (parseInt(page as string) - 1) * parseInt(limit as string);

    const where: Prisma.LoanWhereInput = {};
    if (customerId) where.customerId = customerId as string;
    if (status) {
        const statuses = (status as string).split(',');
        if (statuses.length > 1) {
            where.status = { in: statuses as any };
        } else {
            where.status = status as any;
        }
    }

    // 'month' param  (YYYY-MM): match loans issued in that month OR with collections in that month
    const activeMonth = (month || collectionMonth) as string | undefined;
    if (activeMonth) {
        const [year, mon] = activeMonth.split('-').map(Number);
        if (year && mon) {
            const start = new Date(year, mon - 1, 1);
            const end   = new Date(year, mon, 1);
            where.OR = [
                { startDate: { gte: start, lt: end } },
                { collections: { some: { collectedAt: { gte: start, lt: end } } } }
            ];
        }
    }

    // Filter by agent if applicable
    if (req.user?.role === 'AGENT') {
        where.customer = {
            agentId: req.user.id
        };
    }

    const [loans, total] = await Promise.all([
        prisma.loan.findMany({
            where,
            skip,
            take: parseInt(limit as string),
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

    res.json({ data: loans, pagination: { page: parseInt(page as string), limit: parseInt(limit as string), total } });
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
    } = req.body;

    if (!customerId || !loanType) {
        res.status(400).json({ error: 'customerId and loanType are required' });
        return;
    }

    // Auto-calculate loan category
    let loanCategory: string;
    if (loanType === 'RENTAL') {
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
        select: { customerCode: true }
    });

    if (!customer?.customerCode) {
        res.status(400).json({ error: 'Customer CID not found' });
        return;
    }

    const loanCount = await prisma.loan.count({ where: { customerId } });
    const typeCodes: Record<string, string> = {
        DAILY: 'DL', MONTHLY: 'ML', RENTAL: 'RL', CHITFUND: 'CF'
    };
    const typeCode = typeCodes[loanType] || 'LN';
    const seq = String(loanCount + 1).padStart(2, '0');
    const accountCode = `${customer.customerCode}-${typeCode}${seq}`;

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
        if (!principal || !interestRate) {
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
        if (!principal || !interestRate) {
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
        data.totalAmount = new Prisma.Decimal(calculation.totalAmount);
        data.disbursedAmount = new Prisma.Decimal(calculation.disbursedAmount);
        data.dailyCollection = calculation.dailyCollection ? new Prisma.Decimal(calculation.dailyCollection) : null;
        data.emiAmount = calculation.emiAmount ? new Prisma.Decimal(calculation.emiAmount) : null;
        data.tenureDays = tenureDays ? Number(tenureDays) : null;
        data.tenureMonths = tenureMonths ? Number(tenureMonths) : null;
        data.endDate = endDate;
        data.balance = new Prisma.Decimal(calculation.totalAmount);
        data.emiDueDate = emiDueDate ? Number(emiDueDate) : null;
    }

    const loan = await prisma.loan.create({
        data,
        include: { customer: { select: { id: true, name: true, customerCode: true } } }
    });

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

// PUT /api/v1/loans/:id - Update loan (status, EMI)
router.put('/:id', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const { status, emiAmount, emiDueDate, loanCategory, collectionStartDate, followUpDays } = req.body;
    console.log(`Update Loan [${req.params.id}]:`, { status, emiAmount, emiDueDate, loanCategory, collectionStartDate, followUpDays });

    const loan = await prisma.loan.findUnique({ where: { id: String(req.params.id) } });
    if (!loan) {
        res.status(404).json({ error: 'Loan not found' });
        return;
    }

    const updateData: any = {};
    if (status) updateData.status = status;
    if (loanCategory) updateData.loanCategory = loanCategory;
    if (emiAmount !== undefined) {
        console.log(`Updating EMI to: ${emiAmount} for loan type: ${loan.loanType}`);
        updateData.emiAmount = new Prisma.Decimal(emiAmount);
        updateData.emiOverridden = true;

        // Also update dailyCollection for daily loans
        if (loan.loanType === 'DAILY') {
            updateData.dailyCollection = new Prisma.Decimal(emiAmount);
        }
    }
    if (emiDueDate !== undefined) updateData.emiDueDate = emiDueDate;
    if (collectionStartDate !== undefined) updateData.collectionStartDate = Number(collectionStartDate);
    if (followUpDays !== undefined) updateData.followUpDays = Number(followUpDays);

    const updated = await prisma.loan.update({
        where: { id: String(req.params.id) },
        data: updateData,
        include: { customer: { select: { id: true, name: true, customerCode: true } } }
    });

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

export default router;
