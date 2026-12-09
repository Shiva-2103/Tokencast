# tokencast

How fast will AI models run on your GPU? `tokencast` forecasts every popular open model for your machine in seconds, then measures the real speed with Ollama and, if you say yes, shares it with [Tokencast](https://github.com/Shiva-2103/tokencast) so the next buyer knows before they spend.

```bash
npx tokencast            # detect your GPU and forecast every model
npx tokencast bench      # measure the Ollama models you have, then ask before sharing
```

## What you need

- Node.js 18.17 or newer
- An NVIDIA GPU (Macs come later)
- [Ollama](https://ollama.com/download) with at least one model, for example `ollama pull llama3.2:3b`

## Commands

| Command | What it does |
|---|---|
| `tokencast` | Finds your GPU and forecasts every model: clear (fits), cloudy (spills into RAM, slow) or storm (won't load) |
| `tokencast bench [model…]` | One warm-up, then 3 timed answers per model; keeps the median |
| `tokencast history` | Your past runs, saved in `~/.tokencast` |
| `tokencast config` | Shows settings; `config set api-url off` turns sharing off |

Flags: `--gpu <name>` to forecast another card, `--bits 4|8|16`, `--ctx <tokens>`, `--share` / `--no-share`, `--json`.

## What sharing sends

Only when you say yes: GPU name and driver, engine version, model, precision and the measured speeds. Never prompts, answers, files or your IP address. Shared numbers are published as open data (CC BY 4.0).

Source, issues and how to add a GPU or model: [github.com/Shiva-2103/tokencast](https://github.com/Shiva-2103/tokencast). MIT licence.
