// Persistence module: saves and loads the task list through a localStorage-like backend.
const STORAGE_KEY = 'task-manager:tasks';

export function createStorage(backend) {
  return {
    save(tasks) {
      const serialisable = tasks.map((task) => ({
        id: task.id,
        title: task.title
      }));
      backend.setItem(STORAGE_KEY, JSON.stringify(serialisable));
    },

    load() {
      const raw = backend.getItem(STORAGE_KEY);
      if (!raw) return [];
      try {
        return JSON.parse(raw).map((task) => ({
          id: task.id,
          title: task.title,
          completed: Boolean(task.completed)
        }));
      } catch {
        return [];
      }
    }
  };
}
