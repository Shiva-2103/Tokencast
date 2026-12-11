# Tokencast · free Tesla T4 benchmark

**Run it on Kaggle:** [kaggle.com/code/shivashanmugam21/tokencast-bench](https://www.kaggle.com/code/shivashanmugam21/tokencast-bench)

No GPU at home? Kaggle lends you a Tesla T4 for free. This notebook measures how fast 9 open models write on it (tokens per second) and shares the numbers with [Tokencast](https://tokencast.pages.dev), so buyers can see real speeds instead of guesses.

| | |
|---|---|
| **Time** | About 1–1.5 hours, hands-off |
| **Cost** | Free. It uses *your* Kaggle GPU quota (about 30 hours a week), never anyone else's |
| **You need** | A Kaggle account with a verified phone number (for GPU and internet) |
| **Shared** | GPU name, driver, Ollama version, model, speed. No prompts, no files, no account details |

## How to run

1. Open the notebook and press **Copy & Edit**. The copy is yours; running it doesn't touch the original.
2. Right panel → **Session options**: Accelerator **GPU T4 x2**, Internet **On**.
3. **Save Version → Save & Run All (Commit)**. It runs in the background; you can close the tab.
4. When it finishes, open the version → **Output** → `t4-summary.csv` has your results.

## What it measures

| Models | Why |
|---|---|
| Llama 3.2 3B, Llama 3.1 8B, Gemma 3 12B, Qwen3 14B | Fit on one T4: pure GPU speed |
| gpt-oss-20b, Qwen3 30B-A3B | MoE models, which run slower on older cards |
| Mistral Small 24B, Gemma 3 27B, Qwen3 32B | Too big for 16 GB: part runs from RAM |

Biggest model first, a cool-down to 55 °C before each, and a GPU log every second (temperature, clock, power, throttle reason).

> Set `GPUS = 2` in the first cell to measure both T4s as one machine ("2× Tesla T4") with the models too big for one card.

> Each Kaggle session is a different physical card, so T4 results stay **Measured**, never **Verified**: one person could otherwise look like three machines.
