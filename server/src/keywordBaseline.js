// Baseline for comparison: plain keyword search, no model at all.
// Each test answer is matched to index entries by shared words (rare words
// count more), and the family of the best entry wins. This shows what the
// same index achieves without Param 2 Embedding.

import fs from 'node:fs';
import path from 'node:path';
import { CONFIG } from './config.js';
import { readCsv } from './csv.js';
import { clean } from './embed.js';

const pct = (n, d) => (d ? Math.round((1000 * n) / d) / 10 : 0);
const wordsOf = (text) => [...new Set(clean(text).split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w.length > 1))];

const { entries } = JSON.parse(fs.readFileSync(CONFIG.indexFile, 'utf8'));
const entryWords = entries.map((e) => wordsOf(e.label && e.kind === 'title' ? e.label : e.text));
const postings = new Map();
entryWords.forEach((words, id) => words.forEach((w) => {
  if (!postings.has(w)) postings.set(w, []);
  postings.get(w).push(id);
}));
const weight = (w) => (postings.has(w) ? Math.log(1 + entries.length / postings.get(w).length) : Math.log(1 + entries.length));
const entryWeight = entryWords.map((words) => words.reduce((s, w) => s + weight(w), 0));

function keywordSearch(text) {
  const query = wordsOf(text);
  const queryWeight = query.reduce((s, w) => s + weight(w), 0);
  const shared = new Map();
  for (const w of query) for (const id of postings.get(w) || []) shared.set(id, (shared.get(id) || 0) + weight(w));
  const best = new Map();
  for (const [id, s] of shared) {
    const score = (2 * s) / (queryWeight + entryWeight[id]);
    const code = entries[id].code;
    if (score > (best.get(code) || 0)) best.set(code, score);
  }
  return [...best.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([code]) => code);
}

const rows = readCsv(path.join(CONFIG.dataDir, 'testSet.csv')).filter((r) => String(r.code).trim() !== 'REVIEW');
const records = rows.map((r) => {
  const codes = keywordSearch(r.text);
  const want = String(r.code).trim();
  return { language: r.language, top1: codes[0] === want, top3: codes.includes(want), found: codes.length > 0 };
});
const summarise = (list) => `${list.length} | ${pct(list.filter((r) => r.top1).length, list.length)} | ${pct(list.filter((r) => r.top3).length, list.length)} | ${pct(list.filter((r) => !r.found).length, list.length)}`;

const lines = [
  '# Keyword search baseline',
  '',
  'Same index, same test answers, no model: answers are matched to index entries by shared words only.',
  '',
  '| Language | Answers | Top 1 % | Top 3 % | No shared word at all % |',
  '| --- | --- | --- | --- | --- |',
  `| All | ${summarise(records)} |`,
  ...[...new Set(records.map((r) => r.language))].map((lang) => `| ${lang} | ${summarise(records.filter((r) => r.language === lang))} |`),
  '',
];
fs.writeFileSync(path.join(CONFIG.storeDir, 'keywordBaseline.md'), lines.join('\n'));
console.log(lines.join('\n'));