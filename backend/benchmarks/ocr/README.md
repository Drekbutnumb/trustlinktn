# OCR benchmark images

What `scripts/ocr_benchmark.py` reads. Results and the recommendation: `docs/ocr-benchmark.md`.

```
cd backend
uv sync --extra ocr-paddle --inexact          # PaddleOCR (optional; without it only RapidOCR runs)
uv run python scripts/ocr_benchmark.py draw   # (re)draw drawn/
uv run python scripts/ocr_benchmark.py run    # both engines on everything in this folder
uv run python scripts/ocr_benchmark.py run --folder benchmarks/ocr/real --markdown real.md
```

`--engines rapid,paddle,paddle:<recognizer>[:<detector>]` compares other PaddleOCR models,
`--repeat 3` times each image three times, `--json file` keeps every number.

## drawn/ (generated, not committed)

27 screenshots drawn by the demo seed's own functions (`app/demo/art.py`: WhatsApp-like
chats, a receipt, a parcel tracking page, an Instagram-like profile), 22 different ones + 5
"reposted" copies (smaller, recompressed). Invented text in Derja (Arabizi and Arabic
script), Arabic and French, invented stores and people, ColisExpress (the demo's fictional
delivery company), phone numbers written in many ways (`22 123 456`, `+216 98 765 432`,
`0021650123789`, `73.456.789`, Arabic-Indic digits). Arabic is shaped and ordered right to left
as a phone shows it (Unicode bidi rules, so a number after Arabic words shows its groups in
reversed order, as on a phone). Next to each image, `<name>.txt` holds the exact text that was
drawn, in reading order: the "expected" text.

These are **drawn** screenshots: clean fonts, no phone UI noise, no photos of screens.
They show how each engine handles the scripts, not how it does on real evidence.

## real/ (yours, never committed)

Put the 20-30 real Tunisian screenshots here (any of `.png .jpg .jpeg .webp .bmp`).
For each one whose text you know, add a `.txt` with the same name: one line per line of text,
top to bottom, written as you read it (Arabic as written, not as drawn). Images without a
`.txt` are still timed and counted (characters, scripts, phone numbers read), only the
accuracy columns stay empty.

## Downloaded files

Nothing here is downloaded. PaddleOCR downloads its model files itself on first use, from
PaddlePaddle's official model host (Hugging Face organisation `PaddlePaddle`), into
`%USERPROFILE%\.paddlex\official_models\` (moved by `PADDLE_PDX_CACHE_HOME`). All are
Apache-2.0 (licence line of each model's README).

| model (folder) | used by | source | size |
| --- | --- | --- | --- |
| `PP-OCRv5_mobile_det` | `OCR_ENGINE=paddle` (default detector) | https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det (rev 0d63e78e) | 4.9 MB |
| `arabic_PP-OCRv5_mobile_rec` | `OCR_ENGINE=paddle` (default recognizer) | https://huggingface.co/PaddlePaddle/arabic_PP-OCRv5_mobile_rec (rev 33d91636) | 8.2 MB |
| `latin_PP-OCRv5_mobile_rec` | benchmark comparison only | https://huggingface.co/PaddlePaddle/latin_PP-OCRv5_mobile_rec (rev ab2cd5cc) | 8.2 MB |
| `arabic_PP-OCRv3_mobile_rec` | benchmark comparison only | https://huggingface.co/PaddlePaddle/arabic_PP-OCRv3_mobile_rec (rev 2feba5ee) | 9.1 MB |
| `PP-OCRv5_server_det` | benchmark comparison only | https://huggingface.co/PaddlePaddle/PP-OCRv5_server_det (rev ca867c89) | 88.4 MB |
| `PP-OCRv5_server_rec` | not used (PaddleOCR's default for Chinese, fetched once while testing) | https://huggingface.co/PaddlePaddle/PP-OCRv5_server_rec (rev b26c3587) | 85.2 MB |

Each folder holds `inference.pdiparams` (the weights), `inference.json` (the network),
`inference.yml` / `config.json` (settings, character list) and the model card `README.md`.
Only the first two rows are needed; the others (about 190 MB) can be deleted.
