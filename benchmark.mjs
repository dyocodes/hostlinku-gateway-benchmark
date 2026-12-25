#!/usr/bin/env node
// Reproducible TTFT, decode output TPS, total latency (p50/p95), and USD cost benchmark
// for Hostlinku (zero dependencies, Node >= 18).
//
// Protocols:
//   --protocol chat     POST /v1/chat/completions (default)
//   --protocol gemini   POST /v1beta/models/{model}:streamGenerateContent?alt=sse (or :generateContent)
//
// Free read-only mode (no API key required):
//   node benchmark.mjs --snapshot-health

const args = process.argv.slice(2);
function flag(name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}
const jsonOut = args.includes("--json");
const snapshotHealth = args.includes("--snapshot-health");
const help = args.includes("--help") || args.includes("-h");

if (help) {
  console.log(`Hostlinku Gateway Benchmark v0.2.0 (Node.js)

Usage:
  node benchmark.mjs --snapshot-health [--json]
  HOSTLINKU_API_KEY=sk-... node benchmark.mjs [options]

Options:
  --protocol <chat|gemini>   Wire protocol to benchmark (default: chat)
  --model <slug>             Model slug (default: $HOSTLINKU_MODEL or deepseek-v4-1-flash)
  --runs <1-20>              Sequential iterations (default: 3)
  --max-tokens <16-512>      Output token cap per request (default: 64)
  --mode <stream|chat>       stream measures SSE TTFT + TPS; chat measures non-stream cost+latency
  --snapshot-health          Read live 30d uptime & TPS from /api/public/models/health (free, no key)
  --json                     Print structured JSON output`);
  process.exit(0);
}

const base = (process.env.HOSTLINKU_BASE_URL ?? "https://api.hostlinku.com")
  .replace(/\/+$/, "")
  .replace(/\/v1(?:beta)?$/, "");

if (snapshotHealth) {
  const res = await fetch(`${base}/api/public/models/health`, {
    headers: { "User-Agent": "hostlinku-gateway-benchmark/0.2.0" },
  });
  if (!res.ok) {
    console.error(`Failed to fetch public health: HTTP ${res.status}`);
    process.exit(1);
  }
  const payload = await res.json();
  const items = payload.data?.items ?? [];
  if (jsonOut) {
    console.log(JSON.stringify(payload, null, 2));
    process.exit(0);
  }
  console.log(`Hostlinku 30d Observed Health (${items.length} models | window=${payload.data?.window ?? "30d"})\n`);
  const header = `${"Model".padEnd(28)}  ${"Status".padEnd(12)}  ${"Uptime".padStart(8)}  ${"Output TPS".padStart(11)}  Last Observed`;
  console.log(header);
  console.log("-".repeat(header.length + 14));
  for (const item of items) {
    const up = item.metrics?.uptimePercent != null ? `${item.metrics.uptimePercent.toFixed(2)}%` : "-";
    const tps = item.metrics?.outputTps != null ? `${item.metrics.outputTps.toFixed(1)}` : "-";
    console.log(
      `${item.modelId.padEnd(28)}  ${String(item.status ?? "-").padEnd(12)}  ${up.padStart(8)}  ${tps.padStart(11)}  ${item.metrics?.lastObservedAt ?? "-"}`
    );
  }
  process.exit(0);
}

const apiKey = process.env.HOSTLINKU_API_KEY;
if (!apiKey) {
  console.error("Set HOSTLINKU_API_KEY before running live benchmarks (or pass --snapshot-health for free 30d telemetry).");
  process.exit(1);
}

const protocol = flag("--protocol", "chat").toLowerCase();
if (!["chat", "gemini"].includes(protocol)) {
  console.error(`Invalid --protocol "${protocol}". Use chat or gemini.`);
  process.exit(1);
}
const model = flag("--model", process.env.HOSTLINKU_MODEL ?? (protocol === "gemini" ? "gemini-4-hydrogen" : "deepseek-v4-1-flash"));
const runs = Math.max(1, Math.min(20, Number(flag("--runs", "3")) || 3));
const maxTokens = Math.max(16, Math.min(512, Number(flag("--max-tokens", "64")) || 64));
const benchMode = flag("--mode", "stream").toLowerCase();
const stream = benchMode !== "chat";

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function round(n, digits = 2) {
  return n == null || !Number.isFinite(n) ? null : Number(n.toFixed(digits));
}

