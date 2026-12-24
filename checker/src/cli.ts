#!/usr/bin/env node
import { readFile, stat, writeFile } from 'node:fs/promises';
import { resolve, extname, isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { conference, example, implementations } from './conference.js';
import type { Implementation } from './conference.js';
import type { Suite } from './model.js';
import { assess } from './model.js';
import { check, shuffle } from './plan.js';
import { ExecutionError, investigate } from './engine.js';
import {
  byteLimit,
  encodeReport,
  parseReplay,
  safeIdentity,
  replay,
  report,
  reproduction,
} from './evidence.js';

async function main() {
  const {
    positionals: [command, adapter, ...extra],
    values: o,
  } = parseArgs({
    allowPositionals: true,
    options: {
      suite: { type: 'string' },
      input: { type: 'string' },
      save: { type: 'string' },
      report: { type: 'string' },
      json: { type: 'boolean' },
      large: { type: 'boolean' },
      ordered: { type: 'boolean' },
      private: { type: 'boolean' },
      seed: { type: 'string' },
      cases: { type: 'string' },
    },
  });
  if (
    extra.length ||
    !['run', 'check', 'replay', 'compare'].includes(command) ||
    ['run', 'check'].includes(command) === Boolean(o.input)
  )
    throw Error('Usage: repopilot-check run|replay|compare ADAPTER [--input FILE]');
  let seed = Number(o.seed ?? 1);
  const count = Number(o.cases ?? 8);
  if (!Number.isSafeInteger(seed) || !Number.isSafeInteger(count) || count < 0 || count > 64)
    throw Error('Invalid generator settings');
  if (
    (command === 'check' && (o.report || o.save || o.large || o.ordered)) ||
    (command !== 'check' && o.cases !== undefined) ||
    (o.input && (o.seed !== undefined || o.large || o.ordered))
  )
    throw Error('Incompatible case settings');
  if (o.input && (await stat(o.input)).size > byteLimit) throw Error('Replay exceeds size limit');
  const saved = o.input ? parseReplay(await readFile(o.input, 'utf8')) : undefined;
  let s: Suite<unknown>;
  if (o.suite) {
    if (!['.mjs', '.js'].includes(extname(o.suite))) throw Error('Expected local ESM suite');
    if (!adapter) throw Error('Select a trusted adapter');
    if (o.save && !o.private) throw Error('Private export requires explicit opt-in');
    const module = await import(pathToFileURL(resolve(o.suite)).href);
    s = await module.default(adapter);
  } else {
    if (!implementations.includes(adapter as Implementation)) throw Error('Unknown bundled adapter');
    s = conference(adapter as Implementation) as Suite<unknown>;
  }
  if (command === 'check') {
    const result = await check(s, { seed, count });
    console.log(
      JSON.stringify({ overall: result.overall, coverage: result.coverage, seed, reasons: result.reasons }),
    );
    return result.overall === 'pass' ? 0 : result.overall === 'fail' ? 1 : 2;
  }

  const run = await (async () => {
    if (!saved) {
      const input = example(s, o.large ? 4 : 2, o.ordered || !s.unordered || s.rows.length < 2);
      if (o.seed !== undefined && s.unordered) input.delivery = shuffle(input.delivery, seed);
      return investigate(s, input);
    }
    seed = saved.seed;
    return replay(s, saved, command === 'compare');
  })().catch(async (error: unknown) => {
    if (error instanceof ExecutionError && error.witness && o.save) {
      await writeFile(
        o.save,
        JSON.stringify(
          {
            format: 'repopilot.replay/1',
            identity: error.witness.identity,
            input: error.witness.input,
            seed,
          },
          null,
          2,
        ),
      );
    }
    if (error instanceof ExecutionError && error.confirmed && o.report)
      console.error('Incomplete execution: a full observation file is unavailable.');
    throw error;
  });
  const obs = await report(
    s,
    run,
    seed,
    o.suite ? (o.private ? 'private-projection' : 'pseudonymous') : 'synthetic',
  );
  if (command === 'compare' && saved)
    obs.comparedFrom = obs.origin === 'pseudonymous' ? await safeIdentity(saved.identity) : saved.identity;
  if (o.report) await writeFile(o.report, encodeReport(obs));
  if (o.save)
    await writeFile(o.save, JSON.stringify(await reproduction(s, run.reduced.input, seed), null, 2));
  if (o.json) console.log(encodeReport(obs));
  else {
    const w = run.reduced.worlds.at(-1)!;
    console.log(
      command + ' ' + run.overall + ' | behaviour ' + run.reduced.behaviour + ' | cost ' + run.reduced.cost,
    );
    console.log(
      'Seed ' +
        seed +
        ' | witness ' +
        run.original.input.slots.length +
        ' -> ' +
        run.reduced.input.slots.length +
        ' | calls ' +
        (w.complete ? '' : 'at least ') +
        w.reads.length +
        '/' +
        w.allowance,
    );
    if (run.reduced.worlds.some((w) => w.setupReads))
      console.log('Candidate setup used backend reads outside the cold window.');
    if (obs.comparedFrom)
      console.log(
        'Compared ' +
          obs.comparedFrom.adapter +
          '@' +
          obs.comparedFrom.revision +
          ' with ' +
          obs.identity.adapter +
          '@' +
          obs.identity.revision,
      );
    for (const mismatch of assess(obs.trace.input, obs.trace.worlds, obs.target).mismatches) {
      console.log(
        'World ' +
          (mismatch.world + 1) +
          ' slot ' +
          mismatch.id +
          ' expected ' +
          JSON.stringify(mismatch.expected) +
          ' observed ' +
          JSON.stringify(mismatch.actual),
      );
    }
    const relativeArgument = (value: string) =>
      !isAbsolute(value) && /^[a-zA-Z0-9_ .\/\\-]+$/.test(value) && !value.startsWith('-');
    if (
      o.save &&
      relativeArgument(o.save) &&
      relativeArgument(adapter) &&
      (!o.suite || relativeArgument(o.suite))
    ) {
      console.log(
        'repopilot-check replay ' +
          JSON.stringify(adapter) +
          (o.suite ? ' --suite ' + JSON.stringify(o.suite) : '') +
          ' --input ' +
          JSON.stringify(o.save),
      );
    }
  }
  return run.overall === 'pass' ? 0 : run.overall === 'fail' ? 1 : 2;
}
try {
  process.exitCode = await main();
} catch (e) {
  const reason =
    e instanceof Error &&
    /^Incompatible (suite|version|adapter|revision|fixture|contract|replay format|replay identity|replay input|replay seed|case settings)$/.test(
      e.message,
    )
      ? e.message
      : 'Invalid input, incompatible suite, or execution failed';
  if (e instanceof ExecutionError && e.confirmed) {
    console.log(JSON.stringify({ stage: e.stage, overall: 'fail', ...e.confirmed }));
    process.exitCode = 1;
  } else {
    console.error(reason);
    process.exitCode = 2;
  }
}
