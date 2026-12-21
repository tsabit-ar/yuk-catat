import {
  Transaction,
  LedgerCalculationResult,
  DateRangeFilter,
  NotificationConfig,
} from '../types';
import { calculateLedger } from '../utils/ledger';
import { getTodayDateString } from '../utils/formatters';

const DB_NAME = 'yukcatat_local_db';
const DB_VERSION = 1;
const STORE_TRANSACTIONS = 'transactions';
const STORE_SETTINGS = 'settings';
const NOTIFICATION_KEY = 'notification_config';

const FALLBACK_TX_KEY = 'yukcatat_transactions_fallback';
const FALLBACK_NOTIF_KEY = 'yukcatat_notification_fallback';

const DEFAULT_NOTIFICATION_CONFIG: NotificationConfig = {
  reminderTime: '20:00',
  daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
  isEnabled: false,
};

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tx-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isIndexedDBAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_TRANSACTIONS)) {
        const txStore = db.createObjectStore(STORE_TRANSACTIONS, { keyPath: 'id' });
        txStore.createIndex('date', 'date', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getAllRawTransactions(): Promise<Transaction[]> {
  if (!isIndexedDBAvailable()) {
    try {
      const raw = localStorage.getItem(FALLBACK_TX_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TRANSACTIONS, 'readonly');
    const store = tx.objectStore(STORE_TRANSACTIONS);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as Transaction[]) || []);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

async function putRawTransaction(transaction: Transaction): Promise<void> {
  if (!isIndexedDBAvailable()) {
    const all = await getAllRawTransactions();
    const idx = all.findIndex((t) => t.id === transaction.id);
    if (idx >= 0) {
      all[idx] = transaction;
    } else {
      all.push(transaction);
    }
    localStorage.setItem(FALLBACK_TX_KEY, JSON.stringify(all));
    return;
  }

  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TRANSACTIONS, 'readwrite');
    const store = tx.objectStore(STORE_TRANSACTIONS);
    const req = store.put(transaction);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

async function deleteRawTransaction(id: string): Promise<void> {
  if (!isIndexedDBAvailable()) {
    const all = await getAllRawTransactions();
    const filtered = all.filter((t) => t.id !== id);
    localStorage.setItem(FALLBACK_TX_KEY, JSON.stringify(filtered));
    return;
  }

  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TRANSACTIONS, 'readwrite');
    const store = tx.objectStore(STORE_TRANSACTIONS);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export const storageService = {
  /**
   * Mengambil seluruh transaksi dari penyimpanan lokal (IndexedDB)
   * dan menghitung saldo berjalan secara real-time di perangkat.
   */
  async getTransactions(filter?: DateRangeFilter): Promise<LedgerCalculationResult> {
    const rows = await getAllRawTransactions();
    return calculateLedger(rows, filter);
  },

  /**
   * Mengambil daftar mentah transaksi (untuk backup JSON).
   */
  async getAllTransactions(): Promise<Transaction[]> {
    return getAllRawTransactions();
  },

  /**
   * Menyimpan transaksi baru atau memperbarui transaksi yang sudah ada secara lokal.
   */
  async saveTransaction(transaction: Partial<Transaction>): Promise<Transaction> {
    const now = new Date().toISOString();
    const existingAll = transaction.id ? await getAllRawTransactions() : [];
    const existing = transaction.id
      ? existingAll.find((t) => t.id === transaction.id)
      : undefined;

    const record: Transaction = {
      id: existing ? existing.id : transaction.id && !transaction.id.startsWith('tx-temp-') ? transaction.id : generateId(),
      date: transaction.date || getTodayDateString(),
      description: typeof transaction.description === 'string' ? transaction.description : '',
      debit: Math.max(0, Math.round(Number(transaction.debit) || 0)),
      credit: Math.max(0, Math.round(Number(transaction.credit) || 0)),
      createdAt: existing ? existing.createdAt : transaction.createdAt || now,
      updatedAt: now,
    };

    await putRawTransaction(record);
    return record;
  },

  /**
   * Menghapus transaksi dari penyimpanan lokal.
   */
  async deleteTransaction(id: string): Promise<void> {
    await deleteRawTransaction(id);
  },

  /**
   * Mengambil pengaturan pengingat harian lokal.
   */
  async getNotificationConfig(): Promise<NotificationConfig> {
    if (!isIndexedDBAvailable()) {
      try {
        const raw = localStorage.getItem(FALLBACK_NOTIF_KEY);
        return raw ? { ...DEFAULT_NOTIFICATION_CONFIG, ...JSON.parse(raw) } : DEFAULT_NOTIFICATION_CONFIG;
      } catch {
        return DEFAULT_NOTIFICATION_CONFIG;
      }
    }

    try {
      const db = await openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_SETTINGS, 'readonly');
        const store = tx.objectStore(STORE_SETTINGS);
        const req = store.get(NOTIFICATION_KEY);
        req.onsuccess = () => {
          const result = req.result as { key: string; value: NotificationConfig } | undefined;
          resolve(result?.value ? { ...DEFAULT_NOTIFICATION_CONFIG, ...result.value } : DEFAULT_NOTIFICATION_CONFIG);
        };
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => db.close();
      });
    } catch {
      return DEFAULT_NOTIFICATION_CONFIG;
    }
  },

  /**
   * Menyimpan pengaturan pengingat harian lokal.
   */
  async saveNotificationConfig(config: NotificationConfig): Promise<void> {
    if (!isIndexedDBAvailable()) {
      localStorage.setItem(FALLBACK_NOTIF_KEY, JSON.stringify(config));
      return;
    }

    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SETTINGS, 'readwrite');
      const store = tx.objectStore(STORE_SETTINGS);
      const req = store.put({ key: NOTIFICATION_KEY, value: config });
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  },

  /**
   * Mengekspor seluruh data lokal (transaksi + pengaturan) sebagai file backup JSON.
   */
  async exportBackupJSON(): Promise<void> {
    const transactions = await getAllRawTransactions();
    const notificationConfig = await this.getNotificationConfig();
    const payload = {
      app: 'YukCatat',
      version: 1,
      exportedAt: new Date().toISOString(),
      transactions,
      notificationConfig,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `YukCatat_Backup_${getTodayDateString()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },

  /**
   * Memulihkan data dari file backup JSON (menggabungkan/memperbarui berdasarkan ID).
   */
  async importBackupJSON(file: File): Promise<number> {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const incoming: unknown[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.transactions)
      ? parsed.transactions
      : [];

    if (incoming.length === 0) {
      throw new Error('File backup tidak berisi data transaksi yang valid.');
    }

    let importedCount = 0;
    const now = new Date().toISOString();

    for (const item of incoming) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Partial<Transaction>;
      const record: Transaction = {
        id: typeof obj.id === 'string' && obj.id.trim() !== '' ? obj.id : generateId(),
        date: typeof obj.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.date)
          ? obj.date
          : getTodayDateString(),
        description: typeof obj.description === 'string' ? obj.description : '',
        debit: Math.max(0, Math.round(Number(obj.debit) || 0)),
        credit: Math.max(0, Math.round(Number(obj.credit) || 0)),
        createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : now,
        updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : now,
      };
      await putRawTransaction(record);
      importedCount++;
    }

    if (parsed?.notificationConfig && typeof parsed.notificationConfig === 'object') {
      await this.saveNotificationConfig({
        ...DEFAULT_NOTIFICATION_CONFIG,
        ...parsed.notificationConfig,
      });
    }

    return importedCount;
  },
};
