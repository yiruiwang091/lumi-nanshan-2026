# Lumi / 灵犀

A web app that listens to a live technical talk and explains the hard concepts
in the language of the listener's major, in Chinese and English.

## Folders

| Folder | What goes in it |
| --- | --- |
| `frontend/` | Screens (planned: React, Vite, TypeScript) |
| `backend/` | API, speech recognition and AI cards (planned: Python, FastAPI) |
| `shared/` | The card format and example cards both sides use |
| `demo/` | Demo speech text and sample results |
| `tests/` | Tests |
| `docs/` | Plans and notes |

## Keep out of git

Put API keys in a `.env` file and private audio in a `recordings/` folder.
Git ignores both.

## Backend quick start (Person 1)

Python 3.9 or newer is required.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e '.[dev]'
cp .env.example .env
# Add your own DASHSCOPE_API_KEY to .env; never commit it.
uvicorn backend.app.main:app --reload
```

The API documentation is then available at `http://127.0.0.1:8000/docs`.
For frontend work without an API key, set `LUMI_DEMO_MODE=true` in `.env`.
Demo mode is deterministic and does not send audio or text to Alibaba Cloud.

Backend endpoints:

- `GET /health` — provider readiness without exposing configuration values.
- `POST /api/v1/transcribe` — short audio upload to Qwen ASR.
- `POST /api/v1/analyze` — technical-term extraction and bilingual cards.
- `POST /api/v1/process` — combined audio-to-cards pipeline.

See [`docs/backend.md`](docs/backend.md) for request details and the shared card
contract in [`shared/card.schema.json`](shared/card.schema.json).

Run tests with:

```bash
pytest
```
