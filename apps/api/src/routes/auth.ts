import { Router, Request, Response } from 'express';
import { PrismaClient } from '@chennai-finance/database';
import { hashPassword, comparePassword, generateToken } from '../lib/auth';

const router = Router();
const prisma = new PrismaClient();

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

    res.json({
        token,
        user: {
            id: user.id,
            username: user.username,
            role: user.role,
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
    const users = await prisma.user.findMany({
        select: { id: true, username: true, role: true }
    });
    res.json(users);
});

export default router;
