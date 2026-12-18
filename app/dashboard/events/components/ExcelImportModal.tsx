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
import type { EventParticipantsImportResult } from '../../../../lib/types';
import { checkEventImportResult, eventImportPreview, type ImportPreview, type PreviewTab } from '../utils/eventImportPreview';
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
  onImport: (destination: 'company' | 'participant', previewKey: string) => Promise<EventParticipantsImportResult>;
  onDownloadTemplate: (destination: 'company' | 'participant') => void;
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
  const [completed, setCompleted] = useState(false);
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
    setCompleted(false);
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
      if (previewTab === 'CONFLICT' && row.status !== 'conflict') return false;
      if (previewTab === 'DUPLICATE' && row.status !== 'duplicate') return false;
      if (previewTab === 'NEW' && row.status !== 'valid') return false;
      if (previewTab === 'INCOMPLETE' && !row.incomplete) return false;
      if (previewTab === 'ADJUSTED' && !row.adjusted) return false;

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
    setSaveError('');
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

      const validationResult = await crmService.validateEventParticipantsImport(
        eventId,
        importParticipantsFile,
        destination,
        activeTab
      );
      const nextPreview = eventImportPreview(validationResult, eventId, destination, activeTab);
      setImportPreview(nextPreview);
      selectPreviewTab(nextPreview.issuesCount ? 'ISSUES' : 'ALL');
    } catch (err) {
      const status = (err as { status?: number })?.status;
      const message = (status && (status >= 500 || status === 408)) || err instanceof TypeError
        ? 'CRM belum bisa menampilkan preview. Belum ada peserta yang ditambahkan. Coba Preview Excel lagi.'
        : err instanceof Error ? err.message : 'Preview Excel gagal. Periksa file dan coba lagi.';
      setPreviewError(message);
    } finally {
      clearInterval(ticker);
      pending.current = false;
      setLoadingPreview(false);
      setPreviewPhase('');
      setPreviewProgress(0);
    }
  };

  const confirmImport = async () => {
    if (pending.current || isImportingParticipants || saveUnconfirmed || completed || !destination ||
        !importPreview?.newCount || destination !== importPreview.destination) return;
    pending.current = true;
    setSaveError('');
    try {
      const result = await onImport(destination, importPreview.previewKey);
      checkEventImportResult(importPreview, result);
      setCompleted(true);
      setSearchQuery('');
      selectPreviewTab(importPreview.issuesCount ? 'ISSUES' : importPreview.duplicateCount ? 'DUPLICATE' : 'ALL');
      dialogRef.current?.focus({ preventScroll: true });
    } catch (error) {
      const status = (error as { status?: number })?.status;
      const uncertain = !status || status >= 500 || status === 408;
      setSaveUnconfirmed(uncertain);
      if (status === 409) setImportPreview(null);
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
    onClose(saveUnconfirmed || completed);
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
            {completed ? 'Hasil impor Excel' : importPreview ? 'Hasil preview Excel' : 'Impor peserta dari Excel'}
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
              {saveError && <p role="alert" className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">{saveError}</p>}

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
                  <li>Kolom yang belum lengkap bisa diisi setelah impor. Nomor atau email yang salah format diabaikan jika masih ada kontak yang valid.</li>
                  <li>Baris tanpa kontak valid, identitas yang bertentangan, dan peserta duplikat dilewati. Alasan tiap baris muncul saat preview.</li>
                  <li>Satu orang cukup satu baris. Tulis dua nomor milik orang yang sama dalam satu sel Mobile Phone, dipisah koma (contoh: 081200001111, 081300002222).</li>
                  <li>Periksa nama berbeda dengan nomor sama, atau nama dan perusahaan sama dengan nomor berbeda tanpa email yang cocok.</li>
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
                  ['NEW', completed ? 'Ditambahkan' : 'Siap masuk', importPreview.newCount],
                  ['ISSUES', 'Bermasalah', importPreview.issuesCount],
                  ['DUPLICATE', 'Duplikat', importPreview.duplicateCount],
                ] as const).map(([tab, label, count]) => (
                  <button key={tab} type="button" aria-pressed={previewTab === tab} onClick={() => selectPreviewTab(tab)}
                    className={`flex flex-wrap items-baseline justify-between gap-1 rounded-md border px-3 py-2 text-left text-xs font-medium ${
                      previewTab === tab
                        ? tab === 'ISSUES' ? 'border-amber-400 bg-amber-50 text-amber-900' : 'border-blue-400 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}>
                    {label}<span className="text-base font-semibold tabular-nums">{count}</span>
                  </button>
                ))}
              </div>

            {!saveUnconfirmed && <div role="status" className={`flex items-start gap-2 rounded-lg border p-3 text-sm leading-5 ${
              !importPreview.newCount ? 'border-amber-200 bg-amber-50 text-amber-950'
                : 'border-emerald-200 bg-emerald-50 text-emerald-950'
            }`}>
              {importPreview.newCount > 0
                ? <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                : <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />}
              <div>
                <strong>{completed
                  ? `${importPreview.newCount} peserta ditambahkan ke ${currentTabLabel}.`
                  : importPreview.newCount
                    ? `${importPreview.newCount} peserta bisa masuk ke ${currentTabLabel}.`
                    : 'Tidak ada peserta baru yang bisa diimpor.'}</strong>{' '}
                {importPreview.skipCount > 0 && <span>
                  {importPreview.skipCount} baris {completed ? 'dilewati' : 'akan dilewati'}.
                </span>}
                {!completed && !busy && <p className="text-xs leading-5">Belum ada peserta yang disimpan.{importPreview.newCount > 0 && ' Profil yang belum lengkap masuk Data Kotor.'}</p>}
              </div>
            </div>}

            <div className="flex flex-wrap gap-2 text-xs">
              {([
                ['ADJUSTED', 'Nilai yang diabaikan', importPreview.adjustedCount],
                ['INCOMPLETE', 'Profil baru belum lengkap', importPreview.incompleteCount],
                ['CONFLICT', 'Konflik email di Excel', importPreview.conflictCount],
              ] as const).map(([tab, label, count]) => count > 0 && (
                <button key={tab} type="button" aria-pressed={previewTab === tab}
                  className={`rounded-full border px-3 py-1.5 font-medium ${previewTab === tab
                    ? 'border-blue-400 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}
                  onClick={() => { setSearchQuery(''); selectPreviewTab(previewTab === tab ? 'ALL' : tab); }}>
                  {label} ({count})
                </button>
              ))}
            </div>
            {!completed && importPreview.rows.some(row => row.existingContact && row.status === 'valid') && (
              <p className="text-xs leading-5 text-slate-600">
                Nilai valid di Excel bisa memperbarui profil yang cocok. Kolom kosong dan nilai yang diabaikan tidak menimpa data lama.
              </p>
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
                          <strong className={row.isIssue ? 'text-amber-800' : row.status === 'duplicate' ? 'text-slate-600' : 'text-emerald-800'}>
                            {row.isIssue ? row.status === 'conflict' ? 'Dilewati · Konflik email' : 'Dilewati'
                              : row.status === 'duplicate' ? 'Dilewati · Duplikat'
                              : completed ? 'Ditambahkan' : 'Siap masuk'}
                          </strong>
                          <p>{row.message}</p>
                          {row.status !== 'duplicate' && row.warnings.map(warning => <p key={warning} className="mt-1 text-amber-800">{warning}</p>)}
                          {row.status === 'valid' && row.missingFields.length > 0 && (
                            <details className="mt-1 text-xs text-slate-600">
                              <summary className="cursor-pointer text-amber-800">
                                {row.incomplete ? 'Profil baru belum lengkap' : 'Kolom belum lengkap di Excel'} ({row.missingFields.length})
                              </summary>
                              <p className="mt-1">{row.missingFields.join(', ')}.</p>
                            </details>
                          )}
                        </td>
                        <td className="px-3 py-3 text-slate-600">
                          {row.email !== '-' && <div>{row.email}</div>}
                          {row.mobilePhone !== '-' && <div>{row.mobilePhone}</div>}
                          {row.email === '-' && row.mobilePhone === '-' && 'Tidak ada kontak valid'}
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
              {!completed && !saveUnconfirmed && <button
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
                  {completed ? 'Selesai' : saveUnconfirmed ? 'Tutup' : 'Batal'}
                </button>
                {!completed && !saveUnconfirmed && <button
                  type="button"
                  onClick={confirmImport}
                  disabled={isImportingParticipants || importPreview.newCount === 0 || !destination || destination !== importPreview.destination}
                  className="ms-modal-primary disabled:opacity-50"
                >
                  {isImportingParticipants ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  {isImportingParticipants ? 'Mengimpor…' : importPreview.newCount ? `Impor ${importPreview.newCount} peserta` : 'Tidak ada peserta baru'}
                </button>}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
