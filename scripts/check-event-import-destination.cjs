// Run: node scripts/check-event-import-destination.cjs. Actual event import handlers and service requests; no network.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { File } = require('node:buffer');
const root = path.resolve(__dirname, '..');
const unexpected = name => { throw new Error('Unexpected dependency: ' + name); };
function compile(file, requireModule, globals = {}) {
  const context = { exports: {}, require: requireModule, console, ...globals };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true },
  }).outputText, context, { filename: file });
  return context.exports;
}
const children = node => [node?.props?.children].flat(Infinity);
const nodes = node => !node || typeof node !== 'object' ? [] : [node, ...children(node).flatMap(nodes)];
const text = node => node == null || typeof node === 'boolean' ? '' : typeof node !== 'object' ? String(node) : children(node).map(text).join('');
const file = new File(['anonymous workbook fixture'], 'anonymous-event.xlsx');

async function mount({ initialDestination, mismatch = false, rows, deferPreview = false, previewError, saveError } = {}) {
  const hooks = [], effects = [], calls = [], messages = [], applied = [];
  const closed = [];
  let releasePreview;
  const gate = deferPreview ? new Promise(resolve => { releasePreview = resolve; }) : Promise.resolve();
  let cursor = 0, changed = false, tree;
  const React = {
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
    useState(initial) {
      const index = cursor++;
      if (!(index in hooks)) hooks[index] = typeof initial === 'function' ? initial() : initial;
      return [hooks[index], value => {
        const next = typeof value === 'function' ? value(hooks[index]) : value;
        if (!Object.is(next, hooks[index])) { hooks[index] = next; changed = true; }
      }];
    },
    useEffect(effect, deps) {
      const index = cursor++, previous = hooks[index];
      if (!previous || deps.some((value, i) => !Object.is(value, previous[i]))) effects.push(effect);
      hooks[index] = deps;
    },
    useMemo(factory) { cursor++; return factory(); },
    useRef(initial) { const index = cursor++; return hooks[index] ||= { current: initial }; },
  };
  const service = { async validateEventParticipantsImport(...args) {
    calls.push(args);
    await gate;
    if (previewError) throw previewError;
    const previewRows = rows || [{ rowNumber: 2, status: 'valid', firstName: 'Alex', lastName: 'Example',
      companyName: 'Example Campus', companyEmail: '', personalEmail: 'alex@campus.ac.id', issues: [] }];
    return { destination: mismatch ? 'company' : args[2], summary: { totalRows: previewRows.length }, rows: previewRows };
  } };
  const dependencies = {
    react: React, 'lucide-react': {}, '../../../../lib/services/crmService': { crmService: service },
    sonner: { toast: Object.fromEntries(['success', 'warning', 'error'].map(kind => [kind, message => messages.push({ kind, message })])) },
  };
  const { ExcelImportModal } = compile('app/dashboard/events/components/ExcelImportModal.tsx', name => dependencies[name] || unexpected(name), {
    Error, TypeError, setInterval: () => 0, clearInterval() {}, setTimeout: callback => queueMicrotask(callback),
  });
  const props = { eventDestination: initialDestination, isOpen: true, eventId: 17, activeTab: 'pre_event', importParticipantsFile: null,
    setImportParticipantsFile(value) { props.importParticipantsFile = value; },
    isImportingParticipants: false, importParticipantsProgress: 0,
    onClose(refresh) { closed.push(refresh); },
    async onImport(destination) { applied.push(destination); if (saveError) throw saveError; },
    onDownloadTemplate() {},
  };
  function render() { cursor = 0; changed = false; tree = ExcelImportModal(props); while (effects.length) effects.shift()(); }
  async function settle() {
    for (let i = 0; i < 10; i++) { await new Promise(setImmediate); if (!changed) return; render(); }
    throw new Error('Modal did not settle');
  }
  render(); await settle();
  props.importParticipantsFile = file; render(); await settle();
  return {
    calls, messages, applied, closed,
    elements() { return nodes(tree); },
    async settle() { await settle(); },
    content() { return text(tree); },
    selector() { return nodes(tree).find(node => node.type === 'select' && node.props['aria-label'] === 'Tujuan import peserta event'); },
    importButton() { return nodes(tree).find(node => node.type === 'button' && text(node).includes('Mulai Import')); },
    closeButton() { return nodes(tree).find(node => node.type === 'button' && node.props.className?.includes('ms-modal-close')); },
    replaceFileButton() { return nodes(tree).find(node => node.type === 'button' && text(node).includes('Ganti File')); },
    async beginPreview() {
      const work = nodes(tree).find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });
      await settle();
      return { async finish() { releasePreview(); await work; await settle(); } };
    },
    async changeEventType(value) {
      props.eventDestination = value; render(); await settle();
      props.importParticipantsFile = file; render(); await settle();
    },
    async preview() {
      const form = nodes(tree).find(node => node.type === 'form'); assert(form, 'Preview form must be visible');
      await form.props.onSubmit({ preventDefault() {} }); await settle();
    },
  };
}

