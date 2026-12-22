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
