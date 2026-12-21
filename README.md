# Twiggy Genie

Order food by chatting. Twiggy Genie is a food-ordering commerce API, a remote MCP server that exposes it to any MCP client, and (in progress) a streaming chat agent that orders through those same tools. Safety rules such as allergens, diet, order confirmation and the Rs 2000 re-confirmation live in code, not in prompts.

Built for AccioJob India AI Open, Round 2 (AI Engineer track).

## Feature status

| Area | Status | Notes |
| --- | --- | --- |
| M1 Auth and profile | Done (API) | Email and password sign up and log in, httpOnly session cookie, profile with address, city, diet, allergens, default budget. Web UI pending. |
| M2 Commerce API | Done | Search with filters (cuisine, veg, price, rating, delivery ETA, spice), menus, one-restaurant carts, preview and place, simulated lifecycle, cancel rules, closed restaurants refused. |
| M3 MCP server | Done | `/mcp`, Streamable HTTP, per-user bearer auth, the 8 contract tools with zod input and output schemas. Verified with MCP Inspector CLI and the SDK client. |
| M4 Genie agent | Not started | Planned with the Vercel AI SDK. |
| M5 Guardrails in code | Done in the domain layer | Allergen and diet checks on add, preview and place; confirmation id rule; Rs 2000 re-confirmation; restaurant text returned as flagged untrusted data. |
| M6 Evals | Not started | Will run at least 25 intents from the dataset. |
| G3 Live tracking | Not started | Status is already derived on every read, so SSE is a thin layer on top. |

## Run it locally

Requirements: Node 22+, Docker (for the local Postgres), the contest dataset.

```bash
npm install
cp .env.example .env.local        # placeholders only; edit if your setup differs
npm run db:up                     # Postgres 16 on localhost:5440 via docker compose
npm run db:migrate                # apply SQL migrations from ./drizzle
npm run db:seed                   # load restaurants and dishes from DATASET_DIR
npm run dev                       # http://localhost:3000
```

`DATASET_DIR` defaults to `../dataset/twiggy_genie_v1` (the dataset sits next to the repo, it is not committed). The seed is an upsert, so running it again is safe.

Checks:

```bash
npm test                          # vitest, uses in-process PGlite, no Docker needed
npm run typecheck
npm run lint
npm run mcp:smoke                 # end-to-end MCP flow against a running server
```

## Environment variables

See [.env.example](.env.example). Only placeholder values are committed.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string. |
| `DATASET_DIR` | Folder with `restaurants.json` and `dishes.json` for the seed script. |
| `SIMULATOR_SPEED` | Order simulator speed multiplier (1 is real time). |
| `GROQ_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY` | LLM keys for the Genie agent (later). |

## Get a test token

The evaluation contract endpoint creates a fresh user and returns a bearer token for the MCP server:

```bash
curl -s -X POST http://localhost:3000/api/eval/token \
  -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# {"token":"tg_..."}
```

Diet is one of `veg`, `jain`, `eggetarian`, `nonveg`. Allergens accept the dataset codes (`dairy`, `gluten`, `soy`, `peanut`, `tree_nut`, `egg`, `shellfish`) and common names (`peanuts`, `nuts`, `prawns`, `milk`...). Cities: Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune (with aliases like Bangalore).

A signed-in web user can also create a token with `POST /api/tokens`.

## Connect an MCP client

MCP Inspector (CLI):

```bash
npx @modelcontextprotocol/inspector --cli http://localhost:3000/mcp --transport http \
  --header "Authorization: Bearer $TOKEN" --method tools/list
```

Claude Desktop, Cursor or any client that supports remote Streamable HTTP servers: use the URL `https://<host>/mcp` with the header `Authorization: Bearer <token>`.

Tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

## HTTP API

All routes accept the session cookie or `Authorization: Bearer <api token>`.

| Method and path | What it does |
| --- | --- |
| `POST /api/eval/token` | Contract endpoint: fresh user plus MCP token. |
| `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout` | Web sessions. |
| `GET /api/me` | Current profile. |
| `GET /api/restaurants?query=&cuisine=&max_price=&max_eta_minutes=...` | Search. |
| `GET /api/restaurants/:id/menu` | Menu with per-dish allowed flag. |
| `GET /api/cart`, `POST /api/cart/items` | View and edit the cart. |
| `POST /api/orders/preview` | Get a confirmation id. |
| `POST /api/orders` | Place an order with `confirmation_id`. |
| `GET /api/orders`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel` | Orders. |

## Test logins

To be added with the deployed web app.

## Evals

To be added (M6).

## AI usage log

This project was built with Claude Code as a coding assistant, as the contest rules allow. Farhaan Khan chose the stack, reviews every change before it is committed, and is responsible for all of the code.

| Day | What the AI helped with | How it was verified |
| --- | --- | --- |
| Day 1 | Project scaffold, schema and migration, the domain layer (search, cart, checkout, orders, guardrails), auth, the MCP server and the tests. | 54 vitest tests (guardrails, confirmation id rule, lifecycle, MCP tools, real dataset), MCP Inspector CLI against `/mcp`, the smoke script, and curl checks of the auth routes. |
