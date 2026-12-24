import { useEffect, useRef, useState } from 'react';
import { Activity, ArrowRight, Check, GitBranch, Layers, RotateCcw } from 'lucide-react';
import {
  assess,
  byteLimit,
  conference,
  example,
  implementations,
  importReport,
  investigate,
  report,
  encodeReport,
  shuffle,
} from '@vanshika22/repopilot-check';
import type { Case, Implementation, Key, Outcome, Report } from '@vanshika22/repopilot-check';
import './lookup.css';

const names = new Map<Key, string>([
  [101, 'Asha'],
  [102, 'Bilal'],
  [103, 'Chen'],
  [104, 'Dara'],
]);
const format = (o: Outcome, typed = false) =>
  o.kind === 'value'
    ? typed || (typeof o.value === 'object' && o.value !== null)
      ? JSON.stringify(o.value)
      : String(o.value)
    : o.kind === 'error'
      ? 'error ' + o.code
      : 'missing';
const labels = { positional: 'Positional batch', separate: 'Separate reads', keyed: 'Keyed batch' };
type Run = Awaited<ReturnType<typeof investigate>>;
export default function Lookup() {
  const [adapter, setAdapter] = useState<Implementation>('positional');
  const [order, setOrder] = useState('swap'),
    [size, setSize] = useState(2),
    [seed, setSeed] = useState(1);
  const [result, setResult] = useState<{ data: Report; run?: Run; reduced: boolean } | null>(null);
  const [comparison, setComparison] = useState<{ adapter: Implementation; result: Run }[]>([]);
  const [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  const epoch = useRef(0);
  useEffect(
    () => () => {
      epoch.current++;
    },
    [],
  );
  const clear = () => {
    epoch.current++;
    setResult(null);
    setComparison([]);
    setMessage('');
    setBusy(false);
  };
  async function execute(saved?: Case) {
    clear();
    const mine = epoch.current;
    setBusy(true);
    try {
      const suite = conference(adapter),
        input = saved ?? example(suite, size, order === 'ordered');
      if (!saved && order === 'shuffle') input.delivery = shuffle(input.delivery, seed);
      const run = await investigate(suite, input);
      const data = await report(suite, run, seed, 'synthetic');
      if (epoch.current === mine) setResult({ data, run, reduced: !!saved });
    } catch {
      if (epoch.current === mine) setMessage('Execution failed. Reset and try again.');
    } finally {
      if (epoch.current === mine) setBusy(false);
    }
  }
  async function compare() {
    if (!result?.run) return;
    const mine = ++epoch.current,
      input = result.reduced ? result.run.reduced.input : result.run.original.input;
    setBusy(true);
    try {
      const results = await Promise.all(
        implementations.map(async (a) => ({
          adapter: a,
          result: await investigate(conference(a), input, 0),
        })),
      );
      if (mine === epoch.current) setComparison(results);
    } catch {
      if (mine === epoch.current) setMessage('Comparison failed.');
    } finally {
      if (mine === epoch.current) setBusy(false);
    }
  }
  async function load(file?: File) {
    clear();
    if (!file) return;
    const mine = epoch.current;
    try {
      if (file.size > byteLimit) throw Error();
      const data = importReport(await file.text());
      if (epoch.current === mine) setResult({ data, reduced: true });
    } catch {
      if (epoch.current === mine) setMessage('Incompatible observation. Check the format and file size.');
    }
  }
  function download() {
    if (!result) return;
    const url = URL.createObjectURL(new Blob([encodeReport(result.data)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'repopilot-observation.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const obs = result?.run && !result.reduced ? result.run.original : result?.data.trace;
  const input = obs?.input,
    world = obs?.worlds.at(-1),
    before = obs?.worlds[0];
  const evidence = obs && result ? assess(obs.input, obs.worlds, result.data.target) : null;
  const person = (key: Key) =>
    result && !result.run ? JSON.stringify(key) : (names.get(key) ?? String(key));
  const typed = !result?.run;
  const returnedIDs = world?.actual.filter((o) => o.kind === 'value' && o.key !== undefined).length ?? 0;
  const showOutcome = (o: Outcome, key: Key) =>
    format(o, typed) +
    (o.kind === 'value' && o.key !== undefined && o.key !== key
      ? ' (returned key ' + JSON.stringify(o.key) + ')'
      : '');
  const calls = (w: NonNullable<typeof world>) => (w.complete ? '' : 'at least ') + w.reads.length;
  return (
    <div className="lookup">
      <header>
        <a href="/" className="wordmark">
          <Layers />
          RepoPilot
        </a>
        <a
          href={
            import.meta.env.MODE === 'preview'
              ? 'https://github.com/vanshikacs/Repopilot#readme'
              : '/workspace'
          }
        >
          {import.meta.env.MODE === 'preview' ? 'Source and local workspace' : 'Repository explorer'}{' '}
          <ArrowRight size={15} />
        </a>
      </header>
      <main>
        <div className="intro">
          <span className="eyeline">
            <Activity size={16} /> Lookup verification
          </span>
          <h1>
            Change only Bilal’s payment.
            <br />
            Whose result changes?
          </h1>
          <p>Check each registration against an independent expectation, then measure the backend reads.</p>
        </div>
        <section className="experiment">
          <div className="section-title">
            <h2>Conference registration</h2>
            <small>Synthetic fixture</small>
          </div>
          <div className="people">
            {['Asha', 'Bilal'].map((name, i) => (
              <div key={name}>
                <b>{name}</b>
                <span>#{101 + i} · initially pending</span>
              </div>
            ))}
          </div>
          <label>
            Implementation
            <select
              value={adapter}
              onChange={(e) => {
                clear();
                setAdapter(e.target.value as Implementation);
              }}
            >
              {implementations.map((x) => (
                <option key={x} value={x}>
                  {labels[x]}
                </option>
              ))}
            </select>
          </label>
          <div className="actions">
            <button className="primary" disabled={busy} onClick={() => void execute()}>
              Mark Bilal as paid <ArrowRight size={16} />
            </button>
            <button
              onClick={() => {
                clear();
                setAdapter('positional');
                setSize(2);
                setOrder('swap');
                setSeed(1);
              }}
            >
              <RotateCcw size={15} /> Reset
            </button>
          </div>
          <details>
            <summary>Experiment settings</summary>
            <div className="settings">
              <label>
                Row order
                <select
                  value={order}
                  onChange={(e) => {
                    clear();
                    setOrder(e.target.value);
                  }}
                >
                  <option value="swap">First two swapped</option>
                  <option value="ordered">Ordered</option>
                  <option value="shuffle">Seeded shuffle</option>
                </select>
              </label>
              <label>
                Seed
                <input
                  type="number"
                  value={seed}
                  onChange={(e) => {
                    clear();
                    setSeed(Number(e.target.value));
                  }}
                />
              </label>
              <label>
                Registrations
                <select
                  aria-label="Registrations"
                  value={size}
                  onChange={(e) => {
                    clear();
                    setSize(Number(e.target.value));
                  }}
                >
                  <option>2</option>
                  <option>4</option>
                </select>
              </label>
            </div>
          </details>
        </section>
        <section className="experiment" aria-live="polite">
          <div className="section-title">
            <h2>Execution evidence</h2>
            <GitBranch size={18} />
          </div>
          {message && <p role="alert">{message}</p>}
          {busy && <p>Running fresh worlds…</p>}
          {!result || !obs || !input || !world || !before || !evidence ? (
            <p>Run the intervention to compare the original and changed lookup results.</p>
          ) : (
            <>
              <p>
                {result.run ? 'Live bundled execution' : 'Imported observation · view only'} ·{' '}
                {result.data.comparedFrom && <>comparison from {result.data.comparedFrom.adapter} to </>}
                {result.data.identity.adapter} · {result.data.summary}
              </p>
              <div className="measures">
                <div>
                  <small>Behaviour</small>
                  <strong>{evidence.behaviour}</strong>
                </div>
                <div>
                  <small>Backend cost</small>
                  <strong>{evidence.cost}</strong>
                </div>
                <div>
                  <small>Calls / allowance</small>
                  <strong>
                    {calls(world)} / {world.allowance}
                  </strong>
                </div>
              </div>
              <div role="table" aria-label="Per-occurrence results" className="results">
                <div role="row" className="result-line heading">
                  {['Key', 'Expected', 'Observed', 'Change'].map((t) => (
                    <b key={t} role="columnheader">
                      {t}
                    </b>
                  ))}
                </div>
                {input.slots.map((s, i) => {
                  const actual = evidence.actualChanges.includes(s.id),
                    wanted = evidence.expectedChanges.includes(s.id);
                  const mismatch = evidence.mismatches.some(
                    (m) => m.world === obs.worlds.length - 1 && m.id === s.id,
                  );
                  const ambiguous =
                    world.nullPolicy === 'indistinguishable' &&
                    [world.actual[i], world.expected[i]].some(
                      (o) =>
                        o?.kind === 'missing' ||
                        (o?.kind === 'value' && o.value === null && o.key === undefined),
                    );
                  return (
                    <div role="row" className={'result-line ' + (mismatch ? 'mismatch' : '')} key={s.id}>
                      <b role="cell">{person(s.key)}</b>
                      <span role="cell">{showOutcome(world.expected[i]!, s.key)}</span>
                      <span role="cell">{showOutcome(world.actual[i]!, s.key)}</span>
                      <span role="cell">
                        {ambiguous && !mismatch ? (
                          'Uncheckable'
                        ) : !evidence.comparable || !evidence.validIntervention ? (
                          mismatch ? (
                            'Wrong value'
                          ) : (
                            'Observed'
                          )
                        ) : actual && !wanted ? (
                          '↑ Unintended change'
                        ) : wanted && !actual ? (
                          '− Missing change'
                        ) : mismatch ? (
                          '≠ Wrong value'
                        ) : (
                          <>
                            <Check size={13} /> Matches
                          </>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
              <p>
                Requested {input.slots.map((s) => (typed ? JSON.stringify(s.key) : s.key)).join(' → ')}.
                Backend returned{' '}
                {world.reads
                  .map((r) => r.returned.map((k) => (typed ? JSON.stringify(k) : k)).join(' → '))
                  .join(' / ')}
                .
              </p>
              <p>
                Length {world.actual.length}/{world.expected.length}.{' '}
                {returnedIDs ? (
                  <>
                    Matching IDs{' '}
                    {
                      world.actual.filter((o, i) => o.kind === 'value' && o.key === input.slots[i]?.key)
                        .length
                    }
                    /{returnedIDs} observable.
                  </>
                ) : (
                  'Returned IDs unobserved.'
                )}{' '}
                {result.data.origin === 'synthetic' && result.data.identity.suite === 'conference' && (
                  <>
                    Paid registrations {world.actual.filter((o) => format(o) === 'paid').length} observed,{' '}
                    {world.expected.filter((o) => format(o) === 'paid').length} expected.
                  </>
                )}{' '}
                {input.paired ? (
                  <>
                    Backend reads before / after {calls(before)} / {calls(world)}.
                  </>
                ) : (
                  <>Backend reads {calls(world)}.</>
                )}
              </p>
              {obs.worlds.some((w) => w.setupReads) && (
                <p>
                  Backend reads during candidate construction preloaded this window. Cold-cache cost is
                  inconclusive unless the measured window already exceeded its allowance.
                </p>
              )}
              {!evidence.comparable && (
                <p>
                  The observed execution did not establish matching cold-cache windows. Attribution to the
                  changed record is inconclusive.
                </p>
              )}
              {!evidence.validIntervention && (
                <p>The oracle did not change exactly the target occurrences.</p>
              )}
              {evidence.mismatches.length > 0 && (
                <details>
                  <summary>Inspect the mismatched occurrences</summary>
                  {evidence.mismatches.map((m) => {
                    const i = input.slots.findIndex((s) => s.id === m.id);
                    const w = obs.worlds[m.world]!;
                    const delivered = w.reads.length === 1 ? w.reads[0]?.returned[i] : undefined;
                    return (
                      <p key={m.world + '-' + m.id}>
                        World {m.world + 1}, position {i + 1}: requested {person(m.key)}.{' '}
                        {delivered !== undefined && (
                          <>The backend returned {person(delivered)} at this position. </>
                        )}
                        Expected {showOutcome(m.expected, m.key)}, received {showOutcome(m.actual, m.key)}.
                      </p>
                    );
                  })}
                </details>
              )}
              {result.run && (
                <>
                  <p>
                    Witness {result.run.original.input.slots.length} → {result.run.reduced.input.slots.length}{' '}
                    occurrences · {result.run.history.length} deletion attempts · {result.run.stop}.
                  </p>
                  <div className="actions">
                    {result.run.reduced.input.slots.length < result.run.original.input.slots.length && (
                      <button
                        onClick={() => {
                          setComparison([]);
                          setResult({ ...result, reduced: true });
                        }}
                      >
                        Show reduced example
                      </button>
                    )}
                    <button onClick={() => void execute(result.run!.reduced.input)}>Replay witness</button>
                  </div>
                </>
              )}
              {result.run && (
                <div className="actions">
                  <button onClick={download}>Export witness report</button>
                  <button disabled={busy} onClick={() => void compare()}>
                    Compare implementations
                  </button>
                </div>
              )}
            </>
          )}
          {comparison.length > 0 && (
            <div>
              <h3>Live comparison on the displayed inputs</h3>
              {comparison.map((c) => (
                <p key={c.adapter}>
                  <b>{labels[c.adapter]}</b> &middot; behaviour {c.result.original.behaviour} &middot; cost{' '}
                  {c.result.original.cost} &middot; backend calls{' '}
                  {c.result.original.worlds.at(-1)!.reads.length}
                </p>
              ))}
            </div>
          )}
          <label className="import">
            Import local observation
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                void load(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
        </section>
        {import.meta.env.MODE === 'preview' && (
          <footer>
            <a href="/historical-observation.json" download>
              Download the France VAE observation
            </a>
            {' · '}
            <a href="/licenses.txt">Licenses</a>
          </footer>
        )}
      </main>
    </div>
  );
}
