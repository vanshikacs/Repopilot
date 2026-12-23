# Task Manager (RepoPilot demo fixture)

A deliberately tiny task manager used by RepoPilot to demonstrate its
understand → diagnose → patch → verify workflow on real source files.

## Layout

- `src/index.js` – entry point, wires everything together
- `src/taskList.js` – task list state (add / toggle / remove)
- `src/TaskItem.js` – renders a task as HTML
- `src/storage.js` – persistence through a localStorage-like backend
- `src/memoryBackend.js` – in-memory storage backend (works in Node)
- `tests/` – Node test runner tests (`npm test`) 

## Run the tests

```
npm test
```

## Known bug (documented on purpose)

A task marked as completed shows as completed until the page is refreshed;
after a reload it is incomplete again. The regression test
`tests/persistence.test.js` fails until the bug is fixed.
