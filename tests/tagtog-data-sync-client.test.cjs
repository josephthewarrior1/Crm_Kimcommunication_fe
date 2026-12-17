'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function load(file, imports, globals = {}) {
  const context = { exports: {}, require: name => {
    assert.ok(Object.hasOwn(imports, name), 'Unexpected runtime import: ' + name);
    return imports[name];
  }, ...globals };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText, context);
  return context.exports;
}
function helper(enabled = true, globals = {}) {
  return load('lib/utils/tagtogDataSync.ts', { './tagtogAuth': { tagtogSsoEnabled: enabled } }, globals);
}

test('EMS return notice only restores to its originator, event and tab within its lifetime', () => {
  const api = load('lib/utils/emsSyncNotice.ts', {});
  const data = new Map(), storage = { getItem: k => data.get(k), setItem: (k,v) => data.set(k,v), removeItem: k => data.delete(k) };
  const a = 'a'.repeat(64), b = 'b'.repeat(64);
  api.rememberEmsRefusal(storage, a, 34, 'session', 100);
  assert.equal(api.readEmsRefusal(storage, a, 34, 101).reason, 'session');
  assert.equal(api.readEmsRefusal(storage, b, 34, 101), null);
  assert.equal(api.readEmsRefusal(storage, a, 35, 101), null);
  assert.equal(api.readEmsRefusal(storage, a, 34, 600101), null);
  assert.equal(data.size, 0);
});

test('a denied confirmation is recorded before SSO expiry is dispatched', async () => {
  const calls = [];
  const {ApiService} = load('lib/services/apiService.ts', {'../utils/tagtogAuth': {
    crmApiBase: '/api/crm', crmAuthHeaders: () => ({}), notifyCrmSessionEnded: status => calls.push(status),
  }}, {console: {error() {}}, fetch: async () => new Response(JSON.stringify({error:'SESSION_ENDED'}), {status:401})});
  await assert.rejects(new ApiService().post('/api/events/34/sync-ems', {}, undefined, f => calls.push(f.code)));
  assert.deepEqual(calls, ['SESSION_ENDED', 401]);
});

