/**
 * Express backend with one WW session per user. `npm install express`, then:
 *
 *   SESSION_KEY=$(openssl rand -hex 32) node examples/express-backend.mjs
 *
 * POST /ww/login  { email, password }  signs in once; only the encrypted session is kept
 * GET  /ww/day?date=YYYY-MM-DD         the day of the logged-in user
 *
 * `req.userId` stands for your own authentication; replace it. The browser talks to YOUR backend
 * (same origin), never to WeightWatchers: their API sends no CORS headers.
 */

import express from 'express';
import { WeightWatchers, WWAuthError, WWApiError, today } from 'unofficial-weightwatchers-mcp';
import { createSessionStore } from './session-store.mjs';

const store = createSessionStore(Buffer.from(process.env.SESSION_KEY ?? '', 'hex')); // 32 bytes

const app = express();
app.use(express.json({ limit: '10kb' }));
app.use((req, _res, next) => {
  req.userId = 'user-1'; // replace with your session/auth middleware
  next();
});

const clientFor = (userId) => new WeightWatchers({ region: 'de', storage: store.forUser(userId) });

app.post('/ww/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    await WeightWatchers.login({ email, password, region: 'de', storage: store.forUser(req.userId) });
    res.json({ ok: true }); // the password goes out of scope here
  } catch (err) {
    next(err);
  }
});

app.get('/ww/day', async (req, res, next) => {
  try {
    res.json(await clientFor(req.userId).daySummary(String(req.query.date ?? today())));
  } catch (err) {
    next(err);
  }
});

app.use((err, _req, res, _next) => {
  if (err instanceof WWAuthError) return res.status(401).json({ error: err.code, message: err.message });
  if (err instanceof WWApiError) return res.status(err.status === 404 ? 404 : 502).json({ error: err.code });
  res.status(500).json({ error: 'internal_error' });
});

app.listen(3000, '127.0.0.1', () => console.log('http://127.0.0.1:3000'));
