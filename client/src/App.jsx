import React, { useEffect, useMemo, useState } from 'react';
import Papa from 'papaparse';

const EXAMPLES = [
  'ठेला लगाता हूँ',
  'தையல் வேலை',
  'বিড়ি বাঁধি',
  'शेतात मजुरी करते',
  'zomato delivery',
  'రిక్షా నడుపుతాను',
  'ઘરકામ કરું છું',
  'school me bacho ko padhati hu',
];

const WORKER_CLASSES = [
  { value: '', label: 'Class of worker: not recorded' },
  { value: 'own', label: 'Own account or employer (own land, own shop)' },
  { value: 'employee', label: 'Regular employee' },
  { value: 'casual', label: 'Casual or daily wage labour' },
];

const STATUS = {
  auto: { label: 'Auto accept', hint: 'Confident match. No human needed.' },
  review: { label: 'Needs review', hint: 'Close call. A human coder should confirm.' },
  nomatch: { label: 'No match', hint: 'Nothing in the index is close enough.' },
};

// When the client and the server are hosted separately, VITE_API_URL holds the server address.
// Left empty, requests go to the same site, as in local use.
const API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

async function postJson(url, body) {
  const res = await fetch(API + url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json;
}

function Badge({ status }) {
  return <span className={`badge ${status}`}>{STATUS[status]?.label || status}</span>;
}

// Shows what a score is made of: the best single match, the neighbour vote,
// and the class of worker nudge when one was applied. Full width is 1.25.
function ScoreBar({ match }) {
  const best = Math.max(0, match.evidence[0]?.score ?? match.score);
  const base = match.similarity ?? match.score;
  const vote = Math.max(0, base - best);
  const nudge = match.adjustment || 0;
  const pct = (x) => `${Math.max(0, Math.min(100, (x / 1.25) * 100))}%`;
  return (
    <div>
      <div className="bar" title={`Score ${match.score}`}>
        <div className="barFill" style={{ width: pct(best) }} />
        <div className="barVote" style={{ width: pct(vote) }} />
        {nudge > 0 && <div className="barNudge" style={{ width: pct(nudge) }} />}
      </div>
      <div className="barLegend">
        <span><i className="dot dotMatch" />best match {best.toFixed(2)}</span>
        <span><i className="dot dotVote" />neighbour vote +{vote.toFixed(2)}</span>
        {nudge !== 0 && <span><i className="dot dotNudge" />class of worker {nudge > 0 ? '+' : ''}{nudge.toFixed(2)}</span>}
      </div>
    </div>
  );
}

function MatchCard({ match, rank }) {
  return (
    <div className={`match ${rank === 0 ? 'first' : ''}`}>
      <div className="matchHead">
        <span className="code">{match.code}</span>
        <span className="title">{match.title}</span>
        {match.adjustment ? <span className="adjust">{match.adjustment > 0 ? 'raised' : 'lowered'} by class of worker</span> : null}
        <span className="score">{match.score.toFixed(3)}</span>
      </div>
      <ScoreBar match={match} />
      <ul className="evidence">
        {match.evidence.map((ev, i) => (
          <li key={i}>
            <span className="evKind">{ev.kind === 'alias' ? `everyday name (${ev.lang})` : ev.kind === 'title' ? `NCO title ${ev.fullCode || ''}` : 'family title'}</span>
            <span className="evText">{ev.text}</span>
            <span className="evScore">{ev.score.toFixed(3)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SingleTab() {
  const [text, setText] = useState('');
  const [workerClass, setWorkerClass] = useState('');
  const [history, setHistory] = useState([]);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(value, cls = workerClass) {
    const answer = (value ?? text).trim();
    if (!answer) return;
    setBusy(true);
    setError('');
    try {
      const coded = await postJson('/api/code', { text: answer, workerClass: cls });
      setResult(coded);
      setHistory((prev) => [{ text: answer, status: coded.status, code: coded.matches[0]?.code, title: coded.matches[0]?.title }, ...prev.filter((h) => h.text !== answer)].slice(0, 8));
    } catch (err) {
      setError(err.message);
      setResult(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <label className="fieldLabel" htmlFor="answer">What work does the person do? Type the answer exactly as given, in any language.</label>
      <div className="inputRow">
        <input
          id="answer"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && run()}
          placeholder="e.g. खेत में मजदूरी"
          maxLength={500}
          autoFocus
        />
        <button className="primary" onClick={() => run()} disabled={busy || !text.trim()}>
          {busy ? 'Coding…' : 'Find code'}
        </button>
      </div>
      <div className="classRow">
        <select
          value={workerClass}
          onChange={(e) => { setWorkerClass(e.target.value); if (text.trim()) run(text, e.target.value); }}
          aria-label="Class of worker"
        >
          {WORKER_CLASSES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        <span className="muted">Optional. The census records this separately. It settles close calls such as farmer or farm labourer with a simple rule, no model.</span>
      </div>
      <div className="chips">
        {EXAMPLES.map((ex) => (
          <button key={ex} className="chip" onClick={() => { setText(ex); run(ex); }}>{ex}</button>
        ))}
      </div>

      {error && <p className="error">{error}</p>}

      {!result && !busy && (
        <div className="steps">
          <div className="step"><span className="stepNo">1</span><b>Type the answer</b><p>Exactly as the person said it. Hindi, Tamil, Bengali, Hinglish, anything.</p></div>
          <div className="step"><span className="stepNo">2</span><b>Meaning is matched</b><p>Param 2 Embedding compares it with every occupation in NCO 2015.</p></div>
          <div className="step"><span className="stepNo">3</span><b>Get the code</b><p>Top three families, the evidence, and whether a human should check.</p></div>
        </div>
      )}

      {result && (
        <div className="result">
          <div className="resultHead">
            <Badge status={result.status} />
            <span className="muted">{STATUS[result.status]?.hint} Gap to second choice: {result.margin.toFixed(3)}</span>
          </div>
          {result.matches.map((m, i) => <MatchCard key={m.code} match={m} rank={i} />)}
        </div>
      )}

      {history.length > 1 && (
        <div className="history">
          <h2>Coded this session</h2>
          {history.map((h) => (
            <button key={h.text} className="historyRow" onClick={() => { setText(h.text); run(h.text); }}>
              <span className="historyText">{h.text}</span>
              <span className="code">{h.code}</span>
              <span className="historyTitle">{h.title}</span>
              <Badge status={h.status} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function ReviewCard({ row, decision, onPick }) {
  const [manual, setManual] = useState('');
  return (
    <div className={`reviewCard ${decision ? 'decided' : ''}`}>
      <div className="reviewHead">
        <span className="reviewText">{row.text}</span>
        <Badge status={row.status} />
      </div>
      <div className="options">
        {row.matches.map((m, i) => (
          <button
            key={m.code}
            className={`option ${decision?.code === m.code ? 'picked' : ''}`}
            onClick={() => onPick({ code: m.code, title: m.title })}
          >
            <span className="optionKey">{i + 1}</span>
            <span className="code">{m.code}</span>
            <span className="optionTitle">{m.title}</span>
            <span className="score">{m.score.toFixed(2)}</span>
          </button>
        ))}
      </div>
      <div className="manualRow">
        <input
          value={manual}
          onChange={(e) => setManual(e.target.value)}
          placeholder="None of these? Type a code"
          maxLength={9}
          aria-label="Type another code"
        />
        <button disabled={!manual.trim()} onClick={() => { onPick({ code: manual.trim(), title: 'Entered by reviewer' }); setManual(''); }}>Use this code</button>
        {decision && <span className="muted">Chosen: <b>{decision.code}</b> {decision.title} <button className="link" onClick={() => onPick(null)}>undo</button></span>}
      </div>
    </div>
  );
}

function BulkTab({ thresholds }) {
  const [raw, setRaw] = useState('');
  const [codedRows, setRows] = useState([]);
  const [caution, setCaution] = useState(null);
  const [decisions, setDecisions] = useState({});
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const [view, setView] = useState('rows');

  // The caution slider changes the gap an answer needs before it is auto accepted.
  // It starts at the value the evaluation chose and is applied here in the browser,
  // so moving it shows at once how automation trades against human review.
  const defaultGap = thresholds?.autoMargin ?? 0.06;
  const gap = caution ?? defaultGap;
  const minScore = thresholds?.autoScore ?? 0.2;
  const rows = useMemo(() => codedRows.map((r) => {
    if (r.status === 'nomatch' || !r.matches[0]) return r;
    const auto = r.matches[0].score >= minScore && r.margin >= gap;
    return { ...r, status: auto ? 'auto' : 'review' };
  }), [codedRows, gap, minScore]);

  function onFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    Papa.parse(file, {
      skipEmptyLines: true,
      complete: (parsed) => {
        const data = parsed.data;
        if (!data.length) return;
        const header = data[0].map((h) => String(h).toLowerCase().trim());
        let col = header.findIndex((h) => ['text', 'answer', 'occupation', 'response'].includes(h));
        const body = col >= 0 ? data.slice(1) : data;
        if (col < 0) col = 0;
        setRaw(body.map((r) => String(r[col] ?? '').trim()).filter(Boolean).join('\n'));
      },
    });
  }

  async function run() {
    const texts = raw.split('\n').map((t) => t.trim()).filter(Boolean);
    if (!texts.length) return;
    setError('');
    setRows([]);
    setDecisions({});
    const out = [];
    try {
      for (let i = 0; i < texts.length; i += 100) {
        setProgress({ done: i, total: texts.length });
        const { results } = await postJson('/api/bulk', { texts: texts.slice(i, i + 100) });
        out.push(...results);
        setRows([...out]);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setProgress(null);
    }
  }

  function decide(index, choice) {
    setDecisions((prev) => {
      const next = { ...prev };
      if (choice) next[index] = choice;
      else delete next[index];
      return next;
    });
  }

  // The final code of a row: the reviewer's choice if there is one,
  // otherwise the top match when it was auto accepted, otherwise still pending.
  function finalOf(row, index) {
    if (decisions[index]) return { ...decisions[index], by: 'human' };
    if (row.status === 'auto' && row.matches[0]) return { code: row.matches[0].code, title: row.matches[0].title, by: 'auto' };
    return { code: '', title: '', by: 'pending' };
  }

  const queue = useMemo(() => rows.map((row, index) => ({ row, index })).filter((x) => x.row.status !== 'auto'), [rows]);
  const reviewed = queue.filter((x) => decisions[x.index]).length;

  const summary = useMemo(() => {
    const auto = rows.filter((r) => r.status === 'auto').length;
    return { total: rows.length, auto, queue: queue.length, reviewed, pending: queue.length - reviewed };
  }, [rows, queue, reviewed]);

  // Same meaning in different languages lands in one group, so a human confirms the group once.
  const groups = useMemo(() => {
    const map = new Map();
    rows.forEach((row, index) => {
      const top = row.matches[0];
      const key = row.status === 'nomatch' || !top ? 'none' : top.code;
      if (!map.has(key)) map.set(key, { code: key, title: key === 'none' ? 'No match' : top.title, items: [] });
      map.get(key).items.push({ row, index });
    });
    return [...map.values()].sort((a, b) => b.items.length - a.items.length);
  }, [rows]);

  function confirmGroup(group) {
    setDecisions((prev) => {
      const next = { ...prev };
      for (const { row, index } of group.items) {
        if (row.status !== 'auto' && !next[index]) next[index] = { code: group.code, title: group.title };
      }
      return next;
    });
  }

  function download() {
    const csv = Papa.unparse(rows.map((r, i) => {
      const final = finalOf(r, i);
      return {
        answer: r.text,
        finalCode: final.code,
        finalTitle: final.title,
        decidedBy: final.by,
        machineStatus: r.status,
        firstCode: r.matches[0]?.code || '',
        firstTitle: r.matches[0]?.title || '',
        firstScore: r.matches[0]?.score ?? '',
        margin: r.margin,
        secondCode: r.matches[1]?.code || '',
        secondTitle: r.matches[1]?.title || '',
        thirdCode: r.matches[2]?.code || '',
        thirdTitle: r.matches[2]?.title || '',
      };
    }));
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'coded_answers.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const share = (n) => (summary.total ? Math.round((100 * n) / summary.total) : 0);
  const undecided = queue.filter((x) => !decisions[x.index]);

  // Keyboard shortcuts in the review queue: 1, 2 or 3 picks for the first waiting answer.
  useEffect(() => {
    if (view !== 'review') return undefined;
    function onKey(e) {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const n = Number(e.key);
      const first = undecided[0];
      if (!first || ![1, 2, 3].includes(n)) return;
      const m = first.row.matches[n - 1];
      if (m) decide(first.index, { code: m.code, title: m.title });
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const decidedList = queue.filter((x) => decisions[x.index]);

  return (
    <section>
      <label className="fieldLabel" htmlFor="bulk">Paste one answer per line, or upload a CSV. A column named text, answer or occupation is picked up; otherwise the first column is used.</label>
      <textarea id="bulk" rows={7} value={raw} onChange={(e) => setRaw(e.target.value)} placeholder={'खेत में मजदूरी\nதையல் வேலை\nauto chalata hu'} />
      <div className="inputRow">
        <input type="file" accept=".csv,.txt" onChange={onFile} />
        <button className="primary" onClick={run} disabled={!!progress || !raw.trim()}>
          {progress ? `Coding ${progress.done} of ${progress.total}…` : 'Code all answers'}
        </button>
      </div>
      {error && <p className="error">{error}</p>}

      {rows.length > 0 && (
        <>
          <div className="caution">
            <label htmlFor="caution"><b>Caution</b>: auto accept only when the first choice leads by at least <b>{gap.toFixed(2)}</b></label>
            <div className="cautionRow">
              <span className="muted">Bolder</span>
              <input id="caution" type="range" min="0.02" max="0.3" step="0.01" value={gap} onChange={(e) => setCaution(Number(e.target.value))} />
              <span className="muted">More careful</span>
              <button className="link" onClick={() => setCaution(null)}>reset to {defaultGap.toFixed(2)}</button>
            </div>
          </div>
          <div className="stats">
            <div className="stat"><b>{summary.total}</b><span>answers</span></div>
            <div className="stat auto"><b>{share(summary.auto)}%</b><span>auto accepted ({summary.auto})</span></div>
            <div className="stat review"><b>{summary.pending}</b><span>waiting for review</span></div>
            <div className="stat auto"><b>{share(summary.auto + summary.reviewed)}%</b><span>final codes ready ({summary.auto + summary.reviewed})</span></div>
          </div>
          <div className="toolbar">
            <div className="segmented">
              <button className={view === 'rows' ? 'on' : ''} onClick={() => setView('rows')}>Every answer</button>
              <button className={view === 'review' ? 'on' : ''} onClick={() => setView('review')}>Review queue ({summary.pending})</button>
              <button className={view === 'groups' ? 'on' : ''} onClick={() => setView('groups')}>Grouped by code ({groups.length})</button>
            </div>
            <button onClick={download}>Download coded CSV</button>
          </div>

          {view === 'rows' && (
            <div className="tableWrap">
              <table>
                <thead>
                  <tr><th>Answer</th><th>Machine</th><th>Final code</th><th>Occupation family</th><th>Decided by</th><th className="num">Score</th></tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => {
                    const final = finalOf(r, i);
                    return (
                      <tr key={i}>
                        <td>{r.text}</td>
                        <td><Badge status={r.status} /></td>
                        <td className="code">{final.code || '?'}</td>
                        <td>{final.code ? final.title : <span className="muted">suggested: {r.matches[0]?.code} {r.matches[0]?.title}</span>}</td>
                        <td>{final.by}</td>
                        <td className="num">{r.matches[0]?.score.toFixed(3)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {view === 'review' && (
            <div>
              <p className="muted">
                {summary.reviewed} of {summary.queue} reviewed. Pick the right family for each answer, or press 1, 2 or 3 on the keyboard to choose for the first one. Auto accepted answers are not shown here.
              </p>
              {queue.length === 0 && <p>Nothing to review. Every answer was auto accepted.</p>}
              {undecided.slice(0, 40).map(({ row, index }) => (
                <ReviewCard key={index} row={row} decision={null} onPick={(choice) => decide(index, choice)} />
              ))}
              {undecided.length > 40 && <p className="muted">Showing the first 40 of {undecided.length}. More appear as you go.</p>}
              {decidedList.length > 0 && (
                <>
                  <h2>Reviewed ({decidedList.length})</h2>
                  {decidedList.slice(0, 40).map(({ row, index }) => (
                    <ReviewCard key={index} row={row} decision={decisions[index]} onPick={(choice) => decide(index, choice)} />
                  ))}
                </>
              )}
            </div>
          )}

          {view === 'groups' && (
            <div className="groups">
              {groups.map((g) => {
                const open = g.items.filter(({ row, index }) => row.status !== 'auto' && !decisions[index]).length;
                return (
                  <div className="group" key={g.code}>
                    <div className="groupHead">
                      <span className="code">{g.code === 'none' ? '' : g.code}</span>
                      <span className="title">{g.title}</span>
                      <span className="muted">{g.items.length} answers</span>
                      {g.code !== 'none' && open > 0 && (
                        <button onClick={() => confirmGroup(g)}>Confirm {open} waiting as {g.code}</button>
                      )}
                    </div>
                    <div className="groupBody">
                      {g.items.map(({ row, index }) => {
                        const final = finalOf(row, index);
                        const moved = final.by === 'human' && final.code !== g.code;
                        return (
                          <span key={index} className={`pill ${final.by === 'pending' ? row.status : 'auto'} ${moved ? 'moved' : ''}`} title={moved ? `Reviewer chose ${final.code}` : ''}>
                            {row.text}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function AboutTab({ health }) {
  const [report, setReport] = useState(null);
  useEffect(() => {
    fetch(`${API}/api/report`).then((r) => (r.ok ? r.json() : null)).then(setReport).catch(() => {});
  }, []);

  return (
    <section className="about">
      <h2>How it works</h2>
      <p>
        Every answer is turned into a vector by Param 2 Embedding and compared with a saved index of
        occupation titles from the National Classification of Occupations 2015 and everyday names for
        those occupations in Indian languages. The closest occupation family wins. Nothing is generated:
        the app only finds and shows entries from the official list.
      </p>
      <p>
        Param 2 Embedding is the only AI model in this product. It is called once per index entry when the
        index is built, and once per answer typed here.
      </p>

      {health?.ok && (
        <>
          <h2>Index</h2>
          <p>
            {health.entries} entries across {health.families} occupation families, built {new Date(health.builtAt).toLocaleString()} with {health.model}.
            Auto accept needs a score of at least {health.thresholds.autoScore} and a gap of at least {health.thresholds.autoMargin} to the second choice.
          </p>
        </>
      )}

      {report && (
        <>
          <h2>Evaluation</h2>
          {report.mode !== 'api' && <p className="error">This report was produced in {report.mode} mode and does not describe the real model. Run the evaluation again with the API key.</p>}
          <div className="tableWrap">
            <table>
              <thead>
                <tr><th>Language</th><th className="num">Answers</th><th className="num">Top 1 %</th><th className="num">Top 3 %</th></tr>
              </thead>
              <tbody>
                <tr><td><b>All</b></td><td className="num">{report.overall.answers}</td><td className="num">{report.overall.top1}</td><td className="num">{report.overall.top3}</td></tr>
                {Object.entries(report.byLanguage).map(([lang, s]) => (
                  <tr key={lang}><td>{lang}</td><td className="num">{s.answers}</td><td className="num">{s.top1}</td><td className="num">{s.top3}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          {report.autoAccept && (
            <p>{report.autoAccept.share}% of test answers can be coded without a human at {report.autoAccept.precision}% precision.</p>
          )}
        </>
      )}

      <h2>Limits</h2>
      <p>
        Codes are given at the four digit family level. The tool is a helper for coders and enumerators, not a final authority. It codes the occupation question only. Answers such as housewife, student or retired are flagged as not an occupation, with codes starting NW.
      </p>
    </section>
  );
}

export default function App() {
  const [tab, setTab] = useState('single');
  const [health, setHealth] = useState(null);

  useEffect(() => {
    fetch(`${API}/api/health`).then((r) => r.json()).then(setHealth).catch(() => setHealth({ ok: false, error: 'The server is not reachable.' }));
  }, []);

  return (
    <div className="page">
      <div className="hero">
        <div className="glyphs" aria-hidden="true">
          {['अ', 'த', 'ক', 'ક', 'తె', 'ಕ', 'ਪ', 'ଓ', 'മ', 'A', 'म', 'ழ'].map((g, i) => <span key={i} className={`glyph g${i}`}>{g}</span>)}
        </div>
        <header>
          <div>
            <p className="eyebrow">Census 2027 · BharatGen Embeddathon</p>
            <h1>Ganana Sahayak <span className="hindi">गणना सहायक</span></h1>
            <p className="tagline">Type what a person says about their work, in any Indian language. Get the official occupation code.</p>
          </div>
          {health?.ok && health.mode !== 'api' && <span className="badge review">Mock mode: plumbing test only</span>}
        </header>
        <div className="heroStats">
          <div className="heroStat"><b>{health?.ok ? health.families : '443'}</b><span>occupation families</span></div>
          <div className="heroStat"><b>{health?.ok ? health.entries.toLocaleString('en-IN') : '5,499'}</b><span>index entries</span></div>
          <div className="heroStat"><b>22</b><span>Indian languages</span></div>
          <div className="heroStat"><b>1</b><span>AI model: Param 2 Embedding</span></div>
        </div>
      </div>

      {health && !health.ok && <p className="error">{health.error}</p>}

      <nav>
        <button className={tab === 'single' ? 'on' : ''} onClick={() => setTab('single')}>One answer</button>
        <button className={tab === 'bulk' ? 'on' : ''} onClick={() => setTab('bulk')}>Bulk coding</button>
        <button className={tab === 'about' ? 'on' : ''} onClick={() => setTab('about')}>About and accuracy</button>
      </nav>

      <main>
        {tab === 'single' && <SingleTab />}
        {tab === 'bulk' && <BulkTab thresholds={health?.thresholds} />}
        {tab === 'about' && <AboutTab health={health} />}
      </main>

      <footer>Built for the BharatGen Embeddathon 2026. Param 2 Embedding is the only AI model used.</footer>
    </div>
  );
}
