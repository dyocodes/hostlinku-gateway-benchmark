#!/usr/bin/env python3
"""Reproducible TTFT, decode TPS, latency (p50/p95), and USD cost benchmark for Hostlinku.

Standard library only (Python >= 3.10).
Supports --protocol chat|gemini and free --snapshot-health (no API key required).
"""
import argparse
import json
import math
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request


def percentile(values, p):
    if not values:
        return None
    s = sorted(values)
    idx = min(len(s) - 1, max(0, math.ceil((p / 100.0) * len(s)) - 1))
    return s[idx]


def rnd(val, digits=2):
    return None if val is None else round(float(val), digits)


def fetch_health(base, json_out):
    req = urllib.request.Request(
        f"{base}/api/public/models/health",
        headers={"User-Agent": "hostlinku-gateway-benchmark/0.2.0"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        payload = json.load(resp)
    if json_out:
        print(json.dumps(payload, indent=2))
        return
    items = payload.get("data", {}).get("items", [])
    print(f"Hostlinku 30d Observed Health ({len(items)} models | window={payload.get('data', {}).get('window', '30d')})\n")
    print(f"{'Model':<28}  {'Status':<12}  {'Uptime':>8}  {'Output TPS':>11}  Last Observed")
    print("-" * 88)
    for item in items:
        m = item.get("metrics") or {}
        up = f"{m['uptimePercent']:.2f}%" if m.get("uptimePercent") is not None else "-"
        tps = f"{m['outputTps']:.1f}" if m.get("outputTps") is not None else "-"
        print(f"{item['modelId']:<28}  {str(item.get('status', '-')):<12}  {up:>8}  {tps:>11}  {m.get('lastObservedAt', '-')}")


def run_chat(base, api_key, model, max_tokens, stream, idx):
    started = time.perf_counter()
    body = {
        "model": model,
        "stream": stream,
        "max_tokens": max_tokens,
        "temperature": 0,
        "messages": [
            {"role": "system", "content": "Reply with one concise plain-text sentence."},
            {"role": "user", "content": f"Benchmark ping #{idx + 1}: define HTTP keep-alive concisely."},
        ],
    }
    if stream:
        body["stream_options"] = {"include_usage": True}

    req = urllib.request.Request(
        f"{base}/v1/chat/completions",
        data=json.dumps(body).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
            "User-Agent": "hostlinku-gateway-benchmark/0.2.0",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        req_id = resp.headers.get("x-request-id")
        if not stream:
            data = json.load(resp)
            total_ms = (time.perf_counter() - started) * 1000.0
            usage = data.get("usage") or {}
            hl = data.get("hostlinku") or {}
            return {
                "run": idx + 1,
                "status": resp.status,
                "ttftMs": None,
                "totalMs": rnd(total_ms, 1),
                "decodeTps": None,
                "promptTokens": usage.get("prompt_tokens"),
                "completionTokens": usage.get("completion_tokens"),
                "costUsd": hl.get("cost"),
                "serviceMode": hl.get("serviceMode"),
                "requestId": req_id,
            }

        ttft_ms = None
        prompt_tokens = None
        completion_tokens = None
        cost_usd = None
        service_mode = None
        for raw in resp:
            line = raw.decode("utf-8").strip()
            if not line.startswith("data:"):
                continue
            payload = line[5:].strip()
            if payload == "[DONE]":
                continue
            evt = json.loads(payload)
            choices = evt.get("choices") or []
            delta = choices[0].get("delta", {}).get("content") if choices else None
            if delta and ttft_ms is None:
                ttft_ms = (time.perf_counter() - started) * 1000.0
            if evt.get("usage"):
                prompt_tokens = evt["usage"].get("prompt_tokens", prompt_tokens)
                completion_tokens = evt["usage"].get("completion_tokens", completion_tokens)
            hl = evt.get("hostlinku") or {}
            if hl.get("cost") is not None:
                cost_usd = hl["cost"]
            if hl.get("serviceMode"):
                service_mode = hl["serviceMode"]

        total_ms = (time.perf_counter() - started) * 1000.0
        decode_sec = (total_ms - ttft_ms) / 1000.0 if ttft_ms is not None and total_ms > ttft_ms else None
        decode_tps = completion_tokens / decode_sec if decode_sec and completion_tokens else None
        return {
            "run": idx + 1,
            "status": resp.status,
            "ttftMs": rnd(ttft_ms, 1),
            "totalMs": rnd(total_ms, 1),
            "decodeTps": rnd(decode_tps, 1),
            "promptTokens": prompt_tokens,
            "completionTokens": completion_tokens,
            "costUsd": cost_usd,
            "serviceMode": service_mode,
            "requestId": req_id,
        }


def run_gemini(base, api_key, model, max_tokens, stream, idx):
    started = time.perf_counter()
    encoded = urllib.parse.quote(model, safe="")
    url = (
        f"{base}/v1beta/models/{encoded}:streamGenerateContent?alt=sse"
        if stream
        else f"{base}/v1beta/models/{encoded}:generateContent"
    )
    body = {
        "contents": [{"role": "user", "parts": [{"text": f"Benchmark ping #{idx + 1}: define HTTP keep-alive concisely."}]}],
        "generationConfig": {"maxOutputTokens": max_tokens, "temperature": 0},
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
            "User-Agent": "hostlinku-gateway-benchmark/0.2.0",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        req_id = resp.headers.get("x-request-id")
        if not stream:
            data = json.load(resp)
            total_ms = (time.perf_counter() - started) * 1000.0
            um = data.get("usageMetadata") or {}
            hl = data.get("hostlinku") or {}
            return {
                "run": idx + 1,
                "status": resp.status,
                "ttftMs": None,
                "totalMs": rnd(total_ms, 1),
                "decodeTps": None,
                "promptTokens": um.get("promptTokenCount"),
                "completionTokens": um.get("candidatesTokenCount"),
                "costUsd": hl.get("cost"),
                "serviceMode": hl.get("serviceMode"),
                "requestId": req_id,
            }

        ttft_ms = None
        prompt_tokens = None
        completion_tokens = None
        cost_usd = None
        service_mode = None
        for raw in resp:
            line = raw.decode("utf-8").strip()
            if not line.startswith("data:"):
                continue
            evt = json.loads(line[5:].strip())
            if evt.get("error"):
                raise RuntimeError(f"stream error: {evt['error']}")
            parts = evt.get("candidates", [{}])[0].get("content", {}).get("parts", [])
            if any(p.get("text") for p in parts) and ttft_ms is None:
                ttft_ms = (time.perf_counter() - started) * 1000.0
            um = evt.get("usageMetadata") or {}
            if um:
                prompt_tokens = um.get("promptTokenCount", prompt_tokens)
                completion_tokens = um.get("candidatesTokenCount", completion_tokens)
            hl = evt.get("hostlinku") or {}
            if hl.get("cost") is not None:
                cost_usd = hl["cost"]
            if hl.get("serviceMode"):
                service_mode = hl["serviceMode"]

        total_ms = (time.perf_counter() - started) * 1000.0
        decode_sec = (total_ms - ttft_ms) / 1000.0 if ttft_ms is not None and total_ms > ttft_ms else None
        decode_tps = completion_tokens / decode_sec if decode_sec and completion_tokens else None
        return {
            "run": idx + 1,
            "status": resp.status,
            "ttftMs": rnd(ttft_ms, 1),
            "totalMs": rnd(total_ms, 1),
            "decodeTps": rnd(decode_tps, 1),
            "promptTokens": prompt_tokens,
            "completionTokens": completion_tokens,
            "costUsd": cost_usd,
            "serviceMode": service_mode,
            "requestId": req_id,
        }


def main():
    parser = argparse.ArgumentParser(description="Hostlinku TTFT, TPS, latency & USD cost benchmark (Python stdlib)")
    parser.add_argument("--protocol", choices=["chat", "gemini"], default="chat")
    parser.add_argument("--model", default=None)
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--max-tokens", type=int, default=64)
    parser.add_argument("--mode", choices=["stream", "chat"], default="stream")
    parser.add_argument("--snapshot-health", action="store_true")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()

    base = os.environ.get("HOSTLINKU_BASE_URL", "https://api.hostlinku.com").rstrip("/")
    if base.endswith("/v1") or base.endswith("/v1beta"):
        base = base.rsplit("/", 1)[0]

    if args.snapshot_health:
        fetch_health(base, args.json)
        return

    api_key = os.environ.get("HOSTLINKU_API_KEY")
    if not api_key:
        sys.exit("Set HOSTLINKU_API_KEY before running live benchmarks (or pass --snapshot-health for free 30d telemetry).")

    default_model = "gemini-4-hydrogen" if args.protocol == "gemini" else "deepseek-v4-1-flash"
    model = args.model or os.environ.get("HOSTLINKU_MODEL") or default_model
    runs = max(1, min(20, args.runs))
    max_tokens = max(16, min(512, args.max_tokens))
    stream = args.mode != "chat"

    runner = run_gemini if args.protocol == "gemini" else run_chat
    try:
        results = [runner(base, api_key, model, max_tokens, stream, i) for i in range(runs)]
    except urllib.error.HTTPError as err:
        sys.exit(f"HTTP {err.code}: {err.read().decode('utf-8', 'replace')}")

    ttfts = [r["ttftMs"] for r in results if r["ttftMs"] is not None]
    totals = [r["totalMs"] for r in results if r["totalMs"] is not None]
    tpss = [r["decodeTps"] for r in results if r["decodeTps"] is not None]
    costs = [r["costUsd"] for r in results if r["costUsd"] is not None]

    summary = {
        "base": base,
        "protocol": args.protocol,
        "model": model,
        "mode": args.mode,
        "runs": runs,
        "maxTokens": max_tokens,
        "serviceMode": next((r["serviceMode"] for r in results if r["serviceMode"]), None),
        "ttftP50Ms": percentile(ttfts, 50),
        "ttftP95Ms": percentile(ttfts, 95),
        "totalP50Ms": percentile(totals, 50),
        "totalP95Ms": percentile(totals, 95),
        "tpsP50": percentile(tpss, 50),
        "avgCostUsd": rnd(sum(costs) / len(costs), 8) if costs else None,
        "results": results,
    }
    if args.json:
        print(json.dumps(summary, indent=2))
    else:
        print(f"Hostlinku Benchmark ({model} | protocol={args.protocol} | mode={args.mode} | tier={summary['serviceMode'] or '-'} | runs={runs})")
        for r in results:
            print(f"  #{r['run']}: ttft={r['ttftMs']}ms  total={r['totalMs']}ms  tps={r['decodeTps']}  tokens={r['promptTokens']}/{r['completionTokens']}  req={r['requestId'] or '-'}")
        print(f"Summary: p50_ttft={summary['ttftP50Ms']}ms  p95_ttft={summary['ttftP95Ms']}ms  p50_total={summary['totalP50Ms']}ms  p95_total={summary['totalP95Ms']}ms  p50_tps={summary['tpsP50']}")


if __name__ == "__main__":
    main()
