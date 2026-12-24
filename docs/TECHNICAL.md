# Tokencast · Technical guide

## ***Overview***

Tokencast forecasts how fast an AI model writes on a machine, in tokens per second (tok/s), and replaces the forecast with real runs shared by owners.

| Part | Folder | What it does |
|---|---|---|
| Core formula | `packages/core` | The one formula, plus the curated data: `hardware.json`, `models.json`, `calibration.json`, `prices.json`. |
| CLI | `packages/cli` | `npx tokencast`: detects the GPU, forecasts every model, checks a model fits before you download it, measures real speed with Ollama or llama.cpp, asks before sharing. |
| Database | `supabase` | The `runs` table, the public `setup_stats` summary and the `submit-run` upload function. |
| Website | `site` | The 3D scroll site, `about.html`, and the `/api/stats` cache function. |
| Kaggle | `kaggle` | A notebook that measures 9 models on a free Tesla T4, or the big ones on both cards. |
| Open data | `data` | The public summary as JSON and CSV, exported weekly. |
| Scripts | `scripts` | Site build (copies the core into the site, CLI and server), Hugging Face sync, price sync, open-data export, calibration report. |

> The formula in one line: to write each token, the machine reads the model's active weights once. So **speed ≈ usable memory bandwidth ÷ bytes read per token**, plus a small fixed cost per token.

---

## ***How a number is born***

| Step | Example: RTX 5060 Laptop + Llama 3.1 8B, 4-bit, 4K context |
|---|---|
| Bytes per token | 8 B params × 0.6 bytes + half the conversation cache ≈ 5.07 GB |
| Usable bandwidth | 384 GB/s × 0.7 = 269 GB/s |
| Time per token | 5.07 ÷ 269 = 18.9 ms, + 0.5 ms fixed cost |
| Forecast | 1 ÷ 0.0194 s ≈ **51.7 tok/s** |
| Measured | `tokencast bench`: a warm-up, then 3 answers of 256 tokens, the median kept: **51.5 tok/s** (CLI 0.2, a short question; since 0.3 the bench fills half the conversation first) |

| Weather | Meaning |
|---|---|
| ☀️ Clear | The model fits in GPU memory. Full speed. |
| ⛅ Cloudy | Part of it spills into system RAM. The spilled part is read at RAM speed. |
| ⛈️ Storm | Doesn't fit even with RAM. It won't load. |

| Badge | Meaning |
|---|---|
| Estimate | Only the formula. |
| Measured | At least one run from `tokencast bench`. The site shows the median, the number of runs and machines, and the range once machines disagree. |
| Verified | 3+ machines on 3+ networks within ±15% of the median. Never on cloud GPUs. |

> **Median, simply:** line up all the measured speeds and take the middle one. If five people get 41, 42, 43, 44 and 90 (a broken run), the median is 43. One odd result can't drag it.

---

## ***Calibration***

`packages/core/data/calibration.json` holds the tuning knobs. `default` applies everywhere, `classes.<category>` overrides it for a GPU class (`laptop`, `desktop`, `workstation`, `cloud` in `hardware.json`), and `hardware.<id>` overrides both for one machine. A card nobody has measured borrows the timing of its class.

| Knob | Default | What it means |
|---|---|---|
| `bandwidthEfficiency` | 0.7 | Share of the spec-sheet memory speed real engines reach |
| `overheadMs` | 0.5 | Fixed cost per token (kernel launches, sampling). Implied 0.5 ms on both an RTX 5060 Laptop and a desktop RTX 5090. The old 3 ms capped every forecast at 333 tok/s. |
| `moeOverheadMs` | 2.75 | Extra fixed cost per token for MoE models (expert routing). From RTX 5090 + gpt-oss-20b and DGX Spark + gpt-oss-120b/20b. |
| `engineMemoryGB` | 1.2 | Memory the engine needs beside the model |
| `ramBandwidthGBs` | 60 | Speed for the part that spills into system RAM |
| `moeEfficiency` | 1 | Share of the GPU road MoE models keep (expert routing costs some cards speed) |

