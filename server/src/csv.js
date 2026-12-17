import fs from 'node:fs';
import Papa from 'papaparse';

export function readCsv(file) {
  if (!fs.existsSync(file)) return null;
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const parsed = Papa.parse(text, { header: true, skipEmptyLines: true });
  return parsed.data;
}

// Finds the useful columns of an NCO file whatever its headers are called.
export function detectNcoColumns(rows) {
  const headers = Object.keys(rows[0] || {});
  const sample = rows.slice(0, 200);
  const share = (h, re) => sample.filter((r) => re.test(String(r[h] ?? '').trim())).length / (sample.length || 1);

  const code = headers.find((h) => share(h, /^\d{4}\.\d{2,4}$/) > 0.5)
    || headers.find((h) => /nco.*2015|code/i.test(h));
  const title = headers.find((h) => h !== code && /title|occupation/i.test(h));
  const family = headers.find((h) => h !== code && /family/i.test(h));
  const description = headers.find((h) => h !== code && /desc/i.test(h));
  return { code, title, family, description };
}
