import type { ApiFailure } from '../services/apiService';

type Denial = 'event' | 'role' | 'package';
type Notice = Denial | 'session' | 'unknown';
export const emsNoticeText: Record<Notice, string> = {
  event: 'Akses sinkronisasi untuk event ini sudah dicabut. Peserta belum masuk ke CRM dari konfirmasi ini.',
  role: 'Peran Anda sudah tidak mengizinkan sinkronisasi peserta EMS untuk event ini. Peserta belum masuk ke CRM dari konfirmasi ini.',
  package: 'Paket EMS kantor Anda tidak aktif. Peserta belum masuk ke CRM dari konfirmasi ini.',
  session: 'Sesi CRM berakhir saat konfirmasi. Periksa daftar peserta sebelum mencoba lagi.',
  unknown: 'Hasil sinkronisasi belum dapat dipastikan. Periksa daftar peserta sebelum mencoba lagi.',
};

export function emsSyncDenial(failure: Partial<ApiFailure> | null): Denial | null {
  if (failure?.status !== 403) return null;
  switch (failure.code) {
    case 'CRM_EVENT_ACCESS_DENIED': return 'event';
    case 'CRM_ADMIN_REQUIRED': return 'role';
    case 'EMS_PACKAGE_REQUIRED': return 'package';
    default: return null;
  }
}

const key = 'crm.ems-sync-refusal.v1';
const lifetime = 10 * 60 * 1000;
type StoredNotice = { scope: string; eventId: number; expires: number; reason: Notice };
const validScope = (scope?: string) => typeof scope === 'string' && /^[a-f0-9]{64}$/.test(scope);

/** Only keep a reason and destination in this tab. The server supplies the account/office scope. */
export function rememberEmsRefusal(storage: Storage, scope: string, eventId: number, reason: Notice, now = Date.now()) {
  if (!validScope(scope) || !Number.isSafeInteger(eventId) || eventId < 1) return;
  storage.setItem(key, JSON.stringify({ scope, eventId, reason, expires: now + lifetime }));
}

export function readEmsRefusal(storage: Storage, scope: string, eventId: number, now = Date.now()): StoredNotice | null {
  if (!validScope(scope)) return null;
  const raw = storage.getItem(key);
  if (!raw) return null;
  try {
    const row = JSON.parse(raw);
    if (!row || !Number.isSafeInteger(row.expires) || row.expires <= now || row.expires > now + lifetime
      || !Object.prototype.hasOwnProperty.call(emsNoticeText, row.reason)) throw new Error('Invalid notice');
    return row.scope === scope && row.eventId === eventId ? row : null;
  } catch { storage.removeItem(key); return null; }
}

export function dismissEmsRefusal(storage: Storage, scope: string, eventId: number) {
  if (readEmsRefusal(storage, scope, eventId)) storage.removeItem(key);
}
