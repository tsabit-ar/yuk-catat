import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  DateRangeFilter,
  SaveStatus,
  NotificationConfig,
  LedgerCalculationResult,
  Transaction,
} from './types';
import { storageService } from './services/storage';
import { getTodayDateString } from './utils/formatters';
import { pwaService } from './services/pwa';
import { Navbar } from './components/Navbar';
import { MetricsSummary } from './components/MetricsSummary';
import { TrendChart } from './components/TrendChart';
import { TransactionTable } from './components/TransactionTable';
import { ExportActions } from './components/ExportActions';
import { NotificationModal } from './components/NotificationModal';
import { IOSInstallBanner } from './components/IOSInstallBanner';

export const App: React.FC = () => {
  const [ledger, setLedger] = useState<LedgerCalculationResult>({
    openingBalance: 0,
    periodDebit: 0,
    periodCredit: 0,
    closingBalance: 0,
    displayRows: [],
  });
  const [filter, setFilter] = useState<DateRangeFilter>({ startDate: '', endDate: '' });
  const filterRef = useRef<DateRangeFilter>(filter);
  filterRef.current = filter;

  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [notificationConfig, setNotificationConfig] = useState<NotificationConfig>({
    reminderTime: '20:00',
    daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
    isEnabled: false,
  });
  const [chartCanvas, setChartCanvas] = useState<HTMLCanvasElement | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Load ledger data from local IndexedDB storage
  const fetchLedger = useCallback(async (activeFilter: DateRangeFilter) => {
    try {
      const data = await storageService.getTransactions(activeFilter);
      setLedger(data);
    } catch (err) {
      console.error('[App] Gagal memuat data transaksi lokal:', err);
    }
  }, []);

  // Initial load once: register SW (web only), load local transactions & notification settings
  useEffect(() => {
    async function init() {
      setIsLoading(true);
      pwaService.registerServiceWorker();
      await fetchLedger(filterRef.current);
      const notif = await storageService.getNotificationConfig();
      setNotificationConfig(notif);
      setIsLoading(false);
    }
    init();
  }, [fetchLedger]);

  // Handle date filter change
  const handleFilterChange = useCallback(
    (newFilter: DateRangeFilter) => {
      setFilter(newFilter);
      fetchLedger(newFilter);
    },
    [fetchLedger]
  );

  // Add new transaction
  const handleAddTransaction = useCallback(async () => {
    setSaveStatus('saving');
    try {
      await storageService.saveTransaction({
        date: getTodayDateString(),
        description: '',
        debit: 0,
        credit: 0,
      });
      await fetchLedger(filterRef.current);
      setSaveStatus('saved');
      setTimeout(() => setSaveStatus('idle'), 1200);
    } catch (err) {
      console.error(err);
      setSaveStatus('error');
    }
  }, [fetchLedger]);

  // Update transaction (debounced auto-save target)
  const handleUpdateTransaction = useCallback(
    async (updated: Transaction) => {
      setSaveStatus('saving');

      // Optimistic row update
      setLedger((prev) => ({
        ...prev,
        displayRows: prev.displayRows.map((r) =>
          r.id === updated.id
            ? {
                ...r,
                date: updated.date,
                description: updated.description,
                debit: updated.debit,
                credit: updated.credit,
                updatedAt: new Date().toISOString(),
              }
            : r
        ),
      }));

      try {
        await storageService.saveTransaction(updated);
        const freshData = await storageService.getTransactions(filterRef.current);
        setLedger(freshData);
        setSaveStatus('saved');
        setTimeout(() => setSaveStatus('idle'), 1200);
      } catch (err) {
        console.error(err);
        setSaveStatus('error');
      }
    },
    []
  );

  // Delete transaction
  const handleDeleteTransaction = useCallback(async (id: string) => {
    setSaveStatus('saving');
    setLedger((prev) => ({
      ...prev,
      displayRows: prev.displayRows.filter((r) => r.id !== id),
    }));

    try {
      await storageService.deleteTransaction(id);
      const freshData = await storageService.getTransactions(filterRef.current);
      setLedger(freshData);
      setSaveStatus('saved');
      setTimeout(() => setSaveStatus('idle'), 1200);
    } catch (err) {
      console.error(err);
      setSaveStatus('error');
    }
  }, []);

  // Delete transactions by date range
  const handleDeleteByRange = useCallback(
    async (startDate: string, endDate: string) => {
      setSaveStatus('saving');
      try {
        const count = await storageService.deleteTransactionsByRange(startDate, endDate);
        const freshData = await storageService.getTransactions(filterRef.current);
        setLedger(freshData);
        setSaveStatus('saved');
        setTimeout(() => setSaveStatus('idle'), 1200);
        return count;
      } catch (err) {
        console.error(err);
        setSaveStatus('error');
        return 0;
      }
    },
    []
  );

  // Delete all transactions
  const handleDeleteAll = useCallback(async () => {
    setSaveStatus('saving');
    try {
      const count = await storageService.deleteAllTransactions();
      const freshData = await storageService.getTransactions(filterRef.current);
      setLedger(freshData);
      setSaveStatus('saved');
      setTimeout(() => setSaveStatus('idle'), 1200);
      return count;
    } catch (err) {
      console.error(err);
      setSaveStatus('error');
      return 0;
    }
  }, []);

  // Import backup JSON & refresh ledger
  const handleImportSuccess = useCallback(async () => {
    await fetchLedger(filterRef.current);
    const notif = await storageService.getNotificationConfig();
    setNotificationConfig(notif);
  }, [fetchLedger]);

  // Notification save & reschedule local notifications
  const handleSaveNotificationConfig = async (newConfig: NotificationConfig) => {
    setNotificationConfig(newConfig);
    await storageService.saveNotificationConfig(newConfig);
    await pwaService.scheduleDailyReminders(newConfig);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-zinc-950 flex flex-col text-slate-900 dark:text-zinc-100">
      {/* iOS Safari PWA guidance banner (web only) */}
      <IOSInstallBanner />

      {/* Top Navbar */}
      <Navbar
        saveStatus={saveStatus}
        onOpenNotifications={() => setIsNotificationOpen(true)}
      />

      {/* Main Content Dashboard */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {isLoading ? (
          <div className="h-96 flex flex-col items-center justify-center space-y-3">
            <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-xs font-semibold text-slate-500 dark:text-zinc-400">
              Memuat buku kas lokal...
            </p>
          </div>
        ) : (
          <>
            {/* Top Row: Title & Export/Backup Actions */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-zinc-50">
                  Dashboard Buku Kas
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400">
                  Mode Offline — semua catatan tersimpan aman di memori perangkat ini.
                </p>
              </div>

              {/* Export & Backup Buttons */}
              <ExportActions
                ledger={ledger}
                filter={filter}
                chartCanvas={chartCanvas}
                onImportSuccess={handleImportSuccess}
              />
            </div>

            {/* Metrics & Filter Module */}
            <MetricsSummary
              ledger={ledger}
              filter={filter}
              onFilterChange={handleFilterChange}
            />

            {/* Visual Trend Chart */}
            <TrendChart
              ledger={ledger}
              onCanvasReady={setChartCanvas}
            />

            {/* Ledger Table with inline editing, debouncing, and computed running balance */}
            <TransactionTable
              transactions={ledger.displayRows}
              onAddTransaction={handleAddTransaction}
              onUpdateTransaction={handleUpdateTransaction}
              onDeleteTransaction={handleDeleteTransaction}
              onDeleteByRange={handleDeleteByRange}
              onDeleteAll={handleDeleteAll}
            />
          </>
        )}
      </main>

      {/* Footer */}
      <footer className="py-6 border-t border-slate-200 dark:border-zinc-800 text-center text-xs text-slate-400 dark:text-zinc-600">
        <p>YukCatat © {new Date().getFullYear()} — Penyimpanan Lokal Offline (IndexedDB & Capacitor)</p>
      </footer>

      {/* Notification Modal */}
      <NotificationModal
        isOpen={isNotificationOpen}
        onClose={() => setIsNotificationOpen(false)}
        config={notificationConfig}
        onSaveConfig={handleSaveNotificationConfig}
      />
    </div>
  );
};
