import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { Request, Response, NextFunction } from 'express';
import { PrismaClient, User } from '@chennai-finance/database';

const prisma = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || 'fallback-secret';

export interface AuthRequest extends Request {
    user?: User;
}

export const hashPassword = async (password: string): Promise<string> => {
    return bcrypt.hash(password, 10);
};

export const comparePassword = async (password: string, hash: string): Promise<boolean> => {
    return bcrypt.compare(password, hash);
};

export const generateToken = (userId: string, role: string): string => {
    return jwt.sign({ userId, role }, JWT_SECRET, { expiresIn: '24h' });
};

export const verifyToken = (token: string): { userId: string; role: string } | null => {
    try {
        return jwt.verify(token, JWT_SECRET) as { userId: string; role: string };
    } catch {
        return null;
    }
};

async function isUserDisabled(userId: string): Promise<boolean> {
    try {
        const rows = await prisma.$queryRawUnsafe<Array<{ isBlocked: boolean; isDeleted: boolean }>>(
            'SELECT "isBlocked", "isDeleted" FROM "User" WHERE id = $1',
            userId
        );
        return Boolean(rows[0]?.isBlocked || rows[0]?.isDeleted);
    } catch (error: any) {
        if (error?.code === '42703' || String(error?.message || '').includes('isBlocked') || String(error?.message || '').includes('isDeleted')) {
            return false;
        }
        throw error;
    }
}

export const authMiddleware = async (
    req: AuthRequest,
    res: Response,
    next: NextFunction
): Promise<void> => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
    }

    const token = authHeader.split(' ')[1];
    const decoded = verifyToken(token);

    if (!decoded) {
        res.status(401).json({ error: 'Invalid token' });
        return;
    }

    const user = await prisma.user.findUnique({ where: { id: decoded.userId } });

    if (!user) {
        res.status(401).json({ error: 'User not found' });
        return;
    }

    if (await isUserDisabled(decoded.userId)) {
        res.status(403).json({ error: 'Account blocked. Contact admin.' });
        return;
    }

    req.user = user;
    next();
};