| Machine | Override | Why |
|---|---|---|
| Class `cloud` | 3 ms per token, no extra MoE cost | The Kaggle T4 (70 W cap, slow 4-core VM) implies ~3 ms per token; its MoE slowdown is in `moeEfficiency`. |
| Tesla T4, 2× Tesla T4 | RAM 20 GB/s, engine 0.5 GB, MoE 0.48; usable memory 96% | Two Kaggle sessions, Dec 2026. Dense models that fit matched the default formula; MoE models ran at about half speed; the 4-core Kaggle VM moves spilled layers at ~20 GB/s. Both sessions hit the 70 W power cap (700–930 MHz instead of 1,590), never a heat limit. |

> Only tune from at least two independent sessions. One T4 session ran 15–50% slower than the other on the same models; it was a different physical card.

```bash
npm run calibrate -- --file data/setup_stats.json   # or without --file for the live numbers
npm run calibrate -- --write                         # save the suggestions
```

The report lists every measured setup against today's forecast and suggests a per-machine `bandwidthEfficiency` only when 2+ machines agree within 15% on 2+ models that fit on the card.

---

## ***Setup***

Needs **Node.js 18.17 or newer**.

```bash
npm install          # links the core into the CLI, installs the test database
npm test             # formula, CLI, Hugging Face sync, prices, database, upload checks, site cache
```

### CLI from the repo

```bash
npm run cli                       # detect your GPU and forecast every model
npm run cli -- --gpu l5090        # pretend you have a different GPU (never shared)
npm run cli -- bench              # measure the Ollama models you have pulled
npm run cli -- bench llama3.1:8b  # measure one model
npm run cli -- fit gpt-oss:20b    # will it fit? download size, memory, free RAM and disk
npm run cli -- bench --engine llama.cpp --url 127.0.0.1:8080   # measure the model in llama-server
npm run cli -- bench --gpus all   # several identical cards as one machine (Kaggle 2x T4)
npm run cli -- history            # your past runs (saved in ~/.tokencast)
```

> `--share` says yes to sharing in advance (needed in notebooks), `--no-share` says no. `config set api-url off` turns sharing off; `config set api-url default` turns it back on.

| Safety in `bench` | What it does |
|---|---|
| Memory check | Before loading, compares what the model needs with the card, free RAM and free space on the system drive; skips the model when RAM would overflow into the page file (`--force` overrides) |
| After loading | Stops if free RAM falls under 1 GB |
| Order | Smallest models first; each is unloaded before the next |
| Engine errors | Turned into one sentence and a next step; two crashes in a row stop the bench |

### Rebuild generated files

```bash
npm run build:site
```

It regenerates `site/js/data.js`, `supabase/functions/_shared/forecast.js` and `packages/cli/core/` from `packages/core`. CI fails if they are out of date.

### Refresh model facts from Hugging Face

```bash
$env:HF_TOKEN="hf_xxx"               # PowerShell
npm run sync -- --dry-run
npm run sync
```

---

## ***Architecture***

```mermaid
flowchart LR
  A["Your machine<br/>tokencast bench"] -->|"one run, ~1 KB"| B["Supabase<br/>submit-run"]
  B --> C[("runs<br/>private")]
  C --> D["setup_stats<br/>public summary"]
  D --> E["Cloudflare<br/>/api/stats · 5 min cache"]
  E --> F["tokencast.fyi"]
```

| Step | Where | What happens |
|---|---|---|
| 1. Measure | User's machine | `tokencast bench` times Ollama. Nothing leaves the machine unless the user says yes. |
| 2. Upload | Edge Function `submit-run` | Checks every field, works out the hardware from the GPU name and the model from the tag or GGUF file name, computes its own forecast and holds runs over 3× faster or under ¼ of it (the first run of a setup: outside 0.5×–1.6×). Refuses blocked machines and networks. 20 runs a day per machine, 40 per network. |
| 3. Store | `runs` table | Row Level Security with no public policies. Salted hashes of the device key and network; never the IP, prompt or answer. |
| 4. Summarise | `setup_stats` view | Median, run count, machines, min/max, lowest GPU share, per machine + model + precision + engine. Partly-in-RAM runs are left out, except on cloud machines. |
| 5. Serve | Pages Function `/api/stats` | Caches the summary for 5 minutes. |
| 6. Show | `site/js/live.js` | Measured machines come first; listed machines without runs show labelled estimates. |

