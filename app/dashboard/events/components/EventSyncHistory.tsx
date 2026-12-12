'use client';

import { useEffect, useState } from 'react';
import { crmService, type SyncHistoryEntry } from '../../../../lib/services/crmService';

const date = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta',
});

export function EventSyncHistory({ eventId, personal, revision }: { eventId: number; personal: boolean; revision: number }) {
  const [open, setOpen] = useState(false);
  return <details className="mb-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800"
    onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">Riwayat sync{personal ? ' saya' : ''} · PMS dan EMS</summary>
    {open && <History key={revision} eventId={eventId} />}
  </details>;
}

function History({ eventId }: { eventId: number }) {
  const [entries, setEntries] = useState<SyncHistoryEntry[] | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    crmService.getSyncHistory(eventId, controller.signal).then(rows => {
      if (!controller.signal.aborted) setEntries(rows);
    }).catch(failure => {
      if (!controller.signal.aborted) setError(failure?.status === 403
        ? 'Akses riwayat event ini ditolak. Minta Admin CRM memeriksa penugasan PIC.'
        : 'Riwayat belum bisa dimuat. Periksa koneksi lalu coba lagi.');
    });
    return () => controller.abort();
  }, [eventId, reload]);
  return <div className="mt-3">
    <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-600">
      <span>Maksimal 20 konfirmasi terbaru yang tercatat di CRM untuk event ini.</span>
      <button type="button" disabled={!error && !entries} className="font-semibold text-blue-700 underline"
        onClick={() => { setError(''); setEntries(null); setReload(value => value + 1); }}>Muat ulang</button>
    </div>
    {error ? <p role="alert" className="mt-2 text-red-700">{error}</p>
      : !entries ? <p role="status" className="mt-2">Memuat riwayat…</p>
      : !entries.length ? <p role="status" className="mt-2">Belum ada sync yang tercatat. Membuka pratinjau saja tidak menambah riwayat.</p>
      : <ol className="mt-2 max-h-72 divide-y divide-slate-200 overflow-y-auto">
        {entries.map((row, index) => <li key={index} className="py-2">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <strong className={row.failed ? 'text-red-700' : 'text-blue-700'}>{row.source} · {row.failed ? 'Gagal' : 'Selesai'}</strong>
            <span className="break-words">{row.actor}</span>
            <time className="text-xs text-slate-600" dateTime={row.time}>{date.format(new Date(row.time))} WIB</time>
          </div>
          <p className="mt-1 text-slate-700">{row.summary}</p>
        </li>)}
      </ol>}
  </div>;
}
