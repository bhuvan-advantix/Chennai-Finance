import { Router, Request, Response } from 'express';
import { PrismaClient, Prisma, CollectionCycle, LoanType, PaymentType } from '@chennai-finance/database';
import { authMiddleware, AuthRequest } from '../lib/auth';
import { z } from 'zod';
import { CreateCollectionSchema, SyncCollectionsSchema } from '../validators';

const router = Router();
const prisma = new PrismaClient();
const BUSINESS_TIME_ZONE = process.env.BUSINESS_TIME_ZONE || 'Asia/Kolkata';
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000; // 19800000 ms — UTC+05:30

function dateOnlyRange(date: Date) {
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return { start, end };
}

/**
 * Returns the UTC timestamps that bracket an IST calendar date.
 * IST midnight = UTC previous-day 18:30, so a plain UTC-arithmetic window
 * would silently shift records across days for IST users.
 */
function istDateRange(dateStr: string) {
    const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) throw new Error(`Invalid date string: ${dateStr}`);
    const [, yr, mo, dy] = match.map(Number);
    // IST 00:00 == UTC (date-1) 18:30 == Date.UTC(yr, mo-1, dy) - 5.5h
    const start = new Date(Date.UTC(yr, mo - 1, dy) - IST_OFFSET_MS);
    const end   = new Date(start.getTime() + 86400000);
    return { start, end };
}

function businessDateKey(date: Date) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: BUSINESS_TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(date);

    const get = (type: string) => parts.find(part => part.type === type)?.value || '';
    return `${get('year')}-${get('month')}-${get('day')}`;
}

function requestedDateKey(rawDate: unknown, fallbackDate: Date) {
    if (typeof rawDate === 'string') {
        const match = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (match) return `${match[1]}-${match[2]}-${match[3]}`;
    }

    return businessDateKey(rawDate ? new Date(rawDate as string) : fallbackDate);
}

function ensureDateCanBeEdited(req: AuthRequest, res: Response, rawDate: unknown) {
    const todayKey = businessDateKey(new Date());
    const dateKey = requestedDateKey(rawDate, new Date());

    if (dateKey > todayKey) {
        res.status(403).json({ error: 'Future dates cannot be updated' });
        return false;
    }

    if (req.user?.role === 'AGENT' && dateKey !== todayKey) {
        res.status(403).json({ error: 'Agents can update only today. Please contact admin for missed dates.' });
        return false;
    }

    return true;
}

async function getAgentDayCollectionTotal(agentId: string, date: Date) {
    const { start, end } = dateOnlyRange(date);
    const collections = await prisma.collection.findMany({
        where: {
            collectedAt: { gte: start, lt: end },
        },
        select: {
            amount: true,
            loanId: true,
            collectedById: true,
            assignedAgentIdAtCollection: true,
            collectedBy: { select: { role: true } },
        },
    });

    let total = 0;
    for (const collection of collections) {
        let responsibleAgentId = collection.assignedAgentIdAtCollection;

        if (!responsibleAgentId && collection.collectedBy?.role === 'AGENT') {
            responsibleAgentId = collection.collectedById;
        }

        if (!responsibleAgentId) {
            responsibleAgentId = await getResponsibleAgentId(collection.loanId, date);
        }

        if (responsibleAgentId === agentId) {
            total += Number(collection.amount || 0);
        }
    }

    return total;
}

function getRequestedAgentId(req: AuthRequest, rawAgentId?: unknown) {
    if (req.user?.role === 'AGENT') return req.user.id;
    return (rawAgentId as string | undefined) || '';
}

