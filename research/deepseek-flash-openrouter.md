# DeepSeek Flash on OpenRouter: capabilities, limits, cost

Research for wayfinder ticket #6 (map #5, Campaign assistant). Gathered 2026-12-23.
Prices and provider lists change often. Re-check the live endpoints API before relying on any number here.

## Bottom line

- **Model:** the current DeepSeek fast tier is **DeepSeek V4.1 Flash 1214** (released 2026-12-14). On OpenRouter, use
  `deepseek/deepseek-v4.1-flash-1214` (pinned), or the `~deepseek/deepseek-flash-latest` alias, which follows the
  family. DeepSeek's own API serves the same model under the name `deepseek-flash`.
- **Context:** 1,048,576 tokens on nearly every endpoint, so ~500K tokens of transcripts fits in one request. Max
  output is 384K at DeepSeek and up to 943,718 at some resellers.
- **Cost:** very low. One question with ~125K tokens of context costs **$0.003–$0.04** uncached, and about $0.002–0.003
  when the prefix is cached. At ~500K tokens it costs **$0.01–$0.15** uncached and about $0.003–0.006 cached. A $10/month
  cap covers roughly 65 to 4,000+ questions, depending on which provider serves the request and how often the cache
  hits (see the cost section).
- **Features:** tool calling (including parallel calls), `response_format` / structured outputs, SSE streaming, and a
  reasoning toggle (`none` / `low` / `high` / `max`, default **high**) are all supported.
- **Web access through OpenRouter:**
  - `openrouter:web_search` runs search queries and can be **restricted to a domain** with
    `allowed_domains: ["2e.aonprd.com"]`.
  - A separate tool, `openrouter:web_fetch`, **fetches an arbitrary URL** (a GitHub Pages JSON file, an AoN page) and
    also supports `allowed_domains`.
  - DeepSeek endpoints on OpenRouter have no native search, so both tools run on OpenRouter's backends. Exa is the
    default: about $0.007 per search and $0.001 per fetch. The `openrouter` fetch engine is free.
  - The old `:online` suffix and `web` plugin are **deprecated**.

## Model IDs and variants (OpenRouter)

Source: `GET https://openrouter.ai/api/v1/models` and `GET /api/v1/models/<id>/endpoints`, fetched 2026-12-23.

| OpenRouter ID | What it is | Listed price in / out / cache read (per 1M) |
|---|---|---|
| `deepseek/deepseek-v4.1-flash-1214` | Current Flash, released 2026-12-14. HF `deepseek-ai/DeepSeek-V4.1-Flash-1214`, open weights | $0.02 / $0.10 / $0.018 (cheapest endpoint, see below) |
| `~deepseek/deepseek-flash-latest` | Alias: "always redirects to the latest model in the DeepSeek Flash family". Currently resolves to 1214 (same price) | same as above |
| `deepseek/deepseek-v4.1-flash-1017` | 2026-10-17 snapshot | $0.098 / $0.294 / $0.00294 |
| `deepseek/deepseek-v4.1-flash` | 2026-09-10 original V4.1 Flash | $0.13 / $0.59 / $0.002 |
| `deepseek/deepseek-v4-flash`, `-0731`, `~deepseek/deepseek-v4-flash-latest` | Older V4 Flash (284B total / 13B active MoE) | ~$0.06–0.09 / $0.18 |
| `…:batch` | Batch variants, not useful for interactive chat | lower |
| `…:tee` | Trusted-execution-environment endpoints (Chutes) | $0.55 / $1.40 |

The model list's "listed price" for a model is its **cheapest endpoint**. Actual cost depends on which provider serves
the request.

Model metadata for `deepseek/deepseek-v4.1-flash-1214` (models API):

- `context_length`: 1,048,576. `top_provider.max_completion_tokens`: 943,718.
- Input modalities: text and image. Output: text.
- `reasoning`: `{ mandatory: false, default_enabled: true, supported_efforts: [max, high, low, none], default_effort: high }`.
- `supported_parameters` include `tools`, `tool_choice`, `parallel_tool_calls`, `strict_tool_schemas`,
  `response_format`, `structured_outputs`, `reasoning`, `reasoning_effort`, `include_reasoning`, `seed`, `logprobs`.
- Endpoints: `/api/v1/chat/completions`, `/completions`, `/messages`, `/responses`.
- Benchmarks embedded by OpenRouter: Artificial Analysis intelligence index 38 (1017 snapshot: 31) and coding-agent
  index 49.
- OpenRouter's description: "December 14 update for coding agents and computer use. It can call tools in parallel…"

DeepSeek's first-party API confirms the mapping (https://api-docs.deepseek.com/quick_start/pricing):