async function componentFlow() {
  const pending = await mount({ initialDestination: 'company', deferPreview: true });
  const inFlight = await pending.beginPreview();
  assert.equal(pending.closeButton().props.disabled, true, 'Cannot close/reopen while old preview is pending');
  assert.equal(pending.replaceFileButton().props.disabled, true, 'Cannot change files under an in-flight preview');
  await inFlight.finish();
  assert.equal(pending.importButton().props.disabled, false);

  const modal = await mount();
  assert.equal(modal.selector(), undefined, 'Import has no independent destination selector');
  await modal.preview();
  assert.equal(modal.calls.length, 0, 'Destination is required before preview');
  assert(modal.messages.some(message => message.kind === 'error' && message.message.includes('Tentukan jenis event')));
  assert.equal(modal.importButton(), undefined);
  await modal.changeEventType('participant'); await modal.preview();
  assert.equal(modal.calls.length, 1);
  assert.deepEqual(modal.calls[0], [17, file, 'participant', 'pre_event']);
  assert.equal(modal.importButton().props.disabled, false);
  modal.importButton().props.onClick();
  assert.deepEqual(modal.applied, ['participant']);
  await modal.changeEventType('company');
  assert.equal(modal.importButton(), undefined, 'Changing the event setting invalidates the previous preview');
  await modal.preview();
  assert.equal(modal.calls.at(-1)[2], 'company', 'An institutional email must not choose or change destination');
  modal.importButton().props.onClick();
  assert.deepEqual(modal.applied, ['participant', 'company']);

  const seeded = await mount({ initialDestination: 'participant' });
  assert.equal(seeded.selector(), undefined, 'The event setting fixes the destination');
  assert(seeded.content().includes('Jenis data event: Peserta / Publik'));
  await seeded.preview(); assert.equal(seeded.calls[0][2], 'participant');
  const mismatch = await mount({ initialDestination: 'participant', mismatch: true });
  await mismatch.preview();
  assert.equal(mismatch.importButton(), undefined);
  assert.equal(mismatch.applied.length, 0);
  assert(mismatch.elements().some(n => n.props.role === 'alert' && text(n).includes('Tujuan preview tidak sesuai')));
}

