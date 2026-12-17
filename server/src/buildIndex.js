// Builds the search index once and saves it to store/index.json.
// Model call made here: one embedding per index entry (sent in batches of 32).

import fs from 'node:fs';
import path from 'node:path';
import { CONFIG } from './config.js';
import { readCsv, detectNcoColumns } from './csv.js';
import { embedTexts, toB64, stats } from './embed.js';

function loadFamilies() {
  const rows = readCsv(path.join(CONFIG.dataDir, 'ncoFamilies.csv')) || [];
  const map = new Map();
  for (const r of rows) map.set(String(r.code).trim(), String(r.title).trim());
  return map;
}

// data/aliases.csv: one row per occupation family, one column per language.
// Any column other than "code" is read as a language, so a new language is just a new column.
function loadAliases() {
  const rows = readCsv(path.join(CONFIG.dataDir, 'aliases.csv')) || [];
  const entries = [];
  for (const r of rows) {
    const code = String(r.code || '').trim();
    if (!code) continue;
    for (const lang of Object.keys(r)) {
      if (lang === 'code') continue;
      for (const alias of String(r[lang] || '').split('|')) {
        const text = alias.trim();
        if (text) entries.push({ code, text, kind: 'alias', lang });
      }
    }
  }
  return entries;
}

// Optional: the full NCO 2015 list (about 3600 titles) saved as data/ncoFull.csv.
function loadFullNco(families) {
  const rows = readCsv(path.join(CONFIG.dataDir, 'ncoFull.csv'));
  if (!rows || !rows.length) return [];
  const cols = detectNcoColumns(rows);
  if (!cols.code || !cols.title) {
    console.warn('ncoFull.csv found, but the code or title column could not be detected. Skipping it.');
    return [];
  }
  console.log(`ncoFull.csv columns: code="${cols.code}" title="${cols.title}" family="${cols.family || 'none'}" description="${cols.description || 'none'}"`);
  const entries = [];
  for (const r of rows) {
    const fullCode = String(r[cols.code] || '').trim();
    const title = String(r[cols.title] || '').trim();
    if (!/^\d{4}/.test(fullCode) || !title) continue;
    const code = fullCode.slice(0, 4);
    if (cols.family && r[cols.family] && !families.has(code)) families.set(code, String(r[cols.family]).trim());
    const desc = cols.description ? String(r[cols.description] || '').trim().slice(0, 300) : '';
    entries.push({ code, fullCode, text: desc ? `${title}. ${desc}` : title, label: title, kind: 'title', lang: 'en' });
  }
  return entries;
}

// Optional: official family names saved as data/ncoFamilyNames.csv
// (any CSV with a column of four digit codes and a column of names).
function loadFamilyNames(families) {
  const rows = readCsv(path.join(CONFIG.dataDir, 'ncoFamilyNames.csv'));
  if (!rows || !rows.length) return 0;
  const headers = Object.keys(rows[0]);
  const sample = rows.slice(0, 200);
  const codeCol = headers.find((h) => sample.filter((r) => /^\d{4}$/.test(String(r[h] ?? '').trim())).length / sample.length > 0.5);
  const nameCol = headers.find((h) => h !== codeCol && /title|name|family|desc/i.test(h)) || headers.find((h) => h !== codeCol);
  if (!codeCol || !nameCol) {
    console.warn('ncoFamilyNames.csv found, but the code or name column could not be detected. Skipping it.');
    return 0;
  }
  let count = 0;
  for (const r of rows) {
    const code = String(r[codeCol] || '').trim();
    const name = String(r[nameCol] || '').trim().replace(/^Title\s+/i, '');
    if (/^\d{4}$/.test(code) && name) { families.set(code, name); count += 1; }
  }
  return count;
}

async function main() {
  const families = loadFamilies();
  const seedCodes = [...families.keys()];
  const aliases = loadAliases();
  const titles = loadFullNco(families);
  const named = loadFamilyNames(families);
  if (named) console.log(`ncoFamilyNames.csv: ${named} official family names loaded`);

  const familyEntries = seedCodes.map((code) => ({ code, text: families.get(code), kind: 'family', lang: 'en' }));
  for (const e of [...aliases, ...titles]) {
    // Without an official family name, say plainly that the label is only an example title.
    if (!families.has(e.code)) families.set(e.code, e.label ? `Family ${e.code} (such as ${e.label})` : `Family ${e.code}`);
  }
  if (titles.length) {
    const present = new Set(titles.map((t) => t.code));
    const absent = seedCodes.filter((c) => /^\d/.test(c) && !present.has(c));
    if (absent.length) console.warn(`Check these starter family codes, no title in ncoFull.csv starts with them: ${absent.join(', ')}`);
    console.log(`Families in index: ${families.size}`);
  }
  const entries = [...familyEntries, ...aliases, ...titles];
  if (!entries.length) throw new Error('No data found in server/data.');

  console.log(`Embedding ${entries.length} entries (${familyEntries.length} family titles, ${aliases.length} everyday names, ${titles.length} full NCO titles) in ${CONFIG.mode} mode`);
  const vectors = await embedTexts(entries.map((e) => e.text), (done, total) => {
    process.stdout.write(`\r  embedded ${done} of ${total}`);
  });
  process.stdout.write('\n');

  const dim = vectors[0].length;
  const flat = new Float32Array(entries.length * dim);
  vectors.forEach((v, i) => flat.set(v, i * dim));

  fs.mkdirSync(CONFIG.storeDir, { recursive: true });
  fs.writeFileSync(CONFIG.indexFile, JSON.stringify({
    model: CONFIG.model,
    mode: CONFIG.mode,
    builtAt: new Date().toISOString(),
    dim,
    families: Object.fromEntries(families),
    entries,
    vectors: toB64(flat),
  }));
  console.log(`Saved ${CONFIG.indexFile}`);
  console.log(`Model calls made: ${stats.apiCalls} (texts sent: ${stats.textsSent}, served from cache: ${stats.cacheHits})`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