> The website and CLI only hold the Supabase **publishable** key, which can read the summaries and nothing else. See `SECURITY.md`.

### Share pictures

`site/js/share.js` draws a 1200×630 PNG in the browser: the night forecast card, or the blue "I measured this" card. No server is involved.

| Where | What happens |
|---|---|
| Phone | "Share this forecast" opens the phone's share sheet with the picture attached (Web Share API with files). |
| Computer | A sheet shows the picture with Copy image, Download image, Post on X, LinkedIn, WhatsApp and Copy link. X and LinkedIn links can't carry a picture, so the image is copied or downloaded and added to the post. |
| After `bench --share` | The CLI prints `https://tokencast.fyi/?hw=…&md=…&q=…&me=<tok/s>&fc=<forecast>#mine`. The page opens the owner's card, then puts the plain forecast link in the address bar. |

> The `me` number in the link is what the owner's CLI measured; the card says "I measured this", and it never changes the site's data.

### Visitor count

`site/functions/api/visits.js` asks Cloudflare Web Analytics for visits in the last 30 days and caches the answer for an hour. The site shows it once there are 10 or more visits (`MIN_VISITS` in `app.js`). It needs three settings in the Pages project (Settings → Variables and secrets):

| Name | Type | Value |
|---|---|---|
| `CF_API_TOKEN` | Secret | API token with only **Account → Account Analytics → Read** |
| `CF_ACCOUNT_ID` | Text | Your account ID (Workers & Pages overview, right side) |
| `CF_SITE_TAG` | Text | Web Analytics → tokencast.fyi; the `siteTag` value in the page address |

Without them the count stays hidden.

### Which machines the site shows

`hardware.json` knows every supported GPU, so the CLI and server can match any run. Machines with `"listed": true` (about ten popular buyer choices in India) always show on the site; the others appear automatically once someone shares a run from one.

### Free-plan limits

| Service | Limit | How Tokencast stays inside it |
|---|---|---|
| Supabase | Pauses after 7 days without activity | `keep-alive.yml` reads the summary every 3 days |
| Supabase | 5 GB egress, 500 MB database, 500k function calls a month | Site reads go through the 5-minute cache; one run is about 1 KB |
| Cloudflare Pages | 500 builds a month; 100k Function requests a day | One build per push; if the quota runs out the site still shows estimates |
| SerpApi | 250 searches a month | One refresh of the listed machines is about 20 searches, weekly |
| GitHub Actions | Scheduled workflows stop after 60 days without commits | Any commit restarts them |

---

## ***Database (Supabase)***

| Migration | What it adds |
|---|---|
| `20261208000000_runs.sql` | `runs` table, `setup_stats` view |
| `20261208120000_hardening.sql` | Network hashes; Verified needs 3 networks |
| `20261209120000_grants.sql` | Rights for the upload function |
| `20261209130000_reported_runs.sql` | `source` column, `reported_stats` (website pastes, now switched off) |
| `20261213000000_show_spilled_runs.sql` | Laptop and desktop runs that spilled into RAM show when no run of that setup fit on the card |
| `20261210180000_cloud_and_range.sql` | `cloud_hardware` list; cloud machines never Verified, partly-in-RAM cloud runs count; `min_vram_share`, `cloud` columns |
| `20261211090000_review_and_cleanup.sql` | `review_queue`, `blocked`, `approve_run` / `hide_run` / `block_device` / `block_network` (owner only); drops `reported_stats`; adds 2× T4 to the cloud list |
| `20261211160000_advisor_fixes.sql` | Security Advisor: `setup_stats` becomes a security-invoker view over `private.setup_stats_rows()`; review functions get a fixed `search_path`; `source` can only be `cli` |

> Reviewing held runs: see `SECURITY.md`.

```bash
npx supabase login
npx supabase link --project-ref <20-letter ref>
npx supabase db push
npx supabase secrets set DEVICE_SALT=<long random text>
npx supabase functions deploy submit-run --use-api
```

> After pulling changes: `db push`, then `functions deploy submit-run --use-api`.

