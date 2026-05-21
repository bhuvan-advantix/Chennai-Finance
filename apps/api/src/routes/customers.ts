import { Router, Request, Response } from 'express';
import { PrismaClient } from '@chennai-finance/database';
import { authMiddleware, AuthRequest } from '../lib/auth';
import { z } from 'zod';
import { CreateCustomerSchema, UpdateCustomerSchema } from '../validators';

const router = Router();
const prisma = new PrismaClient();

function toStartOfDay(value?: string | Date | null) {
    const date = value ? new Date(value) : new Date();
    date.setHours(0, 0, 0, 0);
    return date;
}

async function getMobileReassignAccess(userId: string): Promise<boolean> {
    const rows = await prisma.$queryRawUnsafe<Array<{ canMobileReassign: boolean }>>(
        'SELECT "canMobileReassign" FROM "User" WHERE id = $1',
        userId
    );
    return Boolean(rows[0]?.canMobileReassign);
}

async function canUseMobileReassign(req: AuthRequest): Promise<boolean> {
    if (req.user?.role === 'ADMIN' || req.user?.role === 'OWNER') return true;
    if (req.user?.role !== 'AGENT' || !req.user?.id) return false;
    return getMobileReassignAccess(req.user.id);
}

async function isAvailableAgent(agentId: string): Promise<boolean> {
    try {
        const rows = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
            'SELECT id FROM "User" WHERE id = $1 AND role = $2 AND "isBlocked" = false AND "isDeleted" = false',
            agentId,
            'AGENT'
        );
        return rows.length > 0;
    } catch (error: any) {
        const message = String(error?.message || '');
        if (!(error?.code === '42703' || message.includes('isBlocked') || message.includes('isDeleted'))) {
            throw error;
        }
        const rows = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
            'SELECT id FROM "User" WHERE id = $1 AND role = $2',
            agentId,
            'AGENT'
        );
        return rows.length > 0;
    }
}

async function addEffectiveAgents(customers: any[], effectiveDate?: string) {
    if (!effectiveDate || customers.length === 0) return customers;

    const date = toStartOfDay(effectiveDate);
    const customerIds = customers.map(c => c.id).filter(Boolean);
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

    return customers.map((customer: any) => {
        const temp = tempByCustomer.get(customer.id);
        const history = historyByCustomer.get(customer.id) || [];
        let permanentAgent = customer.agent || null;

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
            ...customer,
            effectiveAgentId: effectiveAgent?.id || null,
            effectiveAgent,
            temporaryAssignment: temp ? {
                id: temp.id,
                startDate: temp.startDate,
                endDate: temp.endDate,
                reason: temp.reason,
            } : null,
        };
    });
}

// GET /api/v1/customers - List all customers (paginated)
router.get('/', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const { page = '1', limit = '20', agentId, search, effectiveDate } = req.query;
    const pageNumber = parseInt(page as string);
    const limitNumber = parseInt(limit as string);
    const skip = (pageNumber - 1) * limitNumber;

    const where: any = {};
    const needsEffectiveAgent = Boolean(effectiveDate);

    // With effectiveDate, temporary reassignments can change visibility, so filter after computing effective agent.
    if (req.user?.role === 'AGENT' && !needsEffectiveAgent) {
        where.agentId = req.user.id;
    } else if (agentId && !needsEffectiveAgent) {
        where.agentId = agentId;
    }

    if (search) {
        where.OR = [
            { name: { contains: search as string, mode: 'insensitive' } },
            { reference: { contains: search as string, mode: 'insensitive' } },
            { customerCode: { contains: search as string, mode: 'insensitive' } },
        ];
    }

    const fetchedCustomersRaw = await prisma.customer.findMany({
        where,
        skip: needsEffectiveAgent ? undefined : skip,
        take: needsEffectiveAgent ? undefined : limitNumber,
        include: {
            agent: { select: { id: true, username: true } },
            // Fetch all loans so we can pick the best one (ACTIVE/OVERDUE > CLOSED)
            loans: { orderBy: { startDate: 'desc' } }
        },
        orderBy: { name: 'asc' },
    });

    // For each customer, reorder loans so the "primary" loan shown to frontend is
    // ACTIVE or OVERDUE if one exists, rather than the most-recently-dated CLOSED loan.
    const statusPriority: Record<string, number> = { ACTIVE: 0, OVERDUE: 1, INACTIVE: 2, CLOSED: 3 };
    const fetchedCustomers = fetchedCustomersRaw.map((c: any) => {
        if (!c.loans || c.loans.length <= 1) return c;
        const sorted = [...c.loans].sort((a: any, b: any) => {
            const pa = statusPriority[a.status] ?? 99;
            const pb = statusPriority[b.status] ?? 99;
            if (pa !== pb) return pa - pb;
            return new Date(b.startDate).getTime() - new Date(a.startDate).getTime();
        });
        // Keep only the primary (first) loan to preserve the original take:1 shape,
        // but now it's the ACTIVE/OVERDUE one when available.
        return { ...c, loans: [sorted[0]] };
    });

    let customers = await addEffectiveAgents(fetchedCustomers, effectiveDate as string | undefined);
    if (needsEffectiveAgent) {
        const targetAgentId = req.user?.role === 'AGENT' ? req.user.id : agentId as string | undefined;
        if (targetAgentId) customers = customers.filter((customer: any) => customer.effectiveAgentId === targetAgentId);
        const total = customers.length;
        customers = customers.slice(skip, skip + limitNumber);

        res.json({
            data: customers,
            pagination: {
                page: pageNumber,
                limit: limitNumber,
                total,
                totalPages: Math.ceil(total / limitNumber),
            },
        });
        return;
    }

    const total = await prisma.customer.count({ where });

    res.json({
        data: customers,
        pagination: {
            page: pageNumber,
            limit: limitNumber,
            total,
            totalPages: Math.ceil(total / limitNumber),
        },
    });
});