async function runChat(index) {
  const started = performance.now();
  const res = await fetch(`${base}/v1/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "User-Agent": "hostlinku-gateway-benchmark/0.2.0",
    },
    body: JSON.stringify({
      model,
      stream,
      ...(stream ? { stream_options: { include_usage: true } } : {}),
      max_tokens: maxTokens,
      temperature: 0,
      messages: [
        { role: "system", content: "Reply with one concise plain-text sentence." },
        { role: "user", content: `Benchmark ping #${index + 1}: define HTTP keep-alive concisely.` },
      ],
    }),
  });
  const requestId = res.headers.get("x-request-id");
  if (!res.ok) throw new Error(`HTTP ${res.status} (x-request-id=${requestId ?? "-"}): ${await res.text()}`);

  if (!stream) {
    const data = await res.json();
    const totalMs = performance.now() - started;
    return {
      run: index + 1,
      status: res.status,
      ttftMs: null,
      totalMs: round(totalMs, 1),
      decodeTps: null,
      promptTokens: data.usage?.prompt_tokens ?? null,
      completionTokens: data.usage?.completion_tokens ?? null,
      costUsd: data.hostlinku?.cost ?? null,
      serviceMode: data.hostlinku?.serviceMode ?? null,
      requestId,
    };
  }

  let ttftMs = null;
  let promptTokens = null;
  let completionTokens = null;
  let costUsd = null;
  let serviceMode = null;
  const decoder = new TextDecoder();
  let buf = "";

  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      const raw = line.slice(5).trim();
      if (raw === "[DONE]") continue;
      const evt = JSON.parse(raw);
      const delta = evt.choices?.[0]?.delta?.content;
      if (delta && ttftMs === null) ttftMs = performance.now() - started;
      if (evt.usage) {
        promptTokens = evt.usage.prompt_tokens ?? promptTokens;
        completionTokens = evt.usage.completion_tokens ?? completionTokens;
      }
      if (evt.hostlinku?.cost != null) costUsd = evt.hostlinku.cost;
      if (evt.hostlinku?.serviceMode) serviceMode = evt.hostlinku.serviceMode;
    }
  }
  const totalMs = performance.now() - started;
  const decodeSec = ttftMs != null && totalMs > ttftMs ? (totalMs - ttftMs) / 1000 : null;
  const decodeTps = decodeSec && completionTokens ? completionTokens / decodeSec : null;
  return {
    run: index + 1,
    status: res.status,
    ttftMs: round(ttftMs, 1),
    totalMs: round(totalMs, 1),
    decodeTps: round(decodeTps, 1),
    promptTokens,
    completionTokens,
    costUsd,
    serviceMode,
    requestId,
  };
}

