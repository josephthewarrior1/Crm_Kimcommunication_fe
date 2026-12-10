'use client';

import { useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type Frame = { src: string; origin: string };
type FrameState = { status: 'loading' } | { status: 'ready'; frame: Frame } | { status: 'error'; message: string };

type SyncProps = { onClose: () => void } & (
  { source: 'ems'; eventId: number; onSynced: () => void } |
  { source: 'pms'; onSynced: (eventId: number) => void }
);

export function TagtogSyncDialog(props: SyncProps) {
  const { onClose, onSynced } = props;
  const isProject = props.source === 'pms';
  const eventId = props.source === 'ems' ? props.eventId : undefined;
  const iframe = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<FrameState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [frameHeight, setFrameHeight] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function loadFrame() {
      const path = isProject ? '/api/tagtog/project-import/embed' : '/api/tagtog/data-sync/embed?eventId=' + eventId;
      const response = await fetch(path, {
        credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: controller.signal,
      });
      if (response.status === 403) throw new Error(isProject
        ? 'Minta admin kantor memberikan izin untuk mengimpor proyek PMS ke CRM.'
        : 'Akun ini belum memiliki izin untuk menarik peserta ke event CRM ini.');
      if (response.status === 401) throw new Error('Sesi CRM berakhir. Masuk kembali melalui TAGTOG.');
      if (response.status === 404) throw new Error(isProject ? 'Impor proyek PMS belum tersedia untuk CRM ini.' : 'Event CRM atau koneksi ke EMS belum tersedia.');
      if (!response.ok) throw new Error('Koneksi ke ' + (isProject ? 'PMS' : 'EMS') + ' belum bisa dibuka. Coba lagi.');
      const frame: Frame = await response.json();
      if (new URL(frame.src).origin !== frame.origin) throw new Error('Alamat koneksi aplikasi tidak valid.');
      if (!controller.signal.aborted) setState({ status: 'ready', frame });
    }
    loadFrame().catch((error) => {
      if (!controller.signal.aborted) setState({ status: 'error', message: error instanceof Error ? error.message : 'Koneksi aplikasi belum bisa dibuka.' });
    });
    return () => controller.abort();
  }, [eventId, isProject, attempt]);

  useEffect(() => {
    if (state.status !== 'ready') return;
    function receive(event: MessageEvent) {
      if (state.status !== 'ready' || !iframe.current?.contentWindow || event.source !== iframe.current.contentWindow
        || event.origin !== state.frame.origin || !event.data || (!isProject && event.data.crmEventId !== eventId)) return;
      const prefix = isProject ? 'tagtog.crm-project-import.' : 'tagtog.crm-event-sync.';
      if (event.data.type === prefix + 'busy' && typeof event.data.busy === 'boolean') setBusy(event.data.busy);
      if (event.data.type === prefix + 'resize' && Number.isSafeInteger(event.data.height) && event.data.height > 0)
        setFrameHeight(Math.min(704, Math.max(160, event.data.height)));
      if (event.data.type === prefix + 'completed' && Number.isSafeInteger(event.data.crmEventId) && event.data.crmEventId > 0) {
        setBusy(false);
        onSynced(event.data.crmEventId);
      }
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [eventId, isProject, state, onSynced]);

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent aria-describedby={undefined} className="max-w-3xl" onPointerDownOutside={event => { if (busy) event.preventDefault(); }}>
      <DialogHeader><DialogTitle>{isProject ? 'Sync PMS Events' : 'Tarik peserta dari EMS'}</DialogTitle></DialogHeader>
      {state.status === 'loading' && <p role="status" className="p-6 text-sm text-slate-600">{isProject ? 'Memuat proyek PMS…' : 'Memuat pilihan event EMS…'}</p>}
      {state.status === 'error' && <div className="p-6 text-sm">
        <p role="alert" className="mb-3 text-slate-700">{state.message}</p>
        <button type="button" className="ms-modal-secondary" onClick={() => {
          setState({ status: 'loading' });
          setAttempt(value => value + 1);
        }}>Coba lagi</button>
      </div>}
      {state.status === 'ready' && <iframe ref={iframe} title={isProject ? 'Pilih proyek dan tinjau event CRM' : 'Pilih event EMS dan tinjau peserta'} src={state.frame.src}
        sandbox="allow-forms allow-same-origin allow-scripts" referrerPolicy="origin"
        style={frameHeight ? {height: `min(70dvh, ${frameHeight}px)`} : undefined}
        className="block h-[min(70dvh,44rem)] min-h-0 w-full border-0 bg-white" />}
    </DialogContent>
  </Dialog>;
}
