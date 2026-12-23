# Firebase streaming function behind App Check for a GitHub Pages SPA

Research for issue #8 (map #5, Campaign assistant). Researched 2026-12-23 against Firebase / Google Cloud / OpenRouter docs and the `firebase-functions` and `firebase-tools` source on GitHub. Reference implementation: `~/code/portfolio-site` (`functions/index.js`, `functions/critcrafter/appCheck.js`, `src/features/critcrafter/viewer/appCheck.js`).

## TL;DR

- **Use a 2nd-gen streaming callable (`onCall` + `response.sendChunk`)**, consumed in the browser with `httpsCallable(...).stream()` (firebase JS SDK ≥ 11.1). You get App Check enforcement (`enforceAppCheck: true`), CORS, SSE framing, 30 s heartbeats and a client-disconnect `AbortSignal` without writing any of it. A plain `onRequest` with `res.write` SSE also works on 2nd gen and is the fallback if we want to pipe OpenRouter's SSE verbatim; then App Check is verified by hand, exactly like critcrafter's `appCheck.js`.
- **Secret**: `defineSecret('OPENROUTER_API_KEY')`, bound with `secrets: [...]`, read with `.value()` inside the handler. Free at this scale.
- **CORS**: `cors: ['https://enmaku.github.io', /^http:\/\/(localhost|127\.0\.0\.1):\d+$/]`. Localhost must be allowed **in production too**, because the GM uses the app on `quasar dev` (ADR 0001).
- **App Check**: register the web app with the reCAPTCHA provider; the reCAPTCHA key's domain list gets `enmaku.github.io` only. Localhost (GM mode) uses a **registered debug token**, never a `localhost` entry in reCAPTCHA. Firebase now recommends reCAPTCHA **Enterprise** for new integrations; v3 (what portfolio-site uses) still works.
- **Rate limit**: in-memory per-IP sliding window with `maxInstances: 1` (concurrency 80) is effectively global and costs nothing; Firestore counter is the durable alternative and still lands inside the free tier (1 read + 1 write per question). The OpenRouter key's credit cap stays the real backstop.
- **Cost**: ~$0/month at table scale (well inside Cloud Run's free tier). Cold start adds roughly a second or two to the first question after idle; `minInstances: 1` would cost ~$8/month (most of the OpenRouter budget), so don't; send a warm-up ping when the chat panel opens instead.
- **Dev**: `firebase emulators:start --only functions` in `functions/`'s project, secret in `functions/.secret.local`; the emulator skips App Check verification for callables. The agent never starts it; the user does.

## 1. `onRequest` vs `onCall` for streaming

**Both can stream on 2nd gen; only 2nd gen.**

- 2nd-gen functions are Cloud Run services ([Cloud Run pricing: "functions run as Cloud Run services"](https://cloud.google.com/run/pricing)). Cloud Run "supports streaming HTTP responses. No configuration is required"; the server responds with `Transfer-Encoding: chunked` ([Cloud Run HTTPS requests](https://docs.cloud.google.com/run/docs/triggering/https-request)). Node's `res.write()` without a `Content-Length` produces exactly that.
- Proof that the Firebase stack passes chunks through: streaming callables are implemented in `firebase-functions` as plain `res.write()` of SSE frames on the Express response, and are **rejected on gen 1** (`"streaming responses are not supported in v1 callable"`) ([firebase-functions `src/common/providers/https.ts`](https://github.com/firebase/firebase-functions/blob/master/src/common/providers/https.ts), around `acceptsStreaming` / `sendChunk`). Old "Firebase functions buffer responses" answers are gen-1 era.
- The Firebase docs do not explicitly document `onRequest` streaming; it follows from the above. **Verify with a 20-line smoke deploy** before building the panel.

### Streaming callable (recommended)

Server ([callable docs](https://firebase.google.com/docs/functions/callable), [App Check for functions](https://firebase.google.com/docs/app-check/cloud-functions)):

```js
// functions/index.js (CommonJS, Node 22, global fetch)
const { onCall, HttpsError } = require('firebase-functions/v2/https')
const { defineSecret, defineString } = require('firebase-functions/params')

const openrouterKey = defineSecret('OPENROUTER_API_KEY')
const model = defineString('ASSISTANT_MODEL', { default: 'deepseek/…' }) // server-side config, per map

exports.assistantChat = onCall(
  {
    region: 'us-central1',
    secrets: [openrouterKey],
    enforceAppCheck: true,          // 401-style rejection for missing/invalid tokens
    cors: ['https://enmaku.github.io', /^http:\/\/(localhost|127\.0\.0\.1):\d+$/],
    timeoutSeconds: 300,
    maxInstances: 1,                // makes an in-memory limiter global (see §5)
    concurrency: 80,                // default; needs >= 1 vCPU (the default under 2 GiB)
    memory: '256MiB',
  },
  async (request, response) => {
    const ip = request.rawRequest.ip   // Functions Framework enables 'trust proxy'
    if (!allow(ip)) throw new HttpsError('resource-exhausted', 'Too many questions, try again shortly.')

    const upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${openrouterKey.value()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: model.value(), messages: buildMessages(request.data), stream: true }),
      signal: response.signal,      // client disconnect cancels upstream → stops OpenRouter billing
    })
    if (!upstream.ok) throw new HttpsError('unavailable', `Upstream ${upstream.status}`)

    let full = ''
    for await (const delta of openRouterDeltas(upstream.body)) {   // see §1.3 parser
      full += delta
      await response.sendChunk(delta)   // no-op for non-streaming clients
    }
    return { text: full }               // must return, or the function may end early
  },
)
```

Client:

```js
import { getFunctions, httpsCallable } from 'firebase/functions'
const chat = httpsCallable(getFunctions(app, 'us-central1'), 'assistantChat', {
  timeout: 300_000,                    // client default is 70 s, independent of the server timeout
  // limitedUseAppCheckTokens: true,   // only if we turn on consumeAppCheckToken (replay protection)
})
const { stream, data } = await chat.stream({ messages })
for await (const delta of stream) appendToBubble(delta)
const { text } = await data
```

Facts: `.stream()` landed in firebase JS 11.1.0; 13.5.0 added an `AbortSignal` option for cancelling from the client ([JS SDK changelog](https://github.com/firebase/firebase-js-sdk/blob/main/packages/firebase/CHANGELOG.md)). The server sends `: ping` heartbeats every 30 s by default (`heartbeatSeconds`, `DEFAULT_HEARTBEAT_SECONDS = 30`), and `response.signal` aborts on `res.on('close')` ([https.ts](https://github.com/firebase/firebase-functions/blob/master/src/common/providers/https.ts)). Callables "allow requests from all origins" by default; `cors` restricts them ([callable docs](https://firebase.google.com/docs/functions/callable)).

### `onRequest` (fallback, matches portfolio-site)

Pros: no `firebase/functions` client dependency, any wire format (can forward OpenRouter's SSE as-is), plain `fetch` + `ReadableStream` on the client. Cons: App Check, CORS preflight with the custom header, heartbeats and abort handling are ours.

```js
exports.assistantChat = onRequest(
  { region: 'us-central1', secrets: [openrouterKey], cors: [/* same list */], timeoutSeconds: 300, maxInstances: 1 },
  async (req, res) => {
    if (req.method !== 'POST') return res.status(405).end()
    if (!(await verifyAppCheckToken(req, admin))) return res.status(401).json({ error: 'app_check_failed' })
    if (!allow(req.ip)) return res.status(429).json({ error: 'rate_limited' })
    const ac = new AbortController()
    res.on('close', () => ac.abort())
    const upstream = await fetch(OPENROUTER_URL, { /* as above */ signal: ac.signal })
    if (!upstream.ok) return res.status(502).json({ error: 'upstream', status: upstream.status })
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' })
    for await (const chunk of upstream.body) res.write(chunk)   // pass-through SSE
    res.end()
  },
)
```

### 1.3 OpenRouter stream facts

From [OpenRouter streaming docs](https://openrouter.ai/docs/api/reference/streaming):

- `stream: true` → SSE; each event is `data: {json}`; ends with `data: [DONE]`.
- Comment lines `: OPENROUTER PROCESSING` are keep-alives; skip lines starting with `:` before `JSON.parse`.
- A usage chunk (with a repeated `finish_reason`, empty delta) arrives just before `[DONE]`: use it for cost accounting, not as a second end event.
- Errors before the first byte are normal HTTP errors (400/401/402/429/502/503). After the stream starts the status stays 200 and the error arrives as a chunk with a top-level `error` and `finish_reason: "error"`: the parser must surface it.
- **Aborting the connection cancels generation and billing** for supporting providers, DeepSeek included. Wiring `response.signal` / `res.on('close')` into `fetch`'s `signal` matters for the $10 cap.

Minimal parser for the callable path:

```js
async function* openRouterDeltas(body) {
  const dec = new TextDecoder(); let buf = ''
  for await (const bytes of body) {
    buf += dec.decode(bytes, { stream: true })
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1)
      if (!line.startsWith('data: ')) continue          // also skips ': OPENROUTER PROCESSING'
      const data = line.slice(6)
      if (data === '[DONE]') return
      const json = JSON.parse(data)
      if (json.error) throw new HttpsError('unavailable', json.error.message ?? 'Model error')
      const delta = json.choices?.[0]?.delta?.content
      if (delta) yield delta
    }
  }
}
```

### Buffering, timeouts, max instances

- **Timeout**: HTTP and callable functions allow up to 3600 s (`timeoutSeconds`) ([manage functions](https://firebase.google.com/docs/functions/manage-functions)). 120–300 s is plenty for a chat answer. Callable **clients** time out at 70 s by default, so raise `timeout` on the client too.
- **Buffering**: none on the direct `*.run.app` / `cloudfunctions.net` URL (Cloud Run streams chunked). We are not behind Firebase Hosting rewrites (the SPA is on GitHub Pages), so Hosting's proxy is not in the path.
- **Max instances**: when an HTTP function is at `maxInstances`, new requests wait up to 30 s, then get 429 ([manage functions](https://firebase.google.com/docs/functions/manage-functions)). With concurrency 80 (default, needs ≥ 1 vCPU) and I/O-bound streaming, one instance serves the whole table.
- **Request body**: the Functions Framework's body parser allows more than Cloud Run's 32 MB HTTP/1 request limit ([functions-framework-nodejs `server.ts`](https://github.com/GoogleCloudPlatform/functions-framework-nodejs/blob/main/src/server.ts)). Not a concern for chat history, but cap history length server-side for cost.

## 2. OpenRouter key in Secret Manager

([Configure your environment](https://firebase.google.com/docs/functions/config-env))

- Declare `defineSecret('OPENROUTER_API_KEY')`, bind with `secrets: [openrouterKey]` on the function, read `.value()` **inside the handler** (not at module load; use `onInit()` for global init).
- Set with `firebase functions:secrets:set OPENROUTER_API_KEY`; the deploy also prompts for a missing secret. **After changing the value, redeploy** every function that uses it. Instances read secrets at cold start.
- Cost: 6 active secret versions free per project; 10,000 access operations per secret per month free, then $0.03 / 10k. Accesses happen per cold start, so effectively free.
- Model ID fits a plain `defineString('ASSISTANT_MODEL')` param (or `.env` in `functions/`), per the map's "server-side config, no per-request override".

## 3. CORS for GitHub Pages and localhost

- The `cors` option takes `true`, a string, a regex, or an array of them ([HTTP functions](https://firebase.google.com/docs/functions/http-events); same for callables). Without it, `onRequest` has **no** CORS policy; callables default to all origins.
- The browser's `Origin` has no path: the Pages origin is `https://enmaku.github.io`, not `/strength-of-thousands`. Don't use a regex like `/github\.io$/`, which would admit every GitHub Pages site.
- Localhost: allow `http://localhost:<any>` and `http://127.0.0.1:<any>` in the **deployed** function, because GM mode is the dev server on localhost (ADR 0001) and the GM will use the real assistant there.
- The custom `X-Firebase-AppCheck` header (onRequest path) triggers a preflight; the `cors` middleware answers `OPTIONS` and reflects the requested headers. Callables handle this internally.
- CORS is not access control (curl ignores it). App Check plus the rate limit are the gate.

## 4. App Check on a `github.io` domain

### Registration (one-time, console)

1. Create the Firebase project (Blaze) and register a **Web app**; copy its config (`apiKey`, `projectId`, `appId`). These values are public by design.
2. reCAPTCHA key: the [reCAPTCHA provider page](https://firebase.google.com/docs/app-check/web/recaptcha-provider) has you register the site for v3 and get a **site key** (client) and **secret key** (pasted into Firebase console → App Check → Apps → reCAPTCHA). For **Enterprise** you create the key in Google Cloud and use `ReCaptchaEnterpriseProvider`. Firebase "recommends reCAPTCHA Enterprise for new integrations" ([same page](https://firebase.google.com/docs/app-check/web/recaptcha-provider)).
3. Key's allowed domains: **`enmaku.github.io`** only. Paths can't be restricted, so any page on `enmaku.github.io` could mint tokens. Fine for us. **Do not add `localhost`**; the docs say so explicitly ([debug provider](https://firebase.google.com/docs/app-check/web/debug-provider)).
4. Optional: token TTL (default 1 day, range 30 min to 7 days; the SDK refreshes at ~half the TTL) and risk threshold (default 0.5) ([reCAPTCHA provider](https://firebase.google.com/docs/app-check/web/recaptcha-provider)).
5. Debug tokens for localhost: console → App Check → Apps → ⋮ → **Manage debug tokens**. Register one per GM browser/machine.

Cost: reCAPTCHA gives 10,000 free assessments a month (Essentials tier; Premium is also 0–10k free, then a flat $8 up to 100k) ([reCAPTCHA tiers](https://docs.cloud.google.com/recaptcha/docs/compare-tiers), [App Check quotas](https://firebase.google.com/docs/app-check#quotas_limits)). An assessment happens per token mint (≈ once per TTL/2 per browser), not per question, so table scale is far under the limit. App Check itself is free.

### Client in Quasar

The SPA has no Firebase dependency yet: add `firebase` (modular SDK; `firebase/app`, `firebase/app-check`, plus `firebase/functions` for the callable path). Port portfolio-site's lazy init (`src/features/critcrafter/viewer/appCheck.js`) almost verbatim: it dynamically imports `firebase/app-check` only when a token is first needed, returns `null` when not configured (emulator), and sets the debug token in DEV.

```js
// src/features/assistant/appCheck.js (sketch, adapted from portfolio-site)
import { getApps, initializeApp } from 'firebase/app'
let ready = null, appCheck = null
async function init() {
  const cfg = { apiKey: process.env.FIREBASE_API_KEY, projectId: process.env.FIREBASE_PROJECT_ID, appId: process.env.FIREBASE_APP_ID }
  const siteKey = process.env.FIREBASE_APPCHECK_SITE_KEY
  if (!siteKey || !cfg.apiKey) return
  // GM mode on localhost: a console-registered debug token, never committed (see ADR 0001)
  if (['localhost', '127.0.0.1'].includes(location.hostname)) {
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = localStorage.getItem('appCheckDebugToken') || true
  }
  const { initializeAppCheck, ReCaptchaEnterpriseProvider } = await import('firebase/app-check')
  const app = getApps()[0] ?? initializeApp(cfg)
  appCheck = initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(siteKey), isTokenAutoRefreshEnabled: true })
}
export async function getAppCheckToken() {
  ready ??= init(); await ready
  if (!appCheck) return null
  const { getToken } = await import('firebase/app-check')
  return (await getToken(appCheck, false)).token
}
```

- With the **callable** path you don't send the token yourself: once `initializeAppCheck` has run on the same `app`, `firebase/functions` attaches `X-Firebase-AppCheck` automatically. Just make sure init runs before the first `.stream()` call.
- With the **onRequest** path, send `X-Firebase-AppCheck: <token>` per request (header, never in the URL), calling `getToken()` each time; the SDK caches and refreshes it ([custom backend, web](https://firebase.google.com/docs/app-check/web/custom-resource)).
- Debug token: setting `self.FIREBASE_APPCHECK_DEBUG_TOKEN = true` logs a generated token in the console for one-time registration; set it to the string to reuse it in another browser. Keep it out of the repo and out of production builds ([debug provider](https://firebase.google.com/docs/app-check/web/debug-provider)). Gating on hostname (as above) fits ADR 0001; reading it from `localStorage` keeps it out of the bundle. portfolio-site instead uses `VITE_FIREBASE_APPCHECK_DEBUG_TOKEN` gated on `import.meta.env.DEV`, which works too because the deployed build is never DEV.
- Config injection: follow the existing `CF_BEACON_TOKEN` pattern. GitHub repo **variables** → `publish.yml` env → `quasar.config.js` `build.env: { FIREBASE_API_KEY: process.env.FIREBASE_API_KEY, … }` (exposed as `process.env.X` in client code). Locally, a gitignored `.env.local` (Quasar loads `.env*` files; `.env.local*` is already ignored). portfolio-site uses Vite's `import.meta.env.VITE_*` instead; either works, so pick one at implementation.
- Bundle: `firebase/app` + `app-check` (+ `functions`) is lazy-loaded on first chat use, so the rest of the app pays nothing.

### Verifying in the function

- **Callable**: `enforceAppCheck: true`. The SDK reads `X-Firebase-AppCheck`, calls `getAppCheck().verifyToken()`, rejects missing/invalid tokens, and exposes `request.app` ([https.ts `checkAppCheckToken`](https://github.com/firebase/firebase-functions/blob/master/src/common/providers/https.ts), [App Check for functions](https://firebase.google.com/docs/app-check/cloud-functions)).
- **onRequest**: `enforceAppCheck` exists only for callables, so verify by hand. critcrafter's `appCheck.js` is **already the documented pattern** ([custom backend](https://firebase.google.com/docs/app-check/custom-resource-backend)): read `X-Firebase-AppCheck`, `admin.appCheck().verifyToken(token)`, 401 on missing or throw. Reuse it as-is. Note that portfolio-site currently has it **switched off** for critcrafter (`verifyAppCheck` not passed); for the assistant it must be on, since the endpoint spends money.
- Optional replay protection (beta, Node only): `consumeAppCheckToken: true` (callable) or `verifyToken(token, { consume: true })` + reject `alreadyConsumed` (onRequest), with client `limitedUseAppCheckTokens: true` / `getLimitedUseToken()`. Needs the "Firebase App Check Token Verifier" role on the function's service account, and costs one reCAPTCHA assessment **per question** (a limited-use token is minted each time). Not worth it for v1; the rate limit covers replay abuse.

## 5. Per-IP rate limit

Client IP: the Functions Framework does `app.enable('trust proxy')` "to respect X-Forwarded-For" ([server.ts](https://github.com/GoogleCloudPlatform/functions-framework-nodejs/blob/main/src/server.ts)), so `req.ip` / `request.rawRequest.ip` is the client address. Group IPv6 by /64, or one client gets unlimited addresses. Hash the IP (with a salt) if it is ever stored, to keep the "no logging" promise in spirit.

| Option | How | Cost | Caveats |
|---|---|---|---|
| **In-memory** (recommended v1) | `Map<ip, timestamps[]>` sliding window, e.g. 10 questions / 10 min and 60 / day; plus one global per-day counter | $0 | Per instance; resets on cold start / scale-to-zero. `maxInstances: 1` + concurrency 80 makes it global while warm. Overflow beyond the instance queues 30 s, then 429. |
| **Firestore counter** | Transaction on `rateLimits/{hash(ip)}_{window}` doc; TTL policy deletes old docs | 1 read + 1 write per question; free tier is 50k reads + 20k writes **per day** ([pricing](https://firebase.google.com/pricing)) → $0 | Adds ~tens of ms and `firebase-admin` Firestore init to cold start; survives restarts and scale-out. |
| RTDB counter | Same idea with a transaction | Free under 1 GB stored / 360 MB/day downloaded ([pricing](https://firebase.google.com/pricing)) | No advantage over Firestore here. |

Recommendation: start in-memory with `maxInstances: 1`. The real money backstop is the OpenRouter key's credit limit (~$10/month), and App Check already stops casual scripted abuse. Move to Firestore only if abuse shows up across cold starts.

## 6. Cost and cold starts

Pricing (2nd gen = Cloud Run request-based billing, us-central1) ([Cloud Run pricing](https://cloud.google.com/run/pricing), [Firebase pricing](https://firebase.google.com/pricing)): $0.000024/vCPU-s, $0.0000025/GiB-s, $0.40/M requests; free each month: 180k vCPU-s, 360k GiB-s, 2M requests (Firebase states 200k CPU-s / 400k GB-s / 2M invocations / 5 GB egress). Billing covers startup, shutdown and in-flight request time, rounded up to 100 ms. Idle non-min instances are free.

Table-scale estimate (assumption: 6 players + GM, ~300 questions/month, ~15 s streaming each, 1 vCPU, 256 MiB):
300 × 15 s = 4,500 vCPU-s and ~1,100 GiB-s → **2.5% of the free CPU allowance. $0.** Even 10× usage stays free. Concurrent streams on one instance share billed time, which makes it cheaper still.

Hidden small costs: Artifact Registry storage of function images beyond its free tier (cents; set a cleanup policy on old images) and Cloud Build minutes on deploy (free tier). These are not in Cloud Run pricing ([Cloud Run pricing](https://cloud.google.com/run/pricing)).

Cold starts: an instance scales to zero when idle; the first question after idle pays container start + module load (Firebase: cold starts hit "spiky traffic" hardest ([manage functions](https://firebase.google.com/docs/functions/manage-functions))). Expect roughly 1–3 s for a small Node 22 function (**estimate, not from a source; measure on the smoke deploy**). The model's time-to-first-token is usually the same order, so it reads as "thinking…".

- `minInstances: 1` bills idle at $0.0000025/vCPU-s + $0.0000025/GiB-s: 2.59M s/month × (1 + 0.25) ≈ **$8/month** at 1 vCPU / 256 MiB. Not worth it against a $10 OpenRouter budget.
- Cheap mitigations: keep the function's top-level imports minimal (lazy-require `firebase-admin` as critcrafter does; use global `fetch`, no OpenRouter SDK); fire a cheap warm-up request (e.g. an `{ warmup: true }` call that returns immediately, still App-Check-gated) when the chat panel opens, so the instance is warm by the time the question is typed.

## 7. Local emulator workflow

- Project layout mirrors portfolio-site: `firebase.json` with `functions: [{ source: 'functions', codebase: 'default' }]`, `.firebaserc` with the new project id, `functions/package.json` (`engines.node: "22"`, `firebase-functions`, `firebase-admin`). Note: `firebase-functions` is at **v7.4.1** (Dec 2026); v7 removed `functions.config()` and dropped Node 16, nothing we use ([v7.0.0 release](https://github.com/firebase/firebase-functions/releases/tag/v7.0.0)). Use v7 for a new project, or v6 for parity with portfolio-site.
- Run: `firebase emulators:start --only functions` ([local emulator](https://firebase.google.com/docs/functions/local-emulator)). HTTP URL format `http://127.0.0.1:<port>/<project>/us-central1/assistantChat`; web clients connect callables with `connectFunctionsEmulator(functions, '127.0.0.1', <port>)`. portfolio-site uses port 5001. If its emulator might be running at the same time, give this project a different `emulators.functions.port` in `firebase.json`.
- Secrets: the emulator tries production Secret Manager via application default credentials; override locally with **`functions/.secret.local`** (`OPENROUTER_API_KEY=sk-or-…`) ([config-env](https://firebase.google.com/docs/functions/config-env), [firebase-tools `functionsEmulator.ts`](https://github.com/firebase/firebase-tools/blob/master/src/emulator/functionsEmulator.ts) `getSecretLocalPath`). Gitignore it (portfolio-site's `firebase.json` already ignores `*.local` from deploys). Consider a cheap model or low `max_tokens` key for dev.
- App Check in the emulator: the emulator sets `FIREBASE_DEBUG_FEATURES={ skipTokenVerification: true, enableCors: true }` ([functionsEmulator.ts](https://github.com/firebase/firebase-tools/blob/master/src/emulator/functionsEmulator.ts) `getEmulatorEnvs`), so **callables skip App Check verification** locally. The hand-rolled onRequest check does **not** honour that flag: skip it when `process.env.FUNCTIONS_EMULATOR === 'true'`, or rely on the client sending a debug-token-backed real token.
- Client switch: an env var (e.g. `FIREBASE_FUNCTIONS_EMULATOR=127.0.0.1:5002`) makes the assistant module call `connectFunctionsEmulator`. The user's `quasar dev` picks up code changes; a `.env` change needs the user to restart it themselves. Agents never start or stop `quasar dev` or the emulator (project rule `no-dev-server`); they can run unit tests on the handler with the fetch / OpenRouter stream injected, as critcrafter's `createHandler` does.
- Deploy: `firebase deploy --only functions` from the repo root (separate from the GitHub Pages workflow; deploying from CI with a service account is optional later).

## Open items for implementation

- Smoke-deploy a minimal streaming callable and confirm chunked delivery and cold-start time from `enmaku.github.io` (the one claim here inferred from source rather than stated in docs).
- Pick reCAPTCHA Enterprise (Firebase's recommendation) vs v3 (portfolio-site parity).
- Pick `process.env` via `build.env` vs `import.meta.env.VITE_*` for client config.

## Sources

- Firebase: [Callable functions](https://firebase.google.com/docs/functions/callable) · [HTTP functions](https://firebase.google.com/docs/functions/http-events) · [Manage functions (timeouts, instances, concurrency)](https://firebase.google.com/docs/functions/manage-functions) · [Configure environment / secrets](https://firebase.google.com/docs/functions/config-env) · [Local emulator](https://firebase.google.com/docs/functions/local-emulator) · [Pricing](https://firebase.google.com/pricing)
- App Check: [Overview / quotas](https://firebase.google.com/docs/app-check#quotas_limits) · [reCAPTCHA v3 provider](https://firebase.google.com/docs/app-check/web/recaptcha-provider) · [Debug provider](https://firebase.google.com/docs/app-check/web/debug-provider) · [Custom backend, web client](https://firebase.google.com/docs/app-check/web/custom-resource) · [Verify in custom backend](https://firebase.google.com/docs/app-check/custom-resource-backend) · [Enforce for Cloud Functions](https://firebase.google.com/docs/app-check/cloud-functions)
- Google Cloud: [Cloud Run HTTPS requests / streaming](https://docs.cloud.google.com/run/docs/triggering/https-request) · [Cloud Run pricing](https://cloud.google.com/run/pricing) · [reCAPTCHA tiers](https://docs.cloud.google.com/recaptcha/docs/compare-tiers)
- Source: [firebase-functions `src/common/providers/https.ts`](https://github.com/firebase/firebase-functions/blob/master/src/common/providers/https.ts) · [firebase-functions v7.0.0 release](https://github.com/firebase/firebase-functions/releases/tag/v7.0.0) · [functions-framework-nodejs `src/server.ts`](https://github.com/GoogleCloudPlatform/functions-framework-nodejs/blob/main/src/server.ts) · [firebase-tools `functionsEmulator.ts`](https://github.com/firebase/firebase-tools/blob/master/src/emulator/functionsEmulator.ts) · [firebase-js-sdk changelog](https://github.com/firebase/firebase-js-sdk/blob/main/packages/firebase/CHANGELOG.md)
- OpenRouter: [Streaming](https://openrouter.ai/docs/api/reference/streaming)