async function runGemini(index) {
  const started = performance.now();
  const encoded = encodeURIComponent(model);
  const url = stream
    ? `${base}/v1beta/models/${encoded}:streamGenerateContent?alt=sse`
    : `${base}/v1beta/models/${encoded}:generateContent`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
      "User-Agent": "hostlinku-gateway-benchmark/0.2.0",
    },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: `Benchmark ping #${index + 1}: define HTTP keep-alive concisely.` }] }],
      generationConfig: { maxOutputTokens: maxTokens, temperature: 0 },
    }),
  });
  const requestId = res.headers.get("x-request-id");
  if (!res.ok) throw new Error(`HTTP ${res.status} (x-request-id=${requestId ?? "-"}): ${await res.text()}`);

  if (!stream) {
    const data = await res.json();
    const totalMs = performance.now() - started;
    return {
      run: index + 1,
      status: res.status,
      ttftMs: null,
      totalMs: round(totalMs, 1),
      decodeTps: null,
      promptTokens: data.usageMetadata?.promptTokenCount ?? null,
      completionTokens: data.usageMetadata?.candidatesTokenCount ?? null,
      costUsd: data.hostlinku?.cost ?? null,
      serviceMode: data.hostlinku?.serviceMode ?? null,
      requestId,
    };
  }

  let ttftMs = null;
  let promptTokens = null;
  let completionTokens = null;
  let costUsd = null;
  let serviceMode = null;
  const decoder = new TextDecoder();
  let buf = "";

  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      const evt = JSON.parse(line.slice(5).trim());
      if (evt.error) throw new Error(`stream error: ${JSON.stringify(evt.error)}`);
      const hasText = (evt.candidates?.[0]?.content?.parts ?? []).some((p) => p.text);
      if (hasText && ttftMs === null) ttftMs = performance.now() - started;
      if (evt.usageMetadata) {
        promptTokens = evt.usageMetadata.promptTokenCount ?? promptTokens;
        completionTokens = evt.usageMetadata.candidatesTokenCount ?? completionTokens;
      }
      if (evt.hostlinku?.cost != null) costUsd = evt.hostlinku.cost;
      if (evt.hostlinku?.serviceMode) serviceMode = evt.hostlinku.serviceMode;
    }
  }
  const totalMs = performance.now() - started;
  const decodeSec = ttftMs != null && totalMs > ttftMs ? (totalMs - ttftMs) / 1000 : null;
  const decodeTps = decodeSec && completionTokens ? completionTokens / decodeSec : null;
  return {
    run: index + 1,
    status: res.status,
    ttftMs: round(ttftMs, 1),
    totalMs: round(totalMs, 1),
    decodeTps: round(decodeTps, 1),
    promptTokens,
    completionTokens,
    costUsd,
    serviceMode,
    requestId,
  };
}

const results = [];
for (let i = 0; i < runs; i += 1) {
  results.push(await (protocol === "gemini" ? runGemini(i) : runChat(i)));
}

const ttfts = results.map((r) => r.ttftMs).filter((n) => n != null).sort((a, b) => a - b);
const totals = results.map((r) => r.totalMs).filter((n) => n != null).sort((a, b) => a - b);
const tpss = results.map((r) => r.decodeTps).filter((n) => n != null).sort((a, b) => a - b);
const costs = results.map((r) => r.costUsd).filter((n) => n != null);

const summary = {
  base,
  protocol,
  model,
  mode: benchMode,
  runs,
  maxTokens,
  serviceMode: results.find((r) => r.serviceMode)?.serviceMode ?? null,
  ttftP50Ms: percentile(ttfts, 50),
  ttftP95Ms: percentile(ttfts, 95),
  totalP50Ms: percentile(totals, 50),
  totalP95Ms: percentile(totals, 95),
  tpsP50: percentile(tpss, 50),
  avgCostUsd: costs.length ? round(costs.reduce((a, b) => a + b, 0) / costs.length, 8) : null,
  results,
};

if (jsonOut) {
  console.log(JSON.stringify(summary, null, 2));
} else {
  console.log(`Hostlinku Benchmark (${model} | protocol=${protocol} | mode=${benchMode} | tier=${summary.serviceMode ?? "-"} | runs=${runs})`);
  for (const r of results) {
    console.log(
      `  #${r.run}: ttft=${r.ttftMs ?? "-"}ms  total=${r.totalMs}ms  tps=${r.decodeTps ?? "-"}  tokens=${r.promptTokens ?? "-"}/${r.completionTokens ?? "-"}  cost=${r.costUsd != null ? `$${r.costUsd}` : "-"}  req=${r.requestId ?? "-"}`
    );
  }
  console.log(
    `Summary: p50_ttft=${summary.ttftP50Ms ?? "-"}ms  p95_ttft=${summary.ttftP95Ms ?? "-"}ms  p50_total=${summary.totalP50Ms}ms  p95_total=${summary.totalP95Ms}ms  p50_tps=${summary.tpsP50 ?? "-"}  avg_cost=${summary.avgCostUsd != null ? `$${summary.avgCostUsd}` : "-"}`
  );
}