async function getResponsibleAgentId(loanId: string, date: Date): Promise<string | null> {
    const loan = await prisma.loan.findUnique({
        where: { id: loanId },
        include: { customer: { select: { id: true, agentId: true } } }
    });
    if (!loan?.customer) return null;

    const { start } = dateOnlyRange(date);
    const temp = await (prisma as any).temporaryAgentAssignment.findFirst({
        where: {
            customerId: loan.customer.id,
            status: 'ACTIVE',
            startDate: { lte: start },
            endDate: { gte: start },
        },
        orderBy: { createdAt: 'desc' },
    });

    if (temp?.temporaryAgentId) return temp.temporaryAgentId;

    const history = await (prisma as any).agentAssignmentHistory.findMany({
        where: {
            customerId: loan.customer.id,
            assignmentType: 'PERMANENT',
        },
        orderBy: { effectiveFrom: 'asc' },
    });

    if (history.length > 0) {
        const first = history[0];
        if (start < new Date(first.effectiveFrom)) return first.fromAgentId || null;

        const active = history.filter((item: any) => new Date(item.effectiveFrom) <= start).slice(-1)[0];
        if (active) return active.toAgentId || null;
    }

    return loan.customer.agentId || null;
}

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
    if (!ensureDateCanBeEdited(req, res, date)) return;
    const { start: today, end: tomorrow } = dateOnlyRange(collectionDate);

    // Fetch the loan to determine its type
    const loan = await prisma.loan.findUnique({
        where: { id: loanId },
        include: { customer: { select: { id: true, agentId: true } } }
    });
    if (!loan) {
        res.status(404).json({ error: 'Loan not found' });
        return;
    }
    const assignedAgentIdAtCollection = await getResponsibleAgentId(loanId, collectionDate);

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
                paymentType: paymentType as any,
                assignedAgentIdAtCollection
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
                paymentType: paymentType as any,
                assignedAgentIdAtCollection
            },
        });
    }

    // 2. Update loan balance based on payment type
    if (isInterestOnly) {
        if (isPrincipalPayment) {
            // Reduce the outstanding principal, recalculate monthly interest EMI
            const newBalance = Math.max(0, Number(loan.balance) - difference);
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
        const newBalance = Math.max(0, Number(loan.balance) - difference);
        await prisma.loan.update({
            where: { id: loanId },
            data: {
                balance: new Prisma.Decimal(newBalance),
                // Auto-close when collection clears the loan balance
                ...(newBalance <= 0 ? { status: 'CLOSED' } : {})
            }
        });
    }

    // 3. Recalculate and persist monthly_stats.json so the web dashboard collection total is up-to-date
    try {
        const fs = require('fs');
        const path = require('path');
        const statsPath = path.join(__dirname, '..', 'monthly_stats.json');
        if (fs.existsSync(statsPath)) {
            const stats = JSON.parse(fs.readFileSync(statsPath, 'utf8'));
            // Sum all collections for the month this collection belongs to
            const d = new Date(collectionDate);
            const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            if (stats[monthKey] !== undefined) {
                const startOfMonth = new Date(d.getFullYear(), d.getMonth(), 1);
                const endOfMonth = new Date(d.getFullYear(), d.getMonth() + 1, 1);
                const monthlyCollections = await prisma.collection.aggregate({
                    where: { collectedAt: { gte: startOfMonth, lt: endOfMonth } },
                    _sum: { amount: true }
                });
                stats[monthKey].totalCollected = Number(monthlyCollections._sum.amount || 0);
                fs.writeFileSync(statsPath, JSON.stringify(stats, null, 2));
            }
        }
    } catch(e) {
        console.error('monthly_stats collection sync failed:', e);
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

    for (const c of collections) {
        if (!ensureDateCanBeEdited(req, res, c.date)) return;
    }

    // Create collections and update loan balances in a transaction
    const results: any[] = [];

    for (const c of collections) {
        const newAmount = Number(c.amount);
        const collectionDate = c.date ? new Date(c.date) : new Date();
        const { start: startOfDay, end: endOfDay } = dateOnlyRange(collectionDate);
        const assignedAgentIdAtCollection = await getResponsibleAgentId(c.loanId, collectionDate);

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
                data: {
                    amount: new Prisma.Decimal(newAmount),
                    status: 'SYNCED',
                    syncedAt: new Date(),
                    assignedAgentIdAtCollection
                }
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
                    assignedAgentIdAtCollection
                },
            });
        }

        // Adjust loan balance and keep completed loans in the closed list
        const loan = await prisma.loan.findUnique({ where: { id: c.loanId }, select: { balance: true } });
        const newBalance = Math.max(0, Number(loan?.balance || 0) - difference);
        await prisma.loan.update({
            where: { id: c.loanId },
            data: {
                balance: new Prisma.Decimal(newBalance),
                ...(newBalance <= 0 ? { status: 'CLOSED' } : {})
            },
        });

        results.push(collection);
    }

    res.json({ synced: results.length, collections: results });
});

// GET /api/v1/collections/reconciliation - Agent/date day tally status
router.get('/reconciliation', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const date = req.query.date ? new Date(req.query.date as string) : new Date();
    const agentId = getRequestedAgentId(req, req.query.agentId);
    if (!agentId) {
        res.status(400).json({ error: 'agentId is required' });
        return;
    }

    const { start, end } = dateOnlyRange(date);
    const appTotal = await getAgentDayCollectionTotal(agentId, date);
    const reconciliation = await (prisma as any).reconciliation.findFirst({
        where: {
            agentId,
            date: { gte: start, lt: end },
        }
    });

    res.json({
        agentId,
        date: start,
        appTotal,
        actualTotal: reconciliation ? Number(reconciliation.actualTotal || 0) : null,
        discrepancy: reconciliation ? Number(reconciliation.discrepancy || 0) : null,
        isMatched: reconciliation ? Number(reconciliation.discrepancy || 0) === 0 : false,
        isLocked: Boolean(reconciliation?.isLocked),
        notes: reconciliation?.notes || null,
        reconciledBy: reconciliation?.reconciledBy || null,
    });
});

