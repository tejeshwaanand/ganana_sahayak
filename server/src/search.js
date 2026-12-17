// Nearest neighbour search over the saved index. No model is called here.

import fs from 'node:fs';
import path from 'node:path';
import { CONFIG } from './config.js';
import { fromB64 } from './embed.js';

let index = null;

export function loadIndex() {
  if (index) return index;
  if (!fs.existsSync(CONFIG.indexFile)) {
    throw new Error('Index not found. Run "npm run index" first.');
  }
  const raw = JSON.parse(fs.readFileSync(CONFIG.indexFile, 'utf8'));
  index = { ...raw, matrix: fromB64(raw.vectors) };
  delete index.vectors;
  return index;
}

export function loadThresholds() {
  if (fs.existsSync(CONFIG.thresholdFile)) {
    return { ...CONFIG.thresholds, ...JSON.parse(fs.readFileSync(CONFIG.thresholdFile, 'utf8')) };
  }
  return CONFIG.thresholds;
}

// Scoring settings. Defaults reproduce plain "best single match wins".
// "node src/tune.js" measures better settings and saves them to store/scoring.json.
//   voteWeight   how much the nearest neighbours' agreement adds to a family's score
//   neighbours   how many nearest index entries take part in that vote
//   titlePenalty how much less a formal NCO title counts than an everyday name
export const DEFAULT_SCORING = { voteWeight: 0, neighbours: 10, titlePenalty: 0 };
let scoring = null;

export function loadScoring() {
  if (scoring) return scoring;
  const file = path.join(CONFIG.storeDir, 'scoring.json');
  scoring = fs.existsSync(file)
    ? { ...DEFAULT_SCORING, ...JSON.parse(fs.readFileSync(file, 'utf8')) }
    : DEFAULT_SCORING;
  return scoring;
}

// Class of worker tie breaker. This is a plain rule, not a model.
// The census records class of worker as its own question. The embedding is
// good at the topic of the work (farming, construction) and weaker at the role
// (owner or hired hand), so the recorded class nudges the ranking:
//   NCO division 9 = elementary occupations, mostly hired labour
//   NCO division 6 and family 5221 = own account farmers and shopkeepers
const CLASS_BONUS = 0.05;
const CLASS_RULES = {
  casual: [[/^9/, CLASS_BONUS], [/^(6|1|5221)/, -CLASS_BONUS]],
  own: [[/^9/, -CLASS_BONUS], [/^(6|5221)/, CLASS_BONUS / 2]],
  employee: [[/^(6|5221)/, -CLASS_BONUS]],
};
export const WORKER_CLASSES = Object.keys(CLASS_RULES);

function classAdjust(code, workerClass) {
  for (const [pattern, bonus] of CLASS_RULES[workerClass] || []) {
    if (pattern.test(code)) return bonus;
  }
  return 0;
}

// One query vector in, ranked occupation families out.
export function searchVector(vec, k = 3, workerClass = '', params = loadScoring()) {
  const { entries, matrix, dim, families } = loadIndex();
  const best = new Map();
  const nearest = [];

  for (let i = 0; i < entries.length; i++) {
    let dot = 0;
    const off = i * dim;
    for (let d = 0; d < dim; d++) dot += matrix[off + d] * vec[d];
    const e = entries[i];
    if (e.kind === 'title') dot -= params.titlePenalty;
    if (params.voteWeight > 0 && (nearest.length < params.neighbours || dot > nearest[nearest.length - 1].dot)) {
      let at = nearest.length;
      while (at > 0 && nearest[at - 1].dot < dot) at -= 1;
      nearest.splice(at, 0, { code: e.code, dot });
      if (nearest.length > params.neighbours) nearest.pop();
    }
    let fam = best.get(e.code);
    if (!fam) {
      fam = { code: e.code, score: -1, evidence: [] };
      best.set(e.code, fam);
    }
    if (dot > fam.score) fam.score = dot;
    fam.evidence.push({ text: e.label || e.text, kind: e.kind, lang: e.lang, fullCode: e.fullCode || null, score: dot });
  }

  // Neighbour vote: a family backed by several close entries beats one backed by a single stray match.
  if (nearest.length) {
    const total = nearest.reduce((sum, n) => sum + Math.max(n.dot, 0), 0) || 1;
    for (const n of nearest) best.get(n.code).score += params.voteWeight * (Math.max(n.dot, 0) / total);
  }

  for (const fam of best.values()) {
    fam.similarity = fam.score;
    fam.adjustment = classAdjust(fam.code, workerClass);
    fam.score += fam.adjustment;
  }

  const ranked = [...best.values()].sort((a, b) => b.score - a.score).slice(0, k);
  for (const fam of ranked) {
    fam.title = families[fam.code] || `Family ${fam.code}`;
    fam.evidence = fam.evidence.sort((a, b) => b.score - a.score).slice(0, 3)
      .map((ev) => ({ ...ev, score: round(ev.score) }));
    fam.score = round(fam.score);
    fam.similarity = round(fam.similarity);
  }
  return ranked;
}

export function decide(ranked, thresholds = loadThresholds()) {
  if (!ranked.length) return { status: 'nomatch', margin: 0 };
  const top = ranked[0].score;
  const margin = round(top - (ranked[1]?.score ?? 0));
  if (top < thresholds.minScore) return { status: 'nomatch', margin };
  if (top >= thresholds.autoScore && margin >= thresholds.autoMargin) return { status: 'auto', margin };
  return { status: 'review', margin };
}

function round(x) {
  return Math.round(x * 1000) / 1000;
}