---

## ***Website (Cloudflare Pages)***

| Setting | Value |
|---|---|
| Create | Workers & Pages → Create → **Pages** → Connect to Git (not the Worker flow) |
| Build command | empty |
| Root directory | `site` |
| Build output | `.` |

Every push to `main` redeploys. The site answers on **tokencast.fyi** (registered at Cloudflare, `www` redirects to it) and on `tokencast.pages.dev`. `site/functions/api/stats.js` becomes `/api/stats`; `site/_headers` adds security headers.

---

## ***Prices***

Real Indian prices through [SerpApi](https://serpapi.com): Flipkart and Amazon India for laptops and cards, Google Shopping India for workstations. Filters keep only listings that really are that GPU (no "Ti" in a non-Ti search, no imports, refurbished stock or bundles). Stored as lowest and typical price in `prices.json`.

```bash
$env:SERPAPI_KEY="xxxx"; npm run prices
node scripts/price-sync.js l5060 --dry-run
```

> The weekly GitHub Action needs the `SERPAPI_KEY` repository secret.

---

## ***GitHub Actions***

| Workflow | When | What |
|---|---|---|
| `test.yml` | Every push and pull request | `npm test` and the generated-files check |
| `keep-alive.yml` | Every 3 days | Reads the summary so Supabase doesn't pause |
| `prices.yml` | Mondays | Refreshes prices, commits `prices.json` and `data.js` |
| `open-data.yml` | Tuesdays | Exports `data/setup_stats.json` and `.csv` (open data and backup) |
| `release-cli.yml` | A merge to `main` that changes the CLI version | Tests, then creates the `cli-vX.Y.Z` tag and GitHub release from `packages/cli/CHANGELOG.md` and starts `publish-cli.yml` |
| `publish-cli.yml` | Started by `release-cli.yml`, or a `cli-v*` tag pushed by hand | Tests, then publishes the CLI to npm with provenance |

---

## ***Kaggle (Tesla T4)***

`kaggle/tokencast-t4.ipynb` installs Ollama, Node and Tokencast, then measures 9 models on **one** T4 (`CUDA_VISIBLE_DEVICES=0`): biggest first, a cool-down to 55 °C before each, and a GPU log every second (temperature, clock, power, throttle reason). Run it with **Save Version → Save & Run All**, then download `t4-summary.csv` from Output.

Set `GPUS = 2` in the first cell to measure both cards as one machine ("2× Tesla T4"), with the models too big for one card. The CLI then runs with `--gpus all`.

---

> **Issues Faced & Resolutions**
>
> - **Cloudflare opened the Worker flow:** a Worker can't run `site/functions`; use Create → Pages.
> - **`npm publish` gave E404:** the npm login had expired; `npm login` again.
> - **New version not found right after publishing:** npm's local cache; `--prefer-online`.
> - **T4 slower than forecast in session 1:** a slow physical card; session 2 matched. Each Kaggle session is a different card.
> - **MoE "99% on GPU" but GPU idle:** Ollama's GPU share doesn't tell the whole story for MoE on the T4; the GPU log did.
> - **`db push` tried a local database:** link the project first, or add `--remote` on older CLIs.
> - **Anyone can upload:** the server re-derives the hardware, checks the model, uses its own forecast for outliers, holds first runs outside 0.5×–1.6×, and Verified needs 3 networks.
> - **gpt-oss:20b filled a laptop's C: drive:** 13 GB on an 8 GB card with 16 GB RAM overflowed into the Windows page file. `bench` now checks RAM and disk first; `fit` checks before downloading.
> - **"CUDA error: shared object initialization failed":** Ollama's engine crashed after the earlier overflow; restart Ollama or the computer. The CLI now says so in plain words.
{.is-danger}

> **Useful Links**
>
> - Ollama API: https://github.com/ollama/ollama/blob/main/docs/api.md
> - Supabase CLI: https://supabase.com/docs/guides/local-development/cli/getting-started
> - Cloudflare Pages Functions: https://developers.cloudflare.com/pages/functions/
> - Kaggle notebooks: https://www.kaggle.com/docs/notebooks
{.is-info}

-----
