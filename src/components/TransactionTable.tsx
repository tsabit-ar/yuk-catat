import React, { useState, useEffect, useRef } from 'react';
import { Plus, Trash2, Check, X, AlertTriangle } from 'lucide-react';
import { Transaction, ComputedTransaction } from '../types';
import { formatCurrency, formatNumberInput, parseNumberInput } from '../utils/formatters';
import { createDebounced } from '../utils/debounce';

interface TransactionTableProps {
  transactions: ComputedTransaction[];
  onAddTransaction: () => void;
  onUpdateTransaction: (transaction: Transaction) => void;
  onDeleteTransaction: (id: string) => void;
  onDeleteByRange: (startDate: string, endDate: string) => Promise<number>;
  onDeleteAll: () => Promise<number>;
}

/**
 * Isolated Table Row with local state & flush-on-blur debounced auto-save (Fix 3).
 */
const TransactionTableRow: React.FC<{
  row: ComputedTransaction;
  onUpdate: (transaction: Transaction) => void;
  onDelete: (id: string) => void;
}> = ({ row, onUpdate, onDelete }) => {
  const [description, setDescription] = useState(row.description);
  const [date, setDate] = useState(row.date);
  const [debitStr, setDebitStr] = useState(row.debit > 0 ? formatNumberInput(row.debit) : '');
  const [creditStr, setCreditStr] = useState(row.credit > 0 ? formatNumberInput(row.credit) : '');
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

  // Maintain debounced update for description
  const debouncedSaveDescRef = useRef<ReturnType<typeof createDebounced> | null>(null);

  useEffect(() => {
    debouncedSaveDescRef.current = createDebounced((newDesc: unknown) => {
      onUpdate({
        ...row,
        description: String(newDesc),
      });
    }, 600);

    return () => {
      debouncedSaveDescRef.current?.cancel();
    };
  }, [row, onUpdate]);

  // Sync external row changes if not dirty
  useEffect(() => {
    setDescription(row.description);
    setDate(row.date);
    setDebitStr(row.debit > 0 ? formatNumberInput(row.debit) : '');
    setCreditStr(row.credit > 0 ? formatNumberInput(row.credit) : '');
  }, [row.id, row.description, row.date, row.debit, row.credit]);

  // Description Change Handler (Debounced)
  const handleDescriptionChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setDescription(val);
    debouncedSaveDescRef.current?.(val);
  };

  // Description Blur Handler (Fix 3: Immediate Flush)
  const handleDescriptionBlur = () => {
    // Flush any pending debounce immediately to localStorage
    if (debouncedSaveDescRef.current?.isPending()) {
      debouncedSaveDescRef.current.flush();
    } else if (description !== row.description) {
      onUpdate({
        ...row,
        description,
      });
    }
  };

  // Date Change Handler
  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setDate(val);
    onUpdate({
      ...row,
      date: val,
    });
  };

  // Debit Change Handler (Numeric Masking)
  const handleDebitChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatNumberInput(e.target.value);
    setDebitStr(formatted);
  };

  // Debit Blur Handler (Sanitize non-negative & persist number)
  const handleDebitBlur = () => {
    const parsed = parseNumberInput(debitStr);
    if (parsed !== row.debit) {
      onUpdate({
        ...row,
        debit: parsed,
      });
    }
    setDebitStr(parsed > 0 ? formatNumberInput(parsed) : '');
  };

  // Credit Change Handler (Numeric Masking)
  const handleCreditChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatNumberInput(e.target.value);
    setCreditStr(formatted);
  };

  // Credit Blur Handler (Sanitize non-negative & persist number)
  const handleCreditBlur = () => {
    const parsed = parseNumberInput(creditStr);
    if (parsed !== row.credit) {
      onUpdate({
        ...row,
        credit: parsed,
      });
    }
    setCreditStr(parsed > 0 ? formatNumberInput(parsed) : '');
  };

  return (
    <tr className="border-b border-slate-100 dark:border-zinc-800/80 hover:bg-slate-50/60 dark:hover:bg-zinc-800/30 transition-colors group">
      {/* 1. Tanggal */}
      <td className="py-2.5 px-3 whitespace-nowrap">
        <input
          type="date"
          aria-label="Tanggal Transaksi"
          value={date}
          onChange={handleDateChange}
          className="w-full text-sm sm:text-xs font-medium px-2.5 py-2 sm:py-1.5 rounded border border-transparent hover:border-slate-200 dark:hover:border-zinc-700 focus:border-blue-500 bg-transparent focus:bg-white dark:focus:bg-zinc-800 text-slate-700 dark:text-zinc-300 outline-none transition"
        />
      </td>

      {/* 2. Keterangan (600ms Debounce + onBlur Flush) */}
      <td className="py-2.5 px-3 min-w-[220px]">
        <input
          type="text"
          aria-label="Keterangan Transaksi"
          placeholder="Tulis keterangan transaksi..."
          value={description}
          onChange={handleDescriptionChange}
          onBlur={handleDescriptionBlur}
          className="w-full text-sm sm:text-xs font-medium px-3 py-2 sm:py-1.5 rounded border border-transparent hover:border-slate-200 dark:hover:border-zinc-700 focus:border-blue-500 bg-transparent focus:bg-white dark:focus:bg-zinc-800 text-slate-800 dark:text-zinc-100 outline-none transition"
        />
      </td>

      {/* 3. Debit (Pemasukan) */}
      <td className="py-2.5 px-3 whitespace-nowrap text-right">
        <div className="relative flex items-center justify-end">
          <input
            type="text"
            inputMode="numeric"
            aria-label="Debit / Pemasukan"
            placeholder="0"
            value={debitStr}
            onChange={handleDebitChange}
            onBlur={handleDebitBlur}
            className="w-32 text-sm sm:text-xs font-semibold px-2.5 py-2 sm:py-1.5 rounded border border-transparent hover:border-emerald-200 dark:hover:border-emerald-900/60 focus:border-emerald-500 bg-transparent focus:bg-white dark:focus:bg-zinc-800 text-emerald-600 dark:text-emerald-400 text-right tabular-nums outline-none transition"
          />
        </div>
      </td>

      {/* 4. Kredit (Pengeluaran) */}
      <td className="py-2.5 px-3 whitespace-nowrap text-right">
        <div className="relative flex items-center justify-end">
          <input
            type="text"
            inputMode="numeric"
            aria-label="Kredit / Pengeluaran"
            placeholder="0"
            value={creditStr}
            onChange={handleCreditChange}
            onBlur={handleCreditBlur}
            className="w-32 text-sm sm:text-xs font-semibold px-2.5 py-2 sm:py-1.5 rounded border border-transparent hover:border-rose-200 dark:hover:border-rose-900/60 focus:border-rose-500 bg-transparent focus:bg-white dark:focus:bg-zinc-800 text-rose-600 dark:text-rose-400 text-right tabular-nums outline-none transition"
          />
        </div>
      </td>

      {/* 5. Total Saldo (Computed - STRICTLY READ ONLY with distinctive styling) */}
      <td className="py-2.5 px-4 whitespace-nowrap text-right bg-slate-100/70 dark:bg-zinc-800/60 font-bold text-sm sm:text-xs tabular-nums text-slate-900 dark:text-zinc-100 border-l border-r border-slate-200 dark:border-zinc-800 select-none">
        <span
          className={
            row.runningBalance < 0
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-slate-900 dark:text-zinc-100'
          }
        >
          {formatCurrency(row.runningBalance)}
        </span>
      </td>

      {/* 6. Aksi (Delete Row with confirmation) */}
      <td className="py-2.5 px-3 whitespace-nowrap text-center">
        {isConfirmingDelete ? (
          <div className="flex items-center justify-center space-x-1.5 animate-scale-in">
            <button
              onClick={() => onDelete(row.id)}
              title="Konfirmasi Hapus"
              className="p-1.5 rounded bg-rose-600 hover:bg-rose-700 text-white shadow-sm transition"
            >
              <Check className="w-4 h-4" />
            </button>
            <button
              onClick={() => setIsConfirmingDelete(false)}
              title="Batal"
              className="p-1.5 rounded bg-slate-200 hover:bg-slate-300 dark:bg-zinc-700 dark:hover:bg-zinc-600 text-slate-700 dark:text-zinc-200 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            onClick={() => setIsConfirmingDelete(true)}
            title="Hapus baris transaksi ini"
            className="opacity-60 group-hover:opacity-100 p-2 sm:p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded transition"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </td>
    </tr>
  );
};

export const TransactionTable: React.FC<TransactionTableProps> = ({
  transactions,
  onAddTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
  onDeleteByRange,
  onDeleteAll,
}) => {
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [bulkMode, setBulkMode] = useState<'range' | 'all'>('range');
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');
  const [isDeletingBulk, setIsDeletingBulk] = useState(false);
  const [bulkMessage, setBulkMessage] = useState<string | null>(null);

  const handleConfirmBulkDelete = async () => {
    setIsDeletingBulk(true);
    try {
      let deleted = 0;
      if (bulkMode === 'all') {
        deleted = await onDeleteAll();
      } else {
        if (!rangeStart && !rangeEnd) {
          setBulkMessage('Pilih minimal satu batas tanggal.');
          setIsDeletingBulk(false);
          return;
        }
        deleted = await onDeleteByRange(rangeStart, rangeEnd);
      }
      setIsBulkOpen(false);
      setRangeStart('');
      setRangeEnd('');
      setBulkMessage(null);
      if (deleted === 0) {
        alert('Tidak ada transaksi yang cocok untuk dihapus.');
      }
    } finally {
      setIsDeletingBulk(false);
    }
  };

  return (
    <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-sm overflow-hidden">
      {/* Table Toolbar */}
      <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-zinc-800">
        <div>
          <div className="flex items-center space-x-2">
            <h3 className="text-base font-bold text-slate-900 dark:text-zinc-100">
              Buku Kas Transaksi (Ledger)
            </h3>
            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-400 font-semibold">
              {transactions.length} baris
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Semua perubahan tersimpan otomatis. Total Saldo dihitung secara real-time pada setiap baris.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              setBulkMode('range');
              setBulkMessage(null);
              setIsBulkOpen(true);
            }}
            className="inline-flex items-center justify-center space-x-1.5 px-3 py-2.5 sm:py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/30 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 text-xs font-semibold transition cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Hapus Riwayat</span>
          </button>

          <button
            onClick={onAddTransaction}
            className="inline-flex items-center justify-center space-x-2 px-4 py-2.5 sm:py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs font-semibold shadow-md shadow-blue-500/20 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Transaksi</span>
          </button>
        </div>
      </div>

      {/* Modal Hapus Riwayat (Rentang Tanggal / Semua) */}
      {isBulkOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-zinc-800 overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b border-slate-100 dark:border-zinc-800">
              <div className="flex items-center space-x-2 text-rose-600 dark:text-rose-400">
                <Trash2 className="w-4 h-4" />
                <h4 className="text-sm font-bold">Hapus Riwayat Transaksi</h4>
              </div>
              <button
                onClick={() => setIsBulkOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Pilihan Mode */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBulkMode('range');
                    setBulkMessage(null);
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                    bulkMode === 'range'
                      ? 'bg-rose-600 border-rose-600 text-white'
                      : 'bg-slate-50 dark:bg-zinc-800 border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-300'
                  }`}
                >
                  Rentang Tanggal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBulkMode('all');
                    setBulkMessage(null);
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                    bulkMode === 'all'
                      ? 'bg-rose-600 border-rose-600 text-white'
                      : 'bg-slate-50 dark:bg-zinc-800 border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-300'
                  }`}
                >
                  Hapus Semua
                </button>
              </div>

              {bulkMode === 'range' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-400 mb-1">
                      Dari Tanggal
                    </label>
                    <input
                      type="date"
                      value={rangeStart}
                      onChange={(e) => setRangeStart(e.target.value)}
                      className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-800 dark:text-zinc-100 outline-none focus:border-rose-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-400 mb-1">
                      Sampai Tanggal
                    </label>
                    <input
                      type="date"
                      value={rangeEnd}
                      onChange={(e) => setRangeEnd(e.target.value)}
                      className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-800 dark:text-zinc-100 outline-none focus:border-rose-500"
                    />
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-start space-x-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    <strong>Peringatan:</strong> Seluruh riwayat transaksi di perangkat ini akan dihapus permanen. Pastikan Anda sudah membuat <strong>Backup JSON</strong> jika masih membutuhkannya.
                  </span>
                </div>
              )}

              {bulkMessage && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{bulkMessage}</p>
              )}

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-100 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setIsBulkOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-lg transition cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isDeletingBulk}
                  onClick={handleConfirmBulkDelete}
                  className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-lg shadow-sm transition cursor-pointer"
                >
                  {isDeletingBulk
                    ? 'Menghapus...'
                    : bulkMode === 'all'
                    ? 'Ya, Hapus Semua'
                    : 'Hapus Rentang Ini'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Table Container with Mobile Responsiveness */}
      <div className="w-full overflow-x-auto shadow-sm rounded-lg border border-slate-200 dark:border-zinc-800">
        <table className="w-full min-w-[680px] text-left border-collapse">
          <thead>
            <tr className="bg-slate-50/90 dark:bg-zinc-800/60 border-b border-slate-200 dark:border-zinc-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              <th className="py-3 px-3 w-36">Tanggal</th>
              <th className="py-3 px-3 min-w-[200px]">Keterangan</th>
              <th className="py-3 px-3 w-36 text-right text-emerald-700 dark:text-emerald-400">
                Debit / Masuk (+)
              </th>
              <th className="py-3 px-3 w-36 text-right text-rose-700 dark:text-rose-400">
                Kredit / Keluar (-)
              </th>
              <th className="py-3 px-4 w-40 text-right bg-slate-100/90 dark:bg-zinc-800 text-slate-800 dark:text-zinc-200 border-l border-r border-slate-200 dark:border-zinc-800">
                Total Saldo (Auto)
              </th>
              <th className="py-3 px-3 w-20 text-center">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/60 text-sm">
            {transactions.length > 0 ? (
              transactions.map((row) => (
                <TransactionTableRow
                  key={row.id}
                  row={row}
                  onUpdate={onUpdateTransaction}
                  onDelete={onDeleteTransaction}
                />
              ))
            ) : (
              <tr>
                <td colSpan={6} className="py-12 px-4 text-center text-slate-500 dark:text-zinc-400">
                  <div className="flex flex-col items-center justify-center space-y-2.5">
                    <AlertTriangle className="w-8 h-8 text-slate-300 dark:text-zinc-600" />
                    <p className="text-sm font-medium">
                      Belum ada transaksi. Klik &apos;Tambah Transaksi&apos; untuk mulai mencatat.
                    </p>
                    <button
                      onClick={onAddTransaction}
                      className="inline-flex items-center space-x-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Transaksi</span>
                    </button>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Footer Info */}
      <div className="p-3 bg-slate-50/50 dark:bg-zinc-900/50 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-[11px] text-slate-400 dark:text-zinc-500">
        <span>* Kolom Total Saldo bersifat read-only dan dihitung secara akumulatif.</span>
        <span>Urutan tampilan: Terkini ke Terlama (DESC)</span>
      </div>
    </div>
  );
};
