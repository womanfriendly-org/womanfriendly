const ORIGIN = 'https://womanfriendly.org';

/** Wraps a function: CORS, POST only, always JSON, never a raw error. */
export function handler(run) {
  return async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', ORIGIN);
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
    try {
      const { status = 200, ...body } = await run(req);
      return res.status(status).json(body);
    } catch (error) {
      // Only our own short messages are logged. Any other message may hold a key or a rating.
      console.error(/^(database|google|gemini) \d+$/.test(error.message) ? error.message : error.name);
      return res.status(500).json({ error: 'server' });
    }
  };
}
