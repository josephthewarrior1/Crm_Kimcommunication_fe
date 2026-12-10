'use client';

import { useEffect, useId, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { crmService } from '../../../../lib/services/crmService';
import type { CrmTagtogEventContext } from '../../../../lib/utils/tagtogDataSync';

type LoadState = { eventId: number; revision: number } & (
  { status: 'loading' | 'error' } | { status: 'ready'; value: CrmTagtogEventContext }
);

export function TagtogEventSyncPanel({ eventId, onOpenPicker }: { eventId: number; onOpenPicker?: () => void }) {
  const titleId = useId();
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<LoadState>({ eventId, revision: 0, status: 'loading' });
  useEffect(() => {
    const controller = new AbortController();
    crmService.getTagtogEventContext(eventId, controller.signal).then(value => {
      if (!controller.signal.aborted) setState({ eventId, revision, status: 'ready', value });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ eventId, revision, status: 'error' });
    });
    return () => controller.abort();
  }, [eventId, revision]);
  const current = state.eventId === eventId && state.revision === revision;
  const loading = !current || state.status === 'loading';
  const context = current && state.status === 'ready' ? state.value : null;
  const changedAt = context?.linked ? new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta',
  }).format(new Date(context.updatedAt)) + ' WIB' : null;

  return <section aria-labelledby={titleId} className="mb-6 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 id={titleId} className="font-semibold text-slate-900">Peserta dari EMS</h3>
        {onOpenPicker && <p className="mt-1 text-sm text-slate-600">Periksa daftar peserta sebelum memasukkannya ke event CRM ini.</p>}
      </div>
      {onOpenPicker && <button type="button" onClick={onOpenPicker} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
        <Download aria-hidden="true" className="h-4 w-4" />Tarik peserta dari EMS
      </button>}
    </div>
    {loading ? <p role="status" className="mt-3 text-xs text-slate-500">Memuat sumber proyek dan event…</p>
      : current && state.status === 'error' ? <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <span role="status">Rincian hubungan belum bisa dimuat.</span>
        <button type="button" className="inline-flex items-center gap-1 font-semibold text-blue-700 underline" onClick={() => setRevision(value => value + 1)}><RefreshCw aria-hidden="true" className="h-3 w-3" />Coba lagi</button>
      </div>
      : context?.linked ? <details className="mt-3 text-xs"><summary className="w-fit cursor-pointer font-medium text-slate-600">Rincian hubungan event</summary>
        <dl className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div className="rounded-lg bg-slate-50 p-3"><dt className="text-slate-500">Proyek PMS asal</dt><dd className="mt-1 font-semibold text-slate-800">PMS #{context.pmsProjectId}</dd></div>
          <div className="rounded-lg bg-slate-50 p-3"><dt className="text-slate-500">Event dan peserta EMS</dt><dd className="mt-1 font-semibold text-slate-800">EMS #{context.emsEventId}</dd></div>
          <div className="rounded-lg bg-slate-50 p-3"><dt className="text-slate-500">Event CRM ini</dt><dd className="mt-1 font-semibold text-slate-800">CRM #{context.eventId}</dd></div>
        </dl>
        <p className="mt-3 text-xs text-slate-500">Data terhubung diperbarui: <strong className="font-medium text-slate-600">{changedAt}</strong>. Waktu ini menunjukkan perubahan terakhir pada hubungan data.</p>
      </details> : !onOpenPicker ? <p className="mt-2 text-sm text-slate-600">Hubungi PIC event untuk informasi peserta.</p> : null}
  </section>;
}
