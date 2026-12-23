# Context strategies for a growing campaign corpus

Research for issue #7 (map #5, Campaign assistant). Date: 2026-12-23.

**Question:** How should the Campaign assistant (Firebase function → OpenRouter chat completions, default a DeepSeek Flash model) get player-visible campaign material into the model's context, now and as the corpus grows?

**Short answer:** At today's size, the whole player-visible corpus with stable ids (~180K tokens) fits easily in a 1M-token DeepSeek Flash context window and costs fractions of a cent per question, so **full stuffing of a build-time compact corpus** works today. It stops working well somewhere between ~400K and 1M tokens. Function-side tool calling, ideally on top of precomputed session/scene summaries, scales past that. Embeddings/RAG are overkill at this scale. A model called through the API **cannot fetch our URLs by itself**. Fetching happens either in tools *we* execute or in OpenRouter's beta `openrouter:web_fetch` *server tool*. MCP adds nothing over plain function calling here. The lean is at the end; the decision belongs to the grilling ticket.

---

## 1. Local measurements

Measured on `main` at a89a390 with a throwaway Python script. Sessions 0–8 are all published (`transcripts/index.json`). Token counts are **estimates**: chars ÷ 4 (a common English heuristic). DeepSeek's tokenizer may come out ~10–20% higher. Treat these numbers as ±20%.

### Transcripts (9 sessions, 7,578 segments, 58 scene ids / 73 session×scene blocks)

| Representation | Chars | ≈ Tokens |
|---|---:|---:|
| `edited.json` as published (pretty JSON, incl. `sourceText`, `sourceSpeaker`, `mechanics`, …) | 2,956,860 | ~740K |
| Compact JSON `{id, sc, v, ct, t}` per segment, minified | 1,005,444 | ~250K |
| **Line format**: `## sceneId` header per scene, then `id\|voice\|text` per segment | 617,387 | **~155K** |
| Bare `text` only (no ids; the "~124K" figure from the map) | 495,240 | ~124K |

- The published files are **~6× larger** than the useful text. Most of the bulk is `sourceText` plus JSON key repetition. Keeping ids in a compact line format costs only ~25% over bare text. JSON objects per segment double the size.
- Per session in line format: ~13K–24K tokens for sessions 1–8 (session 0 ~1.3K). So the corpus grows by **~15–24K tokens per session** in a citable form, not 15K.
- Per scene block: median ~1.3K tokens, max ~14K (`session-01 / welcome-walk`). A "get scene" tool therefore returns reasonably small results.
- Segment `id` is stable but **numbered per session** (session 8 starts at id 31). Citation keys must be `(session, segment id)`.

### Other player-visible material (minified JSON)

| Source | Chars | ≈ Tokens | Note |
|---|---:|---:|---|
| 6 hero files (`heroes/*.json`: bio, build, relationships, study) | 37,461 | ~9.4K | slug = filename |
| Timeline, **revealed beats only** (47 of 217) | 26,707 | ~6.7K | beat `id` is a stable slug |
| Glossary | 20,623 | ~5.2K | canonical + misspelling synonyms |
| player-map, heroes index | ~900 | <0.3K | |
| **Full timeline (all 217 beats)** | 85,717 | ~21K | **contains unrevealed beats** |

**Total player-visible corpus in citable form: ~155K + ~22K ≈ 180K tokens today.** Rules handouts are not counted. At ~20K/session, it reaches ~400K around session 20 and ~1M around session 50. A full AP run is plausibly in that range.

### Spoiler finding (relevant to every strategy)

`scripts/copy-teaching-assets.mjs` copies **all of `data/timeline.json`** into `dist/data/` on every build. The 170 unrevealed beats are therefore already publicly fetchable on GitHub Pages. Any strategy that lets the model (or anyone) fetch the live timeline URL exposes them. A function-side or build-time step must filter `revealed: true`. The public copy is a separate spoiler-safety question for the map.

---

## 2. Can the model fetch our JSON URLs itself? Is MCP relevant?

