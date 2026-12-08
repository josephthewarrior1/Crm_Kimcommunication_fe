'use client';

import { useAuth } from '../../../lib/context/AuthContext';
import UserManagementPanel from '../../dashboard/users/components/UserManagementPanel';

export default function CrmSettingsPane({ portalOrigin, managedRoles }: {
  portalOrigin: string;
  managedRoles: boolean;
}) {
  const { user, isLoading, isAdmin } = useAuth();
  if (isLoading) return <p role="status" className="text-sm text-slate-600">Memeriksa akses CRM…</p>;
  if (!user) return (
    <div role="alert" className="rounded-lg border border-slate-200 p-5">
      <h1 className="text-lg font-semibold">Pengaturan CRM belum bisa dibuka</h1>
      <p className="mt-2 text-sm text-slate-600">Sesi CRM belum aktif. Buka ulang tab CRM dari Pengaturan TAGTOG.</p>
      <a className="mt-3 inline-block rounded-md px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50"
        href="/api/tagtog/start?returnTo=%2Ftagtog%2Fsettings">Coba lagi</a>
      <a className="mt-3 inline-block rounded-md px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50"
        href={portalOrigin + '/pengaturan'} target="_top">Kembali ke Pengaturan TAGTOG</a>
    </div>
  );
  if (!isAdmin) return (
    <div className="rounded-lg border border-slate-200 p-5">
      <h1 className="text-lg font-semibold">Akses terbatas</h1>
      <p className="mt-2 text-sm text-slate-600">Pengaturan CRM hanya tersedia untuk Admin CRM.</p>
    </div>
  );
  if (managedRoles) return (
    <div className="rounded-lg border border-slate-200 p-5">
      <h1 className="text-lg font-semibold">Pengguna CRM</h1>
      <p className="mt-2 text-sm text-slate-600">Peran CRM diatur dari Pengguna Kantor.</p>
      <button type="button" className="mt-3 rounded-md px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50"
        onClick={() => {
          if (window === window.parent) window.location.assign(portalOrigin + '/office');
          else window.parent.postMessage({ type: 'tagtog-open-office-users' }, portalOrigin);
        }}>
        Buka Pengguna Kantor
      </button>
    </div>
  );
  return <UserManagementPanel centralIdentity />;
}
