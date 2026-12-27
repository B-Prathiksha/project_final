# Krikbuzz Live
## Run
1. Node 20.6+ and a Postgres database (local, or hosted such as Supabase: use the Session pooler link).
2. `npm install`, copy `.env.example` to `.env`, fill it in.
3. `node --env-file=.env server.js`, open http://localhost:3000. Tests: `npm test`.

## Deploy
Any host that supports WebSockets and a long-running process. Build: `npm install`. Start: `npm start`.
Set the variables from `.env.example`. Run ONE instance. Avoid plans that sleep when idle.

## How it works
- Reconnect: the socket buffers live messages, replays balls after `since`, then flushes the buffer without duplicates.
- Grounding: for Ask the match the LLM only picks a label; code queries the database and writes the answer.
- Commentary: a template goes out with the ball; AI text follows as a separate message. Calls are skipped while one is running or on rate limit.
- Scoring: 10 for the right bucket, 3 for an adjacent one. Overs are numbered from 1.

## Limits
Single instance (rate limits and fan-out are in memory). No Redis, innings summary, push or PWA. Login has no rate limit.