- `deepseek-flash` → **DeepSeek-V4.1-Flash-1214**, 1M context, max output 384K.
- Supports JSON output, tool calls, thinking and non-thinking modes (thinking is the default), vision, and the
  Responses and Anthropic APIs.
- Legacy names `deepseek-v4-flash` and `deepseek-v4-flash-vision-exp` are retired and now run on 1214.
- Concurrency limit: 2,500.

## Pricing and providers

DeepSeek first-party pricing for `deepseek-flash`, per 1M tokens (DeepSeek pricing page, fetched 2026-12-23):

| | Off-peak | Peak |
|---|---|---|
| Input, cache hit | $0.003 | $0.006 |
| Input, cache miss | $0.15 | $0.30 |
| Output | $0.60 | $1.20 |

- **Peak hours are 01:00–04:00 and 06:00–10:00 UTC, Monday to Friday** (excluding Chinese public holidays). In US time
  that is 5–8 pm PST / 8–11 pm EST and 10 pm–2 am PST, which **overlaps US evening play sessions**.
- OpenRouter reflects these windows: the DeepSeek endpoint carries the same peak `overrides` in its pricing object.

OpenRouter endpoints for `deepseek/deepseek-v4.1-flash-1214`: about 70 endpoints across about 50 providers. Every one
reports `supports_implicit_caching: true`, and all but Alchemy accept `tools`. Some representative endpoints (USD per
1M tokens):

| Provider (tag) | Quant | Context / max out | In | Out | Cache read |
|---|---|---|---|---|---|
| PrimaLabs (`primalabs/mxfp4`) | mxfp4 | 1M / 943K | 0.02 | 0.10 | 0.018 |
| Relace (`relace/prime`) | ? | 1M / 943K | 0.02 | 0.10 | 0.014 |
| Fireworks spot/flex | ? | 1M / 943K | 0.0375 | 0.30 | 0 |
| Together spot | ? | 1M / 943K | 0.06 | 0.24 | 0.0012 |
| DeepInfra (`deepinfra/fp8`) | fp8 | 1M / 393K | 0.098 | 0.294 | 0.00294 |
| Fireworks / Parasail / CoreWeave / DigitalOcean | – | 1M | 0.15 | 0.60 | 0.003 |
| **DeepSeek** (first party) | – | 1M / 393K | 0.15 (0.30 peak) | 0.60 (1.20 peak) | 0.003 (0.006 peak) |
| Alibaba | – | 1M / 393K | 0.165 (0.30 during 00:00–14:00 UTC) | 0.66 | 0.0033 |
| Together (standard / us) | – | 1M | 0.24 / 0.30 | 0.96 / 1.20 | ~0.005 |
| BaseTen | – | 1M / 262K | 0.25 | 1.00 | 0.005 |
| Perplexity | – | **262K** / 65K | 0.105 | 0.42 | 0.0021 |
| Inworld | – | **524K** / 131K | 0.15 | 0.60 | 0.003 |
| "fast" tiers (Fireworks ultrafast, Morph, InferenceNet, …) | – | 1M | 0.375–0.90 | 1.5–3.65 | – |

Notes:

