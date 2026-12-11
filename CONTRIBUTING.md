# Contributing to Tokencast

## ***Overview***

Every real number on Tokencast came from someone running one command. That is the most useful thing you can do.

| Way | What you do | Time |
|---|---|---|
| Measure your machine | `npx tokencast bench` with Ollama (or `--engine llama.cpp`) | 5 minutes |
| Measure a free Tesla T4 | **Copy & Edit** the [Kaggle notebook](https://www.kaggle.com/code/shivashanmugam21/tokencast-bench), then Save & Run All ([how](kaggle/README.md)) | 1 hour, hands-off |
| Add a machine or a model | Issue form, or a pull request (below) | 15 minutes |
| Improve the code | Fork, branch, `npm test`, pull request | — |

---

## ***Measure your machine***

```bash
ollama pull llama3.2:3b
npx tokencast fit llama3.1:8b     # check memory and disk before a bigger download
npx tokencast bench               # smallest models first, asks before sharing
```

> Plug a laptop in and use its performance mode; battery mode can halve the speed. Close games and heavy browser tabs.

| What happens | Why |
|---|---|
| One warm-up, then 3 timed answers at 4K context | The middle one counts, so one odd run can't move it |
| A model that would overflow RAM is skipped | Stops Windows filling C: with its page file; `--force` overrides |
| Sharing asks first | Shares GPU, driver, engine, model and speed; never prompts, files or your IP |
| A result far from the forecast is held | A person looks before it shows; open a "My run was held" issue if you want it checked sooner |

> Three machines on three different networks that agree within 15% make a setup **Verified**. Ask a friend with the same GPU.

---

## ***Adding a machine or a model by pull request***

1. Edit `packages/core/data/hardware.json` or `packages/core/data/models.json`. Each machine needs a spec-sheet source in the pull request description. Set `"listed": false` unless it's a common buyer choice in India; it appears on the site by itself once someone shares a run.
2. For a model, `npm run sync` fills in parameters and memory per token from Hugging Face (needs `HF_TOKEN`). Add its Ollama tags.
3. Run `npm run build:site`. It regenerates `site/js/data.js`, `supabase/functions/_shared/forecast.js` and `packages/cli/core/`.
4. Run `npm test`. The forecast tests fail if the formula drifts more than 25% from published measurements.
5. Commit everything, including the generated files. CI checks they are up to date.

---

## ***Tuning the formula***

```bash
npm run calibrate -- --file data/setup_stats.json
```

It compares every measured setup with today's forecast and only suggests a change when 2+ machines agree on 2+ models. See `docs/TECHNICAL.md` → Calibration.

---

## ***Rules for shared numbers***

> Shared runs are published as open data under **CC BY 4.0**. Don't share runs from machines modified to look like a different GPU, or from a pretend `--gpu` (the CLI never uploads those). Results far from the forecast are held for review, not deleted.

-----
