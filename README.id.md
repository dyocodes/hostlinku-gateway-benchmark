# Benchmark Gateway Hostlinku (TTFT, TPS & Biaya)

[![CI](https://github.com/dyocodes/hostlinku-gateway-benchmark/actions/workflows/ci.yml/badge.svg)](https://github.com/dyocodes/hostlinku-gateway-benchmark/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[English](README.md) | **Bahasa Indonesia** | [日本語](README.ja.md) | [简体中文](README.zh-CN.md)

CLI benchmark tanpa dependensi (**Node.js ≥ 18** & **Python ≥ 3.10 stdlib**) untuk mengukur **TTFT**, **TPS output**, **latensi p50/p95**, dan **biaya USD per request** pada lane **Dedicated** dan **Performance** Hostlinku (Chat Completions & **Gemini Native `/v1beta`**).

```bash
# Snapshot telemetri 30 hari gratis (tanpa API key)
node benchmark.mjs --snapshot-health

# Benchmark aktif (memotong saldo sesuai token)
export HOSTLINKU_API_KEY=sk-your-api-key
node benchmark.mjs --model deepseek-v4-1-flash --runs 5 --max-tokens 64
python benchmark.py --protocol gemini --model gemini-4-hydrogen --runs 3 --json
```

## Lisensi

[MIT](LICENSE)
