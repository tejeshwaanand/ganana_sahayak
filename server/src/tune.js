// Tries different ways of combining matches into a family score.
// Uses cached vectors only: no model is called here.
// Settings are chosen on round 1 answers (the development set) and then
// checked on later rounds, which were never used for choosing.

import fs from 'node:fs';
import path from 'node:path';
import { CONFIG } from './config.js';
import { readCsv } from './csv.js';
import { embedTexts, stats } from './embed.js';
import { loadIndex, searchVector, DEFAULT_SCORING } from './search.js';

const pct = (n, d) => (d ? Math.round((1000 * n) / d) / 10 : 0);

function measure(rows, vectors, params) {
  let top1 = 0;
  let top3 = 0;
  rows.forEach((r, i) => {
    const codes = searchVector(vectors[i], 3, '', params).map((m) => m.code);
    const want = String(r.code).trim();
    if (codes[0] === want) top1 += 1;
    if (codes.includes(want)) top3 += 1;
  });
  return { top1: pct(top1, rows.length), top3: pct(top3, rows.length) };
}

async function main() {
  // Answers marked REVIEW have no right code, so they take no part in ranking accuracy.
  const rows = readCsv(path.join(CONFIG.dataDir, 'testSet.csv')).filter((r) => String(r.code).trim() !== 'REVIEW');
  loadIndex();
  const vectors = await embedTexts(rows.map((r) => r.text));
  if (stats.apiCalls) console.log(`Note: ${stats.apiCalls} model calls were needed for answers not yet cached.`);

  const pick = (keep) => {
    const idx = rows.map((r, i) => i).filter((i) => keep(String(rows[i].round || '').trim()));
    return { rows: idx.map((i) => rows[i]), vectors: idx.map((i) => vectors[i]) };
  };
  const dev = pick((round) => round === '1');
  const held = pick((round) => round !== '1');

  let best = { params: DEFAULT_SCORING, dev: measure(dev.rows, dev.vectors, DEFAULT_SCORING) };
  const baseline = best;
  for (const titlePenalty of [0, 0.02, 0.05, 0.1]) {
    for (const neighbours of [5, 10, 20]) {
      for (const voteWeight of [0, 0.05, 0.1, 0.2, 0.3, 0.5]) {
        if (voteWeight === 0 && neighbours !== 10) continue;
        const params = { voteWeight, neighbours, titlePenalty };
        const result = measure(dev.rows, dev.vectors, params);
        if (result.top1 > best.dev.top1 || (result.top1 === best.dev.top1 && result.top3 > best.dev.top3)) {
          best = { params, dev: result };
        }
      }
    }
  }

  const heldBefore = measure(held.rows, held.vectors, DEFAULT_SCORING);
  const heldAfter = measure(held.rows, held.vectors, best.params);

  console.log('| Setting | Development top 1 % | Development top 3 % | Held out top 1 % | Held out top 3 % |');
  console.log('| --- | --- | --- | --- | --- |');
  console.log(`| Best single match (default) | ${baseline.dev.top1} | ${baseline.dev.top3} | ${heldBefore.top1} | ${heldBefore.top3} |`);
  console.log(`| Tuned | ${best.dev.top1} | ${best.dev.top3} | ${heldAfter.top1} | ${heldAfter.top3} |`);
  console.log(`\nDevelopment set: ${dev.rows.length} round 1 answers. Held out: ${held.rows.length} answers from later rounds.`);
  console.log(`Tuned settings: ${JSON.stringify(best.params)}`);

  const file = path.join(CONFIG.storeDir, 'scoring.json');
  if (best.params !== DEFAULT_SCORING && heldAfter.top1 >= heldBefore.top1) {
    fs.writeFileSync(file, JSON.stringify(best.params, null, 2));
    console.log(`Saved to ${file}. Run "npm run evaluate" and restart the server to use it.`);
  } else {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    console.log('Not saved: the tuned settings did not help on held out answers, so the default stays.');
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