test('after SSO the UI only verifies EMS access and classifies a specific published refusal', async () => {
  const api = load('lib/utils/emsSyncNotice.ts', {});
  for (const [status, code, expected] of [[403, 'EMS_PACKAGE_REQUIRED', 'package'], [403, 'CRM_ADMIN_REQUIRED', 'role'],
    [403, 'OTHER', 'session'], [401, 'SESSION_ENDED', 'session'], [200, null, 'session'], [503, null, 'session'], [0, null, 'session']]) {
    const data = new Map(), storage = {getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
    const scope = 'a'.repeat(64), eventId = 34, requests = [], states = [];
    api.rememberEmsRefusal(storage, scope, eventId, 'session');
    let effect;
    const {EmsSyncReturnNotice} = load('app/dashboard/events/components/EmsSyncReturnNotice.tsx', {
      react: {useState:() => [null, value=>states.push(value)], useRef:() => ({current:null}), useEffect:fn=>{effect=fn;}},
      'react/jsx-runtime': {}, '../../../../lib/utils/emsSyncNotice':api,
    }, {window:{sessionStorage:storage}, sessionStorage:storage, AbortController, fetch:async (url,init) => {
      requests.push([url,init.method]);
      if (!status) throw new Error('timeout');
      return {status,json:async()=>({error:code})};
    }});
    EmsSyncReturnNotice({scope,eventId}); effect();
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(requests,[['/api/crm/api/events/office-ems/access','GET']]);
    assert.equal(states.at(-1),expected);
    assert.equal(api.readEmsRefusal(storage,scope,eventId).reason,expected);
  }
});
function service(enabled, eventContext) {
  const calls = [];
  class ApiService {
    async get(route) { calls.push(['GET', route]); return route.endsWith('/context') ? eventContext : [{ id: 42, name: 'Standalone EMS fixture' }]; }
    async post(route, body) { calls.push(['POST', route, body]); return { count: 0, message: 'Standalone fixture' }; }
  }
  const value = load('lib/services/crmService.ts', {
    './apiService': { ApiService },
    '../utils/tagtogAuth': { tagtogSsoEnabled: enabled, notifyCrmSessionEnded() {} },
    '../utils/tagtogDataSync': helper(enabled),
  }, { fetch() { throw new Error('Unexpected external request'); } });
  return { ...value, calls };
}

test('CRM return context accepts exactly one positive safe event identity', () => {
  const { positiveCrmEventId, crmEventIdFromQuery } = helper();
  for (const value of ['', '0', '-1', '01', '1.2', '1e3', ' 18 ', '9007199254740992', Infinity, NaN, null, {}, true]) {
    assert.equal(positiveCrmEventId(value), null);
  }
  assert.equal(positiveCrmEventId(18), 18);
  assert.equal(crmEventIdFromQuery(new URLSearchParams('eventId=18')), 18);
  assert.equal(crmEventIdFromQuery(new URLSearchParams('id=18')), 18);
  for (const query of ['', 'eventId=18&eventId=19', 'eventId=18&id=18', 'eventId=1e3', 'eventId=https://foreign.test']) {
    assert.equal(crmEventIdFromQuery(new URLSearchParams(query)), null);
  }
});

test('data-sync navigation uses only the local BFF route and same-tab navigation', () => {
  const assigned = [];
  const { crmDataSyncHref, openTagtogDataSync } = helper(true, {
    window: { location: { assign: value => assigned.push(value) }, open() { throw new Error('No popup'); } },
    localStorage: { getItem() { throw new Error('Do not read bearer storage'); } },
  });
  assert.equal(crmDataSyncHref(), '/api/tagtog/data-sync');
  assert.equal(crmDataSyncHref(18), '/api/tagtog/data-sync?eventId=18');
  for (const value of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => crmDataSyncHref(value));
  openTagtogDataSync(); openTagtogDataSync(18);
  assert.deepEqual(assigned, ['/api/tagtog/data-sync', '/api/tagtog/data-sync?eventId=18']);
});

test('TAGTOG refuses every legacy EMS/PMS adapter path before API or external requests', async () => {
  const { crmService, calls } = service(true);
  for (const operation of [() => crmService.previewPmsEvents(), () => crmService.syncPmsEvents(), () => crmService.getEmsEvents('V2'),
    () => crmService.getEmsEventParticipants(1), () => crmService.previewEmsParticipants(18), () => crmService.syncEmsParticipants(18)]) {
    await assert.rejects(operation, /Sync melalui TAGTOG/);
  }
  assert.deepEqual(calls, []);
});

test('standalone CRM keeps explicit EMS list and sync routes', async () => {
  const { crmService, calls } = service(false);
  const events = await crmService.getEmsEvents('LEGACY');
  assert.equal(events[0].id, 42);
  await crmService.syncEmsParticipants(18, { previewToken: 'reviewed-fixture' });
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ['GET', '/api/events/ems-upcoming?source=LEGACY'], ['POST', '/api/events/18/sync-ems', { previewToken: 'reviewed-fixture' }],
  ]);
});

const context = { companyId: 3, datasetId: '11111111-1111-4111-8111-111111111111', eventId: 18, linked: true,
  pmsProjectId: 1650, emsEventId: 1, pmsDatasetId: '22222222-2222-4222-8222-222222222222',
  emsDatasetId: '33333333-3333-4333-8333-333333333333', version: 1, updatedAt: '2026-11-04T06:07:00Z' };

