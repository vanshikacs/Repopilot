import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/index.js';
import { createMemoryBackend } from '../src/memoryBackend.js';

test('completed state survives a reload (regression for persistence bug)', () => {
  const backend = createMemoryBackend();

  const first = createApp(backend);
  const { id } = first.taskList.add('Buy milk');
  first.taskList.toggle(id);
  first.taskList.add('Leave incomplete');
  assert.equal(first.taskList.list()[0].completed, true);

  // Simulate a page refresh: new app instance over the same backend.
  const second = createApp(backend);
  const reloaded = second.taskList.list();
  assert.equal(reloaded.length, 2);
  assert.equal(reloaded[0].completed, true, 'completed flag should persist across reloads');
  assert.equal(reloaded[1].completed, false, 'each flag belongs to its own task');
  assert.match(second.render(), /checked/);
});

test('incomplete tasks stay incomplete after reload', () => {
  const backend = createMemoryBackend();
  const first = createApp(backend);
  first.taskList.add('Walk dog');
  const second = createApp(backend);
  assert.equal(second.taskList.list()[0].completed, false);
});
