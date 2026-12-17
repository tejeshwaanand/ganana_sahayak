// Copies the vectors of the example and test answers from the full local cache
// into store/demoCache.json, which is small enough to commit.
// No model is called: it only reads vectors that were already cached.

import fs from 'node:fs';
import path from 'node:path';
import { CONFIG } from './config.js';
import { readCsv } from './csv.js';
import { clean, keyOf } from './embed.js';

const EXAMPLES = [
  'ठेला लगाता हूँ', 'தையல் வேலை', 'বিড়ি বাঁধি', 'शेतात मजुरी करते', 'zomato delivery',
  'రిక్షా నడుపుతాను', 'ઘરકામ કરું છું', 'school me bacho ko padhati hu',
  'खेत में मजदूरी', 'auto chalata hu',
  'majdoori', 'student', 'college', 'school', 'skydiving', 'army', 'navy', 'police', 'chor', 'kabadi',
  'nayi', 'scubadiving', 'bussiness women', 'mochi', 'kumhar', 'banya', 'sonar', 'lohar', 'badhai',
  'rajmistry', 'majdoor', 'painter', 'lic agent', 'fauji', 'फौज से रिटायर हूँ',
];

if (!fs.existsSync(CONFIG.cacheFile)) {
  console.error('store/cache.json not found. Run this on the machine where the index was built.');
  process.exit(1);
}
const full = JSON.parse(fs.readFileSync(CONFIG.cacheFile, 'utf8'));
const tests = (readCsv(path.join(CONFIG.dataDir, 'testSet.csv')) || []).map((r) => r.text);
const out = {};
const missing = [];
for (const text of [...new Set([...EXAMPLES, ...tests])]) {
  const key = keyOf(clean(text));
  if (full[key]) out[key] = full[key];
  else missing.push(text);
}
const file = path.join(CONFIG.storeDir, 'demoCache.json');
fs.writeFileSync(file, JSON.stringify(out));
const mb = (fs.statSync(file).size / 1e6).toFixed(1);
console.log(`Saved ${Object.keys(out).length} answers to ${file} (${mb} MB).`);
if (missing.length) {
  console.log(`Not in the cache yet (type each once in the app while the key works, then run this again): ${missing.join(', ')}`);
}
