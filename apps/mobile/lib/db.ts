import { Platform } from 'react-native';
import localforage from 'localforage';

// Inteface for DB operations to unify Web/Native
interface IDB {
  runAsync: (sql: string, args?: any[]) => Promise<any>;
  getAllAsync: (sql: string, args?: any[]) => Promise<any[]>;
  execAsync: (sql: string) => Promise<void>;
  withTransactionAsync: (callback: () => Promise<void>) => Promise<void>;
}

// Web Mock DB using LocalForage (Key-Value Store simulated as SQL-ish)
// NOTE: This is a hacky mock for MVP web preview. 
// Real app should use sql.js or proper web-sqlite if complex queries are needed.
class WebDB implements IDB {
  async execAsync(sql: string) {
    console.log("WebDB exec:", sql); // No-op for schema creation
  }

  async runAsync(sql: string, args: any[] = []) {
    // Very basic mocking for Insert/Update/Delete
    const tableMatch = sql.match(/INSERT INTO (\w+)/i) || sql.match(/UPDATE (\w+)/i) || sql.match(/DELETE FROM (\w+)/i);
    const table = tableMatch ? tableMatch[1] : 'unknown';

    console.log(`WebDB run [${table}]:`, sql, args);

    if (sql.includes('DELETE FROM')) {
      let list = await localforage.getItem<string[]>(`${table}_ids`);
      if (!Array.isArray(list)) list = [];

      // Check if we have a status filter (e.g., DELETE FROM collections WHERE status = ?)
      if (sql.includes('status = ?') && args.length > 0) {
        const statusToDelete = args[0];
        const newList: string[] = [];

        for (const id of list) {
          const item = await localforage.getItem<any>(`${table}_${id}`);
          if (item && item.status === statusToDelete) {
            await localforage.removeItem(`${table}_${id}`);
          } else {
            newList.push(id); // Keep items that don't match the status
          }
        }
        await localforage.setItem(`${table}_ids`, newList);
      } else {
        // No filter - delete all (old behavior)
        for (const id of list) {
          await localforage.removeItem(`${table}_${id}`);
        }
        await localforage.setItem(`${table}_ids`, []);
      }
    } else if (sql.includes('INSERT INTO')) {
      const id = args[0]; // Assuming ID is first param based on our schema
      if (id) {
        await localforage.setItem(`${table}_${id}`, { id, ...this.mapArgsToObj(sql, args) });
        let list = await localforage.getItem<string[]>(`${table}_ids`);
        if (!Array.isArray(list)) list = [];
        if (!list.includes(id)) {
          list.push(id);
          await localforage.setItem(`${table}_ids`, list);
        }
      }
    } else if (sql.includes('UPDATE')) {
      // Handle UPDATE statements
      // UPDATE collections SET amount = ?, status = ?, collectedAt = ? WHERE id = ?
      // UPDATE loans SET balance = balance - ? WHERE id = ?

      if (sql.includes('WHERE id = ?')) {
        const id = args[args.length - 1]; // ID is always last arg in WHERE id = ?
        const existing = await localforage.getItem<any>(`${table}_${id}`);

        if (existing) {
          let updated = { ...existing };

          // Parse SET clause to update fields
          if (table === 'collections' && sql.includes('SET amount')) {
            // UPDATE collections SET amount = ?, status = ?, collectedAt = ? WHERE id = ?
            updated.amount = args[0];
            updated.status = args[1];
            updated.collectedAt = args[2];
          } else if (table === 'loans' && sql.includes('SET balance')) {
            // UPDATE loans SET balance = balance - ? WHERE id = ?
            const diff = Number(args[0]);
            updated.balance = Number(updated.balance || 0) - diff;
          }

          await localforage.setItem(`${table}_${id}`, updated);
          console.log(`WebDB UPDATE [${table}]:`, id, updated);
        }
      }
    }
    return { changes: 1 };
  }

