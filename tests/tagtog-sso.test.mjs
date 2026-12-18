import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../lib/server/tagtogSso.ts', import.meta.url), 'utf8');
const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
const mod = { exports: {} };
new Function('require', 'module', 'exports', output)(createRequire(new URL('../lib/server/tagtogSso.ts', import.meta.url)), mod, mod.exports);
const { createTagtogHandlers, newTagtogStore, safeTagtogReturnTo, normalizeTagtogNextRequest, tagtogCookieNames } = mod.exports;
const origin = 'http://127.0.0.1:8188';
const config = { enabled: true, portalUrl: 'http://127.0.0.1:4180', callbackUrl: origin + '/api/tagtog/callback', apiBaseUrl: 'http://127.0.0.1:8186', clientId: 'crm-local' };
const cookieNames = tagtogCookieNames(config);
const token = 'a'.repeat(43);
const code = 'c'.repeat(43);
const user = { id: 23, username: 'local-crm', email: 'local@example.test', fullName: 'Local CRM', roles: ['ADMIN'], allowedEventIds: [7] };
const body = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const request = (path, options = {}) => new Request(origin + path, options);
const getCookie = (response, name) => {
  const value = response.headers.get('set-cookie') || '';
  const match = value.match(new RegExp('(?:^|,\\s*)' + name + '=([^;]*)'));
  return match ? name + '=' + match[1] : '';
};
function fixture(options = {}) {
  let now = Date.parse('2026-10-21T05:00:00Z');
  const store = newTagtogStore(), calls = [];
  const fetcher = async (url, init = {}) => {
    assert.ok(String(url).startsWith(config.apiBaseUrl + '/api/'), 'Only the pinned local backend is contacted');
    calls.push({ url: String(url), init });
    if (String(url).endsWith('/api/tagtog/exchange')) return options.exchange ? options.exchange() : body({ token, expiresAt: new Date(now + 3600000).toISOString(), ...user });
    if (String(url).endsWith('/api/auth/me')) return options.me ? options.me(init) : body({ ...user, password: 'never-return-this', secret: 'never-return-this' });
    if (String(url).endsWith('/api/auth/logout')) { if (options.logoutFail) throw new Error('Local service unavailable'); return body({ signedOut: true }); }
    if (/\/api\/events\/[1-9]\d*$/.test(String(url))) return options.event ? options.event() : body({ id: Number(String(url).split('/').at(-1)) });
    return options.proxy ? options.proxy() : body({ items: [] });
  };
  const handlers = createTagtogHandlers({ ...config, ...options.config }, { store, fetch: fetcher, now: () => now });
  return { handlers, store, calls, advance: milliseconds => { now += milliseconds; } };
}
async function start(f, returnTo = '/dashboard/events?eventId=7', cookie = '') {
  const response = await f.handlers.start(request('/api/tagtog/start?returnTo=' + encodeURIComponent(returnTo), {
    headers: cookie ? { cookie } : undefined,
  }));
  assert.equal(response.status, 303);
  const authorize = new URL(response.headers.get('location'));
  return { cookie: getCookie(response, cookieNames.transaction), state: authorize.searchParams.get('state'), response, authorize };
}
async function login(f) {
  const tx = await start(f);
  const response = await f.handlers.callback(request('/api/tagtog/callback?code=' + code + '&state=' + tx.state, { headers: { cookie: tx.cookie } }));
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), origin + '/dashboard/events?eventId=7');
  const cookie = getCookie(response, cookieNames.session);
  const sessionResponse = await f.handlers.session(request('/api/tagtog/session', { headers: { cookie, 'X-TAGTOG-Request': '1' } }));
  assert.equal(sessionResponse.status, 200);
  return { cookie, response, session: await sessionResponse.json() };
}

test('an active human session survives day 179 and expires on day 180', async () => {
  const maximumAge = 180 * 86400;
  const f = fixture({exchange: () => body({token, expiresAt: new Date(Date.parse('2026-10-21T05:00:00Z') + maximumAge * 1000).toISOString(), ...user})});
  const {cookie, response} = await login(f);
  assert.match(response.headers.get('set-cookie'), /Max-Age=15552000/);
  const status = async () => (await f.handlers.session(request('/api/tagtog/session', {headers:{cookie,'X-TAGTOG-Request':'1'}}))).status;
  f.advance((maximumAge - 1) * 1000);
  assert.equal(await status(), 200);
  f.advance(1000);
  assert.equal(await status(), 401);
});

test('return notices follow the authenticated office and native user across logins', async () => {
  const scope = async (companyId, id) => {
    const f = fixture({
      exchange: () => body({ token, companyId, expiresAt: '2026-10-21T05:55:00Z' }),
      me: () => body({ ...user, id }),
    });
    return (await login(f)).session.user.syncNoticeScope;
  };
  const original = await scope(2, 23);
  assert.match(original, /^[a-f0-9]{64}$/);
  assert.equal(await scope(2, 23), original);
  assert.notEqual(await scope(3, 23), original);
  assert.notEqual(await scope(2, 24), original);
  assert.equal(await scope(undefined, 23), undefined);
});

test('disabled or unsafe configuration fails without an upstream request', async () => {
  for (const changed of [{ enabled: false }, { portalUrl: 'http://example.test' }, { callbackUrl: origin + '/wrong' }, { apiBaseUrl: 'http://127.0.0.1:8186/path' }]) {
    const f = fixture({ config: changed });
    const response = await f.handlers.start(request('/api/tagtog/start'));
    assert.ok(response.status === 303 || response.status === 503);
    assert.equal(f.calls.length, 0);
    assert.equal(f.store.transactions.size, 0);
  }
});

test('returnTo resumes dashboard paths and rejects open redirects or encoded tricks', () => {
  assert.equal(safeTagtogReturnTo('/dashboard/events?eventId=7'), '/dashboard/events?eventId=7');
  for (const value of ['https://example.test', '//example.test', '/dashboard-evil', '/dashboard/../../login', '/dashboard/%2f%2fevil', '/dashboard/\\evil', '/dashboard?x=%250a', '/login', '/dashboard#token', '/dashboard\n']) assert.equal(safeTagtogReturnTo(value), '/dashboard');
});