test('native event context is a GET-only read pinned to the selected CRM event', async () => {
  const { crmService, calls } = service(true, context);
  assert.equal((await crmService.getTagtogEventContext(18)).pmsProjectId, 1650);
  await assert.rejects(() => crmService.getTagtogEventContext(19), /Informasi hubungan/);
  await assert.rejects(() => crmService.getTagtogEventContext(-1), /event CRM yang valid/);
  assert.deepEqual(calls, [['GET', '/api/integrations/tagtog/events/18/context'], ['GET', '/api/integrations/tagtog/events/19/context']]);
});

test('history requests one selected CRM event without supplying a tenant or actor', async () => {
  const { crmService, calls } = service(true);
  await assert.rejects(() => crmService.getSyncHistory(-1), /event CRM yang valid/);
  await crmService.getSyncHistory(18);
  assert.deepEqual(calls, [['GET', '/api/events/18/sync-history']]);
});

test('history renders totals, actor, time, empty and permission states without exposing failure details', async () => {
  let open = false, result = [], effects = [], states = [], slot;
  const jsx = (type, props) => ({ type, props });
  const { EventSyncHistory } = load('app/dashboard/events/components/EventSyncHistory.tsx', {
    react: { useEffect: fn => effects.push(fn), useState: initial => {
      if (typeof initial === 'boolean') return [open, value => { open = value; }];
      const index = slot++;
      return [states[index] ?? initial, value => { states[index] = value; }];
    } },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    '../../../../lib/services/crmService': { crmService: { async getSyncHistory() {
      if (result.status) throw result;
      return result;
    } } },
  }, { AbortController });
  const panel = () => EventSyncHistory({ eventId: 18, personal: true, revision: 0 });
  assert.match(JSON.stringify(panel()), /Riwayat sync.*saya/);
  assert.equal(effects.length, 0);
  panel().props.onToggle({ currentTarget: { open: true } });
  const render = () => {
    slot = 0; effects = [];
    const view = panel().props.children[1];
    return JSON.stringify(view.type(view.props));
  };
  const read = async value => {
    result = value; states = []; render();
    const cleanup = effects[0]();
    await new Promise(resolve => setImmediate(resolve));
    cleanup(); return render();
  };
  assert.match(await read([]), /Belum ada sync yang tercatat/);
  const text = await read([{ time: '2026-12-01T00:12:00Z', actor: 'PIC QA', source: 'EMS', failed: false, summary: '1 dilewati' }]);
  assert.match(text, /PIC QA/); assert.match(text, /WIB/); assert.match(text, /1 dilewati/);
  const error = await read({ status: 403, message: 'private-detail' });
  assert.match(error, /penugasan PIC/); assert.doesNotMatch(error, /private-detail|PIC QA/);
});

test('source panel rejects mismatched identities, namespaces, and ambiguous timestamps', () => {
  const { readCrmTagtogEventContext } = helper();
  for (const change of [{ companyId: 0 }, { eventId: 19 }, { pmsProjectId: -1 }, { emsEventId: 0 },
    { emsDatasetId: context.datasetId }, { updatedAt: '2026-11-04T13:07:00' }, { version: 0 }]) {
    assert.throws(() => readCrmTagtogEventContext({ ...context, ...change }, 18), /Informasi hubungan/);
  }
  const unlinked = readCrmTagtogEventContext({ companyId: 3, datasetId: context.datasetId, eventId: 18, linked: false }, 18);
  assert.equal(unlinked.linked, false);
  assert.equal(Object.keys(unlinked).length, 4);
});

test('context panel loads only context and discards responses after the event is left', async () => {
  const effects = [], reads = [], changes = [];
  let resolve;
  const jsx = (type, props) => ({ type, props });
  const { TagtogEventSyncPanel } = load('app/dashboard/events/components/TagtogEventSyncPanel.tsx', {
    react: { useEffect: fn => effects.push(fn), useId: () => 'fixture-context', useState: initial => [initial, value => changes.push(value)] },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'lucide-react': { RefreshCw() {}, Link2() {} },
    '../../../../lib/services/crmService': { crmService: { getTagtogEventContext(eventId, signal) { reads.push({ eventId, signal }); return new Promise(done => { resolve = done; }); } } },
  }, { AbortController });
  const view = TagtogEventSyncPanel({ eventId: 18, canManage: true });
  assert.equal(view.type, 'section');
  const cleanup = effects[0]();
  assert.equal(reads.length, 1);
  assert.equal(reads[0].eventId, 18);
  cleanup();
  resolve(context);
  await Promise.resolve();
  assert.equal(reads[0].signal.aborted, true);
  assert.deepEqual(changes, []);
});

