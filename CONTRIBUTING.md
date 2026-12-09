# Contributing to Tokencast

## ***Overview***

There are three ways to help, from easiest to most involved.

| Way | What you do |
|---|---|
| Share a measurement | Run `npx tokencast bench --share` on your machine. Three machines on three different networks that agree make a setup **Verified**. |
| Add a machine or a model | Open an issue with the *Add a machine* or *Add a model* form, or send a pull request (below). |
| Improve the code | Fork, branch, `npm test`, pull request. |

---

## ***Adding a machine or a model by pull request***

1. Edit `packages/core/data/hardware.json` or `packages/core/data/models.json`. Each machine needs a spec-sheet source in the pull request description.
2. For a model, `npm run sync` fills in parameters and memory per token from Hugging Face (needs `HF_TOKEN`).
3. Run `npm run build:site`. It regenerates `site/js/data.js`, `supabase/functions/_shared/forecast.js` and `packages/cli/core/` from the data files.
4. Run `npm test`. The forecast tests fail if the formula drifts more than 25% from published measurements.
5. Commit everything, including the generated files. CI checks they are up to date.

---

## ***Rules for shared numbers***

> Shared runs are published as open data under **CC BY 4.0**. Don't share runs from machines you've modified to look like a different GPU. Results far from the forecast are held for review, not deleted.

-----
