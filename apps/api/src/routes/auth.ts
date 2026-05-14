import { Router, Request, Response } from 'express';
import { PrismaClient } from '@chennai-finance/database';
import { authMiddleware, AuthRequest, hashPassword, comparePassword, generateToken } from '../lib/auth';

const router = Router();
const prisma = new PrismaClient();

async function getMobileReassignAccess(userId: string): Promise<boolean> {
    const rows = await prisma.$queryRawUnsafe<Array<{ canMobileReassign: boolean }>>(
        'SELECT "canMobileReassign" FROM "User" WHERE id = $1',
        userId
    );
    return Boolean(rows[0]?.canMobileReassign);
}

// POST /api/v1/auth/login
router.post('/login', async (req: Request, res: Response): Promise<void> => {
    const { username, password, pin } = req.body;

    if (!username || (!password && !pin)) {
        res.status(400).json({ error: 'Username and password/pin required' });
        return;
    }

    const user = await prisma.user.findUnique({ where: { username } });

    if (!user) {
        res.status(401).json({ error: 'Invalid credentials' });
        return;
    }

    let isValid = false;

    if (password) {
        isValid = await comparePassword(password, user.passwordHash);
    } else if (pin && user.pinHash) {
        isValid = await comparePassword(pin, user.pinHash);
    }

    if (!isValid) {
        res.status(401).json({ error: 'Invalid credentials' });
        return;
    }

    const token = generateToken(user.id, user.role);
    const canMobileReassign = await getMobileReassignAccess(user.id);

    res.json({
        token,
        user: {
            id: user.id,
            username: user.username,
            role: user.role,
            canMobileReassign,
        },
    });
});

// POST /api/v1/auth/register (Admin only - for initial setup)
router.post('/register', async (req: Request, res: Response): Promise<void> => {
    const { username, password, pin, role } = req.body;

    if (!username || !password) {
        res.status(400).json({ error: 'Username and password required' });
        return;
    }

    const existing = await prisma.user.findUnique({ where: { username } });
    if (existing) {
        res.status(409).json({ error: 'Username already exists' });
        return;
    }

    const passwordHash = await hashPassword(password);
    const pinHash = pin ? await hashPassword(pin) : null;

    const user = await prisma.user.create({
        data: {
            username,
            passwordHash,
            pinHash,
            role: role || 'AGENT',
        },
    });

    res.status(201).json({
        id: user.id,
        username: user.username,
        role: user.role,
    });
});

// GET /api/v1/auth/users - List all users (for agent assignment)
router.get('/users', async (req: Request, res: Response): Promise<void> => {
    const users = await prisma.$queryRawUnsafe(
        'SELECT id, username, role, "canMobileReassign" FROM "User" ORDER BY username ASC'
    );
    res.json(users);
});

// GET /api/v1/auth/me - Current logged-in user and permissions
router.get('/me', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const canMobileReassign = req.user?.id ? await getMobileReassignAccess(req.user.id) : false;
    res.json({
        id: req.user?.id,
        username: req.user?.username,
        role: req.user?.role,
        canMobileReassign,
    });
});

// PATCH /api/v1/auth/users/:id/mobile-reassign - Admin toggles mobile reassignment access
router.patch('/users/:id/mobile-reassign', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    if (req.user?.role !== 'ADMIN' && req.user?.role !== 'OWNER') {
        res.status(403).json({ error: 'Admin access required' });
        return;
    }

    const canMobileReassign = Boolean(req.body?.canMobileReassign);
    await prisma.$executeRawUnsafe(
        'UPDATE "User" SET "canMobileReassign" = $1, "updatedAt" = NOW() WHERE id = $2',
        canMobileReassign,
        String(req.params.id)
    );
    const users = await prisma.$queryRawUnsafe<Array<{ id: string; username: string; role: string; canMobileReassign: boolean }>>(
        'SELECT id, username, role, "canMobileReassign" FROM "User" WHERE id = $1',
        String(req.params.id)
    );
    res.json(users[0]);
});

export default router;
