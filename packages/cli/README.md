# tokencast

How fast will AI models run on your GPU? `tokencast` forecasts every popular open model for your machine in seconds, then measures the real speed with Ollama and, if you say yes, shares it with [Tokencast](https://github.com/Shiva-2103/tokencast) so the next buyer knows before they spend.

```bash
npx tokencast                  # detect your GPU and forecast every model
npx tokencast fit gpt-oss:20b  # will it fit? memory and disk, before you download
npx tokencast bench            # measure the Ollama models you have, then ask before sharing
```

## What you need

- Node.js 18.17 or newer
- An NVIDIA GPU (Macs come later)
- [Ollama](https://ollama.com/download) with at least one model, for example `ollama pull llama3.2:3b`, or a running `llama-server` from llama.cpp

## Commands

| Command | What it does |
|---|---|
| `tokencast` | Finds your GPU and forecasts every model: clear (fits), cloudy (spills into RAM, slow) or storm (won't load) |
| `tokencast fit <model>` | Download size, memory needed, free RAM and disk, forecast and a verdict, before you pull anything |
| `tokencast bench [model…]` | One warm-up, then 3 timed answers per model; keeps the median. Smallest models first |
| `tokencast bench --engine llama.cpp` | Measures the model loaded in `llama-server` (`--url` if it isn't on 127.0.0.1:8080) |
| `tokencast history` | Your past runs, saved in `~/.tokencast` |
| `tokencast config` | Shows settings; `config set api-url off` turns sharing off |

After `bench --share`, the CLI prints a link to a picture card of your run ("My RTX 5060 Laptop ran Llama 3.1 8B at 51.5 tok/s"), ready to post on X or LinkedIn.

Flags: `--gpu <name>` to forecast another card, `--bits 4|5|6|8|16`, `--ctx <tokens>`, `--fill <share>`, `--force`, `--share` / `--no-share`, `--json`.

- **Conversation length is real.** `bench` fills the conversation to half of `--ctx` (default 4K) before timing, because speed falls as the conversation grows. `--fill 0` times a short question only. Each run records `ctx`, `fill` and the actual `promptTokens`.
- **Precision comes from the name.** `fit Qwen3-32B-Q6_K.gguf` sizes a 6-bit file; a clash with `--bits` is an error, never a silent 4-bit guess.
- **Fits now, not just on an idle card.** `fit` and `bench` read free graphics memory from `nvidia-smi` and count models Ollama can unload as reclaimable.
- **Failures fail.** `bench --json` lists every model as `ok`, `skipped` or `failed` with a reason, and exits 1 when nothing was measured or a model you named failed. Embedding models are skipped before loading.

## Safe on small machines

Before loading a model, `bench` checks free RAM and free space on the system drive. A model bigger than the graphics card spills into RAM; if RAM runs out too, Windows grows its page file on C: and can fill the disk. When that's likely, the model is skipped with the reason (`--force` loads it anyway). Each model is unloaded before the next one starts, and if the engine crashes twice in a row the bench stops and says what to try.

## What sharing sends

Only when you say yes: GPU name and driver, engine version, model, precision and the measured speeds. Never prompts, answers, files or your IP address. Shared numbers are published as open data (CC BY 4.0).

Source, issues and how to add a GPU or model: [github.com/Shiva-2103/tokencast](https://github.com/Shiva-2103/tokencast). MIT licence.
