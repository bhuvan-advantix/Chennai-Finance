import { Router, Request, Response } from 'express';
import { PrismaClient, Prisma, CollectionCycle, LoanType, PaymentType } from '@chennai-finance/database';
import { authMiddleware, AuthRequest } from '../lib/auth';
import { z } from 'zod';
import { CreateCollectionSchema, SyncCollectionsSchema } from '../validators';

const router = Router();
const prisma = new PrismaClient();

// POST /api/v1/collections - Record a collection (Upsert logic)
router.post('/', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    let validated;
    try {
        validated = CreateCollectionSchema.parse(req.body);
    } catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({ error: error.issues });
            return;
        }
        res.status(400).json({ error: 'Invalid request data' });
        return;
    }

    const { loanId, amount, cycle, date, paymentType } = validated;
    const collectionDate = date ? new Date(date) : new Date();
    const today = new Date(collectionDate);
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    // Fetch the loan to determine its type
    const loan = await prisma.loan.findUnique({ where: { id: loanId } });
    if (!loan) {
        res.status(404).json({ error: 'Loan not found' });
        return;
    }

    const isInterestOnly = loan.loanType === 'INTEREST_ONLY';
    const isPrincipalPayment = paymentType === 'PRINCIPAL';

    // 1. Find all existing collections for this loan, cycle, and day
    const existingList = await prisma.collection.findMany({
        where: {
            loanId,
            cycle: cycle as CollectionCycle,
            collectedAt: { gte: today, lt: tomorrow }
        }
    });

    const newAmount = Number(amount);
    const existingTotal = existingList.reduce((sum, c) => sum + Number(c.amount), 0);
    const difference = newAmount - existingTotal;
    const existing = existingList[0];

    let collection;
    if (existing) {
        collection = await prisma.collection.update({
            where: { id: existing.id },
            data: {
                amount: new Prisma.Decimal(newAmount),
                status: 'PENDING',
                paymentType: paymentType as any
            }
        });

        if (existingList.length > 1) {
            await prisma.collection.deleteMany({
                where: { id: { in: existingList.slice(1).map(c => c.id) } }
            });
        }
    } else {
        collection = await prisma.collection.create({
            data: {
                loanId,
                amount: new Prisma.Decimal(newAmount),
                cycle: cycle as CollectionCycle,
                collectedById: req.user!.id,
                collectedAt: collectionDate,
                status: 'PENDING',
                paymentType: paymentType as any
            },
        });
    }

    // 2. Update loan balance based on payment type
    if (isInterestOnly) {
        if (isPrincipalPayment) {
            // Reduce the outstanding principal, recalculate monthly interest EMI
            const newBalance = Math.max(0, Number(loan.balance) - newAmount);
            const monthlyRate = Number(loan.interestRate) / 100 / 12;
            const newEmi = newBalance * monthlyRate;

            await prisma.loan.update({
                where: { id: loanId },
                data: {
                    balance: new Prisma.Decimal(newBalance),
                    emiAmount: new Prisma.Decimal(newEmi),
                    // Auto-close when principal is fully repaid
                    ...(newBalance <= 0 ? { status: 'CLOSED' } : {})
                }
            });
        }
        // INTEREST payments do NOT change the balance — interest is a fee on outstanding principal
    } else {
        // DAILY / MONTHLY / RENTAL / CHITFUND: standard balance decrement
        await prisma.loan.update({
            where: { id: loanId },
            data: { balance: { decrement: difference } }
        });
    }

    res.status(201).json(collection);
});

// POST /api/v1/collections/sync - Bulk sync offline collections
router.post('/sync', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    let validated;
    try {
        validated = SyncCollectionsSchema.parse(req.body);
    } catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({ error: error.issues });
            return;
        }
        res.status(400).json({ error: 'Invalid request data' });
        return;
    }

    const { collections } = validated;

    // Create collections and update loan balances in a transaction
    const results: any[] = [];

    for (const c of collections) {
        const newAmount = Number(c.amount);
        const collectionDate = c.date ? new Date(c.date) : new Date();
        const startOfDay = new Date(collectionDate);
        startOfDay.setHours(0, 0, 0, 0);
        const endOfDay = new Date(startOfDay);
        endOfDay.setDate(endOfDay.getDate() + 1);

        const existingList = await prisma.collection.findMany({
            where: {
                loanId: c.loanId,
                cycle: (c.cycle || 'MORNING') as CollectionCycle,
                collectedAt: {
                    gte: startOfDay,
                    lt: endOfDay
                }
            }
        });

        const existingTotal = existingList.reduce((sum, item) => sum + Number(item.amount), 0);
        const difference = newAmount - existingTotal;

        let collection;
        if (existingList.length > 0) {
            collection = await prisma.collection.update({
                where: { id: existingList[0].id },
                data: { amount: new Prisma.Decimal(newAmount), status: 'SYNCED', syncedAt: new Date() }
            });

            if (existingList.length > 1) {
                await prisma.collection.deleteMany({
                    where: { id: { in: existingList.slice(1).map(item => item.id) } }
                });
            }
        } else {
            collection = await prisma.collection.create({
                data: {
                    loanId: c.loanId,
                    amount: new Prisma.Decimal(newAmount),
                    cycle: (c.cycle || 'MORNING') as CollectionCycle,
                    collectedById: req.user!.id,
                    collectedAt: collectionDate,
                    status: 'SYNCED',
                    syncedAt: new Date(),
                },
            });
        }

        // Adjust loan balance
        const updatedLoan = await prisma.loan.update({
            where: { id: c.loanId },
            data: {
                balance: { decrement: difference }
            },
        });

        // If balance is 0 or less, mark as CLOSED
        if (Number(updatedLoan.balance) <= 0) {
            await prisma.loan.update({
                where: { id: c.loanId },
                data: { status: 'CLOSED' }
            });
        }

        results.push(collection);
    }

    res.json({ synced: results.length, collections: results });
});

// GET /api/v1/collections - List collections
router.get('/', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const { loanId, date, agentId, cycle } = req.query;

    const where: Prisma.CollectionWhereInput = {};
    if (loanId) where.loanId = loanId as string;
    if (agentId) where.collectedById = agentId as string;
    if (cycle) where.cycle = cycle as CollectionCycle;
    if (date) {
        const d = new Date(date as string);
        where.collectedAt = { gte: d, lt: new Date(d.getTime() + 86400000) };
    }
    if (req.query.startDate && req.query.endDate) {
        where.collectedAt = {
            gte: new Date(req.query.startDate as string),
            lte: new Date(req.query.endDate as string)
        };
    }

    const collections = await prisma.collection.findMany({
        where,
        include: {
            loan: {
                include: {
                    customer: { select: { name: true, customerCode: true } }
                }
            },
            collectedBy: { select: { username: true, role: true } }
        },
        orderBy: { collectedAt: 'desc' },
    });

    res.json(collections);
});

export default router;