test('TAGTOG mapping field neither reads legacy EMS nor changes saved source/reference', () => {
  const effects = [], reads = [], changes = [];
  const jsx = (type, props) => ({ type, props });
  const { EmsMappingField } = load('app/dashboard/events/components/EmsMappingField.tsx', {
    react: { useEffect: fn => effects.push(fn), useId: () => 'fixture-source', useState: initial => [initial, () => changes.push('state')] },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'lucide-react': { RefreshCw() {} },
    '../../../../lib/services/crmService': { crmService: { getEmsEvents() { reads.push('EMS'); throw new Error('No legacy read'); } } },
    '../../../../lib/utils/tagtogAuth': { tagtogSsoEnabled: true },
    './EmsEventSelector': { EmsEventSelector() {} },
  });
  const view = EmsMappingField({ source: 'V2', eventId: 1, onSourceChange: () => changes.push('source'), onEventIdChange: () => changes.push('reference') });
  for (const effect of effects) effect();
  assert.equal(view.type, 'fieldset');
  assert.deepEqual(reads, []);
  assert.deepEqual(changes, []);
});

test('PIC assignment does not perform an unreviewed legacy EMS sync', () => {
  const file = ts.createSourceFile('EventStatistics.tsx', fs.readFileSync(path.join(root, 'app/dashboard/events/components/EventStatistics.tsx'), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let syncCalls = 0, assignmentCalls = 0;
  function walk(node) {
    if (ts.isCallExpression(node)) {
      if (node.expression.getText(file) === 'crmService.syncEmsParticipants') {
        syncCalls++;
        let ancestor = node.parent;
        while (ancestor && !(ts.isIfStatement(ancestor) && ancestor.expression.getText(file) === 'eventId && !tagtogSsoEnabled')) ancestor = ancestor.parent;
        assert.ok(ancestor, 'PIC assignment must not run a legacy sync in TAGTOG mode');
      }
      if (['onAssignPic', 'onAutoSplit'].includes(node.expression.getText(file))) assignmentCalls++;
    }
    ts.forEachChild(node, walk);
  }
  walk(file);
  assert.equal(syncCalls, 0);
  assert.ok(assignmentCalls >= 3, 'Native PIC assignment actions remain available');
});

test('sandbox production preview routes are absent from the release source', () => {
  assert.equal(fs.existsSync(path.join(root, 'app', 'preview')), false);
});

test('the CRM dialog refreshes participants only for a completion from its own EMS frame and event', () => {
  const origin = 'https://portal.example.test';
  const frameWindow = {};
  const updates = [], effects = [];
  const state = [{ status: 'ready', frame: { origin, src: origin + '/integrations/crm-event' } }, 0, false];
  const jsx = (type, props) => ({ type, props });
  let receive, syncs = 0;
  const { TagtogSyncDialog } = load('app/dashboard/events/components/TagtogEmsSyncDialog.tsx', {
    '@/lib/utils/tagtogDataSync': helper(),
    react: { useEffect: fn => effects.push(fn), useRef: () => ({ current: { contentWindow: frameWindow } }),
      useState: () => [state.shift(), value => updates.push(value)] },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    '@/components/ui/dialog': { Dialog() {}, DialogContent() {}, DialogHeader() {}, DialogTitle() {} },
  }, { window: { addEventListener(type, fn) { assert.equal(type, 'message'); receive = fn; }, removeEventListener() {} } });
  const view = TagtogSyncDialog({ source: 'ems', eventId: 26, onSynced: () => syncs++, onClose() { assert.fail('Keep the result visible'); } });
  assert.equal(view.props.open, true);
  effects[1]();
  const message = { origin, source: frameWindow, data: { type: 'tagtog.crm-event-sync.completed', crmEventId: 26 } };
  receive({ ...message, source: {} });
  receive({ ...message, origin: 'https://foreign.example.test' });
  receive({ ...message, data: { ...message.data, crmEventId: 25 } });
  receive({ ...message, data: { type: 'unrelated', crmEventId: 26 } });
  assert.equal(syncs, 0);
  assert.deepEqual(updates, []);
  receive({ ...message, data: { type: 'tagtog.crm-event-sync.busy', crmEventId: 26, busy: true } });
  receive(message);
  assert.deepEqual(updates, [true, false]);
  assert.equal(syncs, 1);
});

function eventHooks() {
  const file = path.join(root, 'app/dashboard/events/page.tsx');
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  const state = [], page = {}, auth = { user: { id: 1 }, isAuthenticated: true, isAdmin: true };
  let cursor, dirty;
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!(i in state)) state[i] = initial;
      return [state[i], next => {
        const value = typeof next === 'function' ? next(state[i]) : next;
        if (!Object.is(state[i], value)) dirty = true;
        state[i] = value;
      }];
    },
    useEffect() {},
  };
  const imports = { react, 'react/jsx-runtime': require('react/jsx-runtime'),
    '../../../lib/context/AuthContext': { useAuth: () => auth } };
  new Function('exports', 'require', code +
    '\nexports.hooks = { usePageFor, useParticipantSelection, useSearchAfterTyping };')(page, name => imports[name] || {});
  function render(fn, ...args) {
    for (let pass = 0; pass < 5; pass++) {
      cursor = 0;
      dirty = false;
      const result = fn(...args);
      if (!dirty) return result;
    }
    assert.fail('Event state failed to settle');
  }
  return { ...page.hooks, render, auth, workspaceKey: () => page.default().key };
}