// GET /api/v1/customers/temp-reassignments - Active and future temporary assignments
router.get('/temp-reassignments', authMiddleware, async (_req: AuthRequest, res: Response): Promise<void> => {
    const today = toStartOfDay();
    const assignments = await (prisma as any).temporaryAgentAssignment.findMany({
        where: {
            status: 'ACTIVE',
            endDate: { gte: today },
        },
        include: {
            customer: { select: { id: true, name: true, customerCode: true } },
            originalAgent: { select: { id: true, username: true } },
            temporaryAgent: { select: { id: true, username: true } },
        },
        orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }]
    });
    res.json(assignments);
});

// GET /api/v1/customers/mobile-reassign-list - Permission-protected mobile reassignment table data
router.get('/mobile-reassign-list', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    if (!(await canUseMobileReassign(req))) {
        res.status(403).json({ error: 'Mobile reassignment access is not enabled for this agent' });
        return;
    }

    const today = toStartOfDay();
    const [customers, tempAssignments] = await Promise.all([
        prisma.customer.findMany({
            where: { status: 'ACTIVE' },
            include: {
                agent: { select: { id: true, username: true } },
                loans: {
                    where: { status: { in: ['ACTIVE', 'OVERDUE'] } },
                    orderBy: { startDate: 'asc' },
                },
            },
            orderBy: [{ agent: { username: 'asc' } }, { name: 'asc' }],
        }),
        (prisma as any).temporaryAgentAssignment.findMany({
            where: {
                status: 'ACTIVE',
                startDate: { lte: today },
                endDate: { gte: today },
            },
            include: {
                originalAgent: { select: { id: true, username: true } },
                temporaryAgent: { select: { id: true, username: true } },
            },
            orderBy: { createdAt: 'desc' },
        }),
    ]);

    const tempByCustomer = new Map<string, any>();
    for (const assignment of tempAssignments) {
        if (!tempByCustomer.has(assignment.customerId)) tempByCustomer.set(assignment.customerId, assignment);
    }

    res.json({
        data: customers.map((customer: any) => {
            const temp = tempByCustomer.get(customer.id);
            return {
                ...customer,
                effectiveAgentId: temp?.temporaryAgentId || customer.agentId || null,
                effectiveAgent: temp?.temporaryAgent || customer.agent || null,
                temporaryAssignment: temp ? {
                    id: temp.id,
                    originalAgentId: temp.originalAgentId,
                    originalAgent: temp.originalAgent,
                    temporaryAgentId: temp.temporaryAgentId,
                    temporaryAgent: temp.temporaryAgent,
                    startDate: temp.startDate,
                    endDate: temp.endDate,
                    reason: temp.reason,
                } : null,
            };
        }),
    });
});

// GET /api/v1/customers/:id - Get single customer
router.get('/:id', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const customer = await prisma.customer.findUnique({
        where: { id: String(req.params.id) },
        include: { agent: { select: { id: true, username: true } }, loans: true },
    });

    if (!customer) {
        res.status(404).json({ error: 'Customer not found' });
        return;
    }

    res.json(customer);
});

