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

async function postJson(url, body) {
  const res = await fetch(url, {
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

function ScoreBar({ score }) {
  const width = Math.max(0, Math.min(100, Math.round(score * 100)));
  return (
    <div className="bar" title={`Similarity ${score}`}>
      <div className="barFill" style={{ width: `${width}%` }} />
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
      <ScoreBar score={match.score} />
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
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(value, cls = workerClass) {
    const answer = (value ?? text).trim();
    if (!answer) return;
    setBusy(true);
    setError('');
    try {
      setResult(await postJson('/api/code', { text: answer, workerClass: cls }));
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

      {result && (
        <div className="result">
          <div className="resultHead">
            <Badge status={result.status} />
            <span className="muted">{STATUS[result.status]?.hint} Gap to second choice: {result.margin.toFixed(3)}</span>
          </div>
          {result.matches.map((m, i) => <MatchCard key={m.code} match={m} rank={i} />)}
        </div>
      )}
    </section>
  );
}

function BulkTab() {
  const [raw, setRaw] = useState('');
  const [rows, setRows] = useState([]);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const [view, setView] = useState('rows');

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

  const summary = useMemo(() => {
    const count = (s) => rows.filter((r) => r.status === s).length;
    return { total: rows.length, auto: count('auto'), review: count('review'), nomatch: count('nomatch') };
  }, [rows]);

  // Same meaning in different languages lands in one group, so a human reviews the group once.
  const groups = useMemo(() => {
    const map = new Map();
    for (const r of rows) {
      const top = r.matches[0];
      const key = r.status === 'nomatch' || !top ? 'none' : top.code;
      if (!map.has(key)) map.set(key, { code: key, title: key === 'none' ? 'No match' : top.title, answers: [] });
      map.get(key).answers.push(r);
    }
    return [...map.values()].sort((a, b) => b.answers.length - a.answers.length);
  }, [rows]);

  function download() {
    const csv = Papa.unparse(rows.map((r) => ({
      answer: r.text,
      status: r.status,
      code: r.matches[0]?.code || '',
      title: r.matches[0]?.title || '',
      score: r.matches[0]?.score ?? '',
      margin: r.margin,
      secondCode: r.matches[1]?.code || '',
      secondTitle: r.matches[1]?.title || '',
      thirdCode: r.matches[2]?.code || '',
      thirdTitle: r.matches[2]?.title || '',
    })));
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'coded_answers.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const share = (n) => (summary.total ? Math.round((100 * n) / summary.total) : 0);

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
          <div className="stats">
            <div className="stat"><b>{summary.total}</b><span>answers</span></div>
            <div className="stat auto"><b>{share(summary.auto)}%</b><span>auto accepted ({summary.auto})</span></div>
            <div className="stat review"><b>{share(summary.review)}%</b><span>need review ({summary.review})</span></div>
            <div className="stat nomatch"><b>{share(summary.nomatch)}%</b><span>no match ({summary.nomatch})</span></div>
          </div>
          <div className="toolbar">
            <div className="segmented">
              <button className={view === 'rows' ? 'on' : ''} onClick={() => setView('rows')}>Every answer</button>
              <button className={view === 'groups' ? 'on' : ''} onClick={() => setView('groups')}>Grouped by code ({groups.length})</button>
            </div>
            <button onClick={download}>Download coded CSV</button>
          </div>

          {view === 'rows' ? (
            <div className="tableWrap">
              <table>
                <thead>
                  <tr><th>Answer</th><th>Status</th><th>Code</th><th>Occupation family</th><th className="num">Score</th></tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i}>
                      <td>{r.text}</td>
                      <td><Badge status={r.status} /></td>
                      <td className="code">{r.matches[0]?.code}</td>
                      <td>{r.matches[0]?.title}</td>
                      <td className="num">{r.matches[0]?.score.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="groups">
              {groups.map((g) => (
                <div className="group" key={g.code}>
                  <div className="groupHead">
                    <span className="code">{g.code === 'none' ? '' : g.code}</span>
                    <span className="title">{g.title}</span>
                    <span className="muted">{g.answers.length} answers</span>
                  </div>
                  <div className="groupBody">
                    {g.answers.map((a, i) => <span key={i} className={`pill ${a.status}`}>{a.text}</span>)}
                  </div>
                </div>
              ))}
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
    fetch('/api/report').then((r) => (r.ok ? r.json() : null)).then(setReport).catch(() => {});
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
    fetch('/api/health').then((r) => r.json()).then(setHealth).catch(() => setHealth({ ok: false, error: 'The server is not reachable.' }));
  }, []);

  return (
    <div className="page">
      <header>
        <div>
          <h1>Ganana Sahayak <span className="hindi">गणना सहायक</span></h1>
          <p className="tagline">Occupation coding for Census 2027, in 22 Indian languages and English</p>
        </div>
        {health?.ok && health.mode !== 'api' && <span className="badge review">Mock mode: plumbing test only</span>}
      </header>

      {health && !health.ok && <p className="error">{health.error}</p>}

      <nav>
        <button className={tab === 'single' ? 'on' : ''} onClick={() => setTab('single')}>One answer</button>
        <button className={tab === 'bulk' ? 'on' : ''} onClick={() => setTab('bulk')}>Bulk coding</button>
        <button className={tab === 'about' ? 'on' : ''} onClick={() => setTab('about')}>About and accuracy</button>
      </nav>

      <main>
        {tab === 'single' && <SingleTab />}
        {tab === 'bulk' && <BulkTab />}
        {tab === 'about' && <AboutTab health={health} />}
      </main>

      <footer>Built for the BharatGen Embeddathon 2026. Param 2 Embedding is the only AI model used.</footer>
    </div>
  );
}
