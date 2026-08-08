# Realtime Engine

A small real-time backend built with Node.js and Socket.io. Instead of clients polling an API for updates, they open a connection once and the server pushes data to them as it happens — in this case, a simulated crypto price feed, but the underlying pieces (identity, delivery guarantees, rate limiting) aren't tied to that use case specifically.

This started as a "quick warm-up project" and turned into something a bit more involved once I realized that "real-time" is mostly a UI problem until you actually have to handle reconnections, duplicate messages, and someone spamming your server with events. Those three things ended up being most of the work.

## What it actually does

- Pushes a simulated BTC/USD price tick to subscribed clients roughly once a second
- Authenticates every socket connection with a JWT before accepting it
- Keeps track of which user owns which socket(s), so the same person can have multiple tabs open and still be treated as one identity
- Reconnects gracefully — if your wifi drops for a second, you don't lose your subscriptions
- Guarantees delivery for events that matter (with retries and an exponential backoff) instead of just firing and hoping
- Rate-limits per user with a token bucket, so one noisy client can't flood everyone else
- Ships with a "Chaos Testing Dashboard" — a page built specifically to abuse the server on purpose (spam bursts, simulated packet loss, latency) so you can watch how it behaves under stress instead of just trusting that it will

## Why it's built this way

The tempting version of this project is: spin up Socket.io, `io.emit()` some fake prices, done in an afternoon. That version works fine right up until a client reconnects and you realize their `socket.id` changed, so any state you'd built for them is gone. Or until you send an important event and the client never confirms it, and you have no idea whether it actually got there.

So the "core" folder exists specifically to solve those problems in isolation, before Socket.io even enters the picture:

- **SessionStore** — maps a persistent user ID to a *set* of socket IDs, not just one. Multiple tabs, multiple devices, no problem. When a socket disconnects, it's removed from the set; when the set is empty, the whole entry gets cleaned up so it doesn't sit around in memory forever.
- **AckManager** — handles two related but different things: making sure a critical event actually gets acknowledged (retrying with backoff if it doesn't), and making sure that if a client re-sends something because it never got a confirmation, the server doesn't process it twice. That second part matters more than it sounds — without it, "just retry on failure" quietly turns into "sometimes do the thing twice."
- **RateLimiter** — a basic token bucket, keyed by user ID when authenticated (falls back to IP for anything before the handshake completes). Refills gradually based on elapsed time rather than resetting on a fixed clock tick, which avoids the classic edge case where someone sends a burst right at the boundary of two windows and effectively doubles their limit.

None of these are groundbreaking on their own. The point was mostly to *not* bolt them on as an afterthought, since that's usually where the actual bugs live.

## Project structure

```
realtime-engine/
├── package.json
├── .env
├── public/
│   └── index.html          → chaos testing dashboard
└── src/
    ├── server.js            → entry point, wires everything together
    ├── config/
    │   └── index.js         → reads and validates env vars once
    ├── constants/
    │   └── events.js        → event name constants + allowed channel whitelist
    ├── core/
    │   ├── SessionStore.js
    │   ├── AckManager.js
    │   └── RateLimiter.js
    ├── services/
    │   └── priceFeed.service.js
    ├── middlewares/
    │   └── socketAuth.js
    └── handlers/
        ├── connection.js
        └── events.js
```

## Getting started

You'll need Node.js and, well, that's about it — no database for this one, everything lives in memory.

```bash
npm install
```

Create a `.env` file:

```
PORT=3000
JWT_SECRET=replace_this_with_something_long_and_random
CLIENT_URL=http://localhost:3000
CHAOS_ENABLED=true
NODE_ENV=development
RATE_LIMIT_CAPACITY=10
RATE_LIMIT_REFILL_RATE=2
ACK_TIMEOUT_MS=5000
MAX_ACK_RETRIES=3
```

`JWT_SECRET` isn't optional — the server refuses to start without it rather than quietly falling back to some default value baked into the code. That's a change from an earlier version of this project where I did exactly that and only caught it during a security pass.

Then:

```bash
node src/server.js
```

Open `http://localhost:3000` and you should land on the dashboard.

### About that dev token thing

There's a `/dev/token` route that hands out a valid JWT for a made-up guest user, purely so the dashboard has something to authenticate with without needing a separate login flow. It only exists when `NODE_ENV` isn't `production` — the route isn't even registered otherwise. If this were talking to a real auth service, you'd log in there and pass the real token instead.

## Using the dashboard

The dashboard has three panels:

1. **Multi-tab / network panel** — open it in two tabs and they'll detect each other through the actual server (not `BroadcastChannel` or anything tab-local), so you can see cross-connection messaging working for real.
2. **Spam generator** — fires bursts of events at a configurable rate. Good for watching the rate limiter kick in; past the token bucket's capacity, the server starts rejecting instead of just falling over.
3. **ACK / loss simulator** — sends a "packet," simulates it being randomly dropped at a rate you set, and shows you whether it timed out or got acknowledged. This is testing the client-side simulation, not `AckManager` directly, though the same idea applies server-side for the `engine:ready` event on connect.

## A few things worth knowing before you rely on this

- Everything is in-memory. Restart the server and every session, rate limit bucket, and pending ACK is gone. Fine for a single instance; would need Redis or similar the moment you run more than one.
- The channel whitelist is intentionally small (`market` is the only one right now). Anything not on that list gets rejected, including anything trying to join another user's private room — that specific case used to be a real hole in an earlier version.
- The chaos events bypass the rate limiter on purpose, since the whole point is being able to hammer the server to see what happens. They're gated behind `CHAOS_ENABLED` so that's not something you'd want exposed outside of development.

## Stack

Node.js, Express, Socket.io, jsonwebtoken. No database, no external services — the price feed is simulated with a basic random walk, not pulled from a real exchange.

## Possible next steps

- Swap the in-memory stores for Redis so this could run behind a load balancer
- Replace the simulated feed with a real price source (CoinGecko, same as the REST version of this project)
- Add a small test suite instead of manually poking things through the dashboard console, which is how most of the bugs so far have actually been found