// POST /api/v1/customers - Create customer
router.post('/', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const { name, phone, agentId, status, reference } = req.body;

        if (!name) {
            res.status(400).json({ error: 'Name is required' });
            return;
        }

        // Generate Customer ID (CID) - C-1XXXX
        const count = await prisma.customer.count();
        const customerCode = `C-1${String(count + 1).padStart(4, '0')}`;

        const customer = await prisma.customer.create({
            data: {
                name,
                phone: phone || null,
                agentId: agentId || null,
                status: status || 'ACTIVE',
                reference: reference || null,
                customerCode,
            },
            include: { agent: { select: { id: true, username: true } } },
        });

        res.status(201).json(customer);
    } catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({ error: error.issues });
            return;
        }
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

// PUT /api/v1/customers/:id - Update customer
router.put('/:id', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const { name, reference, phone, status, agentId } = req.body;

    const customer = await prisma.customer.update({
        where: { id: String(req.params.id) },
        data: { name, reference, phone, status, agentId },
        include: { agent: { select: { id: true, username: true } } },
    });

    res.json(customer);
});

// PUT /api/v1/customers/:id/reassign - Reassign customer to a different agent
router.put('/:id/reassign', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const { agentId, reason, effectiveFrom } = req.body;

    if (agentId === undefined) {
        res.status(400).json({ error: 'agentId is required' });
        return;
    }

    const customerId = String(req.params.id);
    const existing = await prisma.customer.findUnique({ where: { id: customerId } });
    if (!existing) {
        res.status(404).json({ error: 'Customer not found' });
        return;
    }

    if (agentId && !(await isAvailableAgent(agentId))) {
        res.status(400).json({ error: 'Select an active, unblocked agent' });
        return;
    }

    const customer = await prisma.$transaction(async (tx) => {
        await (tx as any).agentAssignmentHistory.create({
            data: {
                customerId,
                fromAgentId: existing.agentId || null,
                toAgentId: agentId || null,
                assignmentType: 'PERMANENT',
                reason: reason || null,
                changedById: req.user?.id || null,
                effectiveFrom: toStartOfDay(effectiveFrom),
            }
        });

        await (tx as any).temporaryAgentAssignment.updateMany({
            where: { customerId, status: 'ACTIVE' },
            data: { status: 'CANCELLED' }
        });

        return tx.customer.update({
            where: { id: customerId },
            data: { agentId: agentId || null },
            include: { agent: { select: { id: true, username: true } } },
        });
    });

    res.json(customer);
});

// POST /api/v1/customers/:id/temp-reassign - Date-ranged temporary assignment
router.post('/:id/temp-reassign', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const { temporaryAgentId, startDate, endDate, reason } = req.body;
    const customerId = String(req.params.id);

    if (!temporaryAgentId || !startDate || !endDate) {
        res.status(400).json({ error: 'temporaryAgentId, startDate, and endDate are required' });
        return;
    }

    const start = toStartOfDay(startDate);
    const end = toStartOfDay(endDate);
    if (end < start) {
        res.status(400).json({ error: 'End date must be on or after start date' });
        return;
    }

    const customer = await prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) {
        res.status(404).json({ error: 'Customer not found' });
        return;
    }

    if (req.user?.role === 'AGENT') {
        if (!(await canUseMobileReassign(req))) {
            res.status(403).json({ error: 'Mobile reassignment access is not enabled for this agent' });
            return;
        }
    }

    if (!(await isAvailableAgent(temporaryAgentId))) {
        res.status(400).json({ error: 'Temporary agent must be active and unblocked' });
        return;
    }

    if (customer.agentId && temporaryAgentId === customer.agentId) {
        res.status(400).json({ error: 'Temporary agent must be different from the permanent agent' });
        return;
    }

    const assignment = await prisma.$transaction(async (tx) => {
        await (tx as any).temporaryAgentAssignment.updateMany({
            where: {
                customerId,
                status: 'ACTIVE',
                startDate: { lte: end },
                endDate: { gte: start },
            },
            data: { status: 'CANCELLED' },
        });

        return (tx as any).temporaryAgentAssignment.create({
            data: {
                customerId,
                originalAgentId: customer.agentId || null,
                temporaryAgentId,
                startDate: start,
                endDate: end,
                reason: reason || null,
                createdById: req.user?.id || null,
            },
            include: {
                customer: { select: { id: true, name: true, customerCode: true } },
                originalAgent: { select: { id: true, username: true } },
                temporaryAgent: { select: { id: true, username: true } },
            }
        });
    });

    await (prisma as any).agentAssignmentHistory.create({
        data: {
            customerId,
            fromAgentId: customer.agentId || null,
            toAgentId: temporaryAgentId,
            assignmentType: 'TEMPORARY',
            reason: reason || null,
            changedById: req.user?.id || null,
            effectiveFrom: start,
            effectiveTo: end,
        }
    });

    res.status(201).json(assignment);
});

