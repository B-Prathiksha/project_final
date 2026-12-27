# Architecture

Browser (public/index.html) talks to one Node server (REST + WebSocket), which uses Postgres and an LLM API.

- `server.js`: auth, REST API, WebSocket fan-out, ball timer (every 2.5 s).
- `sim.js`: builds each ball from the previous one, so a restart resumes the match.
- `logic.js`: over locking and scoring rules.
- `ai.js`: commentary, moderation, question classification, each with a fallback.
- `db.js`: tables for users, balls, predictions, chat.

## Ball flow
Generate, save with the next `seq`, broadcast, score the over if it ended, then add AI commentary without blocking.

## Reconnect
The client sends its last `seq`. The server holds live messages, replays missed balls, then sends the held ones without duplicates.

## Grounded answers
The LLM only picks a question type. Code queries the data and writes the answer.

## Limits at scale
One instance keeps sockets and rate limits in memory. Next step: several instances with Redis pub/sub, shared rate limits and one elected simulator.
