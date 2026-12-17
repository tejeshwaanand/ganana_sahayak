import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
dotenv.config({ path: path.join(root, '.env') });

export const CONFIG = {
  root,
  dataDir: path.join(root, 'data'),
  storeDir: path.join(root, 'store'),
  indexFile: path.join(root, 'store', 'index.json'),
  cacheFile: path.join(root, 'store', 'cache.json'),
  thresholdFile: path.join(root, 'store', 'thresholds.json'),
  reportFile: path.join(root, 'store', 'evalReport.json'),
  reportText: path.join(root, 'store', 'evalReport.md'),
  clientDist: path.resolve(root, '..', 'client', 'dist'),

  apiUrl: process.env.PARAM_API_URL || 'https://api-3cf4b59f.bharatgen.com/v1/embeddings',
  apiKey: process.env.PARAM_API_KEY || '',
  model: process.env.PARAM_MODEL || 'param2-embedding',
  mode: (process.env.EMBED_MODE || 'api').toLowerCase(),
  port: Number(process.env.PORT || 3001),
  batchSize: 32,

  // Starting values. "npm run evaluate" measures better ones and saves them.
  thresholds: { autoScore: 0.6, autoMargin: 0.04, minScore: 0.3 },
};