test('Events resets the workspace on a role change, account switch and logout', () => {
  const { auth, workspaceKey } = eventHooks();
  const admin = workspaceKey();
  assert.equal(workspaceKey(), admin);
  auth.isAdmin = false;
  const staff = workspaceKey();
  assert.notEqual(staff, admin);
  auth.user.id++;
  const other = workspaceKey();
  assert.notEqual(other, staff);
  auth.isAuthenticated = false;
  assert.notEqual(workspaceKey(), other);
});

test('Events clears a search immediately and does not restore old pages when navigating back', () => {
  const { render, usePageFor } = eventHooks();
  render(usePageFor, 'event-a')[1](4);
  assert.equal(render(usePageFor, 'event-a')[0], 4);
  assert.equal(render(usePageFor, 'event-b')[0], 1);
  assert.equal(render(usePageFor, 'event-a')[0], 1);
  const search = eventHooks();
  assert.equal(search.render(search.useSearchAfterTyping, ' alice '), 'alice');
  assert.equal(search.render(search.useSearchAfterTyping, ' '), '');
  assert.equal(search.render(search.useSearchAfterTyping, 'bob'), '');
});

test('A participant refresh keeps only visible IDs and a different event or filter clears all IDs', () => {
  const { render, useParticipantSelection } = eventHooks();
  const first = [{ id: 1 }, { id: 2 }], next = [{ id: 2 }, { id: 3 }];
  render(useParticipantSelection, 'a', first)[1]([1, 2]);
  assert.deepEqual(render(useParticipantSelection, 'a', next)[0], [2]);
  assert.deepEqual(render(useParticipantSelection, 'b', next)[0], []);
  assert.deepEqual(render(useParticipantSelection, 'a', first)[0], []);
  render(useParticipantSelection, 'a', first)[1]([1]);
  assert.deepEqual(render(useParticipantSelection, 'a', undefined)[0], []);
});

