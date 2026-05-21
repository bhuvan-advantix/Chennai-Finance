import { Router, Request, Response } from 'express';
import { PrismaClient } from '@chennai-finance/database';
import { authMiddleware, AuthRequest, hashPassword, comparePassword, generateToken } from '../lib/auth';
import { randomBytes } from 'crypto';

const router = Router();
const prisma = new PrismaClient();

async function getMobileReassignAccess(userId: string): Promise<boolean> {
    const rows = await prisma.$queryRawUnsafe<Array<{ canMobileReassign: boolean }>>(
        'SELECT "canMobileReassign" FROM "User" WHERE id = $1',
        userId
    );
    return Boolean(rows[0]?.canMobileReassign);
}

function canManageUsers(req: AuthRequest): boolean {
    return req.user?.role === 'ADMIN' || req.user?.role === 'OWNER';
}

function isMissingBlockedColumn(error: any): boolean {
    const message = String(error?.message || '');
    return error?.code === '42703' || message.includes('isBlocked') || message.includes('isDeleted') || message.includes('deletedAt');
}

async function ensureAccountStatusColumns() {
    await prisma.$executeRawUnsafe('ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "isBlocked" BOOLEAN NOT NULL DEFAULT false');
    await prisma.$executeRawUnsafe('ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "isDeleted" BOOLEAN NOT NULL DEFAULT false');
    await prisma.$executeRawUnsafe('ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3)');
}

async function getSafeUser(userId: string) {
    try {
        const users = await prisma.$queryRawUnsafe<Array<{
            id: string;
            username: string;
            role: string;
            canMobileReassign: boolean;
            isBlocked: boolean;
            isDeleted: boolean;
        }>>(
            'SELECT id, username, role, "canMobileReassign", "isBlocked", "isDeleted" FROM "User" WHERE id = $1',
            userId
        );
        return users[0] || null;
    } catch (error: any) {
        if (!isMissingBlockedColumn(error)) throw error;
        await ensureAccountStatusColumns();
        const users = await prisma.$queryRawUnsafe<Array<{
            id: string;
            username: string;
            role: string;
            canMobileReassign: boolean;
            isBlocked: boolean;
            isDeleted: boolean;
        }>>(
            'SELECT id, username, role, "canMobileReassign", "isBlocked", "isDeleted" FROM "User" WHERE id = $1',
            userId
        );
        return users[0] || null;
    }
}

async function getSafeUsers() {
    try {
        return await prisma.$queryRawUnsafe(
            'SELECT id, username, role, "canMobileReassign", "isBlocked", "isDeleted" FROM "User" WHERE "isDeleted" = false ORDER BY role ASC, username ASC'
        );
    } catch (error: any) {
        if (!isMissingBlockedColumn(error)) throw error;
        await ensureAccountStatusColumns();
        const users = await prisma.$queryRawUnsafe<Array<{
            id: string;
            username: string;
            role: string;
            canMobileReassign: boolean;
            isBlocked: boolean;
            isDeleted: boolean;
        }>>(
            'SELECT id, username, role, "canMobileReassign", "isBlocked", "isDeleted" FROM "User" WHERE "isDeleted" = false ORDER BY role ASC, username ASC'
        );
        return users;
    }
}

async function getAgentUsageCounts(userId: string) {
    const [
        assignedCustomers,
        collections,
        collectionEdits,
        permanentAssignmentHistory,
        temporaryAssignments,
        reconciliations,
    ] = await Promise.all([
        prisma.customer.count({ where: { agentId: userId } }),
        prisma.collection.count({
            where: {
                OR: [
                    { collectedById: userId },
                    { assignedAgentIdAtCollection: userId },
                ],
            },
        }),
        (prisma as any).collectionEdit.count({ where: { editedById: userId } }),
        (prisma as any).agentAssignmentHistory.count({
            where: {
                OR: [
                    { fromAgentId: userId },
                    { toAgentId: userId },
                    { changedById: userId },
                ],
            },
        }),
        (prisma as any).temporaryAgentAssignment.count({
            where: {
                OR: [
                    { originalAgentId: userId },
                    { temporaryAgentId: userId },
                    { createdById: userId },
                ],
            },
        }),
        (prisma as any).reconciliation.count({
            where: {
                OR: [
                    { agentId: userId },
                    { reconciledBy: userId },
                ],
            },
        }),
    ]);

    return {
        assignedCustomers,
        collections,
        collectionEdits,
        permanentAssignmentHistory,
        temporaryAssignments,
        reconciliations,
    };
}

