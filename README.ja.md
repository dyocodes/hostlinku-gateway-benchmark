# Hostlinku ゲートウェイ ベンチマーク（TTFT / TPS / コスト）

[![CI](https://github.com/dyocodes/hostlinku-gateway-benchmark/actions/workflows/ci.yml/badge.svg)](https://github.com/dyocodes/hostlinku-gateway-benchmark/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[English](README.md) | [Bahasa Indonesia](README.id.md) | **日本語** | [简体中文](README.zh-CN.md)

依存関係ゼロの **Node.js / Python** CLI ベンチマークツールです。**Dedicated** / **Performance** ティアで **TTFT / 出力 TPS / p50・p95 レイテンシ / USD コスト** を測定します（Chat Completions・**Gemini Native `/v1beta`** 対応）。

```bash
# API キー不要の 30 日稼働率・TPS スナップショット
node benchmark.mjs --snapshot-health

# 実測ベンチマーク
export HOSTLINKU_API_KEY=sk-your-api-key
node benchmark.mjs --model deepseek-v4-1-flash --runs 5 --max-tokens 64
python benchmark.py --protocol gemini --model gemini-4-hydrogen --runs 3 --json
```

## ライセンス

[MIT](LICENSE)
