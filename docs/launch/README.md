# Launch kit

| File | What it is |
|---|---|
| `tokencast-launch.gif` | 12-second film as a GIF, used at the top of the main README |
| `tokencast-launch.mp4` / `-sound.mp4` | 12-second launch film, silent and with sound (1920×1080) |
| `tokencast-community.mp4` / `-sound.mp4` | 25-second community film, silent and with sound |
| `social-preview.png` | 1280×640 image for GitHub's social preview (Settings → General → Social preview) |
| `issues/` | Three "good first issue" texts, ready to open |
| `src/` | The HTML, render and sound scripts behind both films |

## One-time GitHub setup

With the GitHub CLI (`gh auth login` first), from the repo folder:

```bash
gh repo edit Shiva-2103/Tokencast \
  --description "Know the speed before you spend: tokens/sec forecasts for AI models on laptops, GPUs and free cloud, checked against real runs." \
  --homepage https://tokencast.fyi \
  --add-topic llm --add-topic ollama --add-topic local-llm --add-topic gpu \
  --add-topic benchmark --add-topic tokens-per-second --add-topic india --add-topic open-data

gh label create "good first issue" --color 7057ff --force
gh issue create --title "Add RTX 30-series desktop cards (3060 Ti, 3070, 3080, 3090)" --label "good first issue" --body-file docs/launch/issues/01-add-rtx-30-cards.md
gh issue create --title "Add Phi-4, DeepSeek-R1 7B and Qwen2.5-Coder 7B to the model list" --label "good first issue" --body-file docs/launch/issues/02-add-popular-models.md
gh issue create --title "Translate the quick start into Hindi, Tamil or another Indian language" --label "good first issue" --body-file docs/launch/issues/03-readme-in-hindi-tamil.md
```

Social preview: Settings → General → Social preview → Edit → upload `docs/launch/social-preview.png`.
