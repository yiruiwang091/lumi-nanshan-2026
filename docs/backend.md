# Lumi backend contract

The backend uses Alibaba Cloud Model Studio. Short audio is sent to
`qwen-audio-3.0-asr-flash` as a Base64 Data URI using the native DashScope audio
API. Technical term extraction and card writing use `qwen3.8-flash` with JSON
Object output through the OpenAI-compatible API. The generated cards are
validated locally before being returned to the frontend. The legacy
`qwen3-asr-flash` model is also supported through the compatible endpoint.

## Configuration

Copy `.env.example` to `.env` and set `DASHSCOPE_API_KEY`. The `.env` file is
ignored by git. The key is read only on the server, excluded from settings
representations, and never included in API responses or upstream error details.

Alibaba Cloud API keys and endpoints are region-specific. Override
`DASHSCOPE_BASE_URL` with the workspace's OpenAI-compatible endpoint when the
model belongs to a Model Studio workspace. The native speech endpoint is
derived from the same domain.

The default source-audio limit is 7,000,000 bytes. Base64 expands input by about
one third, so this remains under Qwen ASR's documented 10 MB encoded limit.
Qwen's synchronous ASR path is intended for recordings no longer than five
minutes. Longer recordings should be chunked by the caller or moved to the
asynchronous file-transcription API in a later milestone.

## Requests

### `POST /api/v1/transcribe`

Send `multipart/form-data`:

- `audio` (required): WAV, MP3, M4A, AAC, FLAC, OGG, or WebM.
- `language` (optional): `auto`, `zh`, `en`, or another supported language code.
- `context` (optional): up to 2,000 characters of talk-specific vocabulary.

The native Qwen-Audio models return the transcript and duration; the optional
`detected_language` and `emotion` response fields may be null.

### `POST /api/v1/analyze`

Send JSON:

```json
{
  "transcript": "A transformer uses self-attention...",
  "listener_major": "architecture",
  "max_terms": 5
}
```

The response contains `terms` and one matching bilingual `card` per term.
`term.id` and `card.term_id` are the stable join key. Card IDs are deterministic
for a canonical term, which lets the UI update instead of duplicating a card.

### `POST /api/v1/process`

Send `multipart/form-data` with the transcription fields plus the required
`listener_major` and optional `max_terms` (1–8). It returns both the
transcription and analysis in one response.

## Frontend integration

The browser should call the backend rather than Alibaba Cloud directly. During
local UI work, `LUMI_DEMO_MODE=true` provides deterministic responses without a
key or network call. The authoritative card shape is
`shared/card.schema.json`; FastAPI also publishes all request and response types
through `/openapi.json`.
