# Tokencast

## ***Overview***

Tokencast tells you how fast an AI model will write on a machine **before** you buy it. The answer is in tokens per second (tok/s).

| Part | Folder | What it does |
|---|---|---|
| Core formula | `packages/core` | The one formula. The website and the CLI both use it. It also holds the curated data files. |
| CLI | `packages/cli` | `npx tokencast`: detects your GPU, forecasts every model, measures real speed with Ollama and asks before sharing. |
| Database | `supabase` | Stores shared runs. Turns them into one median per setup and marks it Verified when 3+ machines agree. |
| Website | `site` | The v0.4 site. Its numbers are generated from the core, so they always match the CLI. |
| Scripts | `scripts` | Hugging Face sync (`models.json`) and the site build. |

> The formula in one line: to write each token, the machine reads the model's active weights once. So **speed ≈ memory bandwidth ÷ bytes read per token**, then a small fixed cost for each token.

---

## ***How a number is born***

| Step | Example (RTX 5060 Laptop + Llama 3.1 8B, 4-bit) |
|---|---|
| Bytes per token | 8 B params × 0.6 bytes + half the KV cache ≈ 5.0 GB |
| Usable bandwidth | 448 GB/s × 0.7 = 313 GB/s |
| Time per token | 5.0 ÷ 313 = 16 ms, + 3 ms overhead |
| Forecast | 1 ÷ 0.019 s ≈ **43.8 tok/s** |

| Weather | Meaning |
|---|---|
| ☀️ Clear | The model fits in GPU memory. Full speed. |
| ⛅ Cloudy | Part of it spills into system RAM. It works, but slowly. |
| ⛈️ Storm | Doesn't fit even with RAM. It won't load. |

| Badge | Meaning |
|---|---|
| Estimate | Only the formula. |
| Calibrated | The formula, corrected with real runs from this kind of machine. |
| Verified | 3+ different machines measured it within ±15% of each other. Measured beats estimate. |

> **Median, simply:** line up all the measured speeds and take the middle one. If five people get 41, 42, 43, 44 and 90 (a broken run), the median is 43. One odd result can't drag it.

---

## ***Setup***

Needs **Node.js 18.17 or newer** (check with `node -v`).

```bash
cd tokencast
npm install          # links the core into the CLI, installs the test database
npm test             # 27 tests: formula, CLI, Hugging Face sync, database
```

### Try the CLI

```bash
npm run cli                       # detect your GPU and forecast every model
npm run cli -- --gpu l5090        # pretend you have a different GPU
npm run cli -- bench              # measure the Ollama models you have pulled
npm run cli -- bench llama3.1:8b  # measure one model
npm run cli -- history            # your past runs (saved in ~/.tokencast)
```

> Bench needs **Ollama running** (`ollama serve`, or just open the Ollama app) and at least one model pulled, e.g. `ollama pull llama3.1:8b`. It does one warm-up, then 3 timed runs, and keeps the median.

### Refresh model facts from Hugging Face

```bash
set HF_TOKEN=hf_xxx                  # Windows cmd   (PowerShell: $env:HF_TOKEN="hf_xxx")
npm run sync -- --dry-run            # see what would change
npm run sync                         # write packages/core/data/models.json
npm run sync -- --discover           # list popular new models worth adding
```

> Gated models like Llama need you to accept the licence on huggingface.co first, or the sync keeps the old values and prints a "gated" hint.

### Rebuild the website numbers

```bash
npm run build:site     # regenerates site/js/data.js from packages/core
cd site && npx serve   # or open site/index.html
```

---

## ***Database (Supabase)***

Raw runs are private. Only the `submit-run` function can write them, and the website reads only the `setup_stats` summary.

| Object | Purpose |
|---|---|
| `runs` table | One row per shared bench. Stores a hash of the device key, never the key itself, and never the prompt or the answer. |
| `setup_stats` view | Per machine + model + bits + engine: median tok/s, runs, devices, `verified`. Leaves out spilled runs and held outliers. |
| `site/js/live.js` | The website reads `setup_stats` with the publishable key (safe to be public). Measured setups show their median and a Measured or Verified badge; everything else stays an Estimate. |
| `submit-run` function | Validates the upload, rate-limits to 20 a day per machine, holds results more than 3× off the forecast. |

### Local (Docker Desktop needed)

```bash
npx supabase start                    # starts Postgres + API, applies the migration
npx supabase functions serve          # runs submit-run at http://127.0.0.1:54321
npm run cli -- config set api-url http://127.0.0.1:54321
npm run cli -- bench --share          # measure and upload
```

### Hosted

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>   # the 20 letters after /project/, not the full URL
npx supabase db push --remote
npx supabase secrets set DEVICE_SALT=<any-long-random-text>
npx supabase functions deploy submit-run --use-api
npm run cli -- config set api-url https://<your-project-ref>.supabase.co
```

> Sharing always asks **"Share with Tokencast? (y/N)"** first. `--share` says yes in advance, `--no-share` says no. Runs with a pretend `--gpu` are never uploaded.

---

## ***What's next***

| Item | Notes |
|---|---|
| Publish `npx tokencast` | `npm publish -w @tokencast/core` then `-w tokencast`, from your npm account. |
| Website reads `setup_stats` | Swap the sample ledger for live medians and badges. |
| llama.cpp, then LM Studio | Same `benchModel` shape; llama-server and LM Studio both give timing data. |
| Calibration | When a setup has enough runs, fit its `bandwidthEfficiency` into `calibration.json`. |
| Macs, pipx | Later. |

---

> **Issues Faced & Resolutions**
>
> - **Hugging Face blocked in the build sandbox:** the sync is tested with saved fixtures; run the real sync on your laptop with `HF_TOKEN`.
> - **`qwen3:latest` not matched to a model:** Ollama reports 14.8B, so the match now takes the closest size within 15% instead of an exact round number.
> - **Docker not available for database tests:** the migration is tested in PGlite, an in-memory Postgres, so `npm test` needs no Docker.
> - **`db push` tried a local database:** newer Supabase CLIs default to the local stack; add `--remote` for the hosted project.
> - **`Cannot find package '@tokencast/core'`:** `node_modules` came from another copy; delete it and run `npm install` again.
> - **Formula drift:** core tests fail if the forecast drifts more than 25% from published DGX Spark and RTX 5090 numbers.
{.is-danger}

> **Useful Links**
>
> - Ollama API: https://github.com/ollama/ollama/blob/main/docs/api.md
> - Supabase CLI: https://supabase.com/docs/guides/local-development/cli/getting-started
> - Supabase Edge Functions: https://supabase.com/docs/guides/functions
> - Hugging Face Hub API: https://huggingface.co/docs/hub/api
{.is-info}

-----
