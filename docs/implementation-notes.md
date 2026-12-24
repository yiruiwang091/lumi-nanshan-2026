# Implementation and verification

## Implemented

- One React/Vite application with landing, session creation, mobile presenter
  remote, projector display, onboarding, personal listener portal and demo overview.
- Independent, temporary, authenticated sessions with private listener results,
  reconnection, deduplicated commands, request cancellation, limited AI concurrency,
  and automatic expiry.
- Original LED, pixel pitch and resolution diagrams with normalized pointer,
  spotlight, selectable metadata-backed regions and keyboard fallback.
- Actual Fun-ASR-Realtime streaming and Qwen concept extraction, personalised
  bilingual explanations, alternative-major comparison and smart questions.
- Recorded audio upload, browser microphone permission flow, clearly labelled
  saved transcript and development fallback.
- Pin/return-to-live, anonymous feedback, Q&A and presenter session controls.

## Verification on 23 December 2026

| Check | Result |
| --- | --- |
| Backend automated tests | 18 passed |
| TypeScript and Vite production build | Passed |
| Chrome Playwright tests | 3 passed |
| Two listeners, pointer, spotlight, cards, comparison, Q&A, feedback, end | Passed in browser development session |
| Invalid codes, presenter authorization, duplicate events, stale AI results, retry | Passed in backend tests |
| Browser reconnect after simulated WebSocket interruption | Passed |
| Browser recorded upload and permission-controlled microphone | Passed using a simulated microphone device and development transcript |
| Actual Qwen concept extraction | Two grounded concepts, Pixel Pitch and Display Resolution |
| Actual Qwen individualized explanations | Two different explanations for Media & Design and Mathematics |
| Actual Qwen alternative-major and smart-question calls | Passed |
| Actual Fun-ASR 40-second timed test | 49 partial events, 8 final events; public documentation sample repeated to 40 seconds |
| Responsive visual inspection | 390×844 presenter, 430×932 listener, 1440×900 landing/demo, 1920×1080 projector |

The live ASR test used publicly available example speech rather than a recorded
LED presentation. The actual laptop microphone, physical phones and physical LED
display were not exercised. The GUI is an MVP for the hardware concept.

Browser screenshots are generated under the ignored `frontend/test-results/`
directory by the Playwright suite.

## Source changes

New:

- `backend/app/sessions.py`, `backend/app/session_ai.py`, `backend/app/streaming.py`
- `frontend/index.html`, `frontend/package.json`, `frontend/package-lock.json`,
  `frontend/tsconfig.json`, `frontend/vite.config.ts`, `frontend/playwright.config.ts`
- `frontend/src/main.tsx`, `frontend/src/session.ts`, `frontend/src/audio.ts`,
  `frontend/src/visuals.tsx`, `frontend/src/styles.css`
- `frontend/tests/product.spec.ts`, `tests/test_sessions.py`
- `shared/slides.json`, `scripts/start.py`
- `demo/led_talk_40s.md`, `docs/product-demo.md`, `docs/implementation-notes.md`

Changed:

- `backend/app/main.py`, `backend/app/config.py`, `pyproject.toml`
- `README.md`, `.env.example`, `.gitignore`

The existing batch ASR and card API, provider implementations and original
automated tests have been preserved. API credentials remain local in ignored
`.env`.

## Remaining risks

See [the demo runbook](product-demo.md) for device/network checks, microphone
permission, model access, offline backup and production limitations.
