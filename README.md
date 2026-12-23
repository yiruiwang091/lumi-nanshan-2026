# LUMI 灵犀

**一场讲解，千人千解。**
One presentation. A personalised explanation for everyone.

Lumi is a real-time AI comprehension companion with three connected interfaces:
a mobile presenter remote, a shared interactive display and private listener portals.
The LED technology illustrations are original demonstrations and do not describe
company-specific hardware or imply a partnership.

## Install (macOS)

Requires Python 3.9+ and Node.js 20+. From the repository root:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -e '.[dev]'
npm --prefix frontend ci
test -f .env || cp .env.example .env
```

## Install (Windows PowerShell)

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -e ".[dev]"
npm --prefix frontend ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

## Configuration and startup

Edit the ignored local `.env` with your own Alibaba Cloud Model Studio API key
and region-specific workspace endpoint. Do not share or commit this file.
The defaults are `qwen3.8-flash` for text, `qwen-audio-3.0-asr-flash` for
the existing short audio endpoint, and `fun-asr-realtime` for streaming.
Enable the required models in Model Studio.

Build and serve the frontend and API together:

```bash
python scripts/start.py
```

Offline development (clearly labelled fixture data):

```bash
python scripts/start.py --demo
```

Open `http://127.0.0.1:8000/` or the one-laptop demo at
`http://127.0.0.1:8000/demo`. To use another port add `--port 8002`.
See [local network and backup instructions](docs/product-demo.md).

## Routes

| Route | Experience |
| --- | --- |
| `/` | Landing |
| `/create` | Create and share a session |
| `/presenter/:sessionId` | Presenter remote (private token required) |
| `/display/:sessionId` | Shared display (public read-only or private control) |
| `/join`, `/join/:sessionId` | Join and choose a major |
| `/listener/:sessionId` | Private listener portal |
| `/demo` | Four live session interfaces on a laptop |
| `/docs` | FastAPI interactive API documentation |
| `/health` | Local health and provider configuration status |

The original `/api/v1/transcribe`, `/api/v1/analyze`, and
`/api/v1/process` remain available. See [backend API contract](docs/backend.md).
The session API provides `POST /api/v1/sessions`, session lookup and listener
join. The roles communicate via `/ws/{sessionId}`.

## Development and tests

```bash
python -m pytest
npm --prefix frontend run build
npm --prefix frontend run test:e2e
```

The browser suite uses installed Google Chrome and runs a development backend on
port 8001. It creates real independent WebSocket connections and captures screenshots.
For iterative frontend work, run the API on port 8000 and
`npm --prefix frontend run dev` in a second terminal; Vite proxies API and WebSocket traffic.

## Demonstration

- [40-second LED demonstration script](demo/led_talk_40s.md)
- [Two phones and laptop, privacy, recording, backup and remaining risks](docs/product-demo.md)

## Repository layout

- `backend/app/` — FastAPI, AI providers, session state and streaming ASR
- `frontend/` — React/TypeScript UI and browser tests
- `shared/` — slide concept metadata and original bilingual card schema
- `demo/` — demonstration scripts
- `tests/` — API, provider and session tests
- `docs/` — integration contracts and demo runbook