async function incompleteEventFlow() {
  const phoneOnly = await mount({ initialDestination: 'company', rows: [{ rowNumber: 2, status: 'valid',
    firstName: 'Phone', lastName: 'Example', mobilePhone: '081234567890', companyEmail: '', personalEmail: '',
    issues: [], missingFields: ['Company Name', 'Company Email', 'Industry'], warnings: [] }] });
  await phoneOnly.preview();
  assert.equal(phoneOnly.importButton().props.disabled, false, 'Missing corporate metadata is not an Event import error');
  assert(phoneOnly.content().includes('081234567890'), 'Phone-only data must be visible in preview');
  assert(phoneOnly.content().includes('Belum lengkap — boleh import.'));
  assert(phoneOnly.content().includes('Company Email, Industry'));
  phoneOnly.importButton().props.onClick(); assert.deepEqual(phoneOnly.applied, ['company']);

  const emailOnly = await mount({ initialDestination: 'participant', rows: [{ rowNumber: 2, status: 'valid',
    firstName: 'Campus', personalEmail: 'campus@school.ac.id', mobilePhone: '', issues: [], missingFields: [],
    warnings: ['Nomor HP/WhatsApp belum diisi; peserta belum bisa ditelepon.'] }] });
  await emailOnly.preview();
  assert.equal(emailOnly.importButton().props.disabled, false, 'Missing HP is a tele warning when a valid email is available');
  assert(emailOnly.content().includes('belum bisa ditelepon'));
  assert(!emailOnly.content().includes('Belum lengkap — boleh import.'), 'Email-only participant quality is unchanged');

  const existing = await mount({ initialDestination: 'company', rows: [{ rowNumber: 2, status: 'valid',
    existingDatabaseId: 9, firstName: 'Known', mobilePhone: '081234567890', issues: [], missingFields: ['Company Email'] }] });
  await existing.preview();
  assert.equal(existing.importButton().props.disabled, false);
  assert(existing.content().includes('Kelengkapan Excel.'));
  assert(existing.content().includes('Kontak sudah ada di database'));
  assert(existing.content().includes('1 peserta bisa ditambahkan'), 'A CRM contact can be a new event participant');
  assert(existing.content().includes('bisa memperbarui profil kontak dan perusahaan'));
  assert(!existing.content().includes('Belum lengkap — boleh import.'), 'Sparse Excel cannot reclassify an enriched existing profile');

  const repeated = await mount({ initialDestination: 'company', rows: [
    { rowNumber: 2, status: 'duplicate', existingDatabaseId: 9, existingParticipantId: 44, firstName: 'Known', issues: ['Already registered in this event'] },
    { rowNumber: 3, status: 'duplicate', firstName: 'Same', issues: ['Peserta sama dengan baris 2 di file ini.'] },
  ] });
  await repeated.preview();
  assert(repeated.content().includes('Peserta sudah terdaftar di event ini'));
  assert(repeated.content().includes('Peserta sama dengan baris 2'));
  assert(repeated.content().includes('bisa memperbarui profil'));
  assert(!repeated.content().includes('Already registered'));

  for (const issue of ['Email atau nomor HP/WhatsApp wajib diisi', 'Format email tidak valid', 'Nomor HP tidak valid']) {
    const blocked = await mount({ initialDestination: 'participant', rows: [{ rowNumber: 2,
      status: 'error', firstName: 'Blocked', issues: [issue], missingFields: [], warnings: [] }] });
    await blocked.preview();
    assert.equal(blocked.importButton().props.disabled, true, issue);
    assert(blocked.content().includes(issue));
    assert(blocked.content().includes('Perlu perbaikan'));
    assert.equal(blocked.applied.length, 0);
  }

  const mixed = await mount({ initialDestination: 'company', rows: [
    { rowNumber: 2, status: 'valid', firstName: 'Ready', mobilePhone: '081234567890', issues: [], missingFields: ['Company Email'] },
    { rowNumber: 3, status: 'conflict', firstName: 'Conflict', issues: ['Identitas kontak ambigu'] },
  ] });
  await mixed.preview();
  assert.equal(mixed.importButton().props.disabled, true, 'A genuine identity conflict still blocks the batch');
}

