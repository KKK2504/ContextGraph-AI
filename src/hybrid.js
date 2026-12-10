// Domain concepts expand synonyms during retrieval and provide a sparse concept vector.
const vocabulary = {
  inventory: ['reservation', 'expired', 'expiry', 'stock', 'inventory'],
  fulfillment: ['dispatch', 'shipment', 'carrier', 'tracking', 'warehouse'],
  notifications: ['receipt', 'mail', 'email', 'relay', 'notification'],
  retry: ['retry', 'retries', 'retrying', 'backoff', 'reattempt'],
  payment: ['payment', 'payments', 'checkout', 'billing'],
  timeout: ['timeout', 'timeouts', 'timed out', 'deadline exceeded'],
  authentication: ['authentication', 'login', 'signin', 'sign in'],
  configuration: ['configuration', 'setting', 'settings', 'config'],
  regression: ['regression', 'test', 'tests', 'coverage'],
  latency: ['latency', 'slow', 'slowness'],
};
const stop = new Set('a an the in on of at to by as from and or for after before with without this that was were has have had is are one two three bug issue task demo flash sale drill synthetic incident simulated root cause fixed fix'.split(' '));
function tokens(text) {
  return (text.toLowerCase().match(/[a-z][a-z0-9_]+/g) || []).filter(word => !stop.has(word));
}
function concepts(text) {
  const words = ' ' + text.toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
  return Object.entries(vocabulary).filter(([, aliases]) => aliases.some(alias => words.includes(' ' + alias + ' '))).map(([name]) => name);
}
export function searchWords(text) {
  const words = tokens(text);
  return [...new Set([...words.filter(w => w.includes('_')), ...words.slice(0, 10), ...concepts(text).flatMap(c => vocabulary[c].slice(0, 4))])].slice(0, 22);
}
export function rank(query, candidates) {
  const q = [...new Set(tokens(query))];
  const qc = concepts(query);
  const docs = candidates.map(item => {
    const text = item.summary + ' ' + item.excerpt;
    return { item, words: tokens(text), tags: concepts(text) };
  });
  const avg = docs.reduce((n,d) => n + d.words.length, 0) / docs.length || 1;
  const df = new Map(q.map(w => [w, docs.filter(d => d.words.includes(w)).length]));
  const rows = docs.map(({item, words, tags}) => {
    const matched = q.filter(w => words.includes(w));
    const shared = qc.filter(c => tags.includes(c));
    let bm25 = 0;
    for (const word of matched) {
      const tf = words.filter(w => w === word).length;
      const n = df.get(word);
      const idf = Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
      bm25 += idf * tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * words.length / avg));
    }
    const cosine = shared.length / (Math.sqrt(qc.length * tags.length) || 1);
    return {item, matched, shared, bm25, cosine, score: 0};
  }).filter(r => r.matched.some(w => w.includes('_')) || r.matched.length >= 2 || r.shared.length >= 2);
  for (const metric of ['bm25', 'cosine']) {
    const ordered = rows.filter(r => r[metric] > 0).sort((a,b) => b[metric] - a[metric]);
    let position = 1;
    ordered.forEach((row,i) => {
      if (i && row[metric] !== ordered[i-1][metric]) position = i+1;
      row.score += 1 / (60 + position);
    });
  }
  return rows.sort((a,b) => b.score-a.score || b.bm25-a.bm25 || a.item.key.localeCompare(b.item.key));
}
