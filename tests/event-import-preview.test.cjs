const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function compile(path, imports = {}) {
  const { outputText } = ts.transpileModule(fs.readFileSync(require.resolve(path), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  new Function('exports', 'require', outputText)(exports, name => imports[name] || {});
  return exports;
}
const logic = compile('../app/dashboard/events/utils/eventImportPreview.ts');
const key = 'a'.repeat(64);
const sample = [
  { rowNumber: 2, status: 'valid', firstName: 'Existing', existingDatabaseId: 42, ignoredInvalidValues: true,
    warnings: ['Nomor HP yang salah format diabaikan.'], companyEmail: 'a@test.invalid', personalEmail: 'a@test.invalid' },
  { rowNumber: 3, status: 'valid', firstName: 'Incomplete', missingFields: ['Mobile Phone'], companyEmail: 'b@test.invalid' },
  { rowNumber: 4, status: 'error', firstName: 'Conflict', issues: ['Nomor dipakai nama berbeda.'] },
  { rowNumber: 5, status: 'conflict', firstName: 'Conflict B', issues: ['Konflik email.'] },
  { rowNumber: 6, status: 'duplicate', firstName: 'Duplicate', issues: ['Peserta sama dengan baris 3.'] },
];

function fixture(rows = sample) {
  const validCount = rows.filter(r => r.status === 'valid').length;
  const duplicateCount = rows.filter(r => r.status === 'duplicate').length;
  return { previewKey: key, destination: 'company', eventId: 34, tab: 'request', rows,
    summary: { validCount, duplicateCount, errorCount: rows.length - validCount - duplicateCount, totalRows: rows.length } };
}
function result() {
  return { eventId: 34, destination: 'company', totalRows: 5, addedParticipants: 2, skippedParticipants: 3,
    skippedRows: sample.slice(2).map(({rowNumber, status, issues}) => ({rowNumber, status, issues})) };
}
function mount(preview = fixture(), save = async () => result()) {
  const hooks = [], calls = [], closes = [];
  let cursor = 0;
  function state(initial) {
    const id = cursor++;
    if (!(id in hooks)) hooks[id] = initial;
    return [hooks[id], value => { hooks[id] = typeof value === 'function' ? value(hooks[id]) : value; }];
  }
  const mockReact = {
    useState: state, useRef: current => state({ current })[0], useEffect() {}, useMemo: f => f(),
  };
  const { ExcelImportModal } = compile('../app/dashboard/events/components/ExcelImportModal.tsx', {
    react: mockReact, 'react/jsx-runtime': require('react/jsx-runtime'),
    '../utils/eventImportPreview': logic,
    '../../../../lib/services/crmService': { crmService: { validateEventParticipantsImport: async () => preview } },
  });
  function render() {
    cursor = 0;
    const tree = ExcelImportModal({
      eventId: 34, eventDestination: 'company', activeTab: 'request', isOpen: true,
      importParticipantsFile: { name: 'synthetic.xlsx', size: 128 }, setImportParticipantsFile() {},
      isImportingParticipants: false, onClose: value => closes.push(value),
      onImport: (...args) => { calls.push(args); return save(); },
    });
    const nodes = [];
    function visit(node) {
      if (Array.isArray(node)) return node.map(visit).join('');
      if (node?.props) { nodes.push(node); return visit(node.props.children); }
      return ['string','number'].includes(typeof node) ? String(node) : '';
    }
    const text = visit(tree);
    function label(value) {
      if (Array.isArray(value)) return value.map(label).join('');
      if (value?.props) return label(value.props.children);
      return ['string','number'].includes(typeof value) ? String(value) : '';
    }
    return {
      text,
      button: name => nodes.find(n => n.type === 'button' && label(n.props.children).startsWith(name))?.props,
      preview: () => nodes.find(n => n.type === 'form').props.onSubmit({ preventDefault() {} }),
      search: value => nodes.find(n => n.type === 'input' && n.props.ariaLabel !== 'file').props.onChange({ target: { value } }),
    };
  }
  return { render, calls, closes };
}

test('the preview accepts dirty rows, exposes reasons, and does not save on file selection or filtering', async () => {
  const { render, calls } = mount();
  await render().preview();
  const view = render();
  assert.match(view.text, /2 peserta bisa masuk ke Request/);
  assert.match(view.text, /3 baris akan dilewati/);
  assert.match(view.text, /Nomor dipakai nama berbeda/);
  assert.equal(view.button('Impor 2 peserta').disabled, false);
  view.button('Nilai yang diabaikan').onClick();
  const fixed = render();
  assert.match(fixed.text, /Nomor HP yang salah format diabaikan/);
  assert.equal(fixed.text.split('a@test.invalid').length, 2);
  fixed.button('Profil baru belum lengkap').onClick();
  assert.match(render().text, /Mobile Phone/);
  render().button('Duplikat').onClick();
  assert.match(render().text, /Peserta sama dengan baris 3/);
  render().button('Konflik email di Excel').onClick();
  assert.match(render().text, /Conflict B/);
  assert.deepEqual(calls, []);
});

test('only the eligible count can be confirmed once, with its preview key, and skipped reasons stay visible', async () => {
  const { render, calls, closes } = mount();
  await render().preview();
  const confirm = render().button('Impor 2 peserta');
  await Promise.all([confirm.onClick(), confirm.onClick()]);
  assert.deepEqual(calls, [['company', key]]);
  const done = render();
  assert.match(done.text, /2 peserta ditambahkan ke Request/);
  assert.match(done.text, /Nomor dipakai nama berbeda/);
  assert.equal(done.button('Impor 2 peserta'), undefined);
  done.button('Selesai').onClick();
  assert.deepEqual(closes, [true]);
});

test('zero eligible rows cannot save, including duplicate-only sheets', async () => {
  for (const rows of [sample.slice(2), sample.slice(4)]) {
    const { render, calls } = mount(fixture(rows));
    await render().preview();
    const confirm = render().button('Tidak ada peserta baru');
    assert.equal(confirm.disabled, true);
    await confirm.onClick();
    assert.equal(calls.length, 0);
  }
});

test('changed file or ownership requires a new preview, and an interrupted response prevents double submits', async () => {
  for (const status of [409, 502]) {
    const { render } = mount(fixture(), async () => { throw Object.assign(new Error('Preview ulang.'), { status }); });
    await render().preview();
    await render().button('Impor 2 peserta').onClick();
    const view = render();
    assert.equal(view.button('Impor 2 peserta'), undefined);
    if (status === 409) {
      assert.ok(view.button('Preview Excel'));
      assert.match(view.text, /Preview ulang/);
    } else {
      assert.match(view.text, /belum bisa dipastikan/);
      assert.doesNotMatch(view.text, /Belum ada peserta yang disimpan/);
    }
  }
});

test('inconsistent summaries, duplicated rows, bad keys, wrong tab, destination and mismatched save are rejected', () => {
  const check = payload => logic.eventImportPreview(payload, 34, 'company', 'request');
  const original = fixture();
  for (const change of [{ tab: 'pre_event' }, { destination: 'participant' }, { eventId: 9 }, { previewKey: '' },
    { rows: sample.slice(1) }, { summary: { ...original.summary, validCount: 4 } }, { rows: [sample[1], ...sample.slice(1)] }]) {
    assert.throws(() => check({ ...original, ...change }));
  }
  const preview = check(original);
  const saved = result();
  for (const change of [{ addedParticipants: 5 }, { eventId: 22 }, { skippedRows: [] },
    { skippedRows: [saved.skippedRows[0], ...saved.skippedRows.slice(0,2)] }]) {
    assert.throws(() => logic.checkEventImportResult(preview, { ...saved, ...change }));
  }
});
