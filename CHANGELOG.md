# Changelog

## 0.2.0 - 2026-12-25

- Added `--snapshot-health` (free, no API key) to inspect live 30-day observed uptime and output TPS from `GET /api/public/models/health`.
- Added `--protocol gemini` to benchmark **Google Gemini Native** (`/v1beta/models/{model}:streamGenerateContent?alt=sse` and `:generateContent`) alongside Chat Completions.
- Added decode output **TPS** (`decodeTps` / `tpsP50`), `serviceMode`, `avgCostUsd`, and `x-request-id` reporting to both `benchmark.mjs` and `benchmark.py`.
- Removed retired Economy mode references and updated default slugs (`deepseek-v4-1-flash` Dedicated, `gemini-4-hydrogen` Gemini) and `console.hostlinku.cloud` links.

## 0.1.0 - 2026-11-18

- Initial release.
- Dependency-free Node.js (`benchmark.mjs`) and standard-library Python (`benchmark.py`) CLI tools measuring SSE streaming Time-To-First-Token (`TTFT`), end-to-end latency (`p50`/`p95`), token counts, and `hostlinku.cost` USD usage.
- Supports JSON (`--json`) and human-readable table output across custom `--model`, `--runs`, `--max-tokens`, and `--mode` (`stream` | `chat`).
- Multilingual README (`en`, `id`, `ja`, `zh-CN`) with date-stamped reference run results from 2026-11-18 and CI syntax workflow.
