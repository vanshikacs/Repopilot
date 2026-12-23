// Task item "component": renders one task as an HTML string.
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

export function renderTaskItem(task) {
  const checked = task.completed ? ' checked' : '';
  const cls = task.completed ? 'task done' : 'task';
  return `<li class="${cls}" data-id="${task.id}"><input type="checkbox"${checked} /> <span>${escapeHtml(task.title)}</span></li>`;
}

export function renderTaskList(tasks) {
  if (tasks.length === 0) return '<p class="empty">No tasks yet.</p>';
  return `<ul>${tasks.map(renderTaskItem).join('')}</ul>`;
}
