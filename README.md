# Hostlinku Gateway Benchmark (TTFT, TPS & Cost)

[![CI](https://github.com/dyocodes/hostlinku-gateway-benchmark/actions/workflows/ci.yml/badge.svg)](https://github.com/dyocodes/hostlinku-gateway-benchmark/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**English** | [Bahasa Indonesia](README.id.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md)

Reproducible zero-dependency CLI benchmark (**Node.js ≥ 18** and **Python ≥ 3.10 stdlib**) for measuring **TTFT**, **decode output TPS**, **p50/p95 latency**, and **USD request cost** across Hostlinku's **Dedicated** (direct GPU) and **Performance** lanes — supporting both **OpenAI Chat Completions** and **Google Gemini Native (`/v1beta`)**.

## Free 30-day live telemetry snapshot (no API key)

```bash
node benchmark.mjs --snapshot-health
python benchmark.py --snapshot-health --json
```

Reads observed 30-day uptime and output TPS directly from `GET https://api.hostlinku.com/api/public/models/health` with zero token spend.

## Active benchmark runs

Create an API key in the [Hostlinku Console](https://console.hostlinku.cloud/api-keys/) (running live inference incurs normal USD token charges):

```bash
export HOSTLINKU_API_KEY=sk-your-api-key

# Dedicated direct GPU stream benchmark (TTFT + TPS)
node benchmark.mjs --model deepseek-v4-1-flash --runs 5 --max-tokens 64

# Non-streaming latency + USD cost
node benchmark.mjs --model deepseek-v4-1-flash --runs 5 --max-tokens 64 --mode chat

# Google Gemini Native (/v1beta) SSE benchmark (Python stdlib)
python benchmark.py --protocol gemini --model gemini-4-hydrogen --runs 3 --json
```

## Options

| Flag | Default | Description |
|---|---|---|
| `--snapshot-health` | `false` | Free read-only 30d uptime & TPS snapshot (no API key). |
| `--protocol` | `chat` | `chat` (`/v1/chat/completions`) or `gemini` (`/v1beta`). |
| `--model` | `deepseek-v4-1-flash` (`chat`) / `gemini-4-hydrogen` (`gemini`) | Active catalog model slug. |
| `--runs` | `3` | Sequential iterations (`1`–`20`). |
| `--max-tokens` | `64` | Output token cap (`16`–`512`). |
| `--mode` | `stream` | `stream` (TTFT + TPS + total) or `chat` (non-stream cost + total). |
| `--json` | `false` | Emit structured JSON output. |

> Latency and TPS vary by client location, prompt length, model load, and routing tier. Run directly from your deployment region to measure workload-accurate numbers.

## Links

- Live Status: <https://status.hostlinku.com>
- Budget Simulator: <https://github.com/dyocodes/hostlinku-cost-calculator>
- 4-Protocol API Cookbook: <https://github.com/dyocodes/hostlinku-api-examples>
- Docs: <https://docs.hostlinku.com>

## License

[MIT](LICENSE)
