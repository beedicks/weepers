// ==========================================================================
// WEEPERS™ VERCEL SERVERLESS EDGE BROADCAST ENGINE (/api/items)
// Copyright © 2026 Weepers LLC. All Rights Reserved.
// ==========================================================================

let memoryItems = [];

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'GET') {
    return res.status(200).json(memoryItems);
  }

  if (req.method === 'POST') {
    try {
      const item = req.body;
      if (!item || !item.id) {
        return res.status(400).json({ error: 'Invalid item payload' });
      }

      const existingIdx = memoryItems.findIndex(i => i.id === item.id);
      if (existingIdx >= 0) {
        memoryItems[existingIdx] = { ...memoryItems[existingIdx], ...item };
      } else {
        memoryItems.unshift(item);
      }

      memoryItems = memoryItems.slice(0, 100);

      return res.status(201).json({ success: true, item });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  if (req.method === 'DELETE') {
    const { id } = req.query;
    if (id) {
      memoryItems = memoryItems.filter(i => i.id !== id);
    }
    return res.status(200).json({ success: true });
  }

  return res.status(405).json({ error: 'Method Not Allowed' });
}
