// Task list: in-memory state plus persistence on every change.
export function createTaskList(storage) {
  let tasks = storage.load();
  let nextId = tasks.reduce((max, task) => Math.max(max, task.id), 0) + 1;

  return {
    list() {
      return tasks.map((task) => ({ ...task }));
    },

    add(title) {
      const trimmed = String(title ?? '').trim();
      if (!trimmed) throw new Error('Task title is required');
      const task = { id: nextId++, title: trimmed, completed: false };
      tasks = [...tasks, task];
      storage.save(tasks);
      return { ...task };
    },

    toggle(id) {
      const target = tasks.find((task) => task.id === id);
      if (!target) throw new Error(`Task ${id} not found`);
      tasks = tasks.map((task) => (task.id === id ? { ...task, completed: !task.completed } : task));
      storage.save(tasks);
      return tasks.find((task) => task.id === id);
    },

    remove(id) {
      tasks = tasks.filter((task) => task.id !== id);
      storage.save(tasks);
    }
  };
}
