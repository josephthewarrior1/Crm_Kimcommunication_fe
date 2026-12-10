import { isCrmDirectorySourceId, isTagtogProfileForCompany, type TagtogCompanyProfile } from '@/lib/directoryCompany';
import { getTagtogSession, normalizeTagtogNextRequest, proxyCrmRequest } from '@/lib/server/tagtogSso';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const localPortal = 'http://127.0.0.1:19720';
const localScopes = [
  { frontend: 'http://127.0.0.1:19723', crm: 'http://127.0.0.1:19722', directory: 'http://127.0.0.1:19739' },
  { frontend: 'http://127.0.0.1:19743', crm: 'http://127.0.0.1:19742', directory: 'http://127.0.0.1:19740' },
];
const batchSize = 8;
const livePortal = 'https://portal.tagtog.id';
const liveScopes = ['https://crm.tagtog.id', 'https://crm-staging.tagtog.id'].map(frontend => ({
  frontend,
  crm: 'http://127.0.0.1:18057',
  directory: 'http://127.0.0.1:19740',
}));
const maxProfiles = 24;

function json(profiles: Partial<Record<string, TagtogCompanyProfile>>, status = 200) {
  return Response.json({ profiles }, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

function fetchDirectory(origin: string, path: string, key: string) {
  return fetch(origin + '/api/directory' + path, {
    headers: { Accept: 'application/json', 'X-TAGTOG-Directory-Read': key },
    signal: AbortSignal.timeout(3500),
    redirect: 'error',
    cache: 'no-store',
  });
}

async function getDirectoryProfile(request: Request, directory: string, id: string, key: string) {
  const nativeRequest = new Request(new URL('/api/crm/api/companies/' + id, request.url), { headers: request.headers });
  try {
    const native = await proxyCrmRequest(nativeRequest);
    if (!native.ok || String((await native.json())?.id) !== id) return null;
    const response = await fetchDirectory(directory, '/companies/by-source/CRM/Company/' + id, key);
    if (!response.ok) return null;
    const profile: unknown = await response.json();
    return isTagtogProfileForCompany(profile, id) ? profile : null;
  } catch {
    return null;
  }
}

export async function GET(incoming: Request) {
  const callback = process.env.CRM_TAGTOG_CALLBACK_URL;
  const companyId = process.env.TAGTOG_DIRECTORY_COMPANY_ID;
  const live = process.env.NODE_ENV === 'production' && process.env.TAGTOG_DIRECTORY_LIVE === '1' &&
    process.env.TAGTOG_PORTAL_URL === livePortal && companyId === '1';
  const local = process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_TAGTOG_DIRECTORY_LOCAL === '1' &&
    process.env.TAGTOG_PORTAL_URL === localPortal;
  const scope = (live ? liveScopes : local ? localScopes : []).find(scope => callback === scope.frontend + '/api/tagtog/callback'
    && process.env.API_BASE_URL === scope.crm && process.env.TAGTOG_DIRECTORY_ORIGIN === scope.directory);
  if (process.env.NEXT_PUBLIC_TAGTOG_SSO_ENABLED !== 'true' ||
      !scope || !callback || !companyId || !/^[1-9]\d*$/.test(companyId) || process.env.TAGTOG_COMPANY_ID !== companyId) {
    return json({}, 404);
  }

  const request = normalizeTagtogNextRequest(incoming, callback, process.env.CRM_TAGTOG_TRUSTED_PROXY_PORT);
  const url = new URL(request.url);
  if (url.origin !== scope.frontend) return json({}, 404);

  if (request.headers.get('X-TAGTOG-Request') !== '1' ||
      (request.headers.has('sec-fetch-site') && request.headers.get('sec-fetch-site') !== 'same-origin')) {
    return json({}, 403);
  }

  const key = process.env.TAGTOG_DIRECTORY_READ_KEY;
  if (!key || !/^[a-f0-9]{64}$/i.test(key)) return json({}, 503);

  try {
    const session = await getTagtogSession(request);
    if (!session.ok) return json({}, session.status === 401 || session.status === 403 ? session.status : 503);
    const { user } = await session.json();
    const roles: unknown = user?.roles;
    if (!Array.isArray(roles) || roles.includes('USER') || !roles.some(role => role === 'ADMIN' || role === 'MANAGER')) {
      return json({}, 403);
    }

    const search = url.searchParams.get('q')?.trim() ?? '';
    if (search.length > 160 || search.split(/\s+/).length > 12) return json({}, 400);
    const lookupQuery = new URLSearchParams({ q: search, limit: String(maxProfiles) });
    const sourceIdsPath = '/source-ids/CRM/Company';
    const response = await fetchDirectory(scope.directory, live || search ? sourceIdsPath + '?' + lookupQuery : sourceIdsPath, key);
    if (!response.ok) return json({}, 503);
    const { ids: linkedIds }: { ids: unknown } = await response.json();
    if (!Array.isArray(linkedIds)) return json({}, 503);
    const filter = url.searchParams.get('ids');
    const requestedIds = filter === null ? null : new Set(filter.split(','));
    const ids = Array.from(new Set(linkedIds.filter(isCrmDirectorySourceId)))
      .filter(id => !requestedIds || requestedIds.has(id))
      .slice(0, maxProfiles);

    const profiles: Record<string, TagtogCompanyProfile> = {};
    for (let offset = 0; offset < ids.length; offset += batchSize) {
      const entries = await Promise.all(ids.slice(offset, offset + batchSize).map(async id =>
        [id, await getDirectoryProfile(request, scope.directory, id, key)] as const));
      for (const [id, profile] of entries) {
        if (profile) profiles[id] = profile;
      }
    }
    return json(profiles);
  } catch {
    return json({}, 503);
  }
}
