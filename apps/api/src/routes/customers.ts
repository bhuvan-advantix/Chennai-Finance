import { Router, Request, Response } from 'express';
import { PrismaClient } from '@chennai-finance/database';
import { authMiddleware, AuthRequest } from '../lib/auth';
import { z } from 'zod';
import { CreateCustomerSchema, UpdateCustomerSchema } from '../validators';

const router = Router();
const prisma = new PrismaClient();

// GET /api/v1/customers - List all customers (paginated)
router.get('/', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const { page = '1', limit = '20', agentId, search } = req.query;
    const skip = (parseInt(page as string) - 1) * parseInt(limit as string);

    const where: any = {};

    // If agent, only show their assigned customers
    if (req.user?.role === 'AGENT') {
        where.agentId = req.user.id;
    } else if (agentId) {
        where.agentId = agentId;
    }

    if (search) {
        where.OR = [
            { name: { contains: search as string, mode: 'insensitive' } },
            { reference: { contains: search as string, mode: 'insensitive' } },
            { customerCode: { contains: search as string, mode: 'insensitive' } },
        ];
    }

    const [customers, total] = await Promise.all([
        prisma.customer.findMany({
            where,
            skip,
            take: parseInt(limit as string),
            include: {
                agent: { select: { id: true, username: true } },
                loans: { where: { status: { in: ['ACTIVE', 'OVERDUE'] } } }
            },
            orderBy: { name: 'asc' },
        }),
        prisma.customer.count({ where }),
    ]);

    res.json({
        data: customers,
        pagination: {
            page: parseInt(page as string),
            limit: parseInt(limit as string),
            total,
            totalPages: Math.ceil(total / parseInt(limit as string)),
        },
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
    const { agentId } = req.body;

    if (!agentId) {
        res.status(400).json({ error: 'agentId is required' });
        return;
    }

    const customer = await prisma.customer.update({
        where: { id: String(req.params.id) },
        data: { agentId },
        include: { agent: { select: { id: true, username: true } } },
    });

    res.json(customer);
});

export default router;
