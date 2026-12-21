import {
  Transaction,
  LedgerCalculationResult,
  DateRangeFilter,
  NotificationConfig,
} from '../types';
import { calculateLedger } from '../utils/ledger';
import { getTodayDateString } from '../utils/formatters';
import { saveOrShareFile } from '../utils/fileExport';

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
   * Menghapus transaksi dalam rentang tanggal tertentu (inklusif YYYY-MM-DD).
   */
  async deleteTransactionsByRange(startDate: string, endDate: string): Promise<number> {
    const all = await getAllRawTransactions();
    const toDelete = all.filter((t) => {
      if (startDate && t.date < startDate) return false;
      if (endDate && t.date > endDate) return false;
      return true;
    });

    if (toDelete.length === 0) return 0;

    if (!isIndexedDBAvailable()) {
      const ids = new Set(toDelete.map((t) => t.id));
      localStorage.setItem(FALLBACK_TX_KEY, JSON.stringify(all.filter((t) => !ids.has(t.id))));
      return toDelete.length;
    }

    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_TRANSACTIONS, 'readwrite');
      const store = tx.objectStore(STORE_TRANSACTIONS);
      for (const item of toDelete) {
        store.delete(item.id);
      }
      tx.oncomplete = () => {
        db.close();
        resolve(toDelete.length);
      };
      tx.onerror = () => reject(tx.error);
    });
  },

  /**
   * Menghapus seluruh riwayat transaksi lokal.
   */
  async deleteAllTransactions(): Promise<number> {
    const all = await getAllRawTransactions();
    if (all.length === 0) return 0;

    if (!isIndexedDBAvailable()) {
      localStorage.removeItem(FALLBACK_TX_KEY);
      return all.length;
    }

    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_TRANSACTIONS, 'readwrite');
      const store = tx.objectStore(STORE_TRANSACTIONS);
      store.clear();
      tx.oncomplete = () => {
        db.close();
        resolve(all.length);
      };
      tx.onerror = () => reject(tx.error);
    });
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
  async exportBackupJSON(): Promise<{ mode: 'native' | 'web'; path?: string }> {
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
    const filename = `YukCatat_Backup_${getTodayDateString()}.json`;
    return await saveOrShareFile(blob, filename, 'Simpan / Bagikan Backup JSON');
  },

  /**
   * Memulihkan data dari file backup JSON (mendukung format YukCatat maupun export langsung dari Neon SQL/CSV).
   */
  async importBackupJSON(file: File): Promise<number> {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const incoming: unknown[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.transactions)
      ? parsed.transactions
      : Array.isArray(parsed?.rows)
      ? parsed.rows
      : Array.isArray(parsed?.data)
      ? parsed.data
      : [];

    if (incoming.length === 0) {
      throw new Error('File backup tidak berisi data transaksi yang valid.');
    }

    const getField = (obj: Record<string, unknown>, candidates: string[]): unknown => {
      const entries = Object.entries(obj);
      for (const name of candidates) {
        if (name in obj && obj[name] !== undefined && obj[name] !== null) return obj[name];
        const found = entries.find(([k]) => k.toLowerCase() === name.toLowerCase());
        if (found && found[1] !== undefined && found[1] !== null) return found[1];
      }
      return undefined;
    };

    const parseFlexibleNumber = (val: unknown): number => {
      if (typeof val === 'number') return Number.isFinite(val) ? Math.max(0, Math.round(val)) : 0;
      if (typeof val !== 'string') return 0;
      let s = val.trim();
      if (!s) return 0;
      // Hapus simbol mata uang & spasi
      s = s.replace(/[^\d.,-]/g, '');
      // Jika format PostgreSQL numeric string mis. "50000.00" (titik diikuti 1-2 digit desimal di akhir, tanpa koma)
      if (/^-?\d+\.\d{1,2}$/.test(s)) {
        return Math.max(0, Math.round(parseFloat(s) || 0));
      }
      // Jika format Eropa/ID dengan koma desimal mis. "50.000,00"
      if (/^-?[\d.]+,\d{1,2}$/.test(s)) {
        const normalized = s.replace(/\./g, '').replace(',', '.');
        return Math.max(0, Math.round(parseFloat(normalized) || 0));
      }
      // Format ribuan tanpa desimal mis. "50.000" atau "50,000"
      const digits = s.replace(/[^\d]/g, '');
      return digits ? Math.max(0, parseInt(digits, 10) || 0) : 0;
    };

    const parseFlexibleDate = (val: unknown): string => {
      if (typeof val !== 'string') return getTodayDateString();
      const s = val.trim();
      const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})/);
      if (isoMatch) return isoMatch[1];
      // Format DD/MM/YYYY atau DD-MM-YYYY
      const dmyMatch = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
      if (dmyMatch) {
        const dd = dmyMatch[1].padStart(2, '0');
        const mm = dmyMatch[2].padStart(2, '0');
        return `${dmyMatch[3]}-${mm}-${dd}`;
      }
      return getTodayDateString();
    };

    let importedCount = 0;
    const now = new Date().toISOString();

    for (const item of incoming) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const rawId = getField(obj, ['id', 'tx_id', 'transaction_id']);
      const rawDate = getField(obj, ['date', 'tanggal', 'tgl', 'tx_date', 'created_at', 'createdAt']);
      const rawDesc = getField(obj, ['description', 'keterangan', 'ket', 'desc', 'catatan', 'uraian', 'nama']);
      const rawDebit = getField(obj, ['debit', 'masuk', 'pemasukan', 'income', 'debet', 'in']);
      const rawCredit = getField(obj, ['credit', 'kredit', 'keluar', 'pengeluaran', 'expense', 'out']);
      const rawCreatedAt = getField(obj, ['createdAt', 'created_at']);
      const rawUpdatedAt = getField(obj, ['updatedAt', 'updated_at']);

      const record: Transaction = {
        id: typeof rawId === 'string' && rawId.trim() !== '' ? rawId.trim() : generateId(),
        date: parseFlexibleDate(rawDate),
        description: rawDesc !== undefined ? String(rawDesc) : '',
        debit: parseFlexibleNumber(rawDebit),
        credit: parseFlexibleNumber(rawCredit),
        createdAt: typeof rawCreatedAt === 'string' && rawCreatedAt.trim() !== '' ? rawCreatedAt : now,
        updatedAt: typeof rawUpdatedAt === 'string' && rawUpdatedAt.trim() !== '' ? rawUpdatedAt : now,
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
