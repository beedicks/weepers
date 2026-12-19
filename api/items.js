// ==========================================================================
// WEEPERS VERCEL SERVERLESS BROADCAST (/api/items)
// A small in-memory feed used when no database is configured. It only keeps
// public fields, and it doesn't accept deletes (there is no sign-in to prove
// who owns a post). Memory resets whenever the function cold-starts.
// ==========================================================================

const PUBLIC_FIELDS = ['id', 'type', 'title', 'category', 'image', 'lat', 'lng', 'timeAgo',
  'finderName', 'weeperName', 'finderAura', 'description', 'returnMethod', 'verificationQ',
  'stashExpires', 'status'];
const MAX_ITEMS = 100;
const MAX_TEXT = 2000;
const MAX_IMAGE = 60000;

let memoryItems = [];

function clean(body) {
  if (!body || typeof body !== 'object' || typeof body.id !== 'string' || body.id.length > 64) return null;
  const item = {};
  for (const key of PUBLIC_FIELDS) {
    const v = body[key];
    if (v === undefined || v === null) continue;
    if (key === 'lat' || key === 'lng') {
      const n = Number(v);
      if (Number.isFinite(n)) item[key] = n;
    } else if (typeof v === 'string') {
      item[key] = v.slice(0, key === 'image' ? MAX_IMAGE : MAX_TEXT);
    }
  }
  if (item.type !== 'found' && item.type !== 'lost') return null;
  return item;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();

  if (req.method === 'GET') return res.status(200).json(memoryItems);

  if (req.method === 'POST') {
    const item = clean(req.body);
    if (!item) return res.status(400).json({ error: 'Invalid item payload' });
    // New posts only: an existing id can't be overwritten by someone else.
    if (memoryItems.some(i => i.id === item.id)) return res.status(409).json({ error: 'Item already exists' });
    memoryItems = [item, ...memoryItems].slice(0, MAX_ITEMS);
    return res.status(201).json({ success: true });
  }

  return res.status(405).json({ error: 'Method Not Allowed' });
}
