import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import { PrismaClient } from '@chennai-finance/database';
import authRoutes from './routes/auth';
import customerRoutes from './routes/customers';
import loanRoutes from './routes/loans';
import collectionRoutes from './routes/collections';
import auditLogRoutes from './routes/auditlog';
import path from 'path';

// Load env: Docker container uses /app/.env, local dev uses ../../.env
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const app = express();
app.set('trust proxy', 1); // Fixes rate limit "ERR_ERL_UNEXPECTED_X_FORWARDED_FOR" behind reverse proxies
const prisma = new PrismaClient();
const port = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

// Request logging
app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
    next();
});

// Rate Limiting
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    limit: 500, // Limit each IP to 500 requests per window
    standardHeaders: true,
    legacyHeaders: false,
    message: 'Too many requests from this IP, please try again after 15 minutes',
});
app.use(limiter);

// Health check
app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// API v1 routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/customers', customerRoutes);
app.use('/api/v1/loans', loanRoutes);
app.use('/api/v1/collections', collectionRoutes);
app.use('/api/v1/audit-log', auditLogRoutes);

app.listen(port, () => {
    console.log(`🚀 Server ready at: http://localhost:${port}`);
});
