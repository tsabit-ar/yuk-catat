import React, { useState, useRef } from 'react';
import { FileSpreadsheet, FileText, CheckCircle2, Download, Upload } from 'lucide-react';
import { LedgerCalculationResult, DateRangeFilter } from '../types';
import { exportToExcel, exportToPDF } from '../services/export';
import { storageService } from '../services/storage';

interface ExportActionsProps {
  ledger: LedgerCalculationResult;
  filter: DateRangeFilter;
  chartCanvas: HTMLCanvasElement | null;
  onImportSuccess?: () => void;
}

export const ExportActions: React.FC<ExportActionsProps> = ({
  ledger,
  filter,
  chartCanvas,
  onImportSuccess,
}) => {
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const isDataEmpty = ledger.displayRows.length === 0;

  const handleExportExcel = async () => {
    if (isDataEmpty) {
      showToast('Tidak ada data untuk diekspor');
      return;
    }
    try {
      setIsExportingExcel(true);
      const res = await exportToExcel(ledger, filter);
      if (res?.mode === 'native' && res.path) {
        showToast(`Excel tersimpan di ${res.path}`);
      } else {
        showToast('File Excel (.xlsx) berhasil diunduh!');
      }
    } catch (e) {
      console.error(e);
      showToast('Gagal mengekspor file Excel.');
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleExportPDF = async () => {
    if (isDataEmpty) {
      showToast('Tidak ada data untuk diekspor');
      return;
    }
    try {
      setIsExportingPDF(true);
      const res = await exportToPDF(ledger, filter, chartCanvas);
      if (res?.mode === 'native' && res.path) {
        showToast(`PDF tersimpan di ${res.path}`);
      } else {
        showToast('Laporan PDF resmi berhasil dibuat dan diunduh!');
      }
    } catch (e) {
      console.error(e);
      showToast('Gagal mengekspor dokumen PDF.');
    } finally {
      setIsExportingPDF(false);
    }
  };

  const handleBackupJSON = async () => {
    try {
      const res = await storageService.exportBackupJSON();
      if (res?.mode === 'native' && res.path) {
        showToast(`Backup tersimpan di ${res.path}`);
      } else {
        showToast('Backup JSON berhasil disimpan!');
      }
    } catch (e) {
      console.error(e);
      showToast('Gagal membuat file backup.');
    }
  };

  const handleRestoreClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const count = await storageService.importBackupJSON(file);
      onImportSuccess?.();
      showToast(`${count} transaksi berhasil dipulihkan!`);
    } catch (err) {
      console.error(err);
      showToast((err as Error).message || 'Gagal memulihkan file backup.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="relative">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={handleFileChange}
      />

      <div className="flex flex-wrap items-center gap-2">
        {/* Backup JSON Button */}
        <button
          onClick={handleBackupJSON}
          title="Simpan cadangan data lokal (.json)"
          className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-semibold shadow-sm transition cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          <span>Backup</span>
        </button>

        {/* Restore JSON Button */}
        <button
          onClick={handleRestoreClick}
          title="Pulihkan data dari file backup (.json)"
          className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-semibold shadow-sm transition cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          <span>Restore</span>
        </button>

        {/* Export Excel Button */}
        <button
          onClick={handleExportExcel}
          disabled={isExportingExcel || isDataEmpty}
          title={isDataEmpty ? 'Tidak ada data untuk diekspor' : 'Ekspor Excel (.xlsx)'}
          className={`inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl border text-xs font-semibold shadow-sm transition ${
            isDataEmpty
              ? 'border-slate-200 dark:border-zinc-800 bg-slate-100 dark:bg-zinc-800/60 text-slate-400 dark:text-zinc-600 cursor-not-allowed opacity-60'
              : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 cursor-pointer'
          }`}
        >
          <FileSpreadsheet className={`w-3.5 h-3.5 ${isDataEmpty ? 'text-slate-400' : 'text-emerald-600 dark:text-emerald-400'}`} />
          <span>{isExportingExcel ? 'Membuat...' : 'Excel'}</span>
        </button>

        {/* Export PDF Button */}
        <button
          onClick={handleExportPDF}
          disabled={isExportingPDF || isDataEmpty}
          title={isDataEmpty ? 'Tidak ada data untuk diekspor' : 'Ekspor PDF'}
          className={`inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl border text-xs font-semibold shadow-sm transition ${
            isDataEmpty
              ? 'border-slate-200 dark:border-zinc-800 bg-slate-100 dark:bg-zinc-800/60 text-slate-400 dark:text-zinc-600 cursor-not-allowed opacity-60'
              : 'border-rose-300 dark:border-rose-800 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 text-rose-800 dark:text-rose-300 cursor-pointer'
          }`}
        >
          <FileText className={`w-3.5 h-3.5 ${isDataEmpty ? 'text-slate-400' : 'text-rose-600 dark:text-rose-400'}`} />
          <span>{isExportingPDF ? 'Membuat...' : 'PDF'}</span>
        </button>
      </div>

      {/* Floating Toast Feedback */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center space-x-2 px-4 py-3 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-zinc-900 text-xs font-semibold shadow-2xl animate-fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 dark:text-emerald-600" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
};
