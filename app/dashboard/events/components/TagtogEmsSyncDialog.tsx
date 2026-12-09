'use client';

import { useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type Frame = { src: string; origin: string };
type FrameState = { status: 'loading' } | { status: 'ready'; frame: Frame } | { status: 'error'; message: string };

export function TagtogEmsSyncDialog({ eventId, onClose, onSynced }: {
  eventId: number; onClose: () => void; onSynced: () => void;
}) {
  const iframe = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<FrameState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function loadFrame() {
      const response = await fetch('/api/tagtog/data-sync/embed?eventId=' + eventId, {
        credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: controller.signal,
      });
      if (response.status === 403) throw new Error('Akun ini belum memiliki izin untuk menarik peserta ke event CRM ini.');
      if (response.status === 401) throw new Error('Sesi CRM berakhir. Masuk kembali untuk menarik peserta EMS.');
      if (response.status === 404) throw new Error('Event CRM atau koneksi ke EMS belum tersedia.');
      if (!response.ok) throw new Error('Koneksi ke EMS belum bisa dibuka. Coba lagi.');
      const frame: Frame = await response.json();
      if (new URL(frame.src).origin !== frame.origin) throw new Error('Alamat koneksi EMS tidak valid.');
      if (!controller.signal.aborted) setState({ status: 'ready', frame });
    }
    loadFrame().catch((error) => {
      if (!controller.signal.aborted) setState({ status: 'error', message: error instanceof Error ? error.message : 'Koneksi ke EMS belum bisa dibuka.' });
    });
    return () => controller.abort();
  }, [eventId, attempt]);

  useEffect(() => {
    if (state.status !== 'ready') return;
    function receive(event: MessageEvent) {
      if (state.status !== 'ready' || !iframe.current?.contentWindow || event.source !== iframe.current.contentWindow
        || event.origin !== state.frame.origin || event.data?.crmEventId !== eventId) return;
      if (event.data.type === 'tagtog.crm-event-sync.busy' && typeof event.data.busy === 'boolean') setBusy(event.data.busy);
      if (event.data.type === 'tagtog.crm-event-sync.completed') {
        setBusy(false);
        onSynced();
      }
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [eventId, state, onSynced]);

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent aria-describedby={undefined} className="max-w-3xl" onPointerDownOutside={event => { if (busy) event.preventDefault(); }}>
      <DialogHeader><DialogTitle>Tarik peserta dari EMS</DialogTitle></DialogHeader>
      {state.status === 'loading' && <p role="status" className="p-6 text-sm text-slate-600">Memuat pilihan event EMS…</p>}
      {state.status === 'error' && <div className="p-6 text-sm">
        <p role="alert" className="mb-3 text-slate-700">{state.message}</p>
        <button type="button" className="ms-modal-secondary" onClick={() => {
          setState({ status: 'loading' });
          setAttempt(value => value + 1);
        }}>Coba lagi</button>
      </div>}
      {state.status === 'ready' && <iframe ref={iframe} title="Pilih event EMS dan tinjau peserta" src={state.frame.src}
        sandbox="allow-forms allow-same-origin allow-scripts" referrerPolicy="origin"
        className="block h-[min(70dvh,44rem)] min-h-0 w-full border-0 bg-white" />}
    </DialogContent>
  </Dialog>;
}
