import express from 'express';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { WebSocketServer } from 'ws';
import { q, init } from './db.js';
import { nextBall } from './sim.js';
import { bucketOf, points, openCycle, BUCKETS } from './logic.js';
import * as ai from './ai.js';

const SECRET = process.env.JWT_SECRET;
if (!SECRET) throw new Error('JWT_SECRET is required');
const app = express();
app.use(express.json({ limit: '10kb' }), express.static('public'));
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
let last = null;

const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
function broadcast(msg) {
  for (const ws of wss.clients) ws.buffer ? ws.buffer.push(msg) : send(ws, msg);
}
const ballsSince = async seq => (await q('SELECT data FROM balls WHERE seq > $1 ORDER BY seq', [seq])).map(r => r.data);

wss.on('connection', async (ws, req) => {
  const p = new URL(req.url, 'http://x').searchParams;
  if (p.get('matchId') !== 'demo') return ws.close(1008, 'unknown match');
  ws.on('error', console.warn);
  ws.buffer = []; // live messages wait here while history is replayed
  try {
    let sent = 0;
    if (p.has('since')) for (const b of await ballsSince(Number(p.get('since')) || 0)) { send(ws, b); sent = b.seq; }
    for (const m of ws.buffer) if (m.type !== 'ball' || m.seq > sent) send(ws, m);
    ws.buffer = null;
  } catch (e) { console.error(e); ws.close(1011); }
});

let chain = Promise.resolve(), pending = [];
// Serialised so the timer and admin simulate never create the same seq
const bowl = () => (chain = chain.then(async () => {
  const b = nextBall(last);
  await q('INSERT INTO balls(seq, data) VALUES($1, $2)', [b.seq, b]);
  last = b;
  await q('DELETE FROM balls WHERE seq <= $1', [b.seq - 20000]);
  broadcast(b);
  if (b.overEnd || b.inningsEnd) await scoreOver(b);
  if (wss.clients.size) pending.push(b); // commentary is added later, never blocking
}).catch(console.error));

async function addCommentary() {
  const balls = pending.splice(0).slice(-8);
  if (!balls.length) return;
  const lines = await ai.commentary(balls);
  for (const [i, b] of balls.entries()) {
    if (!lines[i]) continue;
    await q(`UPDATE balls SET data = jsonb_set(data, '{commentary}', to_jsonb($2::text)) WHERE seq = $1`, [b.seq, lines[i]]);
    broadcast({ type: 'commentary', seq: b.seq, text: lines[i] });
  }
}
setInterval(() => addCommentary().catch(console.error), 15000);

async function scoreOver({ cycle, innings, over }) {
  const [{ runs }] = await q(`SELECT sum((data->>'runs')::int)::int AS runs FROM balls
    WHERE (data->>'cycle')::int=$1 AND (data->>'innings')::int=$2 AND (data->>'over')::int=$3`, [cycle, innings, over]);
  const actual = bucketOf(runs);
  for (const pick of BUCKETS) await q('UPDATE predictions SET points=$1 WHERE cycle=$2 AND innings=$3 AND over=$4 AND bucket=$5',
    [points(pick, actual), cycle, innings, over, pick]);
  broadcast({ type: 'leaderboard' });
}

const fail = (res, code, error) => res.status(code).json({ error });
function auth(req, res, next) {
  try { req.user = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), SECRET); next(); }
  catch { fail(res, 401, 'Please log in'); }
}
const session = u => {
  const user = { id: u.id, email: u.email, name: u.name, role: u.role };
  return { token: jwt.sign(user, SECRET, { expiresIn: '7d' }), user };
};

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.post('/api/auth/signup', async (req, res) => {
  const { email, password, name } = req.body || {};
  if (![email, password, name].every(v => typeof v === 'string' && v.trim()) || !email.includes('@') || password.length < 6)
    return fail(res, 400, 'Name, valid email and a password of 6+ characters are required');
  const [u] = await q('INSERT INTO users(email,hash,name) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING *',
    [email.toLowerCase(), await bcrypt.hash(password, 10), name.slice(0, 40)]);
  u ? res.status(201).json(session(u)) : fail(res, 409, 'Email already registered');
});
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  const [u] = await q('SELECT * FROM users WHERE email=$1', [String(email).toLowerCase()]);
  u && await bcrypt.compare(String(password), u.hash) ? res.json(session(u)) : fail(res, 401, 'Wrong email or password');
});

app.get('/api/matches', (req, res) => res.json({ matches: [{ id: 'demo', name: 'Chennai Comets vs Mumbai Mariners', status: 'live', state: last }] }));
app.param('id', (req, res, next, id) => id === 'demo' ? next() : fail(res, 404, 'Match not found'));
app.get('/api/matches/:id/balls', async (req, res) => res.json({ balls: await ballsSince(Number(req.query.since) || 0) }));