function hasAgentUsage(counts: Record<string, number>): boolean {
    return Object.values(counts).some(count => count > 0);
}

// POST /api/v1/auth/login
router.post('/login', async (req: Request, res: Response): Promise<void> => {
    const { username, password, pin } = req.body;

    if (!username || (!password && !pin)) {
        res.status(400).json({ error: 'Username and password/PIN required' });
        return;
    }

    const user = await prisma.user.findUnique({ where: { username } });

    if (!user) {
        res.status(401).json({ error: 'Invalid credentials' });
        return;
    }

    const safeUser = await getSafeUser(user.id);
    if (safeUser?.isBlocked || safeUser?.isDeleted) {
        res.status(403).json({ error: 'Account blocked. Contact admin.' });
        return;
    }

    let isValid = false;

    if (user.role === 'AGENT') {
        if (!pin || !user.pinHash) {
            res.status(401).json({ error: 'Agents must log in with PIN' });
            return;
        }
        isValid = await comparePassword(pin, user.pinHash);
    } else {
        if (!password) {
            res.status(401).json({ error: 'Password required' });
            return;
        }
        isValid = await comparePassword(password, user.passwordHash);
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

// POST /api/v1/auth/register - Admin creates an agent account
router.post('/register', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    if (!canManageUsers(req)) {
        res.status(403).json({ error: 'Admin access required' });
        return;
    }

    const { username, password, pin, role } = req.body;
    const requestedRole = role || 'AGENT';

    if (!username) {
        res.status(400).json({ error: 'Username is required' });
        return;
    }

    if (requestedRole === 'AGENT' && !pin) {
        res.status(400).json({ error: 'PIN is required for agents' });
        return;
    }

    if (requestedRole !== 'AGENT' && !password) {
        res.status(400).json({ error: 'Password is required' });
        return;
    }

    if (requestedRole !== 'AGENT' && password.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters' });
        return;
    }

    if (requestedRole === 'AGENT' && !/^\d{4,6}$/.test(pin)) {
        res.status(400).json({ error: 'PIN must be 4 to 6 digits' });
        return;
    }

    const existing = await prisma.user.findUnique({ where: { username } });
    if (existing) {
        res.status(409).json({ error: 'Username already exists' });
        return;
    }

    const passwordHash = await hashPassword(
        requestedRole === 'AGENT' ? randomBytes(32).toString('hex') : password
    );
    const pinHash = requestedRole === 'AGENT' ? await hashPassword(pin) : null;

    const user = await prisma.user.create({
        data: {
            username,
            passwordHash,
            pinHash,
            role: requestedRole,
        },
    });

    res.status(201).json({
        id: user.id,
        username: user.username,
        role: user.role,
        canMobileReassign: false,
        isBlocked: false,
        isDeleted: false,
    });
});

// GET /api/v1/auth/users - List all users (for agent assignment)
router.get('/users', authMiddleware, async (_req: AuthRequest, res: Response): Promise<void> => {
    res.json(await getSafeUsers());
});

// GET /api/v1/auth/me - Current logged-in user and permissions
router.get('/me', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const canMobileReassign = req.user?.id ? await getMobileReassignAccess(req.user.id) : false;
    res.json({
        id: req.user?.id,
        username: req.user?.username,
        role: req.user?.role,
        canMobileReassign,
        isBlocked: false,
        isDeleted: false,
    });
});

// PATCH /api/v1/auth/users/:id/account - Admin updates login, password, pin, or block status
router.patch('/users/:id/account', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    if (!canManageUsers(req)) {
        res.status(403).json({ error: 'Admin access required' });
        return;
    }

    const userId = String(req.params.id);
    const { username, password, pin, isBlocked } = req.body || {};

    const existing = await prisma.user.findUnique({ where: { id: userId } });
    if (!existing) {
        res.status(404).json({ error: 'User not found' });
        return;
    }
    const safeExisting = await getSafeUser(userId);
    if (safeExisting?.isDeleted) {
        res.status(404).json({ error: 'User not found' });
        return;
    }

    const isLoginEdit = typeof username === 'string';
    if (isLoginEdit) {
        if (existing.role === 'AGENT') {
            if (!pin || typeof pin !== 'string') {
                res.status(400).json({ error: 'Mobile PIN is required when editing an agent login' });
                return;
            }
        } else if (!password || typeof password !== 'string') {
            res.status(400).json({ error: 'Password is required when editing login details' });
            return;
        }
    }

    const updates: string[] = [];
    const params: any[] = [];

    if (typeof username === 'string') {
        const nextUsername = username.trim();
        if (!nextUsername) {
            res.status(400).json({ error: 'Username is required' });
            return;
        }

        const duplicate = await prisma.user.findFirst({
            where: { username: nextUsername, NOT: { id: userId } },
            select: { id: true },
        });
        if (duplicate) {
            res.status(409).json({ error: 'Username already exists' });
            return;
        }

        await ensureAccountStatusColumns();
        params.push(nextUsername);
        updates.push(`username = $${params.length}`);
        params.push(false);
        updates.push(`"isDeleted" = $${params.length}`);
        params.push(null);
        updates.push(`"deletedAt" = $${params.length}`);
    }

    if (existing.role !== 'AGENT' && typeof password === 'string' && password.length > 0) {
        if (password.length < 6) {
            res.status(400).json({ error: 'Password must be at least 6 characters' });
            return;
        }
        params.push(await hashPassword(password));
        updates.push(`"passwordHash" = $${params.length}`);
    }

    if (typeof pin === 'string' && pin.length > 0) {
        if (!/^\d{4,6}$/.test(pin)) {
            res.status(400).json({ error: 'PIN must be 4 to 6 digits' });
            return;
        }
        params.push(await hashPassword(pin));
        updates.push(`"pinHash" = $${params.length}`);
    }

    if (typeof isBlocked === 'boolean') {
        if (isBlocked && userId === req.user?.id) {
            res.status(400).json({ error: 'You cannot block your own account' });
            return;
        }
        await ensureAccountStatusColumns();
        params.push(isBlocked);
        updates.push(`"isBlocked" = $${params.length}`);
    }

    if (updates.length === 0) {
        const user = await getSafeUser(userId);
        res.json(user);
        return;
    }

    params.push(userId);
    await prisma.$executeRawUnsafe(
        `UPDATE "User" SET ${updates.join(', ')}, "updatedAt" = NOW() WHERE id = $${params.length}`,
        ...params
    );

    const user = await getSafeUser(userId);
    res.json(user);
});

