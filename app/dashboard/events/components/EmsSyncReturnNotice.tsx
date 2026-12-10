'use client';

import { useEffect, useRef, useState } from 'react';
import { dismissEmsRefusal, emsNoticeText, emsSyncDenial, readEmsRefusal, rememberEmsRefusal } from '../../../../lib/utils/emsSyncNotice';

/** The original confirmation was refused. Recheck current eligibility after SSO without resending it. */
export function EmsSyncReturnNotice({ scope, eventId }: { scope: string; eventId: number }) {
  const [reason, setReason] = useState<keyof typeof emsNoticeText | null>(null);
  const banner = useRef<HTMLElement>(null);
  const visible = reason !== null;
  useEffect(() => {
    if (visible && banner.current) {
      banner.current.focus({ preventScroll: true });
      banner.current.scrollIntoView({ block: 'nearest' });
    }
  }, [visible]);
  useEffect(() => {
    const controller = new AbortController();
    async function restore() {
      let pending;
      try { pending = readEmsRefusal(window.sessionStorage, scope, eventId); } catch { return; }
      if (!pending) return;
      setReason(pending.reason);
      if (pending.reason !== 'session') return;
      try {
        const response = await fetch('/api/crm/api/events/office-ems/access', {
          method: 'GET', credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        });
        if (response.status !== 403) return;
        const data = await response.json();
        const confirmed = emsSyncDenial({ status: response.status, code: data?.error });
        if (controller.signal.aborted || !confirmed || !readEmsRefusal(sessionStorage, scope, eventId)) return;
        rememberEmsRefusal(sessionStorage, scope, eventId, confirmed);
        setReason(confirmed);
      } catch { /* Keep the session notice if eligibility cannot be verified. */ }
    }
    void restore();
    return () => controller.abort();
  }, [scope, eventId]);
  if (!reason) return null;
  return <aside role="alert" ref={banner} tabIndex={-1} className="scroll-mt-24 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
    <h2 className="font-semibold">Konfirmasi sync EMS</h2>
    <p className="mt-1 text-sm">{emsNoticeText[reason]}</p>
    <button type="button" className="mt-2 rounded px-1 text-sm font-semibold underline focus-visible:outline-2" onClick={() => {
      try { dismissEmsRefusal(window.sessionStorage, scope, eventId); } finally { setReason(null); }
    }}>Tutup pemberitahuan</button>
  </aside>;
}
