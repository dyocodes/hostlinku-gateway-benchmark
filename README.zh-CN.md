# Hostlinku 网关基准测试（TTFT、TPS 与成本）

[![CI](https://github.com/dyocodes/hostlinku-gateway-benchmark/actions/workflows/ci.yml/badge.svg)](https://github.com/dyocodes/hostlinku-gateway-benchmark/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[English](README.md) | [Bahasa Indonesia](README.id.md) | [日本語](README.ja.md) | **简体中文**

零依赖的 **Node.js / Python** 基准测试工具，用于测量 Hostlinku **Dedicated** 与 **Performance** 层级的 **TTFT、输出 TPS、p50/p95 延迟与 USD 成本**（支持 Chat Completions 与 **Gemini Native `/v1beta`**）。

```bash
# 免费查看近 30 天在线率与 TPS 快照（无需 API Key）
node benchmark.mjs --snapshot-health

# 实际压测
export HOSTLINKU_API_KEY=sk-your-api-key
node benchmark.mjs --model deepseek-v4-1-flash --runs 5 --max-tokens 64
python benchmark.py --protocol gemini --model gemini-4-hydrogen --runs 3 --json
```

## 许可证

[MIT](LICENSE)