// PATCH /api/v1/auth/users/:id/mobile-reassign - Admin toggles mobile reassignment access
router.patch('/users/:id/mobile-reassign', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    if (!canManageUsers(req)) {
        res.status(403).json({ error: 'Admin access required' });
        return;
    }

    const canMobileReassign = Boolean(req.body?.canMobileReassign);
    await prisma.$executeRawUnsafe(
        'UPDATE "User" SET "canMobileReassign" = $1, "updatedAt" = NOW() WHERE id = $2',
        canMobileReassign,
        String(req.params.id)
    );
    res.json(await getSafeUser(String(req.params.id)));
});

// DELETE /api/v1/auth/users/:id - Admin removes agent login without deleting historical data
router.delete('/users/:id', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    if (!canManageUsers(req)) {
        res.status(403).json({ error: 'Admin access required' });
        return;
    }

    const userId = String(req.params.id);
    if (userId === req.user?.id) {
        res.status(400).json({ error: 'You cannot delete the account you are currently using' });
        return;
    }

    const existing = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, username: true, role: true },
    });
    if (!existing) {
        res.status(404).json({ error: 'User not found' });
        return;
    }

    if (existing.role !== 'AGENT') {
        res.status(400).json({ error: 'Only agent accounts can be deleted here' });
        return;
    }

    const safeExisting = await getSafeUser(userId);
    if (safeExisting?.isDeleted) {
        res.json({ success: true, id: userId, archived: true });
        return;
    }

    const usage = await getAgentUsageCounts(userId);
    if (!hasAgentUsage(usage)) {
        await prisma.user.delete({ where: { id: userId } });
        res.json({ success: true, id: userId, deleted: true });
        return;
    }

    await ensureAccountStatusColumns();
    await prisma.$executeRawUnsafe(
        'UPDATE "User" SET "isDeleted" = true, "isBlocked" = true, "canMobileReassign" = false, "deletedAt" = NOW(), "updatedAt" = NOW() WHERE id = $1',
        userId
    );
    res.json({ success: true, id: userId, archived: true, usage });
});

export default router;
