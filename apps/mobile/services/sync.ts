import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import { getDB } from '../lib/db';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import { API_URL } from '../lib/config';

const localDateISO = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export const SyncService = {
    getHeaders: async () => {
        let token;
        if (Platform.OS === 'web') {
            token = localStorage.getItem('token');
        } else {
            token = await SecureStore.getItemAsync('token');
        }
        return { Authorization: `Bearer ${token}` };
    },

    pullData: async () => {
        try {
            const headers = await SyncService.getHeaders();
            const db = await getDB();

            // Fetch Customers, Loans, AND Collections from backend
            const today = localDateISO();
            const timeoutCfg = { timeout: 20000, headers };
            const [customersRes, loansRes, collectionsRes] = await Promise.all([
                axios.get(`${API_URL}/customers?limit=500&effectiveDate=${today}`, timeoutCfg),
                axios.get(`${API_URL}/loans?status=ACTIVE,OVERDUE&limit=500&effectiveDate=${today}`, timeoutCfg),
                axios.get(`${API_URL}/collections?date=${today}&limit=500`, timeoutCfg)
            ]);

            const fetchedCustomers = customersRes.data.data || customersRes.data || [];
            const loans = loansRes.data.data || loansRes.data || [];
            const collections = collectionsRes.data.data || collectionsRes.data || [];
            const customerMap = new Map<string, any>();
            for (const c of fetchedCustomers) customerMap.set(c.id, c);
            for (const l of loans) {
                if (l.customer?.id) customerMap.set(l.customer.id, l.customer);
            }
            const customers = Array.from(customerMap.values());

            // Bulk Insert/Replace
            await db.withTransactionAsync(async () => {
                // Clear existing data (Full Refresh Strategy for loans/customers)
                await db.runAsync('DELETE FROM loans');
                await db.runAsync('DELETE FROM customers');

                // CRITICAL FIX: Only delete SYNCED collections, never PENDING ones!
                // Also, the WebDB mock doesn't support complex WHERE clauses, so we simplify.
                // We'll delete ALL synced collections and re-insert from server.
                await db.runAsync('DELETE FROM collections WHERE status = ?', ['SYNCED']);

                for (const c of customers) {
                    await db.runAsync(
                        'INSERT INTO customers (id, name, phone, agentId, status, category, agentName, customerCode, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                        [c.id, c.name, c.phone, c.effectiveAgentId || c.agentId || null, c.status, c.category, c.effectiveAgent?.username || c.agent?.username || 'N/A', c.customerCode || null, c.updatedAt]
                    );
                }

                for (const l of loans) {
                    await db.runAsync(
                        'INSERT INTO loans (id, customerId, totalAmount, balance, type, emiAmount, dailyCollection, status, accountCode) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                        [l.id || null, l.customerId || null, l.totalAmount || null, l.balance || null, l.loanType || null, l.emiAmount || null, l.dailyCollection || null, l.status || null, l.accountCode || null]
                    );
                }

                for (const col of collections) {
                    await db.runAsync(
                        'INSERT OR IGNORE INTO collections (id, loanId, amount, cycle, collectedAt, status) VALUES (?, ?, ?, ?, ?, ?)',
                        [col.id || null, col.loanId || null, col.amount || null, col.cycle || 'MORNING', col.collectedAt || null, 'SYNCED']
                    );
                }
            });

            console.log(`[PULL SYNC] Fetched: ${customers.length} customers, ${loans.length} loans, ${collections.length} collections for date ${today}`);
            if (collections.length > 0) {
                console.log(`[PULL SYNC] First collection: ${JSON.stringify(collections[0])}`);
            }
            return { success: true, customers: customers.length, loans: loans.length, collections: collections.length };

        } catch (error: any) {
            console.error("Pull Sync Failed", error);
            const msg = error.code === 'ECONNABORTED' ? "Network timeout pulling data." : (error.message || "Unknown error");
            throw new Error("Pull Error: " + msg);
        }
    },

    pushData: async () => {
        try {
            const headers = await SyncService.getHeaders();
            const db = await getDB();

            // Get Pending Collections
            const pending = await db.getAllAsync('SELECT * FROM collections WHERE status = ?', ['PENDING']);

            if (pending.length === 0) return { success: true, count: 0 };

            console.log(`[PUSH SYNC] Found ${pending.length} pending items to push`);

            // Push individually or bulk. Using individual for now to reuse backend endpoint
            for (const item of pending as any[]) {
                try {
                    console.log(`[PUSH SYNC] Pushing item ${item.id} (Amount: ${item.amount}, Cycle: ${item.cycle})`);
                    await axios.post(`${API_URL}/collections`, {
                        loanId: item.loanId,
                        amount: item.amount,
                        cycle: item.cycle || 'MORNING',
                        date: item.collectedAt // Backend should expect ISO string
                    }, { headers, timeout: 15000 });

                    // Mark as Synced
                    await db.runAsync('UPDATE collections SET status = ? WHERE id = ?', ['SYNCED', item.id || null]);
                    console.log(`[PUSH SYNC] Success for ${item.id}`);
                } catch (err: any) {
                    console.error(`Failed to push collection ${item.id}`, err.response?.data || err.message);
                    // Continue to next item
                }
            }

            return { success: true, count: pending.length };

        } catch (error: any) {
            console.error("Push Sync Failed", error);
            const msg = error.code === 'ECONNABORTED' ? "Network timeout pushing data." : (error.message || "Unknown error");
            throw new Error("Push Error: " + msg);
        }
    },

    recordCollection: async (loanId: string, amount: number, cycle: 'MORNING' | 'EVENING') => {
        const db = await getDB();
        const today = localDateISO();

        // Check for existing collection for this loan, cycle, and today
        const existingList = await db.getAllAsync(
            'SELECT * FROM collections WHERE loanId = ? AND cycle = ? AND collectedAt LIKE ?',
            [loanId, cycle, `${today}%`]
        );
        const existing = existingList.length > 0 ? existingList[0] : null;

        if (existing) {
            // Update existing & adjust loan balance by difference
            const difference = Number(amount) - Number((existing as any).amount);
            const date = new Date().toISOString();

            await db.runAsync(
                'UPDATE collections SET amount = ?, status = ?, collectedAt = ? WHERE id = ?',
                [amount, 'PENDING', date, (existing as any).id]
            );

            await db.runAsync(
                'UPDATE loans SET balance = balance - ? WHERE id = ?',
                [difference, loanId]
            );

            return (existing as any).id;
        } else {
            // Create new
            const id = Crypto.randomUUID();
            const date = new Date().toISOString();

            await db.runAsync(
                'INSERT INTO collections (id, loanId, amount, cycle, collectedAt, status) VALUES (?, ?, ?, ?, ?, ?)',
                [id || null, loanId || null, amount || 0, cycle || 'MORNING', date || null, 'PENDING']
            );

            await db.runAsync(
                'UPDATE loans SET balance = balance - ? WHERE id = ?',
                [amount || 0, loanId || null]
            );

            return id;
        }
    }
};
