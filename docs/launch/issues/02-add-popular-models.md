The model list has 12 models. People often ask about a few more.

**Task:** add these to `packages/core/data/models.json`:

| id | Model | Ollama tag |
|---|---|---|
| `p14` | Phi-4 14B | `phi4:14b` |
| `d7` | DeepSeek-R1 Distill Qwen 7B | `deepseek-r1:7b` |
| `c7` | Qwen2.5-Coder 7B | `qwen2.5-coder:7b` |

**How:**
1. Copy an existing entry (for example `l8`). Fill in `name`, `hf` (the Hugging Face repo), `totalB` and `activeB` (billions of parameters; the same for dense models), `kvKBPerToken` (from the model's config: layers × KV heads × head size × 2 × 2 bytes ÷ 1024) and the `ollama` tags.
2. Add a short `use` line, for example "Coding" or "Reasoning".
3. Run `npm run build:site` then `npm test`, and commit the generated files too. Show your `kvKBPerToken` working in the pull request (or run `npm run sync` with an `HF_TOKEN` to fill it in).

Read first: [CONTRIBUTING.md](../../CONTRIBUTING.md). Ask anything in the comments.
