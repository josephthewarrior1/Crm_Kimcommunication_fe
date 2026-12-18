'use client';

import { useEffect, useId, useState } from 'react';
import { CalendarDays, RefreshCw } from 'lucide-react';
import { crmService } from '../../../../lib/services/crmService';
import type { EmsSource } from '../../../../lib/types';
import { EmsEventSelector } from './EmsEventSelector';
import { tagtogSsoEnabled } from '../../../../lib/utils/tagtogAuth';

export function OfficeEmsSourceButton({ eventId, onEdit }: { eventId?: number | null; onEdit: () => void }) {
  const [label, setLabel] = useState<{ id: number; name: string } | null>(null);
  useEffect(() => {
    if (!eventId) return;
    const controller = new AbortController();
    crmService.getOfficeEmsEvents(controller.signal).then(events => {
      if (!controller.signal.aborted) setLabel({ id: eventId, name: events.find(e => e.id === eventId)?.name || 'Event sumber sudah tidak tersedia' });
    }).catch(() => {
      if (!controller.signal.aborted) setLabel({ id: eventId, name: 'Nama sumber belum tersedia' });
    });
    return () => controller.abort();
  }, [eventId]);
  return <div className="flex min-w-0 flex-[1_1_25rem] flex-wrap items-center gap-x-4 gap-y-2">
    <div className="flex min-w-0 flex-[1_1_15rem] items-center gap-3">
      <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0 text-blue-600" />
      <div className="min-w-0">
        <p className="text-xs text-slate-600">Sumber EMS</p>
        <p className="mt-0.5 text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">
          {!eventId ? 'Belum dipilih' : label?.id === eventId ? label.name : 'Memuat nama…'}
        </p>
      </div>
    </div>
    <button type="button" onClick={onEdit}
      className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
      {eventId ? 'Ubah sumber EMS' : 'Pilih event EMS'}
    </button>
  </div>;
}

export function EmsMappingField({ source, onSourceChange, eventId, onEventIdChange, officeAdmin = false }: {
  officeAdmin?: boolean;
  source: EmsSource; onSourceChange: (value: EmsSource) => void;
  eventId: number; onEventIdChange: (value: number) => void;
}) {
  const sourceId = useId();
  const [revision, setRevision] = useState(0);
  const [list, setList] = useState<{ source: EmsSource; revision: number; items: { id: number; name: string }[]; status: 'loading' | 'ready' | 'error'; error: string }>({ source, revision, items: [], status: 'loading', error: '' });
  useEffect(() => {
    if (tagtogSsoEnabled && !officeAdmin) return;
    let active = true;
    const request = tagtogSsoEnabled ? crmService.getOfficeEmsEvents() : crmService.getEmsEvents(source);
    request.then(items => {
      if (active) setList({ source, revision, items, status: 'ready', error: '' });
    }).catch(error => {
      const message = error instanceof Error && error.message !== 'Failed to fetch' ? error.message : 'Backend CRM belum dapat dihubungi. Daftar event akan dimuat setelah backend terhubung.';
      if (active) setList({ source, revision, items: [], status: 'error', error: message });
    });
    return () => { active = false; };
  }, [source, revision, officeAdmin]);
  const current = list.source === source && list.revision === revision;
  const ready = current && list.status === 'ready';
  const loading = !current || list.status === 'loading';
  if (tagtogSsoEnabled && officeAdmin) return <fieldset className="space-y-2 rounded-lg border border-slate-200 p-3">
    <legend className="px-1 text-sm font-semibold text-slate-700">Hubungkan ke EMS</legend>
    <label htmlFor={sourceId} className="block text-xs font-medium text-slate-600">Event EMS kantor ini</label>
    <select id={sourceId} disabled={!ready} value={source === 'TAGTOG' && eventId ? eventId : ''}
      onChange={event => { onEventIdChange(Number(event.target.value)); onSourceChange('TAGTOG'); }}
      className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900">
      <option value="">{loading ? 'Memuat event…' : 'Pilih event EMS (opsional)'}</option>
      {source === 'TAGTOG' && eventId > 0 && !list.items.some(item => item.id === eventId) &&
        <option value={eventId}>Sumber tersimpan · #{eventId}</option>}
      {ready && list.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>
    {ready && !list.items.length && <p role="status" className="text-xs text-slate-600">Belum ada event EMS yang bisa dipilih. Periksa apakah event sudah dibuat di EMS kantor ini, lalu buka kembali formulir.</p>}
    {current && list.status === 'error' && <p role="alert" className="text-xs text-amber-800">{list.error} <button type="button"
      className="underline" onClick={() => setRevision(value => value + 1)}>Coba lagi</button></p>}
  </fieldset>;
  if (tagtogSsoEnabled) return <fieldset className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
    <legend className="px-1 text-sm font-semibold text-slate-700">Peserta dari EMS</legend>
    <p className="text-xs leading-5 text-slate-600">Setelah event disimpan, buka detailnya dan pilih <strong>Tarik peserta dari EMS</strong> untuk melihat sumber dan peserta.</p>
  </fieldset>;
  return <fieldset className="space-y-3 rounded-lg border border-slate-200 p-3">
    <legend className="px-1 text-sm font-semibold text-slate-700">Hubungkan ke EMS</legend>
    <div><label htmlFor={sourceId} className="mb-1.5 block text-xs font-medium text-slate-600">Sumber EMS</label>
      <select id={sourceId} value={source} onChange={event => { onEventIdChange(0); onSourceChange(event.target.value as EmsSource); }} className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none">
        <option value="LEGACY">EMS Lama</option><option value="V2">EMS Baru (v2)</option>
      </select>
    </div>
    <EmsEventSelector key={source} events={ready ? list.items : []} value={eventId} onChange={onEventIdChange} disabled={source === 'V2' && !ready} ariaLabel={source === 'V2' ? 'Event EMS Baru' : 'Event EMS Lama'} />
    {loading && <p role="status" className="text-xs text-slate-500">Memuat event {source === 'V2' ? 'EMS Baru' : 'EMS Lama'}…</p>}
    {ready && list.items.length === 0 && <p role="status" className="text-xs text-slate-500">Belum ada event yang tersedia dari sumber ini.</p>}
    {current && list.status === 'error' && <div role="alert" className="rounded-md bg-amber-50 p-3 text-xs leading-5 text-amber-800"><p>{list.error}</p><button type="button" onClick={() => setRevision(value => value + 1)} className="mt-2 inline-flex items-center gap-1 font-semibold underline"><RefreshCw aria-hidden="true" className="h-3 w-3" />Coba lagi</button></div>}
    <p className="text-[11px] leading-5 text-slate-500">Sumber dipilih per event. Saat sumber diganti, pilih ulang event yang akan dihubungkan.</p>
  </fieldset>;
}
