import { Router, Response } from 'express';
import { PrismaClient, Prisma } from '@chennai-finance/database';
import { authMiddleware, AuthRequest } from '../lib/auth';

const router = Router();
const prisma = new PrismaClient();

// GET /api/v1/audit-log - List all deleted records (not yet restored)
router.get('/', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    const logs = await (prisma as any).auditLog.findMany({
        where: { restored: false },
        orderBy: { createdAt: 'desc' },
        take: 200,
    });
    res.json(logs);
});

// POST /api/v1/audit-log/:id/restore - Restore a deleted record
router.post('/:id/restore', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const logId = String(req.params.id);

        const log = await (prisma as any).auditLog.findUnique({ where: { id: logId } });
        if (!log) {
            res.status(404).json({ error: 'Audit log entry not found' });
            return;
        }
        if (log.restored) {
            res.status(400).json({ error: 'This record has already been restored' });
            return;
        }

        const snap = log.snapshot as any;

        if (log.entity === 'LOAN') {
            // Re-create the loan (without collections — those are gone)
            const {
                id, customerId, loanType, principal, interestRate, totalAmount, disbursedAmount,
                dailyCollection, emiAmount, emiOverridden, tenureDays, tenureMonths,
                startDate, endDate, emiDueDate, balance, status, loanCategory,
                collectionStartDate, followUpDays, accountCode,
                rentalAmount, rentalDueDate, propertyReference, leaseStartDate, leaseEndDate, rentalAdvanceDeposit,
                chitValue, monthlyContribution, chitDueDate, chitGroupId, auctionWon,
            } = snap;

            await prisma.loan.create({
                data: {
                    id,
                    customerId,
                    loanType,
                    principal: new Prisma.Decimal(principal),
                    interestRate: new Prisma.Decimal(interestRate || 0),
                    totalAmount: new Prisma.Decimal(totalAmount || principal),
                    disbursedAmount: new Prisma.Decimal(disbursedAmount || principal),
                    dailyCollection: dailyCollection ? new Prisma.Decimal(dailyCollection) : null,
                    emiAmount: emiAmount ? new Prisma.Decimal(emiAmount) : null,
                    emiOverridden: emiOverridden || false,
                    tenureDays: tenureDays || null,
                    tenureMonths: tenureMonths || null,
                    startDate: startDate ? new Date(startDate) : new Date(),
                    endDate: endDate ? new Date(endDate) : null,
                    emiDueDate: emiDueDate || null,
                    balance: new Prisma.Decimal(balance || principal),
                    status: status || 'ACTIVE',
                    loanCategory: loanCategory || null,
                    collectionStartDate: collectionStartDate || null,
                    followUpDays: followUpDays || null,
                    accountCode: accountCode || null,
                    rentalAmount: rentalAmount ? new Prisma.Decimal(rentalAmount) : null,
                    rentalDueDate: rentalDueDate || null,
                    propertyReference: propertyReference || null,
                    leaseStartDate: leaseStartDate ? new Date(leaseStartDate) : null,
                    leaseEndDate: leaseEndDate ? new Date(leaseEndDate) : null,
                    rentalAdvanceDeposit: rentalAdvanceDeposit ? new Prisma.Decimal(rentalAdvanceDeposit) : null,
                    chitValue: chitValue ? new Prisma.Decimal(chitValue) : null,
                    monthlyContribution: monthlyContribution ? new Prisma.Decimal(monthlyContribution) : null,
                    chitDueDate: chitDueDate || null,
                    chitGroupId: chitGroupId || null,
                    auctionWon: auctionWon || false,
                }
            });

            // Add the principal back to monthly_stats.json
            const loanPrincipal = Number(principal || 0);
            if (loanPrincipal > 0) {
                try {
                    const fs = require('fs');
                    const path = require('path');
                    const statsPath = path.join(__dirname, '..', 'monthly_stats.json');
                    if (fs.existsSync(statsPath)) {
                        const stats = JSON.parse(fs.readFileSync(statsPath, 'utf8'));
                        for (const key of Object.keys(stats)) {
                            if (stats[key] && typeof stats[key].principal === 'number') {
                                stats[key].principal += loanPrincipal;
                            }
                        }
                        fs.writeFileSync(statsPath, JSON.stringify(stats, null, 2));
                    }
                } catch (e) {
                    console.error('monthly_stats restore failed:', e);
                }
            }

        } else if (log.entity === 'CUSTOMER') {
            const { id, name, phone, agentId, status, reference, customerCode, loans } = snap;

            // Re-create the customer
            await prisma.customer.create({
                data: {
                    id,
                    name,
                    phone: phone || null,
                    agentId: agentId || null,
                    status: status || 'ACTIVE',
                    reference: reference || null,
                    customerCode: customerCode || null,
                }
            });

            // Re-create all loans
            let restoredPrincipalTotal = 0;
            if (loans && loans.length > 0) {
                for (const loanSnap of loans) {
                    try {
                        await prisma.loan.create({
                            data: {
                                id: loanSnap.id,
                                customerId: id,
                                loanType: loanSnap.loanType,
                                principal: new Prisma.Decimal(loanSnap.principal),
                                interestRate: new Prisma.Decimal(loanSnap.interestRate || 0),
                                totalAmount: new Prisma.Decimal(loanSnap.totalAmount || loanSnap.principal),
                                disbursedAmount: new Prisma.Decimal(loanSnap.disbursedAmount || loanSnap.principal),
                                dailyCollection: loanSnap.dailyCollection ? new Prisma.Decimal(loanSnap.dailyCollection) : null,
                                emiAmount: loanSnap.emiAmount ? new Prisma.Decimal(loanSnap.emiAmount) : null,
                                emiOverridden: loanSnap.emiOverridden || false,
                                tenureDays: loanSnap.tenureDays || null,
                                tenureMonths: loanSnap.tenureMonths || null,
                                startDate: loanSnap.startDate ? new Date(loanSnap.startDate) : new Date(),
                                endDate: loanSnap.endDate ? new Date(loanSnap.endDate) : null,
                                emiDueDate: loanSnap.emiDueDate || null,
                                balance: new Prisma.Decimal(loanSnap.balance || loanSnap.principal),
                                status: loanSnap.status || 'ACTIVE',
                                loanCategory: loanSnap.loanCategory || null,
                                collectionStartDate: loanSnap.collectionStartDate || null,
                                followUpDays: loanSnap.followUpDays || null,
                                accountCode: loanSnap.accountCode || null,
                            }
                        });
                        restoredPrincipalTotal += Number(loanSnap.principal || 0);
                    } catch (loanError) {
                        console.error('Failed to restore loan:', loanSnap.id, loanError);
                    }
                }
            }

            // Add back all restored loan principals to monthly_stats
            if (restoredPrincipalTotal > 0) {
                try {
                    const fs = require('fs');
                    const path = require('path');
                    const statsPath = path.join(__dirname, '..', 'monthly_stats.json');
                    if (fs.existsSync(statsPath)) {
                        const stats = JSON.parse(fs.readFileSync(statsPath, 'utf8'));
                        for (const key of Object.keys(stats)) {
                            if (stats[key] && typeof stats[key].principal === 'number') {
                                stats[key].principal += restoredPrincipalTotal;
                            }
                        }
                        fs.writeFileSync(statsPath, JSON.stringify(stats, null, 2));
                    }
                } catch (e) {
                    console.error('monthly_stats restore failed:', e);
                }
            }
        }

        // Mark audit log as restored
        await (prisma as any).auditLog.update({
            where: { id: logId },
            data: { restored: true, restoredAt: new Date() }
        });

        res.json({ success: true, message: `${log.entity} restored successfully` });
    } catch (error: any) {
        console.error('Restore failed:', error);
        res.status(500).json({ error: 'Restore failed: ' + error.message });
    }
});

// DELETE /api/v1/audit-log/:id - Permanently delete an audit log record
router.delete('/:id', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const logId = String(req.params.id);

        const log = await (prisma as any).auditLog.findUnique({ where: { id: logId } });
        if (!log) {
            res.status(404).json({ error: 'Audit log entry not found' });
            return;
        }

        await (prisma as any).auditLog.delete({ where: { id: logId } });

        res.json({ success: true, message: `Record deleted permanently` });
    } catch (error: any) {
        console.error('Delete permanently failed:', error);
        res.status(500).json({ error: 'Delete permanently failed: ' + error.message });
    }
});

export default router;
