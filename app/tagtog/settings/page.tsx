import { notFound } from 'next/navigation';
import { getCrmSettingsEmbedOrigin } from '../../../lib/server/crmSettingsEmbed.cjs';
import CrmSettingsPane from './CrmSettingsPane';

export const dynamic = 'force-dynamic';

export default function CrmSettingsPage() {
  const portalOrigin = getCrmSettingsEmbedOrigin();
  if (!portalOrigin) notFound();
  return (
    <main className="min-h-screen bg-white p-4 text-slate-900 sm:p-6">
      <CrmSettingsPane portalOrigin={portalOrigin}
        managedRoles={process.env.NEXT_PUBLIC_TAGTOG_ROLE_MANAGEMENT_ENABLED === 'true'} />
    </main>
  );
}