**A bare chat-completions model cannot fetch anything.** Tool calling is a request/response protocol: "The LLM does not call the tools directly." The model returns `tool_calls`, your code runs the function, and you send results back as `role: "tool"` messages matched by `tool_call_id`. The `tools` array "must be included in every request" ([OpenRouter tool calling](https://openrouter.ai/docs/guides/features/tool-calling)). DeepSeek's own docs say the same: the function's "functionality … needs to be provided by the user" ([DeepSeek tool calls](https://api-docs.deepseek.com/guides/tool_calls)). The current copy/paste prompt (`src/domain/transcriptAssistantContext.js`) works only because ChatGPT's consumer app has its own browsing tool. The raw API has no such tool.

**The exception is OpenRouter server tools (beta).** OpenRouter offers `openrouter:*` tools that "OpenRouter executes … server-side and returns the result to the model, so no client-side implementation is needed". It runs an internal agent loop (`max_tool_calls` default/max 30), and server tools can be mixed with your own `function` tools in one request ([server tools overview](https://openrouter.ai/docs/guides/features/server-tools/overview)). `openrouter:web_fetch` "gives any model the ability to fetch content from a specific URL", with `allowed_domains`, `max_uses` and `max_content_tokens` (truncates). The `openrouter` engine is free, and Exa/Parallel cost $1 per 1K fetches ([web fetch](https://openrouter.ai/docs/guides/features/server-tools/web-fetch)). Caveats that matter here:
- It is **beta** ("API and behavior may change"). All documented examples use the **Responses API** (`/api/v1/responses`), not chat completions.
- It fetches whatever URL the model picks. It would pull the 3 MB `edited.json` files (~740K tokens with `sourceText`; truncation would cut them arbitrarily) and the **unfiltered timeline**. Nothing filters spoilers or strips fields.
- The function has no control over what lands in context, and no deterministic citation ids beyond what the raw files contain.

So the model *can* fetch URLs through OpenRouter's server tool, but it is the wrong tool for our own corpus. It may matter later for the separate rules/web-lookup question (e.g. Archives of Nethys with `allowed_domains`).

**MCP is not relevant to v1.** OpenRouter's MCP guidance converts MCP tool definitions into ordinary OpenAI-style `function` tools and runs the tool loop client-side. It warns that MCP "is stateful and requires session management" ([OpenRouter MCP servers cookbook](https://openrouter.ai/docs/cookbook/coding-agents/mcp-servers.md); TS helper `@openrouter/mcp` targets remote HTTP servers only, [Agent SDK MCP tools](https://openrouter.ai/docs/agent-sdk/call-model/mcp-tools)). For tools that read our own JSON inside one Firebase function, plain function definitions plus a small loop do the same job with no protocol overhead. MCP would only matter if we wanted the same tools reusable from other MCP clients (Claude Desktop, Cursor), which is not in the map's destination.

---

## 3. Model and caching facts

From OpenRouter's public models API (`GET https://openrouter.ai/api/v1/models`, fetched 2026-12-23; prices move often):

| Model id | Context | Input $/M | Cache read $/M | Output $/M | tools |
|---|---:|---:|---:|---:|:-:|
| `~deepseek/deepseek-flash-latest` (alias; priced identically to `deepseek-v4.1-flash-1214`) | 1,048,576 | 0.02 | 0.018 | 0.10 | ✓ |
| `deepseek/deepseek-v4-flash` | 1,048,576 | 0.09 | 0.018 | 0.18 | ✓ |
| `deepseek/deepseek-v4.1-flash` | 1,048,576 | 0.13 | 0.002 | 0.59 | ✓ |

**Prompt caching** ([OpenRouter prompt caching](https://openrouter.ai/docs/guides/best-practices/prompt-caching)):
- DeepSeek caching is automatic. Cache writes cost the normal input price, and reads are listed at 0.1× (the live table above shows the actual per-variant rates; for the `flash-latest` alias the discount is negligible).
- OpenRouter routes repeat requests to the same provider ("sticky sessions expire after 60 minutes of inactivity"). A `session_id` / `x-session-id` starts stickiness immediately. Setting `provider.order` disables stickiness. Usage shows `prompt_tokens_details.cached_tokens`.
- DeepSeek's cache is **prefix-based and best-effort**: a hit requires a full match of a stored prefix unit, and unused caches clear "within a few hours to a few days" ([DeepSeek context caching](https://api-docs.deepseek.com/guides/kv_cache)).

Implications for full stuffing: the corpus must be a **byte-identical prefix** (deterministic build, fixed order), placed **before** anything per-request. If sessions are ordered ascending and the more volatile material (heroes, revealed beats, relationship state) comes after the transcripts, a new session only invalidates the tail. Caching mostly cuts **latency/TTFT** and cost on the more expensive variants. On the current cheapest alias, the price benefit is small.

**Cost per question (input only, rough):** 180K tokens × $0.02–0.09/M ≈ **$0.004–0.016** uncached, about $0.003 cached. A ~$10/month cap covers roughly 600–2,800 fully-stuffed questions today. At a 1M-token corpus, that becomes $0.02–0.09 per question uncached, or ~110–500 questions/month. Cost alone doesn't rule out full stuffing, but at end-of-campaign size it gets tight against the $10 cap.

**Quality at long context:** a primary-source caution, not a measurement on this model. Models often use information in the middle of long inputs less reliably than information at the start or end ([Liu et al., "Lost in the Middle", TACL 2024, arXiv:2307.03172](https://arxiv.org/abs/2307.03172)). A 1M window does not guarantee good recall at 1M, so the eval set (another map item) should measure recall at our real sizes before relying on it.

---

## 4. Strategy comparison

| Strategy | Works at 180K (today)? | At 500K–1M? | Latency / round trips | Cheap-model reliability | Stable ids for citations | Build/infra cost |
|---|---|---|---|---|---|---|
| **A. Full stuffing** of compact corpus (+ caching) | Yes, ~$0.004–0.016/q | Fits in the 1M window but near the limit; cost ×5; long-context recall risk | 1 request; long prefill (cache helps) | Best: no tool protocol to get wrong | **Yes** if the line format carries `session`/`id`, beat `id`, hero slug | One build step |
| **B. Function-side tool calling** (list sessions/scenes, get scene, search lines, get hero, get beats) | Yes | **Yes**, context = what's fetched | 2–5+ sequential model calls per answer; each re-sends the conversation | Main risk: cheap models may skip tools, over-fetch, or loop. Needs an iteration cap, `strict` schemas ([DeepSeek strict mode, beta](https://api-docs.deepseek.com/guides/tool_calls)) and evals | **Yes**: tools return ids verbatim | Tool impls + loop in function; same compact corpus as input |
| **C. Precomputed summaries** always in context + raw on demand (= B with a map) | Yes | **Yes**: summaries ~1–2K/session → ~50–100K at session 50 | Summary-only answers take 1 call. Detail answers add tool calls | Better than bare B: the model knows *where* to look before calling `get_scene` | Yes, if summaries cite scene ids / segment ranges | Summary generation per session (LLM, GM-reviewed, fits the existing cleaning workflow); staleness risk |
| **D. Retrieval / embeddings** | Overkill | Possible but still not clearly needed | Embedding call + 1 model call | Retrieval misses are silent; chunking loses scene context | Yes (chunks keep ids) | Embedding store/index, re-embed on edits, a second model dependency (OpenRouter has `/api/v1/embeddings`, [docs](https://openrouter.ai/docs/api/reference/embeddings)) |
| **E. Model fetches URLs** (`openrouter:web_fetch`) | Not acceptable | No | Server-side loop, beta | Unfiltered, truncated 3 MB files | Only incidentally | None, but leaks unrevealed beats |

Notes:
- **B's search tool** can be a plain substring/glossary-aware match over 7.6K segments in memory. Our scale doesn't need embeddings for that. The glossary's synonym lists give misspelling tolerance cheaply. This is why D is overkill: the corpus is small, already structured by session/scene, and the glossary covers fuzzy naming.
- **Hybrid A→C path:** the same compact corpus feeds both. Stuff everything while it fits and evals pass, then switch to "summaries + recent N sessions stuffed + tools for older raw lines" when the corpus or cost crosses a threshold. The citation format doesn't change.

### Build-time compact corpus vs live fetch from GitHub Pages

| | Build-time compact corpus | Live fetch of published JSON |
|---|---|---|
| Size per request | ~180K tokens, ready to send | Function must download ~3 MB of transcripts and strip `sourceText` etc. on every cold start |
| Spoiler filtering | Done once at build (`revealed`, `published`) and testable | Function must re-implement filtering; the raw timeline is unfiltered |
| Cache friendliness | Deterministic bytes = stable prefix | Deterministic only if the function's transform is |
| Freshness | Updates when Pages redeploys (already happens on every push to `main`) | Same source, same freshness |
| Where it lives | (a) emitted into `dist/` by the postbuild script and fetched by the function as **one** URL (function deploy is decoupled from content), or (b) bundled into the function (needs a function redeploy per session) | n/a |

Both preserve ids, because both start from `edited.json`. The build-time option just does the work once. (a) also keeps the "Pages is the content source" model the app already uses.

---

## 5. Stable ids for deep-linked citations

- **Segment:** `(sessionNumber, id)`. `id` is "stable … assigned at normalize, never reused" (`SCHEMA.md`), but only unique within a session. `index` is display order and changes on edits, so don't cite it. Scene: `(session, sceneId)`.
- **Beat:** `id` slug (e.g. `s1-lithrei-investigator`).
- **Hero:** slug = filename (`heroes/<slug>.json`).
- A, B, C and D preserve all three if the compact corpus keeps them. E does so only by accident. Bare-text stuffing (the 124K figure) loses them and should not be used.

---

## 6. Lean (for the grilling ticket to accept or reject)

1. **Build a compact, spoiler-filtered corpus at build time.** Line format with session/scene/segment ids, revealed beats, heroes, glossary. Emit it deterministically into `dist/`, and have the function fetch that single file (cached in memory between invocations).
2. **v1: full stuffing** with the corpus as a stable prefix, plus a `session_id` for sticky routing. It's one round trip, the most reliable option with a cheap model, and costs about a cent or less per question today.
3. **Design the citation format and corpus so a later switch to C (summaries + function-side tools) needs no client change.** Set a switch-over trigger: e.g. corpus > ~400K tokens, cost per question threatens the cap, or the eval set shows recall loss.
4. **No embeddings, no MCP, no model-side URL fetching** for campaign material. Revisit `openrouter:web_fetch` / web search only for rules lookup.

Open points for grilling: whether to build the summary layer now (it also helps answer "what happened in session N" questions) or defer it; tool-loop iteration cap and reliability with the chosen Flash variant (needs evals); whether the public full `timeline.json` should stop shipping unrevealed beats.
