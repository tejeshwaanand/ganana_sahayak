// Offline stand in used ONLY to test the plumbing without an API key.
// It is plain character trigram hashing, not an AI model, and it cannot
// match across languages. The product and the evaluation use EMBED_MODE=api.

const DIM = 512;

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mockEmbed(text) {
  const v = new Array(DIM).fill(0);
  const padded = `  ${text}  `;
  for (let i = 0; i < padded.length - 2; i++) {
    const h = hash(padded.slice(i, i + 3));
    v[h % DIM] += (h & 1024) ? 1 : -1;
  }
  return v;
}