test('Events gates PMS sync by package and role, keeps Create Event and refreshes the list after a batch', () => {
  const file = path.join(root, 'app/dashboard/events/page.tsx');
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  const state = [], params = new URLSearchParams(), page = {};
  let cursor, role, pmsIncluded;
  const imports = {
    react: { useEffect() {}, useEffectEvent: fn => fn, useMemo: fn => fn(), useCallback: fn => fn, useRef: current => ({ current }),
      useState(value) {
        const i = cursor++;
        if (!(i in state)) state[i] = value;
        return [state[i], next => { state[i] = typeof next === 'function' ? next(state[i]) : next; }];
      } },
    'react/jsx-runtime': require('react/jsx-runtime'),
    'next/navigation': { useSearchParams: () => params, useRouter: () => ({ push: () => assert.fail('Unexpected navigation') }) },
    '../../../lib/utils/tagtogAuth': { tagtogSsoEnabled: true },
    '../../../lib/utils/tagtogDataSync': helper(),
    '../../../lib/context/AuthContext': { useAuth: () => ({ user: { id: 1, pmsIncluded }, isAuthenticated: true, [role]: true }) },
    './utils/notesHelper': { isEmsApprovalEvent: () => false },
    './utils/columnConfigHelper': { getEventColumnConfig: () => ({}) },
  };
  new Function('exports', 'require', code)(page, name => imports[name] || {});
  function render() {
    cursor = 0;
    const nodes = [];
    function collect(node) {
      if (Array.isArray(node)) return node.forEach(collect);
      if (node?.props) { nodes.push(node); collect(node.props.children); }
    }
    const workspace = page.default();
    collect(workspace.type(workspace.props));
    assert.ok(!nodes.some(n => n.props.href === '/api/tagtog/data-sync' || n.props.children === 'Hubungkan PMS, EMS dan CRM'));
    return { trigger: nodes.find(n => n.type === 'button' && n.props.children.includes?.('Sync PMS Events')),
      create: nodes.find(n => n.type === 'button' && n.props.children.includes?.('Create Event')),
      dialog: nodes.find(n => n.props.source === 'pms') };
  }
  for (role of ['isAdmin', 'isManager', 'isUser']) {
    state.length = 0;
    for (pmsIncluded of [false, undefined]) {
      const locked = render();
      if (role === 'isUser') { assert.equal(locked.trigger, undefined); continue; }
      assert.equal(locked.trigger.props.disabled, true);
      assert.equal(locked.trigger.props.onClick, undefined);
      assert.match(locked.trigger.props.title, /PMS/);
      assert.equal(typeof locked.create.props.onClick, 'function');
      assert.equal(locked.dialog, undefined);
    }
    pmsIncluded = true;
    const { trigger, dialog } = render();
    assert.equal(dialog, undefined);
    if (role === 'isUser') { assert.equal(trigger, undefined); continue; }
    trigger.props.onClick();
    const opened = render().dialog;
    assert.ok(opened);
    opened.props.onSynced();
    assert.equal(render().dialog.key, opened.key);
    pmsIncluded = false;
    assert.equal(render().dialog, undefined);
    pmsIncluded = true;
    assert.equal(render().dialog, undefined);
    render().trigger.props.onClick();
    params.set('eventId','17');
    assert.equal(render().dialog, undefined);
    params.delete('eventId');
  }
});

