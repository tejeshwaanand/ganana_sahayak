// The single place where the product talks to a model.
// Every vector in this project comes from Param 2 Embedding through embedTexts().
// Vectors are cached on disk, so anything embedded once keeps working after
// the API key expires.

import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { CONFIG } from './config.js';
import { mockEmbed } from './mockEmbed.js';

export const stats = { apiCalls: 0, textsSent: 0, cacheHits: 0 };

let cache = null;
let dirty = false;
let batchSupported = true;

export function clean(text) {
  return String(text ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function toB64(f32) {
  return Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength).toString('base64');
}

export function fromB64(str) {
  const b = Buffer.from(str, 'base64');
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}

export function keyOf(text) {
  return crypto.createHash('sha1').update(`${CONFIG.mode}|${CONFIG.model}|${text}`).digest('hex');
}

function loadCache() {
  if (cache) return cache;
  cache = new Map();
  // demoCache.json is a small saved set of vectors for the example and test answers.
  // It is committed to the repository so a hosted demo keeps working for those
  // answers after the API key has expired. cache.json is the full local cache.
  for (const file of [path.join(CONFIG.storeDir, 'demoCache.json'), CONFIG.cacheFile]) {
    if (!fs.existsSync(file)) continue;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const [k, v] of Object.entries(raw)) cache.set(k, v);
  }
  return cache;
}

export function saveCache() {
  if (!dirty || !cache) return;
  // On hosts with a read only file system (serverless), the cache simply stays in memory.
  try {
    fs.mkdirSync(CONFIG.storeDir, { recursive: true });
    fs.writeFileSync(CONFIG.cacheFile, JSON.stringify(Object.fromEntries(cache)));
  } catch (err) {
    if (!['EROFS', 'EACCES', 'EPERM'].includes(err.code)) throw err;
  }
  dirty = false;
}

function normalize(arr) {
  const out = new Float32Array(arr.length);
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i] * arr[i];
  const norm = Math.sqrt(sum) || 1;
  for (let i = 0; i < arr.length; i++) out[i] = arr[i] / norm;
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function post(input) {
  const res = await fetch(CONFIG.apiUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${CONFIG.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ model: CONFIG.model, input }),
  });
  stats.apiCalls += 1;
  if (!res.ok) {
    const body = await res.text();
    const expired = res.status === 401 || res.status === 403;
    const err = new Error(expired
      ? 'The Param API key is no longer active, so new answers cannot be embedded. The example answers on this page are saved and still work.'
      : `Embedding API answered ${res.status}: ${body.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  const json = await res.json();
  const data = [...json.data].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  return data.map((d) => d.embedding);
}

async function postWithRetry(input) {
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await post(input);
    } catch (err) {
      lastErr = err;
      const retryable = !err.status || err.status === 429 || err.status >= 500;
      if (!retryable) throw err;
      await sleep(800 * 2 ** attempt);
    }
  }
  throw lastErr;
}

async function callModel(batch) {
  if (CONFIG.mode === 'mock') return batch.map(mockEmbed);
  if (!CONFIG.apiKey) {
    throw new Error('No Param API key is set, so new answers cannot be embedded. The example answers on this page are saved and still work.');
  }
  stats.textsSent += batch.length;
  if (batchSupported && batch.length > 1) {
    try {
      const out = await postWithRetry(batch);
      if (out.length === batch.length) return out;
      batchSupported = false;
    } catch (err) {
      if (err.status === 400 || err.status === 422) batchSupported = false;
      else throw err;
    }
  }
  // Fallback for an API that accepts one text per call.
  const out = [];
  for (const text of batch) out.push((await postWithRetry(text))[0]);
  return out;
}

// texts in, unit length Float32Array vectors out (same order).
export async function embedTexts(texts, onProgress) {
  const store = loadCache();
  const cleaned = texts.map(clean);
  const missing = [...new Set(cleaned.filter((t) => t && !store.has(keyOf(t))))];
  stats.cacheHits += cleaned.length - missing.length;

  for (let i = 0; i < missing.length; i += CONFIG.batchSize) {
    const batch = missing.slice(i, i + CONFIG.batchSize);
    const vectors = await callModel(batch);
    batch.forEach((t, j) => store.set(keyOf(t), toB64(normalize(vectors[j]))));
    dirty = true;
    if (onProgress) onProgress(Math.min(i + batch.length, missing.length), missing.length);
    if ((i / CONFIG.batchSize) % 20 === 19) saveCache();
  }
  saveCache();
  return cleaned.map((t) => (t ? fromB64(store.get(keyOf(t))) : null));
}
