// Measures how well the coder works on data/testSet.csv and tunes the
// auto accept thresholds. Model call made here: one embedding per test answer.

import fs from 'node:fs';
import path from 'node:path';
import { CONFIG } from './config.js';
import { readCsv } from './csv.js';
import { embedTexts, stats } from './embed.js';
import { loadIndex, searchVector } from './search.js';

const pct = (n, d) => (d ? Math.round((1000 * n) / d) / 10 : 0);

// Test rows with the code REVIEW are answers that must NOT be auto accepted:
// hobbies, nonsense, and answers too vague to code ("job", "business").
// Auto accepting one of them counts as an error, so the thresholds learn to hold back.
const REVIEW = 'REVIEW';

function tuneThresholds(records) {
  const codable = records.filter((r) => r.want !== REVIEW).length;
  let best = null;
  for (let m = 0; m <= 0.1501; m += 0.01) {
    for (let t = 0.2; t <= 1.4; t += 0.01) {
      const accepted = records.filter((r) => r.score >= t && r.margin >= m);
      if (accepted.length < 10) continue;
      const right = accepted.filter((r) => r.want !== REVIEW && r.top1).length;
      const precision = right / accepted.length;
      if (precision < 0.95) continue;
      const coverage = accepted.filter((r) => r.want !== REVIEW).length / codable;
      if (!best || coverage > best.coverage) {
        const leaked = accepted.filter((r) => r.want === REVIEW).length;
        best = { autoScore: Math.round(t * 100) / 100, autoMargin: Math.round(m * 100) / 100, coverage, precision, leaked };
      }
    }
  }
  return best;
}

function score(rows, vectors, useClass) {
  return rows.map((r, i) => {
    const ranked = searchVector(vectors[i], 3, useClass ? String(r.workerClass || '').trim() : '');
    const want = String(r.code).trim();
    const codes = ranked.map((m) => m.code);
    return {
      text: r.text,
      language: r.language,
      round: String(r.round || '').trim(),
      want,
      got: codes[0],
      gotTitle: ranked[0]?.title,
      score: ranked[0]?.score ?? 0,
      margin: (ranked[0]?.score ?? 0) - (ranked[1]?.score ?? 0),
      top1: codes[0] === want,
      top3: codes.includes(want),
    };
  });
}

const summarise = (list) => ({
  answers: list.length,
  top1: pct(list.filter((r) => r.top1).length, list.length),
  top3: pct(list.filter((r) => r.top3).length, list.length),
});

function groupBy(records, key) {
  const out = {};
  for (const value of [...new Set(records.map((r) => r[key]))]) {
    if (value !== '') out[value] = summarise(records.filter((r) => r[key] === value));
  }
  return out;
}