// POST /api/v1/collections/reconciliation - Save paper total for agent/date
router.post('/reconciliation', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const date = req.body.date ? new Date(req.body.date) : new Date();
    const agentId = getRequestedAgentId(req, req.body.agentId);
    const actualTotal = Number(req.body.actualTotal);
    const notes = req.body.notes || null;

    if (!agentId) {
        res.status(400).json({ error: 'agentId is required' });
        return;
    }
    if (!Number.isFinite(actualTotal) || actualTotal < 0) {
        res.status(400).json({ error: 'actualTotal must be a valid amount' });
        return;
    }
    if (!ensureDateCanBeEdited(req, res, req.body.date)) return;

    const { start, end } = dateOnlyRange(date);
    const appTotal = await getAgentDayCollectionTotal(agentId, date);
    const discrepancy = actualTotal - appTotal;

    const existing = await (prisma as any).reconciliation.findFirst({
        where: {
            agentId,
            date: { gte: start, lt: end },
        }
    });

    const payload = {
        date: start,
        agentId,
        appTotal: new Prisma.Decimal(appTotal),
        actualTotal: new Prisma.Decimal(actualTotal),
        discrepancy: new Prisma.Decimal(discrepancy),
        notes,
        reconciledBy: req.user?.username || req.user?.id || 'unknown',
        isLocked: discrepancy === 0,
    };

    const reconciliation = existing
        ? await (prisma as any).reconciliation.update({ where: { id: existing.id }, data: payload })
        : await (prisma as any).reconciliation.create({ data: payload });

    res.json({
        id: reconciliation.id,
        agentId,
        date: start,
        appTotal,
        actualTotal,
        discrepancy,
        isMatched: discrepancy === 0,
        isLocked: discrepancy === 0,
        notes,
        reconciledBy: reconciliation.reconciledBy,
    });
});

// GET /api/v1/collections/months - All months with loans OR collections (for dropdown)
router.get('/months', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    // 1. Collection months — sum total collected amount per month
    const allCollections = await prisma.collection.findMany({
        select: { collectedAt: true, amount: true, loanId: true },
    });
    const monthMap: Record<string, { collectionCount: number; totalAmount: number; loanIds: Set<string> }> = {};
    for (const c of allCollections) {
        const d = new Date(c.collectedAt);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        if (!monthMap[key]) monthMap[key] = { collectionCount: 0, totalAmount: 0, loanIds: new Set() };
        monthMap[key].collectionCount++;
        monthMap[key].totalAmount += Number(c.amount);
        monthMap[key].loanIds.add(c.loanId);
    }

    // 2. Load per-month stats from monthly_stats.json
    //    This file is updated in real-time whenever a loan principal is edited via the PUT route.
    let manualStats: Record<string, { principal: number; count: number }> = {};
    try {
        const fs = require('fs');
        const path = require('path');
        const statsPath = path.join(__dirname, '..', 'monthly_stats.json');
        if (fs.existsSync(statsPath)) {
            manualStats = JSON.parse(fs.readFileSync(statsPath, 'utf8'));
        }
    } catch(e) {}

    const result = Array.from(Object.keys(monthMap)).map(month => {
        const stat = manualStats[month];
        return {
            month,
            collectionCount: monthMap[month]?.collectionCount ?? 0,
            totalAmount:     monthMap[month]?.totalAmount ?? 0,
            loanCount:       stat?.count ?? 0,
            principalTotal:  stat?.principal ?? 0,
            hasCollections:  true,
        };
    }).sort((a, b) => b.month.localeCompare(a.month)); // newest first

    res.json(result);

});

// GET /api/v1/collections - List collections
router.get('/', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const { loanId, date, agentId, cycle } = req.query;

    const where: Prisma.CollectionWhereInput = {};
    if (loanId) where.loanId = loanId as string;
    if (agentId) where.collectedById = agentId as string;
    if (cycle) where.cycle = cycle as CollectionCycle;
    if (date) {
        // Use IST-aware boundaries so records stored with real timestamps
        // are always grouped by the correct IST calendar date.
        const dateKey = requestedDateKey(date, new Date());
        const { start, end } = istDateRange(dateKey);
        where.collectedAt = { gte: start, lt: end };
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
            collectedBy: { select: { id: true, username: true, role: true } },
            assignedAgentAtCollection: { select: { id: true, username: true, role: true } }
        },
        orderBy: { collectedAt: 'desc' },
    });

    res.json(collections);
});

export default router;