function projectFrame() {
  const origin = 'https://portal.example.test', events = [], effects = [], sent = [], closed = [];
  const frameWindow = { postMessage: (data, target) => sent.push([data.type, target]) };
  const state = [{ status: 'ready', frame: { origin, src: origin + '/integrasi/crm/proyek-pms' } }, 0, false, null, false];
  const refs = [];
  const jsx = (type, props) => ({ type, props });
  let receive, timer, index, refIndex;
  const { TagtogSyncDialog } = load('app/dashboard/events/components/TagtogEmsSyncDialog.tsx', {
    '@/lib/utils/tagtogDataSync': helper(),
    react: { useEffect: fn => effects.push(fn),
      useRef: value => refs[refIndex++] ??= { current: value ?? { contentWindow: frameWindow } },
      useState: () => { const i = index++; return [state[i], value => { state[i] = value; }]; } },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    '@/components/ui/dialog': { Dialog() {}, DialogContent() {}, DialogDescription() {}, DialogHeader() {}, DialogTitle() {} },
  }, { window: { addEventListener(type, fn) { assert.equal(type, 'message'); receive = fn; }, removeEventListener() {},
    setTimeout(fn) { timer = fn; } } });
  function render() {
    index = refIndex = effects.length = 0;
    const view = TagtogSyncDialog({ source: 'pms', onSynced: id => events.push(id), onClose: () => closed.push(true) });
    effects[1](); effects[2]();
    return view;
  }
  render();
  return { origin, frameWindow, sent, closed, events, render, receive: message => receive(message), timeout: () => timer() };
}

test('a PMS batch starts once from its own ready frame and refreshes the list once, without opening a specific event', () => {
  const { origin, frameWindow, sent, closed, events, render, receive } = projectFrame();
  const ready = { origin, source: frameWindow, data: { type: 'tagtog.crm-project-import.ready' } };
  const completed = { ...ready, data: { type: 'tagtog.crm-project-import.batch-completed' } };
  receive(completed);
  receive({ ...ready, source: {} });
  receive({ ...ready, origin: 'https://foreign.example' });
  receive({ ...ready, data: { type: 'tagtog.crm-event-sync.ready' } });
  assert.deepEqual(sent, []);
  const iframe = render().props.children.props.children.find(node => node?.type === 'iframe');
  assert.match(iframe.props.title, /hasil sinkronisasi/i);
  iframe.props.onLoad();
  receive(ready);
  render().props.onOpenChange(false);
  receive(ready);
  iframe.props.onLoad();
  receive({ ...completed, source: {} });
  receive({ ...completed, origin: 'https://foreign.example' });
  receive({ ...ready, data: { type: 'tagtog.crm-project-import.completed', crmEventId: 42 } });
  assert.deepEqual(events, []);
  assert.deepEqual(closed, []);
  receive(completed);
  render();
  receive(completed);
  receive(ready);
  assert.deepEqual(sent, [['tagtog.crm-project-import.hello', origin], ['tagtog.crm-project-import.start', origin]]);
  assert.deepEqual(events, [undefined]);
  assert.deepEqual(closed, []);
  render().props.onOpenChange(false);
  assert.deepEqual(closed, [true]);
});

test('a stalled batch can be closed without retrying or claiming a success', () => {
  const { origin, frameWindow, sent, closed, events, render, receive, timeout } = projectFrame();
  receive({ origin, source: frameWindow, data: { type: 'tagtog.crm-project-import.ready' } });
  render();
  timeout();
  const view = render();
  assert.match(JSON.stringify(view), /periksa daftar event/);
  view.props.onOpenChange(false);
  assert.deepEqual(closed, [true]);
  assert.deepEqual(events, []);
  assert.equal(sent.length, 1);
});

test('a legacy PMS import opens a native event only on valid completion from the project picker', () => {
  const { origin, frameWindow, events, receive } = projectFrame();
  const message = { origin, source: frameWindow, data: { type: 'tagtog.crm-project-import.completed', crmEventId: 42 } };
  receive({ ...message, source: {} });
  receive({ ...message, origin: 'https://foreign.example' });
  receive({ ...message, data: { type: 'tagtog.crm-event-sync.completed', crmEventId: 42 } });
  for (const id of [undefined, 0, -2, '42', Number.MAX_SAFE_INTEGER + 1])
    receive({ ...message, data: { ...message.data, crmEventId: id } });
  assert.deepEqual(events, []);
  receive(message);
  assert.deepEqual(events, [42]);
});
