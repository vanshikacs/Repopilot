import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryBackend } from '../src/memoryBackend.js';
import { createStorage } from '../src/storage.js';
import { createTaskList } from '../src/taskList.js';

test('add creates an incomplete task', () => {
  const list = createTaskList(createStorage(createMemoryBackend()));
  const task = list.add('Write docs');
  assert.equal(task.title, 'Write docs');
  assert.equal(task.completed, false);
});

test('add rejects empty titles', () => {
  const list = createTaskList(createStorage(createMemoryBackend()));
  assert.throws(() => list.add('   '), /required/);
});

test('toggle flips the completed flag in memory', () => {
  const list = createTaskList(createStorage(createMemoryBackend()));
  const { id } = list.add('Ship it');
  assert.equal(list.toggle(id).completed, true);
  assert.equal(list.toggle(id).completed, false);
});

test('remove deletes a task', () => {
  const list = createTaskList(createStorage(createMemoryBackend()));
  const { id } = list.add('Temp');
  list.remove(id);
  assert.equal(list.list().length, 0);
});
