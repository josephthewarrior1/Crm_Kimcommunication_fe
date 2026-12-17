// Keep the CRM service's standalone mode independent of a developer's SSO environment.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(name, requireModule) {
  const source = fs.readFileSync(path.join(__dirname, '../lib/utils', name + '.ts'), 'utf8');
  const context = { exports: {}, process: { env: {} }, require: requireModule, URL };
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  }).outputText, context);
  return context.exports;
}

const auth = load('tagtogAuth');
const sync = load('tagtogDataSync', name => {
  if (name === './tagtogAuth') return auth;
  throw Error('Unexpected import: ' + name);
});

module.exports = name => {
  if (name === '../utils/tagtogAuth') return auth;
  if (name === '../utils/tagtogDataSync') return sync;
  throw Error('Unexpected import: ' + name);
};
