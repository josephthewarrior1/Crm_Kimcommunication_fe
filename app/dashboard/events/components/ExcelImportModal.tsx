import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Loader2,
  Upload,
  Download,
  AlertCircle,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Search
} from 'lucide-react';
import { EventParticipantsImportValidationResponse } from '../../../../lib/types';
import { crmService } from '../../../../lib/services/crmService';
import { toast } from 'sonner';

interface ExcelImportModalProps {
  eventDestination?: 'company' | 'participant';
  onConfigureEvent?: () => void;
  isOpen: boolean;
  onClose: (refreshParticipants?: boolean) => void;
  eventId?: number;
  importParticipantsFile: File | null;
  setImportParticipantsFile: (file: File | null) => void;
  isImportingParticipants: boolean;
  importParticipantsProgress: number;
  activeTab: string;
  onImport: (destination: 'company' | 'participant') => void | Promise<void>;
  onDownloadTemplate: (destination: 'company' | 'participant') => void;
}

type RowStatus = 'NEW' | 'DUPLICATE' | 'INCOMPLETE' | 'CONFLICT';
type PreviewTab = 'ALL' | 'ISSUES' | 'CONFLICT' | 'DUPLICATE' | 'NEW';

interface PreviewRow {
  rowNum: number;
  companyName: string;
  firstName: string;
  lastName: string;
  jobTitle: string;
  email: string;
  mobilePhone: string;
  status: RowStatus;
  existingContact: boolean;
  message: string;
  warnings: string[];
  missingFields: string[];
  isIssue: boolean;
}

interface ImportPreview {
  destination: 'company' | 'participant';
  totalRows: number;
  newCount: number;
  duplicateCount: number;
  incompleteCount: number;
  conflictCount: number;
  issuesCount: number;
  rows: PreviewRow[];
}