test('only the explicitly enabled CRM pane can be framed by its exact TAGTOG parent', async () => {
  const { getCrmSettingsEmbedOrigin } = require('../lib/server/crmSettingsEmbed.cjs');
  const nextConfig = require('../next.config.js');
  const configurations = [
    ['http://127.0.0.1:19720', 'http://127.0.0.1:19743/api/tagtog/callback'],
    ['https://portal.tagtog.id', 'https://crm-staging.tagtog.id/api/tagtog/callback'],
    ['https://portal.tagtog.id', 'https://crm.tagtog.id/api/tagtog/callback'],
  ];

  for (const [portalOrigin, callback] of configurations) {
    const env = {
      CRM_TAGTOG_SETTINGS_EMBED_ORIGIN: portalOrigin, TAGTOG_PORTAL_URL: portalOrigin,
      CRM_TAGTOG_CALLBACK_URL: callback, NEXT_PUBLIC_TAGTOG_SSO_ENABLED: 'true',
    };
    assert.equal(getCrmSettingsEmbedOrigin(env), portalOrigin);
    for (const changed of [
      { CRM_TAGTOG_SETTINGS_EMBED_ORIGIN: '*' },
      { TAGTOG_PORTAL_URL: portalOrigin + '.outside.test' },
      { CRM_TAGTOG_CALLBACK_URL: callback + '?open=1' },
      { NEXT_PUBLIC_TAGTOG_SSO_ENABLED: 'false' },
    ]) assert.equal(getCrmSettingsEmbedOrigin({ ...env, ...changed }), null);
  }

  const keys = ['CRM_TAGTOG_SETTINGS_EMBED_ORIGIN', 'TAGTOG_PORTAL_URL', 'CRM_TAGTOG_CALLBACK_URL', 'NEXT_PUBLIC_TAGTOG_SSO_ENABLED'];
  const original = keys.map(key => [key, process.env[key]]);
  try {
    for (const [portalOrigin, callback] of configurations) {
      Object.assign(process.env, {
        CRM_TAGTOG_SETTINGS_EMBED_ORIGIN: portalOrigin, TAGTOG_PORTAL_URL: portalOrigin,
        CRM_TAGTOG_CALLBACK_URL: callback, NEXT_PUBLIC_TAGTOG_SSO_ENABLED: 'true',
      });
      assert.deepEqual(await nextConfig.headers(), [{
        source: '/tagtog/settings', headers: [
          { key: 'Content-Security-Policy', value: 'frame-ancestors ' + portalOrigin },
          { key: 'Cache-Control', value: 'private, no-store' },
        ],
      }]);
    }
    delete process.env.CRM_TAGTOG_SETTINGS_EMBED_ORIGIN;
    assert.equal((await nextConfig.headers())[0].headers[0].value, "frame-ancestors 'none'");
  } finally {
    for (const [key, value] of original) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('company directory recognizes the exact production and staging CRM origins', async () => {
  const routePath = new URL('../app/api/tagtog/directory-companies/route.ts', import.meta.url);
  const routeSource = ts.transpileModule(readFileSync(routePath, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const route = { exports: {} };
  let sessionRequests = 0;
  const dependencies = {
    '@/lib/directoryCompany': {},
    '@/lib/server/tagtogSso': {
      normalizeTagtogNextRequest,
      getTagtogSession: async () => {
        sessionRequests++;
        return body({}, 401);
      },
      proxyCrmRequest: () => assert.fail('An unauthenticated request reached CRM'),
    },
  };
  new Function('require', 'module', 'exports', routeSource)(name => {
    assert.ok(Object.hasOwn(dependencies, name));
    return dependencies[name];
  }, route, route.exports);

  const directoryEnv = {
    NODE_ENV: 'production',
    TAGTOG_DIRECTORY_LIVE: '1',
    TAGTOG_DIRECTORY_COMPANY_ID: '1',
    TAGTOG_COMPANY_ID: '1',
    TAGTOG_PORTAL_URL: 'https://portal.tagtog.id',
    API_BASE_URL: 'http://127.0.0.1:18057',
    TAGTOG_DIRECTORY_ORIGIN: 'http://127.0.0.1:19740',
    TAGTOG_DIRECTORY_READ_KEY: 'a'.repeat(64),
    NEXT_PUBLIC_TAGTOG_SSO_ENABLED: 'true',
    CRM_TAGTOG_TRUSTED_PROXY_PORT: '18058',
    CRM_TAGTOG_CALLBACK_URL: '',
  };
  const original = Object.keys(directoryEnv).map(key => [key, process.env[key]]);
  const directoryRequest = (host, site = 'same-origin') => new Request('http://127.0.0.1:18058/api/tagtog/directory-companies', {
    headers: { host, 'x-forwarded-host': host, 'x-forwarded-proto': 'https', 'sec-fetch-site': site, 'X-TAGTOG-Request': '1' },
  });
  try {
    Object.assign(process.env, directoryEnv);
    for (const host of ['crm.tagtog.id', 'crm-staging.tagtog.id']) {
      process.env.CRM_TAGTOG_CALLBACK_URL = 'https://' + host + '/api/tagtog/callback';
      assert.equal((await route.exports.GET(directoryRequest(host))).status, 401);
      assert.equal((await route.exports.GET(directoryRequest(host, 'cross-site'))).status, 403);
      assert.equal((await route.exports.GET(directoryRequest(host + '.outside.test'))).status, 404);
    }
    process.env.CRM_TAGTOG_CALLBACK_URL = 'https://crm.tagtog.id.outside.test/api/tagtog/callback';
    assert.equal((await route.exports.GET(directoryRequest('crm.tagtog.id.outside.test'))).status, 404);
    process.env.CRM_TAGTOG_CALLBACK_URL = 'https://crm.tagtog.id/api/tagtog/callback';
    process.env.API_BASE_URL = 'http://127.0.0.1:18056';
    assert.equal((await route.exports.GET(directoryRequest('crm.tagtog.id'))).status, 404);
    assert.equal(sessionRequests, 2);
  } finally {
    for (const [key, value] of original) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('settings return target is exact and standard viewer routing stays separate', async () => {
  const settingsPath = '/tagtog/settings';
  assert.equal(safeTagtogReturnTo(settingsPath), '/dashboard');
  assert.equal(safeTagtogReturnTo(settingsPath, true), settingsPath);
  for (const path of [settingsPath + '?open=1', settingsPath + '/', settingsPath + '#admin', '//evil.test' + settingsPath]) {
    assert.equal(safeTagtogReturnTo(path, true), '/dashboard');
  }

  const viewer = () => body({ ...user, roles: ['USER'] });
  for (const fixtureMe of [undefined, viewer]) {
    const f = fixture({ config: { settingsEmbedEnabled: true }, me: fixtureMe });
    const tx = await start(f, settingsPath);
    const response = await f.handlers.callback(request('/api/tagtog/callback?code=' + code + '&state=' + tx.state, {
      headers: { cookie: tx.cookie },
    }));
    assert.equal(response.headers.get('location'), origin + settingsPath);
  }

  const standalone = fixture({ config: { settingsEmbedEnabled: true }, me: viewer });
  const tx = await start(standalone, '/dashboard/users');
  const response = await standalone.handlers.callback(request('/api/tagtog/callback?code=' + code + '&state=' + tx.state, {
    headers: { cookie: tx.cookie },
  }));
  assert.equal(response.headers.get('location'), origin + '/dashboard/events');
});

test('HTTPS reverse proxy normalization requires the configured loopback port and exact forwarded origin', () => {
  const publicHost = 'crm-staging.example.test';
  const callback = 'https://' + publicHost + '/api/tagtog/callback';
  const route = '/api/tagtog/start?returnTo=%2Fdashboard';
  const headers = { host: publicHost, 'x-forwarded-host': publicHost, 'x-forwarded-proto': 'https' };
  const proxied = new Request('http://127.0.0.1:18058' + route, { headers });
  assert.equal(normalizeTagtogNextRequest(proxied, callback, '18058').url, 'https://' + publicHost + route);
  const tlsOrigin = new Request('https://127.0.0.1:18058' + route, { headers });
  assert.equal(normalizeTagtogNextRequest(tlsOrigin, callback, '18058').url, 'https://' + publicHost + route);
  assert.equal(normalizeTagtogNextRequest(proxied, callback).url, proxied.url);
  assert.equal(normalizeTagtogNextRequest(proxied, callback, '18057').url, proxied.url);
  for (const [host, changed] of [
    ['127.0.0.1', { host: 'other.example.test' }],
    ['127.0.0.1', { 'x-forwarded-host': publicHost + ', other.example.test' }],
    ['127.0.0.1', { 'x-forwarded-proto': 'http' }],
    ['other.example.test', {}],
  ]) {
    const request = new Request('http://' + host + ':18058' + route, {headers:{...headers,...changed}});
    assert.equal(normalizeTagtogNextRequest(request, callback, '18058').url, request.url);
  }
});

test('start uses browser-bound state, server-held verifier, exact callback and no-store', async () => {
  const f = fixture(), tx = await start(f);
  assert.equal(tx.authorize.origin, config.portalUrl);
  assert.equal(tx.authorize.pathname, '/sso/authorize');
  assert.equal(tx.authorize.searchParams.get('client_id'), 'crm-local');
  assert.equal(tx.authorize.searchParams.get('redirect_uri'), config.callbackUrl);
  assert.equal(tx.authorize.searchParams.get('code_challenge_method'), 'S256');
  assert.match(tx.state, /^[A-Za-z0-9_-]{43}$/);
  assert.match(tx.authorize.searchParams.get('code_challenge'), /^[A-Za-z0-9_-]{43}$/);
  assert.ok(!tx.response.headers.get('location').includes('verifier'));
  assert.match(tx.response.headers.get('set-cookie'), /HttpOnly; SameSite=Lax; Max-Age=300/);
  assert.match(tx.response.headers.get('cache-control'), /no-store/);
});

test('retained access renews a rejected native session through TAGTOG without a grace period', async () => {
  for (const rejectedStatus of [401, 403]) {
    const replacement = 'b'.repeat(43), settingsPath = '/tagtog/settings';
    let invalidated = false;
    const f = fixture({
      config: { settingsEmbedEnabled: true },
      exchange: () => body({ token: invalidated ? replacement : token, expiresAt: '2026-10-21T06:00:00Z' }),
      me: init => invalidated && init.headers.Authorization === 'Bearer ' + token
        ? body({ error: 'old native token invalidated' }, rejectedStatus) : body(user),
    });
    const previous = await login(f);
    invalidated = true;

    const renewal = await start(f, settingsPath, previous.cookie);
    assert.equal(f.calls.at(-1).init.headers.Authorization, 'Bearer ' + token);
    assert.equal(renewal.authorize.origin, config.portalUrl);
    assert.equal(renewal.authorize.pathname, '/sso/authorize');
    assert.equal(renewal.authorize.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(getCookie(renewal.response, cookieNames.session), cookieNames.session + '=');
    assert.equal(f.store.sessions.size, 0);
    const old = await f.handlers.proxy(request('/api/crm/api/users/list', { headers: { cookie: previous.cookie } }));
    assert.equal(old.status, 401);

    const completed = await f.handlers.callback(request('/api/tagtog/callback?code=' + code + '&state=' + renewal.state, {
      headers: { cookie: renewal.cookie },
    }));
    assert.equal(completed.headers.get('location'), origin + settingsPath);
    const current = getCookie(completed, cookieNames.session);
    assert.notEqual(current, previous.cookie);
    assert.equal(f.calls.at(-1).init.headers.Authorization, 'Bearer ' + replacement);
    const reopened = await f.handlers.session(request('/api/tagtog/session', { headers: { cookie: current, 'X-TAGTOG-Request': '1' } }));
    assert.equal(reopened.status, 200);
  }
});

test('a native session shortcut uses the current CRM role and the exact settings path', async () => {
  let roles = ['ADMIN'];
  const f = fixture({ config: { settingsEmbedEnabled: true }, me: () => body({ ...user, roles }) });
  const current = await login(f);
  for (const [role, path, expected] of [
    ['ADMIN', '/dashboard/users', '/dashboard/users'],
    ['USER', '/dashboard/users', '/dashboard/events'],
    ['USER', '/tagtog/settings', '/tagtog/settings'],
  ]) {
    roles = [role];
    const response = await f.handlers.start(request('/api/tagtog/start?returnTo=' + encodeURIComponent(path), {
      headers: { cookie: current.cookie, Authorization: 'Bearer injected' },
    }));
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), origin + expected);
    assert.equal(response.headers.get('set-cookie'), null);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.equal(f.calls.at(-1).url, config.apiBaseUrl + '/api/auth/me');
    assert.equal(f.calls.at(-1).init.headers.Authorization, 'Bearer ' + token);
    assert.equal(f.store.transactions.size, 0);
  }
});

test('an unavailable or invalid native profile cannot bypass validation or trigger a new grant', async () => {
  for (const unhealthy of [
    () => body({ detail: 'internal' }, 503),
    () => body({ detail: 'internal' }, 429),
    () => body({ id: 23, roles: ['SUPER_ADMIN'] }),
    () => { throw new Error('upstream unavailable'); },
  ]) {
    let me = () => body(user);
    const f = fixture({ me: () => me() });
    const current = await login(f);
    me = unhealthy;
    const response = await f.handlers.start(request('/api/tagtog/start', { headers: { cookie: current.cookie } }));
    assert.equal(response.headers.get('location'), origin + '/login?ssoError=unavailable');
    assert.equal(getCookie(response, cookieNames.session), '');
    assert.equal(f.store.transactions.size, 0);
    assert.equal(f.store.sessions.size, 1, 'An outage does not revoke the app session');
  }
});

test('an existing-session shortcut cannot reuse a session removed during the native check', async () => {
  let me = () => body(user);
  const f = fixture({ me: () => me() });
  const current = await login(f);
  let confirmProfile;
  me = () => new Promise(resolve => { confirmProfile = resolve; });
  const reopening = f.handlers.start(request('/api/tagtog/start', { headers: { cookie: current.cookie } }));
  assert.equal((await f.handlers.logout(request('/api/tagtog/logout', {
    method: 'POST', headers: { cookie: current.cookie, origin, 'x-crm-csrf': current.session.csrfToken },
  }))).status, 200);
  confirmProfile(body(user));
  const response = await reopening;
  assert.equal(response.headers.get('location'), origin + '/login?ssoError=expired');
  assert.equal(f.store.sessions.size, 0);
  assert.equal(f.store.transactions.size, 0);
});

test('separate company instances keep distinct cookies even on the same localhost host', async () => {
  const a=fixture(), txA=await start(a);
  const otherOrigin='http://127.0.0.1:8488';
  const otherConfig={...config,clientId:'crm-company-b',callbackUrl:otherOrigin+'/api/tagtog/callback'};
  const namesB=tagtogCookieNames(otherConfig);
  assert.notEqual(cookieNames.session,namesB.session);
  assert.notEqual(cookieNames.transaction,namesB.transaction);
  assert.deepEqual(tagtogCookieNames(config),cookieNames);
  const b=fixture({config:otherConfig});
  const startedB=await b.handlers.start(new Request(otherOrigin+'/api/tagtog/start'));
  const txB=getCookie(startedB,namesB.transaction),stateB=new URL(startedB.headers.get('location')).searchParams.get('state');
  assert.ok(txB.startsWith(namesB.transaction+'='));
  const both=txA.cookie+'; '+txB;
  const callbackA=await a.handlers.callback(request('/api/tagtog/callback?code='+code+'&state='+txA.state,{headers:{cookie:both}}));
  assert.equal(callbackA.status,303);assert.ok(getCookie(callbackA,cookieNames.session));
  const wrongB=await b.handlers.callback(new Request(otherOrigin+'/api/tagtog/callback?code='+code+'&state='+stateB,{headers:{cookie:txA.cookie}}));
  assert.match(wrongB.headers.get('location'),/ssoError=expired/);
  assert.equal(b.calls.length,0);
});

test('callback rejects absent browser binding, mismatched state and duplicates before exchange', async () => {
  for (const issue of ['missing-cookie', 'wrong-state', 'duplicate-code']) {
    const f = fixture(), tx = await start(f);
    const response = await f.handlers.callback(request('/api/tagtog/callback?code=' + code + '&state=' + (issue === 'wrong-state' ? 'w'.repeat(43) : tx.state) + (issue === 'duplicate-code' ? '&code=' + code : ''), { headers: issue === 'missing-cookie' ? {} : { cookie: tx.cookie } }));
    assert.equal(new URL(response.headers.get('location')).pathname, '/login');
    assert.equal(f.calls.length, 0);
  }
});

test('callback consumes the transaction before exchange so replay and expired callbacks fail', async () => {
  const f = fixture(), tx = await start(f);
  const req = () => request('/api/tagtog/callback?code=' + code + '&state=' + tx.state, { headers: { cookie: tx.cookie } });
  await f.handlers.callback(req());
  const replay = await f.handlers.callback(req());
  assert.match(replay.headers.get('location'), /ssoError=expired/);
  assert.equal(f.calls.filter(call => call.url.endsWith('/api/tagtog/exchange')).length, 1);
  const expired = fixture(), old = await start(expired); expired.advance(300001);
  assert.match((await expired.handlers.callback(request('/api/tagtog/callback?code=' + code + '&state=' + old.state, { headers: { cookie: old.cookie } }))).headers.get('location'), /expired/);
  assert.equal(expired.calls.length, 0);
});

test('successful callback retains CRM token server-side and returns only a sanitized fresh profile', async () => {
  const f = fixture(), signedIn = await login(f);
  assert.deepEqual(signedIn.session.user, { ...user, pmsIncluded: false });
  assert.match(signedIn.session.csrfToken, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(signedIn.session.token, undefined);
  assert.ok(!JSON.stringify(signedIn.session).includes('never-return-this'));
  assert.ok(!signedIn.cookie.includes(token));
  assert.ok(!signedIn.response.headers.get('location').includes(token));
  assert.ok(signedIn.response.headers.get('set-cookie').includes(cookieNames.session+'='));
  assert.match(signedIn.response.headers.get('set-cookie'), /Path=\/; HttpOnly; SameSite=Lax/);
  const exchange = f.calls.find(call => call.url.endsWith('/api/tagtog/exchange'));
  assert.deepEqual(Object.keys(JSON.parse(exchange.init.body)).sort(), ['code', 'codeVerifier', 'redirectUri']);
  assert.equal(JSON.parse(exchange.init.body).redirectUri, config.callbackUrl);
});

test('mapping, access denial and service errors use fixed friendly reasons without upstream bodies', async () => {
  for (const [status, reason] of [[409, 'link_required'], [403, 'access_denied'], [401, 'expired'], [503, 'unavailable']]) {
    const f = fixture({ exchange: () => body({ password: 'do-not-expose' }, status) }), tx = await start(f);
    const response = await f.handlers.callback(request('/api/tagtog/callback?code=' + code + '&state=' + tx.state, { headers: { cookie: tx.cookie } }));
    assert.equal(response.headers.get('location'), origin + '/login?ssoError=' + reason);
    assert.ok(!(await response.text()).includes('do-not-expose'));
    assert.equal(f.store.sessions.size, 0);
  }
});

test('session rejects forged/duplicate cookies, cross-site reads and missing custom header', async () => {
  const f = fixture(), signedIn = await login(f);
  assert.equal((await f.handlers.session(request('/api/tagtog/session', { headers: { cookie: cookieNames.session+'=' + 'z'.repeat(43), 'X-TAGTOG-Request': '1' } }))).status, 401);
  assert.equal((await f.handlers.session(request('/api/tagtog/session', { headers: { cookie: signedIn.cookie + '; ' + signedIn.cookie, 'X-TAGTOG-Request': '1' } }))).status, 401);
  assert.equal((await f.handlers.session(request('/api/tagtog/session', { headers: { cookie: signedIn.cookie } }))).status, 403);
  assert.equal((await f.handlers.session(request('/api/tagtog/session', { headers: { cookie: signedIn.cookie, 'X-TAGTOG-Request': '1', 'sec-fetch-site': 'cross-site' } }))).status, 403);
});

test('proxy supplies its own bearer and never forwards browser cookies or authorization', async () => {
  const f = fixture(), signedIn = await login(f);
  const response = await f.handlers.proxy(request('/api/crm/api/events?search=abc', { headers: { cookie: signedIn.cookie, Authorization: 'Bearer injected', 'X-Debug': 'untrusted' } }));
  assert.equal(response.status, 200);
  const proxied = f.calls.at(-1);
  assert.equal(proxied.url, config.apiBaseUrl + '/api/events?search=abc');
  assert.equal(proxied.init.headers.get('authorization'), 'Bearer ' + token);
  assert.equal(proxied.init.headers.get('cookie'), null);
  assert.equal(proxied.init.headers.get('x-debug'), null);
  assert.equal(proxied.init.redirect, 'manual');
});

test('longer CRM deadlines are limited to EMS sync and participant Excel POSTs', async t => {
  const timeouts = t.mock.method(AbortSignal, 'timeout');
  const f = fixture();
  const { cookie, session } = await login(f);
  const headers = { cookie, Origin: origin, 'X-CRM-CSRF': session.csrfToken };
  for (const [pathname, method, length] of [
    ['/api/events/7/sync-ems/preview', 'POST', 30_000],
    ['/api/events/7/sync-ems', 'POST', 30_000],
    ['/api/events/7/sync-ems', 'GET', 10_000],
    ['/api/events/34/participants/import/validate', 'POST', 45_000],
    ['/api/events/34/participants/import', 'POST', 45_000],
    ['/api/events/34/participants/import', 'GET', 10_000],
    ['/api/events/34/participants/import/other', 'POST', 10_000],
    ['/api/events/0/participants/import', 'POST', 10_000],
    ['/api/events/7', 'PUT', 10_000],
  ]) {
    const response = await f.handlers.proxy(request('/api/crm' + pathname, { method, headers }));
    assert.equal(response.status, 200);
    assert.equal(timeouts.mock.calls.at(-1).arguments[0], length);
  }
});

test('proxy writes require exact Origin, unguessable CSRF and same-origin fetch metadata', async () => {
  const f = fixture(), signedIn = await login(f), initial = f.calls.length;
  for (const extra of [{}, { origin }, { origin: 'http://127.0.0.1:4180', 'x-crm-csrf': signedIn.session.csrfToken }, { origin, 'x-crm-csrf': 'é'.repeat(43) }, { origin, 'x-crm-csrf': signedIn.session.csrfToken, 'sec-fetch-site': 'cross-site' }]) {
    assert.equal((await f.handlers.proxy(request('/api/crm/api/events', { method: 'POST', headers: { cookie: signedIn.cookie, ...extra }, body: '{}' }))).status, 403);
  }
  assert.equal(f.calls.length, initial);
  assert.equal((await f.handlers.proxy(request('/api/crm/api/events', { method: 'POST', headers: { cookie: signedIn.cookie, origin, 'x-crm-csrf': signedIn.session.csrfToken, 'content-type': 'application/json' }, body: '{}' }))).status, 200);
});

test('proxy blocks internal/credential/encoded paths and follows no upstream redirect', async () => {
  const f = fixture({ proxy: () => new Response(null, { status: 302, headers: { Location: 'https://example.test' } }) }), signedIn = await login(f);
  const before = f.calls.length;
  for (const path of ['/api/crm/api/tagtog/admin/links', '/api/crm/api/auth/login', '/api/crm/api/auth/logout?token=anything', '/api/crm/api/events%2fsecret', '/api/crm/https://example.test', '/api/crm/api//events']) assert.equal((await f.handlers.proxy(request(path, { headers: { cookie: signedIn.cookie } }))).status, 403);
  assert.equal(f.calls.length, before);
  assert.equal((await f.handlers.proxy(request('/api/crm/api/events', { headers: { cookie: signedIn.cookie } }))).status, 503);
});

test('upstream 401 removes BFF session while ordinary resource 403 keeps it', async () => {
  for (const status of [401, 403]) {
    const f = fixture({ proxy: () => body({ message: 'denied' }, status) }), signedIn = await login(f);
    assert.equal((await f.handlers.proxy(request('/api/crm/api/events', { headers: { cookie: signedIn.cookie } }))).status, status);
    assert.equal(f.store.sessions.size, status === 401 ? 0 : 1);
  }
});

test('fresh session checks deny revoked access and keep session on a service outage', async () => {
  for (const status of [403, 503]) {
    let revoked = false;
    const f = fixture({ me: () => revoked ? body({ error: 'unavailable' }, status) : body(user) }), signedIn = await login(f);
    revoked = true;
    assert.equal((await f.handlers.session(request('/api/tagtog/session', { headers: { cookie: signedIn.cookie, 'X-TAGTOG-Request': '1' } }))).status, status);
    assert.equal(f.store.sessions.size, status === 403 ? 0 : 1);
  }
});

test('logout rejects CSRF and always invalidates local session even when backend logout fails', async () => {
  const f = fixture({ logoutFail: true }), signedIn = await login(f);
  assert.equal((await f.handlers.logout(request('/api/tagtog/logout', { method: 'POST', headers: { cookie: signedIn.cookie, origin } }))).status, 403);
  assert.equal(f.store.sessions.size, 1);
  const response = await f.handlers.logout(request('/api/tagtog/logout', { method: 'POST', headers: { cookie: signedIn.cookie, origin, 'x-crm-csrf': signedIn.session.csrfToken } }));
  assert.equal(response.status, 200);
  assert.equal(f.store.sessions.size, 0);
  assert.ok(response.headers.get('set-cookie').includes(cookieNames.session+'=;'));
  assert.match(response.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal(f.calls.at(-1).url, config.apiBaseUrl + '/api/auth/logout');
  assert.equal(f.calls.at(-1).init.headers.Authorization, 'Bearer ' + token);
});

test('expired BFF sessions cannot use the backend', async () => {
  const f = fixture(), signedIn = await login(f), before = f.calls.length;
  f.advance(3600001);
  assert.equal((await f.handlers.proxy(request('/api/crm/api/events', { headers: { cookie: signedIn.cookie } }))).status, 401);
  assert.equal(f.calls.length, before);
});

test('SSO browser transport ignores legacy bearer storage and uses only CSRF headers', () => {
  const clientSource = readFileSync(new URL('../lib/utils/tagtogAuth.ts', import.meta.url), 'utf8');
  const clientOutput = ts.transpileModule(clientSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const client = { exports: {} }, destinations = [];
  const browser = { location: { search: '?returnTo=%2Fdashboard%2Fevents%3FeventId%3D7', assign: value => destinations.push(value) } };
  const poisonedStorage = { getItem: () => { throw new Error('SSO must not read browser bearer tokens'); } };
  new Function('require', 'module', 'exports', 'process', 'window', 'localStorage', clientOutput)(require, client, client.exports, { env: { NEXT_PUBLIC_TAGTOG_SSO_ENABLED: 'true', NEXT_PUBLIC_API_BASE_URL: 'https://must-not-be-used.example' } }, browser, poisonedStorage);
  assert.equal(client.exports.crmApiBase, '/api/crm');
  assert.deepEqual(client.exports.crmAuthHeaders({ 'Content-Type': 'application/json' }), { 'Content-Type': 'application/json' });
  client.exports.setTagtogCsrf('x'.repeat(43));
  assert.deepEqual(client.exports.crmAuthHeaders(), { 'X-CRM-CSRF': 'x'.repeat(43) });
  client.exports.startCrmSignIn();
  assert.equal(destinations[0], '/api/tagtog/start?returnTo=%2Fdashboard%2Fevents%3FeventId%3D7');
  client.exports.startCrmSignIn('https://example.test');
  assert.equal(destinations[1], '/api/tagtog/start?returnTo=%2Fdashboard');
});

test('Next localhost URL is canonicalized only with exact configured loopback Host and port', async () => {
  const f = fixture();
  const next = new Request('http://localhost:8188/api/tagtog/start?returnTo=%2Fdashboard', { headers: { host: '127.0.0.1:8188' } });
  const normalized = normalizeTagtogNextRequest(next, config.callbackUrl);
  assert.equal(normalized.url, origin + '/api/tagtog/start?returnTo=%2Fdashboard');
  assert.equal((await f.handlers.start(normalized)).status, 303);
  for (const [url, headers] of [
    ['http://localhost:8188/api/tagtog/start', { host: 'attacker.example', 'x-forwarded-host': '127.0.0.1:8188' }],
    ['http://localhost:9999/api/tagtog/start', { host: '127.0.0.1:8188' }],
    ['http://attacker.example:8188/api/tagtog/start', { host: '127.0.0.1:8188' }],
    [origin + '/api/tagtog/start', { host: 'attacker.example' }],
    ['http://localhost:8188/api/tagtog/start', { 'x-forwarded-host': '127.0.0.1:8188' }]
  ]) {
    const incoming = new Request(url, { headers });
    assert.equal((await f.handlers.start(normalizeTagtogNextRequest(incoming, config.callbackUrl))).status, 503);
  }
  assert.equal(normalizeTagtogNextRequest(new Request('http://localhost:8188/api/tagtog/start', { headers: { host: 'secure.example' } }), 'https://secure.example/api/tagtog/callback').url, 'http://localhost:8188/api/tagtog/start');
});

test('Next request normalization preserves POST body and requires original browser Origin and CSRF', async () => {
  const f = fixture(), signedIn = await login(f);
  const incoming = new Request('http://localhost:8188/api/crm/api/events', { method: 'POST', headers: { host: '127.0.0.1:8188', cookie: signedIn.cookie, origin, 'x-crm-csrf': signedIn.session.csrfToken, 'content-type': 'application/json' }, body: '{"name":"local"}' });
  const response = await f.handlers.proxy(normalizeTagtogNextRequest(incoming, config.callbackUrl));
  assert.equal(response.status, 200);
  assert.equal(new TextDecoder().decode(f.calls.at(-1).init.body), '{"name":"local"}');
  const forged = new Request('http://localhost:8188/api/crm/api/events', { method: 'POST', headers: { host: '127.0.0.1:8188', cookie: signedIn.cookie, origin: 'https://attacker.example', 'x-crm-csrf': signedIn.session.csrfToken, 'x-forwarded-origin': origin }, body: '{}' });
  assert.equal((await f.handlers.proxy(normalizeTagtogNextRequest(forged, config.callbackUrl))).status, 403);
});

test('flag reads require CSRF even though the legacy route uses GET or HEAD', async () => {
  const f = fixture(), signedIn = await login(f);
  for (const path of ['/api/crm/api/flagged-identities', '/api/crm/api/flagged-identities/']) {
    for (const method of ['GET', 'HEAD']) {
      const before = f.calls.length;
      for (const extra of [{}, { 'sec-fetch-site': 'cross-site' },
        { 'x-crm-csrf': signedIn.session.csrfToken, origin: 'https://other.example' },
        { 'x-crm-csrf': signedIn.session.csrfToken, 'sec-fetch-site': 'cross-site' }]) {
        assert.equal((await f.handlers.proxy(request(path, { method, headers: { cookie: signedIn.cookie, ...extra } }))).status, 403);
      }
      assert.equal(f.calls.length, before, 'blocked reads never reach the mutating backend');
      assert.equal((await f.handlers.proxy(request(path, { method, headers: {
        cookie: signedIn.cookie, 'x-crm-csrf': signedIn.session.csrfToken, 'sec-fetch-site': 'same-origin'
      } }))).status, 200);
    }
  }
});

test('current flag data reads need a session but no write CSRF token', async () => {
  const f = fixture(), signedIn = await login(f);
  for (const route of ['list?status=confirmed', 'filter-options', 'snapshot']) {
    const path = '/api/crm/api/flagged-identities/' + route;
    for (const method of ['GET', 'HEAD']) {
      const before = f.calls.length;
      assert.equal((await f.handlers.proxy(request(path, { method }))).status, 401);
      assert.equal(f.calls.length, before);
      assert.equal((await f.handlers.proxy(request(path, { method, headers: { cookie: signedIn.cookie } }))).status, 200);
      assert.equal(f.calls.at(-1).url, config.apiBaseUrl + '/api/flagged-identities/' + route);
    }
  }
});

test('workspace links use the configured portal origin without exposing or changing sessions', async () => {
  const f = fixture({ config: { portalUrl: 'https://workspace.example.test' } });
  const current = await login(f);
  const calls = f.calls.length, sessions = f.store.sessions.size;
  for (const [path, target] of [['/api/tagtog/portal', '/'], ['/api/tagtog/portal?logout=1', '/logout']]) {
    const response = f.handlers.workspace(request(path, { headers: { cookie: current.cookie } }));
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), 'https://workspace.example.test' + target);
    assert.equal(response.headers.get('set-cookie'), null);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  }
  assert.equal(f.calls.length, calls);
  assert.equal(f.store.sessions.size, sessions);
});

test('workspace links reject arbitrary destinations, duplicate targets and forged hosts', () => {
  const f = fixture();
  for (const path of ['/api/tagtog/portal?returnTo=https://evil.example', '/api/tagtog/portal?logout=0', '/api/tagtog/portal?logout=1&logout=1']) {
    const response = f.handlers.workspace(request(path));
    assert.equal(response.status, 400);
    assert.equal(response.headers.get('location'), null);
  }
  assert.equal(f.handlers.workspace(request('/api/tagtog/portal', { method: 'POST' })).status, 400);
  assert.equal(f.handlers.workspace(request('/api/tagtog/portal', { headers: { host: 'evil.example' } })).status, 503);
  assert.equal(fixture({ config: { enabled: false } }).handlers.workspace(request('/api/tagtog/portal')).status, 503);
  assert.equal(f.calls.length, 0);
});

test('data-sync handoff uses configured portal/client and only live native read requests', async () => {
  const f = fixture({ config: { portalUrl: 'https://workspace.example.test', clientId: 'crm-company-a' } });
  // The fixture callback is independent of the configured client name.
  const names = tagtogCookieNames({ ...config, clientId: 'crm-company-a' });
  const started = await f.handlers.start(request('/api/tagtog/start'));
  const state = new URL(started.headers.get('location')).searchParams.get('state');
  const completed = await f.handlers.callback(request('/api/tagtog/callback?code=' + code + '&state=' + state,
    { headers: { cookie: getCookie(started, names.transaction) } }));
  const signedIn = getCookie(completed, names.session);
  const before = f.calls.length;
  for (const [path, expected] of [['/api/tagtog/data-sync', '?crmClientId=crm-company-a'],
    ['/api/tagtog/data-sync?eventId=7', '?crmClientId=crm-company-a&crmEventId=7']]) {
    const response = await f.handlers.dataSync(request(path, { headers: { cookie: signedIn, Authorization: 'Bearer untrusted-browser-token' } }));
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), 'https://workspace.example.test/integrations' + expected);
    assert.equal(response.headers.get('set-cookie'), null);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(await response.text(), '');
    assert.ok(!response.headers.get('location').includes(token));
  }
  assert.deepEqual(f.calls.slice(before).map(call => call.url), [config.apiBaseUrl + '/api/auth/me',
    config.apiBaseUrl + '/api/auth/me', config.apiBaseUrl + '/api/events/7']);
  for (const call of f.calls.slice(before)) {
    assert.equal(call.init.headers.Authorization, 'Bearer ' + token);
    assert.equal(call.init.method, undefined, 'handoff never writes native or connector data');
    assert.equal(call.init.redirect, 'manual');
  }
});

test('data-sync rejects invalid IDs, duplicate/context substitution and foreign hosts before upstream access', async () => {
  const f = fixture();
  for (const query of ['eventId=', 'eventId=0', 'eventId=-1', 'eventId=01', 'eventId=1.5', 'eventId=1e2',
    'eventId=9007199254740992', 'eventId=7%20', 'eventId=7&eventId=8', 'companyId=1',
    'crmClientId=other-company', 'returnTo=https://evil.example', 'token=' + token, 'eventId=7&portalUrl=https://evil.example']) {
    const response = await f.handlers.dataSync(request('/api/tagtog/data-sync?' + query));
    assert.equal(response.status, 400, query);
    assert.equal(response.headers.get('location'), null);
  }
  assert.equal((await f.handlers.dataSync(request('/api/tagtog/data-sync', { method: 'POST' }))).status, 400);
  assert.equal((await f.handlers.dataSync(request('/api/tagtog/data-sync', { headers: { host: 'evil.example' } }))).status, 503);
  assert.equal((await fixture({ config: { enabled: false } }).handlers.dataSync(request('/api/tagtog/data-sync'))).status, 404);
  assert.equal(f.calls.length, 0);
});

test('CRM event dialog resolves the configured, scoped frame only after authentication and event access', async () => {
  const f = fixture({ config: { portalUrl: 'https://workspace.example.test' } });
  const endpoint = '/api/tagtog/data-sync/embed';
  assert.equal((await f.handlers.dataSync(request(endpoint), 'event')).status, 400);
  assert.equal((await f.handlers.dataSync(request(endpoint + '?eventId=26&origin=https://foreign.example'), 'event')).status, 400);
  assert.equal((await f.handlers.dataSync(request(endpoint + '?eventId=26'), 'event')).status, 401);
  const signedIn = await login(f);
  const authorized = request(endpoint + '?eventId=26', { headers: { cookie: signedIn.cookie } });
  const before = f.calls.length;
  const response = await f.handlers.dataSync(authorized, 'event');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('location'), null);
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.deepEqual(await response.json(), {
    src: 'https://workspace.example.test/integrations/crm-event?crmClientId=crm-local&crmEventId=26',
    origin: 'https://workspace.example.test',
  });
  assert.deepEqual(f.calls.slice(before).map(call => call.url), [config.apiBaseUrl + '/api/auth/me', config.apiBaseUrl + '/api/events/26']);
  const denied = fixture({ event: () => body({}, 403) });
  const other = await login(denied);
  assert.equal((await denied.handlers.dataSync(request(endpoint + '?eventId=26', { headers: { cookie: other.cookie } }), 'event')).status, 403);
});

test('PMS import embeds only the configured CRM instance and requires a live native manager session', async () => {
  let roles = ['MANAGER'];
  let pmsIncluded = true;
  const f = fixture({ me: () => body({ ...user, roles, pmsIncluded }) });
  const path = '/api/tagtog/project-import/embed';
  const resolveFrame = (query = '', cookie = '') => f.handlers.dataSync(request(path + query, { headers: { cookie } }), 'project');
  for (const query of ['?crmClientId=other', '?eventId=26', '?companyId=2', '?returnTo=/integrations']) {
    assert.equal((await resolveFrame(query)).status, 400);
  }
  assert.equal((await resolveFrame()).status, 401);
  assert.equal(f.calls.length, 0);
  const signedIn = await login(f), before = f.calls.length;
  assert.equal(signedIn.session.user.pmsIncluded, true);
  const frame = await resolveFrame('', signedIn.cookie);
  assert.equal(frame.status, 200);
  assert.equal(frame.headers.get('location'), null);
  assert.deepEqual(await frame.json(), { origin: config.portalUrl, src: config.portalUrl + '/integrasi/crm/proyek-pms?crmClientId=crm-local' });
  assert.deepEqual(f.calls.slice(before).map(call => call.url), [config.apiBaseUrl + '/api/auth/me']);
  for (pmsIncluded of [false, undefined, 'true', 1]) {
    const denied = await resolveFrame('', signedIn.cookie);
    assert.equal(denied.status, 403);
    assert.equal((await denied.json()).error, 'PMS_PACKAGE_REQUIRED');
  }
  const ems = await f.handlers.dataSync(request('/api/tagtog/data-sync/embed?eventId=7', { headers: { cookie: signedIn.cookie } }), 'event');
  assert.equal(ems.status, 200);
  pmsIncluded = true;
  roles = ['USER'];
  assert.equal((await resolveFrame('', signedIn.cookie)).status, 403);
});

test('data-sync sends missing/expired native sessions to portal sign-in with exact public context only', async () => {
  const f = fixture();
  const target = config.portalUrl + '/login?returnTo=' + encodeURIComponent('/integrations?crmClientId=crm-local&crmEventId=7');
  const missing = await f.handlers.dataSync(request('/api/tagtog/data-sync?eventId=7'));
  assert.equal(missing.status, 303);
  assert.equal(missing.headers.get('location'), target);
  assert.equal(f.calls.length, 0);
  const signedIn = await login(f), before = f.calls.length;
  f.advance(3600001);
  const expired = await f.handlers.dataSync(request('/api/tagtog/data-sync?eventId=7', { headers: { cookie: signedIn.cookie } }));
  assert.equal(expired.status, 303);
  assert.equal(expired.headers.get('location'), target);
  assert.match(expired.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal(f.calls.length, before);
  assert.equal(f.store.sessions.size, 0);
});

test('data-sync live native checks preserve revocation, event scope and service-outage boundaries', async () => {
  for (const status of [401, 403, 503]) {
    let active = false;
    const f = fixture({ me: () => active ? body({ error: 'do-not-expose' }, status) : body(user) });
    const signedIn = await login(f); active = true;
    const response = await f.handlers.dataSync(request('/api/tagtog/data-sync?eventId=7', { headers: { cookie: signedIn.cookie } }));
    assert.equal(response.status, status === 503 ? 503 : 303);
    assert.equal(f.store.sessions.size, status === 503 ? 1 : 0);
    assert.ok(!(await response.text()).includes('do-not-expose'));
    assert.ok(!f.calls.some(call => call.url.endsWith('/api/events/7')));
  }
  for (const [status, id, expected] of [[200, 8, 503], [403, 7, 403], [404, 7, 404], [503, 7, 503], [401, 7, 303]]) {
    const f = fixture({ event: () => body({ id, private: 'do-not-expose' }, status) }), signedIn = await login(f);
    const response = await f.handlers.dataSync(request('/api/tagtog/data-sync?eventId=7', { headers: { cookie: signedIn.cookie } }));
    assert.equal(response.status, expected);
    assert.equal(f.store.sessions.size, status === 401 ? 0 : 1);
    assert.ok(!(await response.text()).includes('do-not-expose'));
  }
});

test('data-sync refuses nonmanager roles and sessions ended during native authorization', async () => {
  let limit = false;
  const limited = fixture({ me: () => body({ ...user, roles: limit ? ['USER'] : ['ADMIN'] }) }), signedIn = await login(limited);
  limit = true;
  assert.equal((await limited.handlers.dataSync(request('/api/tagtog/data-sync?eventId=7', { headers: { cookie: signedIn.cookie } }))).status, 403);
  assert.ok(!limited.calls.some(call => call.url.endsWith('/api/events/7')));
  let revoke = false;
  const f = fixture({ me: () => { if (revoke) f.store.sessions.clear(); return body(user); } });
  const current = await login(f); revoke = true;
  const response = await f.handlers.dataSync(request('/api/tagtog/data-sync?eventId=7', { headers: { cookie: current.cookie } }));
  assert.equal(response.status, 303);
  assert.equal(new URL(response.headers.get('location')).pathname, '/login');
  assert.ok(!f.calls.some(call => call.url.endsWith('/api/events/7')));
});