app.post('/api/matches/:id/predictions', auth, async (req, res) => {
  const { innings, over, bucket } = req.body || {};
  if (![1, 2].includes(innings) || !Number.isInteger(over) || over < 1 || over > 20 || !BUCKETS.includes(bucket))
    return fail(res, 400, 'Send innings, over and bucket (0-5, 6-10 or 11+)');
  const cycle = openCycle(last, innings, over);
  if (!cycle) return fail(res, 409, 'That over is locked or not open yet');
  const rows = await q('INSERT INTO predictions(user_id,cycle,innings,over,bucket) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING *',
    [req.user.id, cycle, innings, over, bucket]);
  rows.length ? res.status(201).json({ prediction: rows[0] }) : fail(res, 409, 'You already predicted this over');
});
app.get('/api/matches/:id/leaderboard', async (req, res) => res.json({ leaderboard: await q(
  `SELECT u.name, coalesce(sum(p.points),0)::int AS points FROM predictions p JOIN users u ON u.id=p.user_id
   GROUP BY u.id ORDER BY points DESC LIMIT 20`) }));

const hits = new Map();
app.get('/api/matches/:id/chat', async (req, res) => res.json({ messages: (await q('SELECT * FROM chat ORDER BY id DESC LIMIT 50')).reverse() }));
app.post('/api/matches/:id/chat', auth, async (req, res) => {
  const text = String(req.body?.text || '').trim();
  if (!text || text.length > 300) return fail(res, 400, 'Message must be 1 to 300 characters');
  const now = Date.now(), recent = (hits.get(req.user.id) || []).filter(t => now - t < 10000);
  if (recent.length >= 5) return fail(res, 429, 'Slow down: 5 messages per 10 seconds');
  hits.set(req.user.id, [...recent, now]);
  if (await ai.isAbusive(text)) return fail(res, 422, 'Message blocked by moderation');
  const [m] = await q('INSERT INTO chat(name,text) VALUES($1,$2) RETURNING *', [req.user.name, text]);
  broadcast({ ...m, type: 'chat' });
  res.status(201).json({ message: m });
});

app.post('/api/matches/:id/ask', auth, async (req, res) => {
  const question = String(req.body?.question || '').slice(0, 300);
  const intent = await ai.intentOf(question);
  const s = last;
  let answer = 'I can only answer about the score, run rate, wickets, target, top scorer and top wicket-taker of this match.';
  if (s && intent === 'score') answer = `${s.team}: ${s.score}/${s.wickets} in ${s.overs} overs.`;
  if (s && intent === 'run_rate') answer = `Run rate is ${s.runRate}.`;
  if (s && intent === 'wickets') answer = `${s.team} have lost ${s.wickets} wickets.`;
  if (s && intent === 'target') answer = s.target ? `The target is ${s.target}.` : 'There is no target in the first innings.';
  if (s && intent.startsWith('top_')) {
    const scorer = intent === 'top_scorer';
    const [top] = await q(`SELECT data->>'${scorer ? 'striker' : 'bowler'}' AS name,
      sum(${scorer ? "(data->>'batRuns')::int" : "((data->>'wicket')::boolean)::int"})::int AS n
      FROM balls WHERE (data->>'cycle')::int=$1 GROUP BY 1 ORDER BY n DESC LIMIT 1`, [s.cycle]);
    answer = top?.n ? `${top.name} leads with ${top.n} ${scorer ? 'runs' : 'wickets'} in this match.` : 'No data for that yet.';
  }
  res.json({ answer });
});

app.post('/api/matches/:id/simulate', auth, async (req, res) => {
  if (req.user.role !== 'admin') return fail(res, 403, 'Admin only');
  await bowl();
  res.json({ ball: last });
});
app.use((err, req, res, next) => { console.error(err); fail(res, err.status || 500, 'Request failed'); });

await init();
const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (ADMIN_EMAIL && ADMIN_PASSWORD) await q(`INSERT INTO users(email,hash,name,role) VALUES($1,$2,'Admin','admin') ON CONFLICT DO NOTHING`,
  [ADMIN_EMAIL.toLowerCase(), await bcrypt.hash(ADMIN_PASSWORD, 10)]);
last = (await q('SELECT data FROM balls ORDER BY seq DESC LIMIT 1'))[0]?.data || null;
server.listen(process.env.PORT || 3000, () => console.log('Krikbuzz Live running'));
setInterval(bowl, 2500);