export const ExcelImportModal: React.FC<ExcelImportModalProps> = ({
  eventDestination,
  onConfigureEvent,
  isOpen,
  onClose,
  eventId,
  importParticipantsFile,
  setImportParticipantsFile,
  isImportingParticipants,
  importParticipantsProgress,
  activeTab,
  onImport,
  onDownloadTemplate
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const destination = eventDestination || '';
  const [preview, setImportPreview] = useState<ImportPreview | null>(null);
  const importPreview = preview?.destination === destination ? preview : null;
  const dialogRef = useRef<HTMLDivElement>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewPhase, setPreviewPhase] = useState('');
  const [previewProgress, setPreviewProgress] = useState(0);
  const [previewError, setPreviewError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saveUnconfirmed, setSaveUnconfirmed] = useState(false);
  const pending = useRef(false);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('ALL');
  const [visibleRows, setVisibleRows] = useState(50);
  const [searchQuery, setSearchQuery] = useState('');
  const tableRef = useRef<HTMLDivElement>(null);

  function selectPreviewTab(tab: PreviewTab) {
    setPreviewTab(tab);
    setVisibleRows(50);
    if (tableRef.current) tableRef.current.scrollTop = 0;
  }

  const resetState = () => {
    setImportPreview(null);
    setImportParticipantsFile(null);
    setLoadingPreview(false);
    setPreviewPhase('');
    setPreviewProgress(0);
    setPreviewError('');
    setSaveError('');
    setSaveUnconfirmed(false);
    selectPreviewTab('ALL');
    setSearchQuery('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const target = importPreview || !destination ? dialogRef.current : fileInputRef.current;
    target?.focus({ preventScroll: true });
  }, [isOpen, destination, importPreview]);

  const filteredRows = useMemo(() => {
    if (!importPreview) return [];

    return importPreview.rows.filter((row) => {
      if (previewTab === 'ISSUES' && !row.isIssue) return false;
      if (previewTab === 'CONFLICT' && row.status !== 'CONFLICT') return false;
      if (previewTab === 'DUPLICATE' && row.status !== 'DUPLICATE') return false;
      if (previewTab === 'NEW' && row.status !== 'NEW') return false;

      if (searchQuery.trim()) {
        const query = searchQuery.trim().toLowerCase();
        const haystack = [
          row.rowNum,
          row.firstName,
          row.lastName,
          row.companyName,
          row.jobTitle,
          row.email,
          row.mobilePhone,
          row.message,
          ...row.warnings,
          ...row.missingFields
        ]
          .join(' ')
          .toLowerCase();

        if (!haystack.includes(query)) return false;
      }

      return true;
    });
  }, [importPreview, previewTab, searchQuery]);

  if (!isOpen) return null;

  const handlePreviewExcel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending.current || loadingPreview || isImportingParticipants) return;
    if (!destination) {
      toast.error('Tentukan jenis event melalui Edit Event sebelum import.');
      return;
    }
    if (!importParticipantsFile) {
      toast.error('Silakan pilih file Excel terlebih dahulu');
      return;
    }

    pending.current = true;
    setPreviewError('');
    setLoadingPreview(true);
    setPreviewProgress(0);
    setPreviewPhase('Membaca file Excel...');

    const previewPhases = [
      { pct: 20, label: 'Membaca file Excel...' },
      { pct: 50, label: 'Membaca data peserta...' },
      { pct: 75, label: 'Memeriksa duplikat...' },
      { pct: 90, label: 'Menunggu hasil pemeriksaan CRM...' }
    ];

    let phaseIndex = 0;
    const ticker = setInterval(() => {
      if (phaseIndex < previewPhases.length) {
        setPreviewProgress(previewPhases[phaseIndex].pct);
        setPreviewPhase(previewPhases[phaseIndex].label);
        phaseIndex++;
      }
    }, 350);

    try {
      if (!eventId) {
        throw new Error('Event belum dipilih.');
      }

      const validationResult: EventParticipantsImportValidationResponse = await crmService.validateEventParticipantsImport(
        eventId,
        importParticipantsFile,
        destination,
        activeTab
      );
      if (!validationResult || !Array.isArray(validationResult.rows) ||
          validationResult.summary?.totalRows !== validationResult.rows.length ||
          validationResult.rows.some(row => !['valid', 'duplicate', 'error', 'conflict'].includes(row.status))) {
        throw new Error('Hasil preview belum lengkap. Belum ada peserta yang ditambahkan. Coba Preview Excel lagi.');
      }
      if (validationResult.destination !== destination || (validationResult.eventId != null && validationResult.eventId !== eventId)) {
        throw new Error('Tujuan preview tidak sesuai. Muat ulang preview sebelum import.');
      }
      if (!validationResult.rows.length) throw new Error('Tidak ada baris peserta di lembar pertama Excel. Periksa file yang dipilih.');

      let newCount = 0;
      let duplicateCount = 0;
      let incompleteCount = 0;
      let conflictCount = 0;

      const previewRows: PreviewRow[] = validationResult.rows.map((row) => {
        let status: RowStatus = 'NEW';
        if (row.status === 'conflict') {
          status = 'CONFLICT';
          conflictCount++;
        } else if (row.status === 'error') {
          status = 'INCOMPLETE';
          incompleteCount++;
        } else if (row.status === 'duplicate') {
          status = 'DUPLICATE';
          duplicateCount++;
        } else {
          newCount++;
        }

        const existingContact = row.existingDatabaseId != null;
        const message = status === 'DUPLICATE' && row.existingParticipantId != null
          ? 'Peserta sudah terdaftar di event ini. Tidak akan ditambahkan dua kali.'
          : row.issues?.length
            ? row.issues.join(' ')
            : existingContact
              ? 'Kontak sudah ada di database dan akan ditautkan ke event tanpa membuat profil baru.'
              : status === 'DUPLICATE'
                ? 'Peserta muncul lebih dari sekali di Excel.'
                : 'Siap diimpor ke event';

        return {
          rowNum: row.rowNumber,
          companyName: row.companyName || '-',
          firstName: row.firstName || '-',
          lastName: row.lastName || '-',
          jobTitle: row.jobTitle || '-',
          email: [row.companyEmail, row.personalEmail].filter(Boolean).join(', ') || '-',
          mobilePhone: row.mobilePhone || '-',
          status,
          existingContact,
          message,
          warnings: row.warnings || [],
          missingFields: row.missingFields || [],
          isIssue: status === 'INCOMPLETE' || status === 'CONFLICT'
        };
      });

      clearInterval(ticker);
      setPreviewProgress(100);
      setPreviewPhase('Preview siap!');
      await new Promise((resolve) => setTimeout(resolve, 250));

      const nextPreview: ImportPreview = {
        destination,
        totalRows: validationResult.summary?.totalRows ?? previewRows.length,
        newCount,
        duplicateCount,
        incompleteCount,
        conflictCount,
        issuesCount: previewRows.filter((row) => row.isIssue).length,
        rows: previewRows
      };

      setImportPreview(nextPreview);
      if (nextPreview.issuesCount > 0) {
        selectPreviewTab('ISSUES');
      } else {
        selectPreviewTab('ALL');
      }
    } catch (err) {
      clearInterval(ticker);
      const status = (err as { status?: number })?.status;
      const message = (status && (status >= 500 || status === 408)) || err instanceof TypeError
        ? 'CRM belum bisa menampilkan preview. Belum ada peserta yang ditambahkan. Coba Preview Excel lagi.'
        : err instanceof Error ? err.message : 'Preview Excel gagal. Periksa file dan coba lagi.';
      setPreviewError(message);
    } finally {
      pending.current = false;
      setLoadingPreview(false);
      setPreviewPhase('');
      setPreviewProgress(0);
    }
  };

  const confirmImport = async () => {
    if (pending.current || isImportingParticipants || saveUnconfirmed || !destination ||
        !importPreview || importPreview.issuesCount > 0 || destination !== importPreview.destination) return;
    pending.current = true;
    setSaveError('');
    try {
      await onImport(destination);
    } catch (error) {
      const status = (error as { status?: number })?.status;
      const uncertain = !status || status >= 500 || status === 408;
      setSaveUnconfirmed(uncertain);
      setSaveError(uncertain
        ? 'Hasil impor belum bisa dipastikan. Tutup dialog dan periksa daftar peserta sebelum mengunggah ulang agar data tidak ganda.'
        : error instanceof Error ? error.message : 'Impor gagal. Periksa kembali file Excel.');
    } finally {
      pending.current = false;
    }
  };

  const handleClose = () => {
    if (pending.current || loadingPreview || isImportingParticipants) return;
    resetState();
    onClose(saveUnconfirmed);
  };

  const currentTabLabel = activeTab === 'pre_event' ? 'Pre-Event' : 'Request';
  const busy = loadingPreview || isImportingParticipants;

  return (
    <div className="ms-modal-overlay" onKeyDown={event => {
      if (event.key === 'Escape') handleClose();
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const controls = Array.from(dialogRef.current.querySelectorAll<HTMLElement>('button:enabled, input:enabled, summary'))
        .filter(el => el.getClientRects().length);
      const first = controls[0], last = controls[controls.length - 1];
      if (!first) { event.preventDefault(); return; }
      if (event.shiftKey && (event.target === first || event.target === dialogRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && event.target === last) {
        event.preventDefault();
        first.focus();
      }
    }}>
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="event-excel-title"
        className={`ms-modal w-full outline-none ${importPreview ? 'max-w-4xl' : 'max-w-lg'}`}
      >
        <header className="ms-modal-header">
          <h3 id="event-excel-title" className="ms-modal-title">
            {importPreview ? 'Hasil preview Excel' : 'Impor peserta dari Excel'}
          </h3>
          {destination && (
            <p className="ms-modal-description">
              {destination === 'company' ? 'Database Perusahaan' : 'Database Peserta'}
              <span className="mx-2 text-slate-400" aria-hidden="true">·</span>
              {activeTab === 'request' ? 'Data List (Request)' : currentTabLabel}
            </p>
          )}
          <button type="button" onClick={handleClose} className="ms-modal-close" aria-label="Tutup impor peserta" disabled={busy}>
            <X className="w-5 h-5" />
          </button>
        </header>

        {!importPreview ? (
          <form onSubmit={handlePreviewExcel} className="ms-modal-form">
            <div className="ms-modal-body space-y-3">
              {!destination && (
                <div role="alert" className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  Tentukan jenis event melalui Edit Event sebelum import.
                  {onConfigureEvent && <button type="button" onClick={onConfigureEvent} className="mt-2 block font-semibold underline">Atur jenis event</button>}
                </div>
              )}

              <div className="group relative flex min-h-32 flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-blue-300 bg-blue-50/40 px-3 py-4 text-center transition-colors hover:border-blue-500 hover:bg-blue-50 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-200">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  aria-label="Pilih file Excel peserta"
                  onClick={(e) => { e.currentTarget.value = ''; }}
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0];
                    if (!file) return;
                    if (!/\.xlsx?$/i.test(file.name) || file.size === 0) {
                      setImportParticipantsFile(null);
                      setPreviewError('Pilih file Excel .xlsx atau .xls yang berisi data peserta.');
                      e.currentTarget.value = '';
                      return;
                    }
                    setPreviewError('');
                    setImportParticipantsFile(file);
                  }}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                  disabled={!destination || busy}
                />
                <Upload className="h-6 w-6 text-blue-600" aria-hidden="true" />
                {importParticipantsFile ? (
                  <>
                    <div className="max-w-full" aria-live="polite">
                      <p className="break-all text-sm font-semibold text-slate-900">{importParticipantsFile.name}</p>
                      <p className="text-xs text-slate-600">{(importParticipantsFile.size / 1024).toFixed(1)} KB</p>
                    </div>
                    <button
                      type="button"
                      disabled={busy || !destination}
                      onClick={() => fileInputRef.current?.click()}
                      className="relative inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Ganti File
                    </button>
                  </>
                ) : (
                  <div>
                    <p className="text-sm font-semibold text-blue-700">Klik atau tarik file Excel ke sini</p>
                    <p className="mt-1 text-xs text-slate-600">Format .xlsx atau .xls</p>
                  </div>
                )}
              </div>

              {previewError && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{previewError}</p>}

              {loadingPreview && (
                <div role="status" className="space-y-2">
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-xs font-semibold text-slate-600">{previewPhase}</span>
                    <span className="text-xs font-semibold text-blue-700 tabular-nums">{previewProgress}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-blue-600 transition-all duration-500" style={{ width: `${previewProgress}%` }} />
                  </div>
                </div>
              )}

              <p className="text-sm text-slate-700">Isi minimal satu email valid atau nomor HP/WhatsApp per peserta.</p>
              <button
                type="button"
                onClick={() => { if (destination) onDownloadTemplate(destination); }}
                disabled={!destination || busy}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline disabled:opacity-50"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Unduh template Excel (.xlsx)
              </button>

              <details className="border-t border-slate-200 pt-3 text-sm text-slate-700">
                <summary className="cursor-pointer font-medium hover:text-blue-700">Panduan pengisian Excel</summary>
                <ul className="mt-2 list-disc space-y-2 pl-5 text-[13px] leading-5 text-slate-600">
                  <li>
                    Jenis data event: {destination === 'company' ? 'Korporat' : destination === 'participant' ? 'Peserta / Publik' : 'Belum ditentukan'}.
                    {destination === 'company'
                      ? ' Email pribadi tetap masuk Database Perusahaan dan belum memenuhi syarat email perusahaan untuk Data Bersih.'
                      : destination === 'participant' && ' Database Peserta menerima email pribadi, kampus, atau kantor.'}
                  </li>
                  <li>Nama dan kolom lainnya boleh dilengkapi setelah import. Jika email dan HP sama-sama kosong, baris ditahan.</li>
                  <li>Satu orang cukup satu baris. Tulis dua nomor milik orang yang sama dalam satu sel Mobile Phone, dipisah koma (contoh: 081200001111, 081300002222).</li>
                  <li>Nama lengkap dan perusahaan sama tetapi nomor berbeda tanpa email yang cocok perlu ditinjau. Nomor sama dengan dua nama yang sudah terisi tetapi berbeda juga ditahan.</li>
                  <li>Jika orangnya sama, tambahkan nomor lewat Edit Kontak atau satukan kedua nomor dalam satu baris Excel.</li>
                </ul>
              </details>
            </div>
            <div className="ms-modal-footer">
              <button type="button" onClick={handleClose} className="ms-modal-secondary" disabled={busy}>Batal</button>
              <button type="submit" disabled={busy || !importParticipantsFile || !destination} className="ms-modal-primary disabled:opacity-50">
                {loadingPreview && <Loader2 className="h-4 w-4 animate-spin" />}
                Preview Excel
              </button>
            </div>
          </form>
        ) : (
          <div className="ms-modal-form">
            <div className="ms-modal-body space-y-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Filter baris Excel">
                {([
                  ['ALL', 'Semua baris', importPreview.totalRows],
                  ['ISSUES', 'Perlu dicek', importPreview.issuesCount],
                  ['DUPLICATE', 'Duplikat', importPreview.duplicateCount],
                  ['NEW', 'Siap masuk', importPreview.newCount],
                ] as const).map(([tab, label, count]) => (
                  <button key={tab} type="button" aria-pressed={previewTab === tab} onClick={() => selectPreviewTab(tab)}
                    className={`flex flex-wrap items-baseline justify-between gap-1 rounded-md border px-3 py-2 text-left text-xs font-medium ${
                      previewTab === tab || (tab === 'ISSUES' && previewTab === 'CONFLICT')
                        ? tab === 'ISSUES' ? 'border-red-400 bg-red-50 text-red-800' : 'border-blue-400 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}>
                    {label}<span className="text-base font-semibold tabular-nums">{count}</span>
                  </button>
                ))}
              </div>

            {importPreview.issuesCount > 0 ? (
              <div className="p-3 bg-red-50 border border-red-200 rounded-md flex items-start gap-2.5 text-xs text-red-900 shrink-0">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Belum ada peserta yang ditambahkan.</strong> Perbaiki {importPreview.issuesCount} baris sesuai nomor di Excel lalu unggah ulang.
                  {importPreview.conflictCount > 0 && (
                    <button type="button" aria-pressed={previewTab === 'CONFLICT'} className="ml-1 font-semibold underline"
                      onClick={() => selectPreviewTab(previewTab === 'CONFLICT' ? 'ISSUES' : 'CONFLICT')}>
                      {previewTab === 'CONFLICT' ? 'Semua masalah' : `Lihat konflik email (${importPreview.conflictCount})`}
                    </button>
                  )}
                  <details className="mt-1">
                    <summary className="cursor-pointer font-medium">Cara mengecek kontak yang sama</summary>
                    <p className="mt-1">Cocokkan dengan kontak yang sudah tersimpan dan baris lain di file. Jika orangnya sama, gunakan Edit Kontak atau satukan nomor dalam satu sel.</p>
                  </details>
                </div>
              </div>
            ) : importPreview.duplicateCount > 0 ? (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-md flex items-start gap-2.5 text-xs text-amber-900 shrink-0">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  {importPreview.duplicateCount} baris cocok dengan peserta di event ini atau baris lain di Excel. Setiap peserta hanya didaftarkan sekali.
                </div>
              </div>
            ) : (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md flex items-start gap-2.5 text-xs text-emerald-900 shrink-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">Semua data siap. </span>
                  {importPreview.newCount} peserta bisa ditambahkan ke event ini.
                </div>
              </div>
            )}

            {!importPreview.issuesCount && importPreview.rows.some(row => row.existingContact || row.status === 'DUPLICATE') && (
              <p className="text-xs leading-5 text-slate-700">
                Kolom yang terisi di Excel bisa memperbarui profil{destination === 'company' ? ' kontak dan perusahaan' : ' kontak'}, termasuk untuk peserta yang sudah terdaftar.
              </p>
            )}
            {!importPreview.issuesCount && importPreview.rows.some(row => !row.existingContact && row.status === 'NEW' && row.missingFields.length > 0) && (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                Data belum lengkap tetap boleh masuk {currentTabLabel}. Kontak baru yang belum lengkap masuk Data Kotor.
              </div>
            )}

            <div className="relative shrink-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={e => { setSearchQuery(e.target.value); selectPreviewTab(previewTab); }}
                placeholder="Cari nomor baris, nama, email, HP, atau pesan"
                aria-label="Cari baris preview import event"
                className="w-full pl-10 pr-4 py-2.5 rounded-md border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400 text-sm"
              />
            </div>

            <div className="border border-slate-200 rounded-md overflow-hidden min-w-0 bg-white">
              <div ref={tableRef} className="max-h-[42vh] overflow-auto">
                <table className="w-full table-fixed text-left text-xs max-sm:block">
                  <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 max-sm:sr-only">
                    <tr className="text-slate-600">
                      <th className="w-16 px-3 py-2.5">Baris</th>
                      <th className="w-[28%] px-3 py-2.5">Peserta</th>
                      <th className="px-3 py-2.5">Keterangan</th>
                      <th className="w-[26%] px-3 py-2.5">Kontak</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 [overflow-wrap:anywhere] max-sm:block">
                    {filteredRows.slice(0, visibleRows).map((row) => (
                      <tr key={row.rowNum} className="align-top leading-5 hover:bg-slate-50 max-sm:block max-sm:py-2 max-sm:[&>td]:block max-sm:[&>td]:py-0.5">
                        <td className="px-3 py-3 font-semibold tabular-nums text-slate-700"><span className="sm:sr-only">Baris </span>{row.rowNum}</td>
                        <td className="px-3 py-3">
                          <div className="font-semibold text-slate-900">{row.firstName} {row.lastName !== '-' && row.lastName}</div>
                          {row.companyName !== '-' && <div className="text-slate-600">{row.companyName}</div>}
                          {row.jobTitle !== '-' && <div className="text-slate-500">{row.jobTitle}</div>}
                        </td>
                        <td className="px-3 py-3 text-slate-700">
                          {row.isIssue && <strong className="block text-red-700">{row.status === 'CONFLICT' ? 'Konflik email' : 'Perlu perbaikan'}</strong>}
                          <p>{row.message}</p>
                          {row.warnings.map(warning => <p key={warning} className="mt-1 text-amber-800">{warning}</p>)}
                          {!row.isIssue && row.missingFields.length > 0 && (
                            <p className="mt-1 text-amber-800">
                              <strong>{row.status === 'NEW' && !row.existingContact ? 'Belum lengkap — boleh import.' : 'Kelengkapan Excel.'}</strong>{' '}
                              Belum diisi: {row.missingFields.join(', ')}.
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3 text-slate-600">
                          {row.email !== '-' && <div>{row.email}</div>}
                          {row.mobilePhone !== '-' && <div>{row.mobilePhone}</div>}
                          {row.email === '-' && row.mobilePhone === '-' && 'Kontak kosong'}
                        </td>
                      </tr>
                    ))}
                    {filteredRows.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-4 py-10 text-center text-slate-500">
                          Tidak ada baris yang cocok dengan filter pencarian.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
                {filteredRows.length > visibleRows && (
                  <button type="button" onClick={() => setVisibleRows(n => n + 50)}
                    className="w-full border-t border-slate-200 p-3 text-sm font-medium text-blue-700 hover:bg-blue-50">
                    Lihat {Math.min(50, filteredRows.length - visibleRows)} baris lagi ({visibleRows} dari {filteredRows.length})
                  </button>
                )}
              </div>
            </div>

            {isImportingParticipants && (
              <div className="space-y-2 shrink-0">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-semibold text-slate-600">Mengimpor peserta ke event...</span>
                  <span className="text-xs font-bold text-[#5b5fc7] tabular-nums">{importParticipantsProgress}%</span>
                </div>
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#5b5fc7] rounded-full transition-all duration-500 ease-out"
                    style={{ width: `${importParticipantsProgress}%` }}
                  />
                </div>
              </div>
            )}

            </div>
            <div className="ms-modal-footer">
              {saveError && <p role="alert" className="max-h-24 w-full overflow-y-auto text-sm text-red-800">{saveError}</p>}
              {!saveUnconfirmed && <button
                type="button"
                onClick={resetState}
                className="ms-modal-secondary mr-auto"
                disabled={isImportingParticipants}
              >
                Ganti file
              </button>}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="ms-modal-secondary px-4 py-2 hover:bg-slate-100 text-slate-600 text-sm font-medium rounded-md transition-all"
                  disabled={isImportingParticipants}
                >
                  {saveUnconfirmed ? 'Tutup' : 'Batal'}
                </button>
                {!saveUnconfirmed && <button
                  type="button"
                  onClick={confirmImport}
                  disabled={isImportingParticipants || importPreview.issuesCount > 0 || !destination || destination !== importPreview.destination}
                  className="ms-modal-primary disabled:opacity-50"
                >
                  {isImportingParticipants ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  Mulai Import
                </button>}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
