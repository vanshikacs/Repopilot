import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTaskItem, renderTaskList } from '../src/TaskItem.js';

test('renders a checked box for completed tasks', () => {
  const html = renderTaskItem({ id: 1, title: 'Done', completed: true });
  assert.match(html, /checked/);
  assert.match(html, /class="task done"/);
});

test('escapes task titles', () => {
  const html = renderTaskItem({ id: 2, title: '<script>x</script>', completed: false });
  assert.ok(!html.includes('<script>'));
});

test('shows an empty state', () => {
  assert.match(renderTaskList([]), /No tasks yet/);
});