async function failureAndLargeFileFlow() {
  const gateway = Object.assign(new Error('1. <!DOCTYPE html><html>Bad Gateway</html>'), { status: 502 });
  const rejected = await mount({ initialDestination: 'company', previewError: gateway });
  const order = rejected.elements().map(n => n.props.type === 'file' ? 'file' : n.type);
  assert(order.indexOf('file') > 0 && order.indexOf('file') < order.indexOf('details'));
  assert.equal(rejected.elements().find(n => n.type === 'details').props.open, undefined);
  await rejected.preview();
  assert(rejected.content().includes('Belum ada peserta yang ditambahkan'));
  assert(!rejected.content().includes('DOCTYPE'));
  assert.equal(rejected.importButton(), undefined);
  assert(rejected.content().includes(file.name));
  await rejected.preview();
  assert.equal(rejected.calls.length, 2, 'Preview can safely be retried');

  const uncertain = await mount({ initialDestination: 'company', saveError: gateway });
  await uncertain.preview();
  const submit = uncertain.importButton();
  await Promise.all([submit.props.onClick(), submit.props.onClick()]);
  await uncertain.settle();
  assert.equal(uncertain.applied.length, 1, 'Block double confirmation');
  assert(uncertain.content().includes('Hasil impor belum bisa dipastikan'));
  assert(!uncertain.content().includes('DOCTYPE'));
  assert(!uncertain.importButton(), 'Do not invite an immediate retry after a lost save response');
  uncertain.closeButton().props.onClick();
  assert.deepEqual(uncertain.closed, [true], 'Reload participants after uncertain save');

  const conflict = await mount({ initialDestination: 'company', saveError: Object.assign(new Error('Periksa baris 7'), {status:400}) });
  await conflict.preview();
  await conflict.importButton().props.onClick(); await conflict.settle();
  assert(conflict.content().includes('Periksa baris 7'));
  assert(conflict.content().includes('Ganti file'));
  assert(!conflict.content().includes('belum bisa dipastikan'));

  const empty = await mount({ initialDestination: 'company', rows: [] });
  await empty.preview();
  assert(!empty.importButton() && empty.content().includes('Tidak ada baris peserta'));
  const rows = Array.from({length:1011}, (_,i) => ({ rowNumber:i+2, status:'valid', firstName:'Fixture'+i,
    companyEmail:'work'+i+'@example.org',personalEmail:'second'+i+'@example.org' }));
  const big = await mount({ initialDestination:'company', rows });
  await big.preview();
  assert.equal(big.elements().filter(n=>n.type==='tr').length,51);
  big.elements().find(n=>n.type==='button' && text(n).includes('baris lagi')).props.onClick();await big.settle();
  assert(big.content().includes('Fixture99'));
  big.elements().find(n=>n.props['aria-label']==='Cari baris preview import event').props.onChange({target:{value:'second1010@example.org'}});
  await big.settle();
  assert(big.content().includes('Fixture1010'), 'Search every row and both email columns, even beyond the first page');
  assert(!big.content().includes('Fixture99'));
}

async function responseFlow() {
  let reply;
  const { ApiService } = compile('lib/services/apiService.ts', name => name === '../utils/tagtogAuth' ?
    {crmApiBase:'/api/crm',crmAuthHeaders:()=>({}),notifyCrmSessionEnded:()=>{}} : unexpected(name),
    {fetch:async()=>reply,console:{error(){}}});
  const service = new ApiService();
  for (const body of ['<!DOCTYPE html><html>Bad Gateway</html>', '1. <!DOCTYPE html> ...', JSON.stringify({message:'<html>Bad Gateway</html>'})]) {
    reply = new Response(body,{status:502,statusText:'Bad Gateway',headers:{'content-type':'text/plain'}});
    await assert.rejects(service.postFormData('/api/events/17/participants/import',new FormData()),
      e=>e.status===502 && e.message==='HTTP 502: Bad Gateway');
  }
  reply = new Response(JSON.stringify({message:'Periksa baris 12'}),{status:400});
  await assert.rejects(service.postFormData('/api/events/17/participants/import',new FormData()),
    e=>e.status===400 && e.message==='Periksa baris 12');
}

async function serviceFlow() {
  const calls = [];
  class ApiService { postFormData(url, body) { calls.push({ url, body }); return Promise.resolve({}); } }
  const { crmService } = compile('lib/services/crmService.ts', name => name === './apiService' ? { ApiService } : require('./standalone-service.cjs')(name), { FormData, URLSearchParams });
  for (const destination of ['company', 'participant']) {
    await crmService.validateEventParticipantsImport(17, file, destination, 'pre_event');
    await crmService.importEventParticipants(17, file, destination, 'pre_event');
  }
  assert.equal(calls.length, 4);
  calls.forEach((call, index) => {
    assert.equal(call.body.get('destination'), index < 2 ? 'company' : 'participant');
    assert.equal(call.body.get('tab'), 'pre_event'); assert.equal(call.body.get('file').name, file.name);
    assert.equal(call.url, `/api/events/17/participants/import${index % 2 === 0 ? '/validate' : ''}`);
  });
}

(async () => { await componentFlow(); await incompleteEventFlow(); await failureAndLargeFileFlow(); await responseFlow(); await serviceFlow(); console.log('Event import checks passed: destination, validation, large previews, 502 handling, duplicate submissions and FormData. No network.'); })()
  .catch(error => { console.error(error); process.exitCode = 1; });