  async getAllAsync(sql: string, args: any[] = []) {
    const tableMatch = sql.match(/FROM (\w+)/i);
    const table = tableMatch ? tableMatch[1] : null;

    if (!table) return [];
    let list = await localforage.getItem<string[]>(`${table}_ids`);
    if (!Array.isArray(list)) list = [];
    const items = await Promise.all(list.map(id => localforage.getItem(`${table}_${id}`)));
    let results = items.filter(Boolean);

    // Basic filtering (covers our current needs)
    if (sql.includes('WHERE')) {
      // Complex filter: loanId + cycle + collectedAt LIKE (used by recordCollection)
      if (sql.includes('loanId = ?') && sql.includes('cycle = ?') && sql.includes('collectedAt LIKE ?')) {
        const loanId = args[0];
        const cycle = args[1];
        const datePrefix = args[2]?.replace('%', '') || ''; // Remove SQL wildcard
        results = results.filter((i: any) =>
          i && i.loanId === loanId && i.cycle === cycle &&
          (i.collectedAt || '').startsWith(datePrefix)
        );
      }
      // Status IN filter (used by loans query)
      else if (sql.includes('status IN')) {
        const statuses = args;
        results = results.filter((i: any) => i && statuses.includes(i.status));
      }
      // Simple filters
      else if (sql.includes('status = ?')) {
        const status = args[0];
        results = results.filter((i: any) => i && i.status === status);
      } else if (sql.includes('id = ?')) {
        const id = args[0];
        results = results.filter((i: any) => i && i.id === id);
      } else if (sql.includes('customerId = ?')) {
        const custId = args[0];
        results = results.filter((i: any) => i && i.customerId === custId);
      } else if (sql.includes('loanId = ?')) {
        const loanId = args[0];
        results = results.filter((i: any) => i && i.loanId === loanId);
      }
    }

    return results as any[];
  }

  async withTransactionAsync(callback: () => Promise<void>) {
    await callback();
  }

  // Helper to map ? args to object keys (naive)
  private mapArgsToObj(sql: string, args: any[]) {
    if (sql.includes('customers')) {
      return { name: args[1], phone: args[2], agentId: args[3], status: args[4], category: args[5], agentName: args[6], customerCode: args[7] };
    }
    if (sql.includes('loans')) {
      // INSERT INTO loans (id, customerId, totalAmount, balance, type, emiAmount, dailyCollection, status, accountCode) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      return { customerId: args[1], totalAmount: args[2], balance: args[3], type: args[4], emiAmount: args[5], dailyCollection: args[6], status: args[7], accountCode: args[8] };
    }
    if (sql.includes('collections')) {
      return { loanId: args[1], amount: args[2], cycle: args[3], collectedAt: args[4], status: args[5] };
    }
    return {};
  }
}

export const getDB = async (): Promise<IDB> => {
  if (Platform.OS === 'web') {
    return new WebDB();
  }
  const SQLite = await import('expo-sqlite');
  return await SQLite.openDatabaseAsync('finance.db');
};

export const initDB = async () => {
  const db = await getDB();

  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    
    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      phone TEXT,
      agentId TEXT,
      status TEXT,
      category TEXT,
      agentName TEXT,
      customerCode TEXT,
      updatedAt TEXT
    );

    CREATE TABLE IF NOT EXISTS loans (
      id TEXT PRIMARY KEY NOT NULL,
      customerId TEXT NOT NULL,
      totalAmount REAL,
      balance REAL,
      type TEXT, 
      emiAmount REAL,
      dailyCollection REAL,
      status TEXT,
      accountCode TEXT,
      FOREIGN KEY (customerId) REFERENCES customers (id)
    );

    CREATE TABLE IF NOT EXISTS collections (
      id TEXT PRIMARY KEY NOT NULL, -- UUID or temp ID
      loanId TEXT NOT NULL,
      amount REAL NOT NULL,
      cycle TEXT DEFAULT 'MORNING', -- MORNING, EVENING
      collectedAt TEXT NOT NULL,
      status TEXT DEFAULT 'PENDING', -- PENDING, SYNCED
      FOREIGN KEY (loanId) REFERENCES loans (id)
    );
  `);

  // Migration for existing tables
  try {
    await db.execAsync("ALTER TABLE collections ADD COLUMN cycle TEXT DEFAULT 'MORNING';");
  } catch (e) {
    // Ignore if column already exists
  }

  try {
    await db.execAsync("ALTER TABLE customers ADD COLUMN customerCode TEXT;");
  } catch (e) {
    // Ignore
  }

  try {
    await db.execAsync("ALTER TABLE loans ADD COLUMN accountCode TEXT;");
  } catch (e) {
    // Ignore
  }

  console.log("Database Initialized");
};