- **Caching:** DeepSeek's caching is automatic, with no `cache_control` needed
  (https://openrouter.ai/docs/guides/best-practices/prompt-caching, DeepSeek section).
  - DeepSeek's docs (https://api-docs.deepseek.com/guides/kv_cache) say it is on by default and works by prefix match:
    only a full match on a stored prefix unit counts as a hit.
  - It is best effort ("does not guarantee a 100% cache hit rate"). Unused caches are cleared "usually within a few
    hours to a few days". Usage reports `prompt_cache_hit_tokens` and `prompt_cache_miss_tokens`.
  - OpenRouter's caching doc says DeepSeek cache reads are "0.1x" the input price, but the live endpoint data shows
    $0.003 vs $0.15, which is **0.02x**. Trust the endpoints API.
  - Cache writes cost the normal input price.
  - Third-party endpoints have their own cache-read prices. On the very cheapest endpoints (PrimaLabs, Relace) a cache
    hit saves almost nothing ($0.018 vs $0.02).
- **Sticky routing:** OpenRouter routes follow-up requests to the same provider so the cache stays warm. A sticky
  session expires after 60 minutes of inactivity. It is keyed per account, per model and per conversation, using a hash
  of the first system message and the first non-system message. Sticky routing is disabled if you set `provider.order`.
  So a fixed system prompt that holds the corpus caches well within one chat. Separate chats (different first user
  message) may land on different providers and each pay one cache miss.
- **Context-limited providers:** at ~500K tokens, Perplexity (262K) and Inworld (524K, marginal) cannot serve the
  request. Use provider routing to exclude them if they cause errors (`provider.ignore`), or pin a provider with
  `provider.order`, which disables sticky routing (above).
- **Routing controls** (https://openrouter.ai/docs/guides/routing/provider-selection):
  - `provider.sort: "price" | "throughput" | "latency"`, `order`, `only` / `ignore`.
  - `require_parameters: true` limits routing to providers that support every parameter in the request (use it with
    `tools`).
  - `data_collection: "deny"` and `zdr: true` filter by data policy.
- **Quantization varies.** Several of the cheapest endpoints are fp4 or mxfp4. Quality may differ from DeepSeek's own
  endpoint. Not measured here.

## Tool calling, streaming, structured output

- **Tool calling:** supported. `tools`, `tool_choice`, `parallel_tool_calls` and `strict_tool_schemas` appear in the
  model's and the DeepSeek endpoint's `supported_parameters`. DeepSeek's pricing page lists "Tool calls: Yes".
  - The OpenRouter description markets 1214 for agentic and parallel tool use.
  - **Quality** was not measured. The only primary-source signal is OpenRouter's embedded benchmarks
    (coding-agent index 49).
- **Streaming:** OpenRouter supports SSE with `stream: true` on all its APIs (https://openrouter.ai/docs/api/reference/streaming).
  The stream includes `:` comment keep-alive lines that the client must skip.
- **Structured output:** `response_format` and `structured_outputs` are supported. DeepSeek lists "JSON output: Yes".
- **Reasoning:** on by default at `high` effort. Reasoning tokens are billed as output and add latency.
  - For a chat assistant, consider `reasoning: { effort: "low" }` or `"none"`, then judge the effect with the
    evaluation set.

## Web search and web fetch on OpenRouter

Sources:

- https://openrouter.ai/docs/guides/features/server-tools
- https://openrouter.ai/docs/guides/features/server-tools/web-search
- https://openrouter.ai/docs/guides/features/server-tools/web-fetch
- https://openrouter.ai/docs/guides/features/web-search

All were fetched 2026-12-23. Server tools are labelled **Beta**.

### Surfaces

- **`openrouter:web_search` server tool** (recommended): add `{ "type": "openrouter:web_search", "parameters": {...} }`
  to `tools`.
  - The model decides when to search and may search 0 to N times per request.
  - Results come back as `url_citation` annotations (`url`, `title`, `content`, `start_index`, `end_index`).
  - Usage appears in `usage.server_tool_use_details` (`web_search_requests`) on the Chat Completions and Responses APIs.
- **`openrouter:web_fetch` server tool:** "gives any model the ability to fetch content from a **specific URL**".
  - The model calls it with a URL. OpenRouter fetches it and returns `{ url, title, content, status, retrieved_at }`.
  - It handles web pages and PDFs, and can fetch multiple URLs per request.
- **`web` plugin / `:online` suffix: deprecated.** The plugin "always searches once" and is replaced by the server
  tool. Avoid it.
- Server tools are capped per request by the top-level `max_tool_calls` (default 30, max 30) or by
  `stop_server_tools_when`.

### Engines for DeepSeek

The default `engine: "auto"` uses native provider search if the endpoint has it, otherwise Exa. Native search exists
only for OpenAI, Anthropic, Google, xAI and Perplexity models. Every DeepSeek 1214 endpoint checked reports
`native_tools: {}`, so **DeepSeek on OpenRouter always uses OpenRouter-run engines**.

DeepSeek's own API now has server-side search and fetch (no longer billed separately since 2026-11-18; results count as
input tokens). That is not exposed through OpenRouter's endpoints.

### web_search parameters

| Parameter | Notes |
|---|---|
| `engine` | `auto`, `native`, `exa`, `firecrawl`, `parallel`, `perplexity` |
| `mode` | Exa: `instant` / `fast` / `auto` / `deep-lite` / `deep` / `deep-reasoning`. Parallel: `turbo` / `fast` / `basic` / `advanced` |
| `max_results` | default 5 (1–25) per search call |
| `max_uses` | maximum searches per request |
| `max_total_results` | cap across all searches in a request |
| `search_context_size` / `max_characters` | per-result content budget (Exa: 5K / 15K / 30K chars, otherwise adaptive ~2–4K) |
| `allowed_domains` / `excluded_domains` | the plugin names `include_domains` / `exclude_domains` are also accepted |

**Domain restriction:** `allowed_domains: ["2e.aonprd.com"]` is supported on Exa (and can be combined with exclusions),
and on Parallel, Firecrawl and Perplexity (where allow and exclude lists are mutually exclusive). Wildcards and paths
(`*.substack.com`, `openai.com/blog`) are documented on the plugin page.

**Search pricing** (on top of tokens):

| Engine | Price |
|---|---|
| Exa | $0.007 per search (instant / fast / auto), $0.012 (deep), $0.015 (deep-reasoning). Includes up to 10 results, then $0.001 per extra result |
| Parallel | $0.001 (turbo / fast) or $0.005 (basic / advanced) per search |
| Perplexity | $0.005 per search |
| Firecrawl | $0.005 per search + $0.0125 per result (5 results = $0.0675) |

### web_fetch parameters

| Parameter | Notes |
|---|---|
| `engine` | `auto` (native, else Exa), `native`, `exa`, `openrouter` (direct HTTP fetch plus extraction), `firecrawl`, `parallel` |
| `max_uses` | maximum fetches per request |
| `max_content_tokens` | truncates long pages |
| `allowed_domains` / `blocked_domains` | when `allowed_domains` is set, "only URLs from those domains will be fetched" |

- **Fetch pricing:** Exa $1 per 1,000 fetches, Parallel $1 per 1,000, Firecrawl $2.50 per 1,000, `openrouter` engine
  **free**. Fetched content is billed as input tokens.
- **Hard limit:** the `openrouter` and native engines allow 50 fetches per request.

### Answers to the ticket's questions

- **Can it fetch an arbitrary URL such as our GitHub Pages JSON?** Yes, with `openrouter:web_fetch`. `web_search`
  alone only runs queries.
  - For our own corpus it is simpler and cheaper to have the Firebase function load the JSON and put it in the prompt.
    That avoids a model round-trip and keeps the prefix cacheable.
- **Can search be restricted to `2e.aonprd.com`?** Yes. Put `allowed_domains` on `openrouter:web_search`; Exa, the
  default for DeepSeek, supports it. `web_fetch` can likewise be limited to `2e.aonprd.com` and our Pages host.

### Other limits

- **Credit limit:** on a key with a credit limit, OpenRouter stops running paid fetches and searches once the limit is
  reached (`key_limit_reached` in the tool result). That fits the planned ~$10/month key cap.
- **Regional endpoints:** neither tool works on the regional hostnames `us.openrouter.ai` and `eu.openrouter.ai` (fetch
  returns 403; search allows only Exa). This does not matter for us on the global endpoint.
- **ZDR:** Firecrawl is rejected under ZDR enforcement.

## Rough cost per question

Assumptions:

- One request carries the corpus as a fixed prefix, plus about 2K output tokens (answer plus low reasoning).
- No web tools are used. Add $0.007 per Exa search and $0.001 per Exa fetch if they are.
- Token counts are the ticket's figures. DeepSeek's tokenizer may count differently, which was not checked.

| Scenario (per 1M: in / out / cache read) | ~125K input, miss | ~125K, cache hit | ~500K input, miss | ~500K, cache hit |
|---|---|---|---|---|
| Cheapest endpoint, PrimaLabs ($0.02 / $0.10 / $0.018) | $0.0027 | $0.0025 | $0.010 | $0.009 |
| DeepSeek off-peak, or Fireworks / Parasail ($0.15 / $0.60 / $0.003) | $0.020 | $0.0016 | $0.076 | $0.0027 |
| DeepSeek peak ($0.30 / $1.20 / $0.006) | $0.040 | $0.0032 | $0.152 | $0.0054 |
| Together US / BaseTen-class ($0.30 / $1.20 / ~$0.006) | $0.040 | ~$0.003 | $0.152 | ~$0.005 |

**$10/month cap:**

- At ~125K tokens it buys about 250 to 3,700 questions uncached (worst to best provider), and thousands with cache hits.
- At ~500K tokens it buys about 65 to 1,000 uncached, and 1,800+ with cache hits on DeepSeek-priced endpoints.
- A first question per chat is a miss, and follow-ups in the same chat within 60 minutes usually hit the cache. A
  realistic blended cost on default routing is probably **$0.005–0.02 per question at 125K** and **$0.02–0.08 at
  500K**. This is an estimate, not measured.

## Not verified / open

- **Per-provider data and training policies** were not verified. The endpoints API returned no `data_policy` field, and
  the provider-logging page's table did not render in a fetch. The ticket marks this informational only.
  `provider.data_collection: "deny"` or `zdr: true` can filter by policy if wanted.
- **Tool-calling quality** and answer quality on our transcripts were not tested. This needs the evaluation set (map
  #5, "Not yet specified").
- **How default routing picks a provider** among ~70 endpoints was not checked. Without `provider.sort: "price"`, the
  actual price can land anywhere in the table above.
- **Fetching 2e.aonprd.com pages:** the site is a client-rendered app, and the plain `openrouter` HTTP fetch engine may
  get little text from it. Exa or Parallel extraction may do better. Not tested.
- **Cache behaviour on third-party endpoints** (minimum prefix, TTL) is undocumented. DeepSeek documents none of these
  either, beyond "hours to days".
- **Corpus token counts** were not re-counted with the DeepSeek tokenizer.
