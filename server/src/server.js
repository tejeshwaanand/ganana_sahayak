// HTTP API for the React app.
// Model call made here: one embedding per answer typed or uploaded by a user.

import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { CONFIG } from './config.js';
import { embedTexts, stats } from './embed.js';
import { loadIndex, loadThresholds, searchVector, decide, WORKER_CLASSES } from './search.js';

const app = express();
// Lets a separately hosted client call this server from the browser.
// Set CLIENT_ORIGIN to the client's address to restrict it; by default any site may call.
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', process.env.CLIENT_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  return next();
});
app.use(express.json({ limit: '4mb' }));

// classes is optional: one class of worker per answer ('own', 'employee', 'casual' or '').
async function codeAnswers(texts, classes = []) {
  const vectors = await embedTexts(texts);
  const thresholds = loadThresholds();
  return texts.map((text, i) => {
    if (!vectors[i]) return { text, status: 'nomatch', margin: 0, matches: [] };
    const workerClass = WORKER_CLASSES.includes(classes[i]) ? classes[i] : '';
    const matches = searchVector(vectors[i], 3, workerClass, undefined, text);
    return { text, workerClass, ...decide(matches, thresholds), matches };
  });
}

app.get('/api/health', (req, res) => {
  try {
    const idx = loadIndex();
    res.json({
      ok: true,
      model: idx.model,
      mode: CONFIG.mode,
      indexMode: idx.mode,
      builtAt: idx.builtAt,
      entries: idx.entries.length,
      families: Object.keys(idx.families).length,
      thresholds: loadThresholds(),
      modelCalls: stats,
    });
  } catch (err) {
    res.status(503).json({ ok: false, error: err.message });
  }
});

app.post('/api/code', async (req, res) => {
  try {
    const text = String(req.body?.text || '').trim();
    if (!text) return res.status(400).json({ error: 'Type an answer first.' });
    if (text.length > 500) return res.status(400).json({ error: 'Keep the answer under 500 characters.' });
    const [result] = await codeAnswers([text], [String(req.body?.workerClass || '')]);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/bulk', async (req, res) => {
  try {
    const texts = (req.body?.texts || []).map((t) => String(t || '').trim().slice(0, 500));
    if (!texts.length) return res.status(400).json({ error: 'No answers received.' });
    if (texts.length > 500) return res.status(400).json({ error: 'Send at most 500 answers per request.' });
    res.json({ results: await codeAnswers(texts, req.body?.classes || []) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/report', (req, res) => {
  if (!fs.existsSync(CONFIG.reportFile)) return res.status(404).json({ error: 'No evaluation has been run yet.' });
  res.json(JSON.parse(fs.readFileSync(CONFIG.reportFile, 'utf8')));
});

// Serves the built React app when client/dist exists, so one process is enough for a demo.
if (fs.existsSync(CONFIG.clientDist)) {
  app.use(express.static(CONFIG.clientDist));
  app.get('*', (req, res) => res.sendFile(path.join(CONFIG.clientDist, 'index.html')));
}

// On Vercel the app is exported and run as a function; elsewhere it listens on a port.
export default app;

if (!process.env.VERCEL) {
  app.listen(CONFIG.port, () => {
    console.log(`Ganana Sahayak server on http://localhost:${CONFIG.port} (${CONFIG.mode} mode)`);
    try {
      const idx = loadIndex();
      console.log(`Index loaded: ${idx.entries.length} entries across ${Object.keys(idx.families).length} occupation families`);
    } catch (err) {
      console.warn(err.message);
    }
  });
}
