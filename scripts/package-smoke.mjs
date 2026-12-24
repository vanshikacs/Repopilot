import { mkdtempSync, existsSync, readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
const root = process.cwd(),
  dir = mkdtempSync(join(tmpdir(), 'repopilot consumer '));
const npm = process.env.npm_execpath;
function run(args, cwd = dir, expected = 0) {
  const r = spawnSync(process.execPath, args, { cwd, encoding: 'utf8', timeout: 90000 });
  if (r.status !== expected)
    throw Error('Unexpected exit ' + r.status + ' ' + (r.stderr || r.stdout).slice(-1500));
  return r.stdout;
}
const packed = JSON.parse(run([npm, 'pack', '--json', '--pack-destination', dir], resolve('checker')))[0];
assert(
  packed.files.every((f) =>
    /^(dist\/[^/]+\.(js|d\.ts)|package\.json|example\.ts|README\.md|LICENSE)$/.test(f.path),
  ),
);
assert(packed.files.some((file) => file.path === 'LICENSE'));
assert.deepEqual(readFileSync(resolve('checker/LICENSE')), readFileSync(resolve('LICENSE')));
assert(packed.files.some((f) => f.path === 'dist/cli.js'));
writeFileSync(
  join(dir, 'package.json'),
  JSON.stringify({ name: 'clean-consumer', private: true, type: 'module' }),
);
mkdirSync(join(root, '.tmp'), { recursive: true });
copyFileSync(join(dir, packed.filename), join(root, '.tmp', packed.filename));
const tsVersion = JSON.parse(readFileSync(join(root, 'node_modules/typescript/package.json'))).version;
run([
  npm,
  'install',
  '--no-audit',
  '--no-fund',
  '--ignore-scripts',
  ...(process.env.REPOPILOT_OFFLINE ? ['--offline'] : []),
  './' + packed.filename,
  'typescript@' + tsVersion,
  'dataloader@2.2.3',
]);
const lib = join(dir, 'node_modules/@vanshika22/repopilot-check');
copyFileSync(join(lib, 'example.ts'), join(dir, 'example.ts'));
run([
  'node_modules/typescript/bin/tsc',
  'example.ts',
  '--strict',
  '--target',
  'es2022',
  '--module',
  'nodenext',
  '--outDir',
  'out',
]);
run(['out/example.js']);
function cli(args, code) {
  return run([npm, 'exec', '--offline', '--', 'repopilot-check', ...args], dir, code);
}
copyFileSync(join(root, 'checker/tests/rack-suite.mjs'), join(dir, 'rack suite.mjs'));
for (const [adapter, status] of [
  ['keyed', 0],
  ['stringify', 1],
  ['partial', 2],
  ['offline', 1],
]) {
  cli(['run', adapter, '--suite', 'rack suite.mjs'], status);
}
const offline = JSON.parse(
  cli(['run', 'offline', '--suite', 'rack suite.mjs', '--private', '--json', '--save', 'offline.json'], 1),
);
assert.equal(offline.overall, 'fail');
assert.equal(offline.measured, 2);
assert.equal(offline.allowed, 1);
cli(['replay', 'offline', '--suite', 'rack suite.mjs', '--input', 'offline.json'], 1);
cli(['check', 'keyed', '--suite', 'rack suite.mjs', '--cases', '2'], 0);
const affected = cli(['run', 'stringify', '--suite', 'rack suite.mjs'], 1);
assert.match(affected, /slot \d+ expected/);
assert.match(affected, /projection-/);
cli(['run', 'keyed'], 0);
cli(['run', 'positional', '--save', 'case file.json', '--report', 'obs.json'], 1);
cli(['run', 'separate'], 1);
cli(['run', 'unknown'], 2);
cli(['replay', 'positional', '--input', 'case file.json'], 1);
cli(['replay', 'keyed', '--input', 'case file.json'], 2);
const comparison = JSON.parse(cli(['compare', 'keyed', '--input', 'case file.json', '--json'], 0));
assert.equal(comparison.comparedFrom.adapter, 'positional');
assert.equal(comparison.identity.adapter, 'keyed');
assert.equal(comparison.summary, 'pass');
writeFileSync(
  join(dir, 'probe.mjs'),
  "import {writeFileSync} from 'node:fs';writeFileSync('suite-loaded','1');export default ()=>{};",
);
cli(['replay', 'local', '--input', 'obs.json', '--suite', 'probe.mjs'], 2);
assert(!existsSync(join(dir, 'suite-loaded')));
cli(['compare', 'separate', '--input', 'case file.json'], 1);
writeFileSync(
  join(dir, 'trusted suite.mjs'),
  "import {conference} from '@vanshika22/repopilot-check'; export default ()=>({...conference('keyed'),id:'SENTINEL_PRIVATE'});",
);
assert(!cli(['run', 'custom', '--suite', 'trusted suite.mjs'], 0).includes('SENTINEL_PRIVATE'));
assert(!cli(['run', 'custom', '--suite', 'trusted suite.mjs', '--json'], 0).includes('SENTINEL_PRIVATE'));
cli(['run', 'custom', '--suite', 'trusted suite.mjs', '--save', 'private.json'], 2);
console.log(
  'Packed ' +
    packed.files.length +
    ' files. External TypeScript consumer and installed binary passed (run 0/1/1/2, replay 1/2, compare 0/1, trusted suite 0/2, warehouse suite 0/1/2/1).',
);