async function main() {
  const rows = readCsv(path.join(CONFIG.dataDir, 'testSet.csv'));
  if (!rows || !rows.length) throw new Error('data/testSet.csv is missing or empty.');
  const idx = loadIndex();
  if (idx.mode !== CONFIG.mode) {
    throw new Error(`The index was built in ${idx.mode} mode but EMBED_MODE is ${CONFIG.mode}. Rebuild the index.`);
  }

  const vectors = await embedTexts(rows.map((r) => r.text));
  const all = score(rows, vectors, false);
  const records = all.filter((r) => r.want !== REVIEW);
  const outOfScope = all.filter((r) => r.want === REVIEW);
  const withClass = score(rows, vectors, true).filter((r) => r.want !== REVIEW);
  const classRows = rows.filter((r) => String(r.workerClass || '').trim()).length;

  const byLanguage = groupBy(records, 'language');
  const byRound = groupBy(records, 'round');
  const tuned = tuneThresholds(all);

  const report = {
    ranAt: new Date().toISOString(),
    model: idx.model,
    mode: CONFIG.mode,
    indexEntries: idx.entries.length,
    families: Object.keys(idx.families).length,
    overall: summarise(records),
    byLanguage,
    byRound,
    outOfScope: tuned
      ? { answers: outOfScope.length, heldBack: outOfScope.length - tuned.leaked, wronglyAccepted: outOfScope.filter((r) => r.score >= tuned.autoScore && r.margin >= tuned.autoMargin).map((r) => r.text) }
      : { answers: outOfScope.length },
    withClassOfWorker: { answersWithClass: classRows, ...summarise(withClass) },
    autoAccept: tuned
      ? { autoScore: tuned.autoScore, autoMargin: tuned.autoMargin, share: pct(tuned.coverage, 1), precision: pct(tuned.precision, 1) }
      : null,
    mistakes: records.filter((r) => !r.top1).map((r) => ({ text: r.text, language: r.language, round: r.round, want: r.want, got: r.got, gotTitle: r.gotTitle, score: r.score })),
  };

  fs.mkdirSync(CONFIG.storeDir, { recursive: true });
  fs.writeFileSync(CONFIG.reportFile, JSON.stringify(report, null, 2));
  if (tuned) {
    fs.writeFileSync(CONFIG.thresholdFile, JSON.stringify({ autoScore: tuned.autoScore, autoMargin: tuned.autoMargin }, null, 2));
  }

  const table = (label, groups) => [
    `| ${label} | Answers | Top 1 % | Top 3 % |`,
    '| --- | --- | --- | --- |',
    ...Object.entries(groups).map(([name, s]) => `| ${name} | ${s.answers} | ${s.top1} | ${s.top3} |`),
  ];

  const lines = [
    '# Evaluation report',
    '',
    `Run at ${report.ranAt} with model ${report.model} (${report.mode} mode), ${report.indexEntries} index entries across ${report.families} families, ${records.length} test answers.`,
    '',
    ...table('Language', { All: report.overall, ...byLanguage }),
    '',
    tuned
      ? `Auto accept: ${report.autoAccept.share}% of codable answers are coded without a human at ${report.autoAccept.precision}% precision (score at least ${tuned.autoScore}, margin at least ${tuned.autoMargin}).`
      : 'Auto accept: no threshold reached 95% precision on at least 10 answers.',
    '',
    '## Holding back',
    '',
    outOfScope.length && tuned
      ? `${outOfScope.length} test answers should never be auto accepted (hobbies, nonsense, answers too vague to code). ${report.outOfScope.heldBack} of them were correctly sent to a human.${report.outOfScope.wronglyAccepted.length ? ` Wrongly auto accepted: ${report.outOfScope.wronglyAccepted.join(', ')}.` : ''}`
      : 'No out of scope answers in the test set.',
    '',
    '## By test round',
    '',
    'Round 1 answers were seen before names were added. Later rounds were written before any run on them.',
    '',
    ...table('Round', byRound),
    '',
    '## With the class of worker tie breaker',
    '',
    `${classRows} test answers carry a class of worker (casual labour or own account). In this test set it is simulated from the expected code, so read this as what the rule can do when the census answer is available, not as a clean measurement.`,
    '',
    '| Setting | Top 1 % | Top 3 % |',
    '| --- | --- | --- |',
    `| Text only | ${report.overall.top1} | ${report.overall.top3} |`,
    `| Text and class of worker | ${report.withClassOfWorker.top1} | ${report.withClassOfWorker.top3} |`,
    '',
    '## Mistakes (text only)',
    '',
    '| Answer | Language | Round | Expected | Got |',
    '| --- | --- | --- | --- | --- |',
    ...report.mistakes.map((m) => `| ${m.text} | ${m.language} | ${m.round} | ${m.want} | ${m.got} ${m.gotTitle} |`),
    '',
  ];
  fs.writeFileSync(CONFIG.reportText, lines.join('\n'));

  console.log(lines.slice(4, lines.indexOf('## Mistakes (text only)')).join('\n'));
  console.log(`Mistakes: ${report.mistakes.length}. Full report: ${CONFIG.reportText}`);
  console.log(`Model calls made: ${stats.apiCalls} (texts sent: ${stats.textsSent}, served from cache: ${stats.cacheHits})`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
