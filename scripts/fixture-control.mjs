// Exercise only the bundled first-party fixture and a fixed, deliberately incorrect local edit.
import { mkdtempSync, cpSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
const dir = mkdtempSync(join(tmpdir(), 'repopilot-control-'));
cpSync('fixtures/task-manager', dir, { recursive: true });
const storage = join(dir, 'src/storage.js');
const initial = readFileSync(storage, 'utf8');
for (const [value, status] of [
  ['tasks[0].completed', 1],
  ['task.completed', 0],
]) {
  writeFileSync(
    storage,
    initial
      .replace('title: task.title\n', 'title: task.title,\n        completed: ' + value + '\n')
      .replace('title: task.title\r\n', 'title: task.title,\r\n        completed: ' + value + '\r\n'),
  );
  const r = spawnSync(process.execPath, ['--test', 'tests/persistence.test.js'], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.equal(r.status, status);
  if (status) assert.match(r.stdout, /each flag belongs to its own task/);
}
console.log('Mixed persistence control rejected copying the first flag and accepted the per-task fix.');