// PUT /api/v1/customers/temp-reassign/:assignmentId - Extend or close temp assignment
router.put('/temp-reassign/:assignmentId', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const { endDate, status, reason } = req.body;
    const updateData: any = {};

    if (req.user?.role === 'AGENT' && !(await canUseMobileReassign(req))) {
        res.status(403).json({ error: 'Mobile reassignment access is not enabled for this agent' });
        return;
    }

    if (endDate) updateData.endDate = toStartOfDay(endDate);
    if (status) updateData.status = status;
    if (reason !== undefined) updateData.reason = reason || null;

    const assignment = await (prisma as any).temporaryAgentAssignment.update({
        where: { id: String(req.params.assignmentId) },
        data: updateData,
        include: {
            customer: { select: { id: true, name: true, customerCode: true } },
            originalAgent: { select: { id: true, username: true } },
            temporaryAgent: { select: { id: true, username: true } },
        }
    });

    res.json(assignment);
});

// DELETE /api/v1/customers/:id - Delete customer and all related data safely
router.delete('/:id', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const customerId = String(req.params.id);

        const customer = await prisma.customer.findUnique({
            where: { id: customerId },
            include: {
                loans: {
                    include: { collections: true }
                }
            }
        });
        if (!customer) {
            res.status(404).json({ error: 'Customer not found' });
            return;
        }

        // Save full snapshot to AuditLog BEFORE deleting
        await (prisma as any).auditLog.create({
            data: {
                action: 'DELETE',
                entity: 'CUSTOMER',
                entityId: customerId,
                entityName: customer.name,
                snapshot: JSON.parse(JSON.stringify(customer, (_, v) =>
                    typeof v === 'object' && v !== null && v.constructor?.name === 'Decimal' ? v.toString() : v
                )),
                deletedBy: req.user?.username || 'unknown',
            }
        });

        // Calculate total principal of all loans being deleted
        const totalLoanPrincipal = customer.loans.reduce((sum, l) => sum + Number(l.principal || 0), 0);

        await prisma.$transaction(async (tx) => {
            // Find all loans
            const loans = await tx.loan.findMany({ where: { customerId }, select: { id: true } });
            const loanIds = loans.map(l => l.id);

            // Find all collections
            const collections = await tx.collection.findMany({ where: { loanId: { in: loanIds } }, select: { id: true } });
            const collectionIds = collections.map(c => c.id);

            // Cascade delete
            await tx.collectionEdit.deleteMany({ where: { collectionId: { in: collectionIds } } });
            await tx.collection.deleteMany({ where: { loanId: { in: loanIds } } });
            await tx.disbursement.deleteMany({ where: { loanId: { in: loanIds } } });
            await tx.loan.deleteMany({ where: { customerId } });
            await (tx as any).temporaryAgentAssignment.deleteMany({ where: { customerId } });
            await (tx as any).agentAssignmentHistory.deleteMany({ where: { customerId } });

            // Finally delete customer
            await tx.customer.delete({ where: { id: customerId } });
        });

        // Deduct all deleted loans' principal from monthly_stats.json
        if (totalLoanPrincipal > 0) {
            try {
                const fs = require('fs');
                const path = require('path');
                const statsPath = path.join(__dirname, '..', 'monthly_stats.json');
                if (fs.existsSync(statsPath)) {
                    const stats = JSON.parse(fs.readFileSync(statsPath, 'utf8'));
                    for (const key of Object.keys(stats)) {
                        if (stats[key] && typeof stats[key].principal === 'number') {
                            stats[key].principal = Math.max(0, stats[key].principal - totalLoanPrincipal);
                        }
                    }
                    fs.writeFileSync(statsPath, JSON.stringify(stats, null, 2));
                }
            } catch (e) {
                console.error('monthly_stats deduction failed:', e);
            }
        }

        res.json({ success: true, message: 'Customer deleted successfully' });
    } catch (error: any) {
        console.error('Failed to delete customer:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

export default router;
