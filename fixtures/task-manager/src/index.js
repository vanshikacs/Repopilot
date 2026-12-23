// Entry point: wires the memory backend, storage, task list and renderer together.
import { createMemoryBackend } from './memoryBackend.js';
import { createStorage } from './storage.js';
import { createTaskList } from './taskList.js';
import { renderTaskList } from './TaskItem.js';

export function createApp(backend = createMemoryBackend()) {
  const storage = createStorage(backend);
  const taskList = createTaskList(storage);
  return { taskList, render: () => renderTaskList(taskList.list()), backend };
}
