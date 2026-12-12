const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const page = ts.transpileModule(fs.readFileSync(require.resolve('../app/dashboard/companies/page.tsx'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;

// Run the page's real effects with independent, manually completed network requests.
function mount() {
  const hooks = [], effects = [], lists = [], filters = [];
  let cursor = 0;
  function state(initial) {
    const index = cursor++;
    if (!(index in hooks)) hooks[index] = initial;
    return [hooks[index], next => { hooks[index] = typeof next === 'function' ? next(hooks[index]) : next; }];
  }
  const react = {
    useState: state,
    useRef: current => state({ current })[0],
    useCallback: fn => fn,
    useReducer(reducer, initial) {
      const [value, set] = state(initial);
      return [value, () => set(reducer)];
    },
    useEffect(effect, deps) {
      const index = cursor++, prev = hooks[index];
      if (!prev || deps.some((v, i) => !Object.is(v, prev.deps[i]))) {
        effects.push(() => { prev?.cleanup?.(); hooks[index] = { deps, cleanup: effect() }; });
      }
    },
  };
  const request = queue => (...args) => new Promise((resolve, reject) => queue.push({ args, resolve, reject }));
  const params = new URLSearchParams();
  const imports = {
    react, 'react/jsx-runtime': require('react/jsx-runtime'),
    'next/navigation': { useSearchParams: () => params, useRouter: () => ({}) },
    '../../../lib/context/AuthContext': { useAuth: () => ({ user: { id: 1 }, isUser: true }) },
    '../../../lib/services/crmService': { crmService: { getCompanyFilterOptions: request(filters) } },
    '../../../lib/utils/companyName': { formatCompanyName: name => name },
    './companyDirectorySearch': { companySearchTerm: value => value, getCompaniesWithDirectorySearch: request(lists) },
  };
  const mod = {};
  new Function('exports', 'require', page)(mod, name => imports[name] || {});
  function render() {
    cursor = 0;
    const tree = mod.default();
    effects.splice(0).forEach(run => run());
    return tree;
  }
  async function view() {
    render();
    await new Promise(resolve => setImmediate(resolve));
    const nodes = [];
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit);
      if (node?.props) { nodes.push(node); visit(node.props.children); }
    }
    visit(render());
    return {
      text: label => nodes.some(n => n.props.children === label),
      click: label => nodes.find(n => n.type === 'button' && n.props.children === label).props.onClick(),
      search: value => nodes.find(n => n.type === 'input').props.onChange({ target: { value } }),
    };
  }
  return { view, lists, filters };
}

const result = name => ({ items: name ? [{ id: 1, name, contactCount: 0 }] : [], total: name ? 1 : 0, totalPages: 1 });

test('slow or failed filters do not obstruct company results and can be retried independently', async () => {
  const { view, lists, filters } = mount();
  await view();
  lists[0].resolve(result('Example'));
  assert.ok((await view()).text('Example'));
  filters[0].reject(new Error('502'));
  const failed = await view();
  assert.ok(failed.text('Example'));
  failed.click('Muat ulang filter');
  await view();
  filters[1].resolve({ groups: [], industries: ['Retail'] });
  assert.ok((await view()).text('Retail'));
  assert.equal(lists.length, 1);
});

test('failure differs from empty results, retry keeps the current search and stale results are ignored', async () => {
  const { view, lists, filters } = mount();
  (await view()).search('Example');
  await view();
  assert.ok(lists[0].args[2].aborted);
  lists[1].reject(new Error('503'));
  lists[0].resolve(result('Outdated'));
  const failed = await view();
  assert.equal(failed.text('No companies found'), false);
  assert.equal(failed.text('Outdated'), false);
  failed.click('Coba lagi');
  await view();
  assert.equal(lists[2].args[0].search, 'Example');
  lists[2].resolve(result());
  assert.ok((await view()).text('No companies found'));
  assert.equal(filters.length, 1);
});
