# @vanshika22/repopilot-check

Check independent keyed reads using a real DataLoader, an injected backend and a separate oracle. One controlled intervention changes a single row. The trace records which caller results changed and how many backend calls each world made.

Install in an ESM project on Node 20.11 or later. The source checkout also supports installing the archive produced by `npm run package:smoke`. The included `example.ts` wraps a stock lookup and uses only public imports.

```sh
npm install @vanshika22/repopilot-check@0.2.0
```

```ts
import { assertChecked, check, conference } from '@vanshika22/repopilot-check';

const result = await check(conference('keyed'), { seed: 42, count: 12 });
assertChecked(result);
```

The CLI works offline after installation:

```sh
npx --offline repopilot-check run positional --large --save witness.json
npx --offline repopilot-check replay positional --input witness.json
npx --offline repopilot-check compare keyed --input witness.json
```

The first two commands return 1 for the reproducible association failure. The comparison returns 0 for the keyed implementation. Invalid input and inconclusive execution return 2. Use `--report observation.json` to write an inert viewer report. A raw custom replay requires `--private`. Explicitly selected local ESM suites execute with your permissions. Consult the repository's docs/LOOKUPS.md for the full contract, limits and integration guide.
