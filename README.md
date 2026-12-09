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
npm test             # formula, CLI, Hugging Face sync, database, upload checks, site cache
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
npm run build:site     # regenerates site/js/data.js and the server's copy of the formula
cd site && npx serve   # or open site/index.html
```

---

## ***Architecture***

Everything runs on free plans: Supabase for the database and the upload function, Cloudflare Pages for the website, GitHub Actions for tests and the keep-alive ping.

| Step | Where | What happens |
|---|---|---|
| 1. Measure | User's machine | `npx tokencast bench` times the local engine (Ollama today). Nothing leaves the machine unless the user says yes. |
| 2. Upload | Supabase Edge Function `submit-run` | Checks every field, works out the hardware from the GPU name itself, computes its own forecast and holds results more than 3× off it. Limits: 20 runs a day per machine, 40 per network. |
| 3. Store | Supabase `runs` table | Private (Row Level Security, no public policies). Keeps salted hashes of the device key and network, never the IP, prompt or answer. |
| 4. Summarise | `setup_stats` view | Median per machine + model + precision + engine. **Verified** = 3+ machines on 3+ networks within ±15% of the median. Spilled runs and held outliers are left out. |
| 5. Serve | Cloudflare Pages Function `/api/stats` | Caches the summary for 5 minutes, so visitors don't hit Supabase directly. |
| 6. Show | `site/js/live.js` | Reads `/api/stats` (or Supabase directly when run locally). Measured setups show their median with a Measured or Verified badge. |

> The keys in the website and the CLI are the Supabase **publishable** key, which can only read `setup_stats`. The service role key and `DEVICE_SALT` exist only as Supabase secrets. See `SECURITY.md`.

### Free-plan limits to watch

| Service | Limit | How Tokencast stays inside it |
|---|---|---|
| Supabase | Project pauses after 7 days without database activity | `.github/workflows/keep-alive.yml` reads the summary every 3 days. |
| Supabase | 5 GB egress, 500 MB database, 500,000 function calls a month | Site reads go through the 5-minute cache; one shared run is about 1 KB. |
| Cloudflare Pages | 500 builds a month; Functions share the Workers free quota of 100,000 requests a day | One build per push; if the quota runs out the site still works and shows estimates. |
| GitHub Actions | Scheduled workflows stop after 60 days without repository activity | Any commit restarts them; re-enable from the Actions tab if needed. |

---

## ***Database (Supabase)***

| Object | Purpose |
|---|---|
| `runs` table | One row per shared bench. Private. |
| `setup_stats` view | The public summary the website shows. |
| `submit-run` function | The only way in. Uses `supabase/functions/_shared/forecast.js`, generated from `packages/core` by `npm run build:site`. |
| Migrations | `…000000_runs.sql` creates everything; `…120000_hardening.sql` adds network hashes and the stricter Verified rule; `20261209120000_grants.sql` grants the function's rights; `20261209130000_reported_runs.sql` adds website (paste) runs and `reported_stats`. |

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
npm run cli -- config set api-url https://<your-project-ref>.supabase.co   # only for your own fork; the CLI already points at the public project
```

### After pulling new changes

```bash
npx supabase db push --remote                       # applies any new migration
npx supabase functions deploy submit-run --use-api  # redeploys the upload function
```

> The CLI uploads to the public Tokencast project by default. `config set api-url off` turns sharing off, `config set api-url default` turns it back on.

> Sharing always asks **"Share with Tokencast? (y/N)"** first. `--share` says yes in advance, `--no-share` says no. Runs with a pretend `--gpu` are never uploaded.

---

## ***Website (Cloudflare Pages)***

1. Cloudflare dashboard → **Workers & Pages** → Create → Pages → **Connect to Git** → pick this repository.
2. Framework preset **None**, build command **empty**, root directory **`site`**, build output directory **`.`**
3. Deploy. The site is at `https://<project>.pages.dev`; `site/functions/api/stats.js` becomes `/api/stats` automatically.
4. Optional: Custom domains → add your own domain.

> Every push to `main` redeploys the site. `site/_headers` adds basic security headers.

---

## ***Prices***

The forecast card shows real Indian prices, fetched through [SerpApi](https://serpapi.com) (free plan: 250 searches a month). Laptops and graphics cards are searched on **Flipkart and Amazon India**; the DGX Spark and RTX PRO 6000 on Google Shopping India. One refresh uses about 42 searches, so weekly stays inside the free plan.

| Step | What happens |
|---|---|
| Search | `RTX 5060 laptop`, `RTX 5060 Ti 16GB graphics card`, `NVIDIA DGX Spark`, in rupees |
| Filter | Keeps only listings that really are that GPU: an "RTX 5070" search ignores "RTX 5070 Ti" laptops, 8 GB versions of 16 GB cards, whole PCs and accessories. Drops imports (Ubuy, desertcart), prices converted from other currencies, refurbished stock and two-unit bundles. |
| Store | Lowest and typical (median) price, listing count and date, in `packages/core/data/prices.json` |
| Show | "from ₹1.3L · typical ₹1.35L · 4 listings · 8 Dec"; machines without enough listings keep the curated rough label |

```bash
SERPAPI_KEY=xxxx npm run prices              # refresh all machines, rebuild site data
node scripts/price-sync.js l5060 --dry-run   # look without writing
node scripts/price-sync.js --fresh --save-raw prices-raw   # start over, keep raw results to check the filters
```

> Weekly refresh: add the repository secret `SERPAPI_KEY` (GitHub → Settings → Secrets and variables → Actions). `.github/workflows/prices.yml` runs every Monday and commits the new prices, which redeploys the site.

---

## ***What's next***

| Item | Notes |
|---|---|
| Publish `npx tokencast` | One package: `cd packages/cli && npm publish`. The CLI carries its own copy of the formula (`packages/cli/core`, made by `npm run build:site`). |
| Cloud GPUs | Add T4, L4, A10G, L40S, A100, H100 and RTX 3090 to `hardware.json`, and a Cloud tab on the site. |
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
> - **Anyone can upload, so nothing the client says is trusted:** the server re-derives the hardware, checks the model family and uses its own forecast for outliers; Verified needs 3 networks, not just 3 device keys.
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
