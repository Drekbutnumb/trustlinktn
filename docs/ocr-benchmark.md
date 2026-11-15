# OCR benchmark: RapidOCR against PaddleOCR

*2026-10-08. Final-touches item "PaddleOCR engine behind `services/ocr.py` + benchmark".
Script: `backend/scripts/ocr_benchmark.py`; images: `backend/benchmarks/ocr/` (README there).*

> **These are drawn screenshots**, made by the demo seed's own drawing functions, not real
> evidence. They show how each engine handles Arabic script, Arabizi, French and phone
> numbers; they do not show how it handles real phone screenshots (other fonts, emoji,
> status bars, photos of screens, blur). **The 20-30 real Tunisian screenshots are for you to
> add** to `backend/benchmarks/ocr/real/` (with a `.txt` of their text when you know it),
> then run `uv run python scripts/ocr_benchmark.py run`. Decide the default engine on those.

## What was compared

| engine | what it is | setting |
| --- | --- | --- |
| `rapid` (today's default) | RapidOCR (1.4 when measured, 3.10 with OpenVINO since 2026-11-15, same output): PaddleOCR's older PP-OCRv4 Chinese/English models | `OCR_ENGINE=rapid` |
| `paddle` | PaddleOCR 3.4.1 (paddlepaddle 3.2.2, CPU): detector `PP-OCRv5_mobile_det` + recognizer `arabic_PP-OCRv5_mobile_rec` (Arabic letters, Latin letters with French accents, digits) | `OCR_ENGINE=paddle` |
| `paddle:latin…` | same detector, Latin recognizer (no Arabic) | comparison only |
| `paddle:…server_det` | Arabic recognizer with the big server detector | comparison only |

27 images (22 different screenshots + 5 "reposted" copies, smaller and recompressed):
WhatsApp-like chats in Arabizi, French, Arabic script and mixed, receipts, parcel tracking
pages, Instagram-like profiles (`app/demo/art.py`). Arabic is shaped and laid out right to
left with the Unicode bidi rules, as a phone shows it (checked against python-bidi). Every
image has its exact text next to it.

**Measures** (per image and in total): time per image (after loading, mean of 3 reads),
characters read, Arabic / Latin / digits read, phone numbers read (the project's rules,
`ocr.phones_in_text`) and how many are the right ones; accuracy = 1 - edit distance / length
between expected and read text (reading order, spaces ignored, lowercase): **acc** on
everything, **ar** on Arabic letters only, **lat** on Latin letters only, **dig** on digits
only; **words** = share of expected words read as separate words (spaces count here).

Machine: AMD Ryzen 7 5800X (8 cores), 32 GB, Windows 10, CPU only.

## Results

### Totals

| engine | ms/image | chars | arabic | latin | digits | phones read | phones right | acc | ar | lat | dig | words |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `rapid` | 324 | 2293 | 0 | 1655 | 489 | 21 | 16/22 +5 wrong | 81% | 0% | 94% | 91% | 34% |
| `paddle` | 297 | 2535 | 392 | 1535 | 447 | 16 | 16/22 | **96%** | **97%** | 98% | 90% | **90%** |
| `paddle` + Latin recognizer | 296 | 2179 | 0 | 1557 | 477 | 19 | 16/22 +3 wrong | 82% | 0% | 100% | 92% | 84% |
| `paddle` + server detector | 701 | 2550 | 393 | 1551 | 446 | 17 | 17/22 | 96% | 94% | 99% | 90% | 91% |

"+5 wrong" = numbers read that are not in the image (valid-looking Tunisian numbers).

### By kind of screenshot (`rapid` / `paddle`)

| kind | ms/image | acc | ar | lat | dig | words | phones right |
| --- | --- | --- | --- | --- | --- | --- | --- |
| chat, Arabic script | 312 / 289 | 22% / 91% | 0% / 99% | 0% / 100% | 59% / 59% | 14% / 75% | 0/4 +3 wrong / 1/4 |
| chat, Arabizi | 410 / 347 | 100% / 100% | - | 100% / 100% | 100% / 99% | 32% / 99% | 4/4 / 3/4 |
| chat, French | 364 / 347 | 97% / 99% | - | 96% / 98% | 100% / 100% | 26% / 95% | 3/3 / 3/3 |
| chat, mixed | 302 / 297 | 76% / 87% | 0% / 93% | 94% / 88% | 97% / 95% | 29% / 89% | 4/4 / 4/4 |
| profile | 363 / 363 | 89% / 96% | 0% / 88% | 93% / 99% | 90% / 87% | 46% / 87% | 3/5 +2 wrong / 3/5 |
| receipt | 264 / 208 | 93% / 99% | 0% / 100% | 93% / 99% | 100% / 100% | 43% / 95% | 2/2 / 2/2 |
| tracking | 230 / 202 | 93% / 99% | 0% / 100% | 94% / 98% | 100% / 100% | 71% / 93% | 0/0 / 0/0 |

### Clean against reposted copies

| copy | engine | ms/image | acc | ar | lat | dig | words | phones right |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| clean | `rapid` | 323 | 83% | 0% | 94% | 93% | 35% | 13/17 +3 wrong |
| reposted | `rapid` | 327 | 73% | 0% | 92% | 86% | 28% | 3/5 +2 wrong |
| clean | `paddle` | 308 | 97% | 98% | 99% | 92% | 93% | 14/17 |
| reposted | `paddle` | 248 | 90% | 92% | 94% | 80% | 78% | 2/5 |

### Per image

| image | `rapid` acc | ar | phones | `paddle` acc | ar | phones |
| --- | --- | --- | --- | --- | --- | --- |
| chat-arabic-01-reposted | 20% | 0% | 0/1 +1 | 88% | 96% | 0/1 |
| chat-arabic-01 | 20% | 0% | 0/1 +1 | 91% | 100% | 0/1 |
| chat-arabic-02 | 22% | 0% | 0/1 | 94% | 100% | 0/1 |
| chat-arabic-03 | 26% | 0% | 0/1 +1 | 94% | 100% | 1/1 |
| chat-arabizi-01-reposted | 100% | - | 1/1 | 99% | - | 0/1 |
| chat-arabizi-01 | 100% | - | 1/1 | 100% | - | 1/1 |
| chat-arabizi-02 | 100% | - | 1/1 | 100% | - | 1/1 |
| chat-arabizi-03 | 100% | - | 1/1 | 100% | - | 1/1 |
| chat-french-01 | 98% | - | 1/1 | 98% | - | 1/1 |
| chat-french-02 | 97% | - | 1/1 | 99% | - | 1/1 |
| chat-french-03 | 97% | - | 1/1 | 99% | - | 1/1 |
| chat-mixed-01-reposted | 80% | 0% | 1/1 | 73% | 88% | 1/1 |
| chat-mixed-01 | 80% | 0% | 1/1 | 80% | 88% | 1/1 |
| chat-mixed-02 | 83% | 0% | 1/1 | 100% | 100% | 1/1 |
| chat-mixed-03 | 61% | 0% | 1/1 | 94% | 94% | 1/1 |
| profile-01 | 98% | - | 1/1 | 100% | - | 1/1 |
| profile-02-reposted | 71% | 0% | 0/1 +1 | 86% | 80% | 0/1 |
| profile-02 | 70% | 0% | 0/1 +1 | 90% | 95% | 0/1 |
| profile-03 | 98% | - | 1/1 | 98% | - | 1/1 |
| profile-04 | 99% | - | 1/1 | 100% | - | 1/1 |
| receipt-01-reposted | 96% | - | 1/1 | 99% | - | 1/1 |
| receipt-01 | 96% | - | 1/1 | 99% | - | 1/1 |
| receipt-02 | 81% | 0% | 0/0 | 100% | 100% | 0/0 |
| receipt-03 | 95% | - | 0/0 | 98% | - | 0/0 |
| tracking-01 | 100% | - | 0/0 | 100% | - | 0/0 |
| tracking-02 | 80% | 0% | 0/0 | 100% | 100% | 0/0 |
| tracking-03 | 96% | - | 0/0 | 96% | - | 0/0 |

### Cost

| | `rapid` | `paddle` |
| --- | --- | --- |
| time per screenshot (540 x 960, warm) | ~0.32 s | ~0.30 s |
| first read in a fresh process (import + models) | ~1 s | ~6 s |
| memory once loaded | +120 MB | +480 MB |
| install | in the main environment (rapidocr 32 MB + openvino 178 MB, onnxruntime shared; models 16 MB in `app/assets/models/ocr`) | optional extra, ~460 MB (paddle 361 MB) + 13 MB of models |

## What this shows

1. **Arabic script: PaddleOCR reads it, RapidOCR doesn't.** 97% of Arabic letters right
   against 0% (RapidOCR returns nothing or Latin look-alikes). On Arabic chats the whole
   text goes from 22% to 91%.
2. **Latin text (French, Arabizi): both are good**, PaddleOCR slightly better on accents
   (98-99% against 93-96%). **RapidOCR glues words together** ("BoutiqueLina",
   "Tel22123456"): 34% of words read as words against 90%. The phone rules cope with glued
   text, but word matching (label rules, names, addresses) works better with spaces.
3. **Phone numbers outside Arabic lines: both read them** (RapidOCR 16/16, PaddleOCR 15/16;
   its one miss is on a small recompressed copy).
4. **Phone numbers inside Arabic lines are the weak point of both**, in different ways. On a
   phone, a number written after Arabic words shows its groups in reversed order
   ("على 55 443 322" is drawn "322 443 55 ..."). RapidOCR reads what it sees left to right and
   returns **another, valid-looking number** (5 wrong numbers, 0 of 6 right): for the
   evidence checks that is a number of somebody else. PaddleOCR puts the groups back in the
   written order (it applies the bidi rules to its output) but its Arabic recognizer often
   **drops the digits** of those lines (1 of 6 right, no wrong number): a line that loses its
   number gets no masking proposal from the OCR (the moderator's masking check remains).
   Arabic-Indic digits (٢٢ ٣٣٤ ٥٥٦) are read by neither.
5. **Mixed lines** (French words inside an Arabic sentence) are harder for PaddleOCR's Arabic
   recognizer: chat-mixed-01 loses two French words (80%, as RapidOCR).
6. **Variants**: the Latin recognizer is the best on Latin text (100%) but reads no Arabic;
   the server detector costs 2.4x the time for the same accuracy; PaddleOCR's older
   PP-OCRv3 Arabic recognizer was also tried and is not better (phones 0/4 +1 on Arabic
   chats). The defaults (`PP-OCRv5_mobile_det` + `arabic_PP-OCRv5_mobile_rec`) are the best
   trade-off measured.
7. **Speed is the same** per screenshot; PaddleOCR costs a slower first read, 4x the memory
   and a large optional install.

## Recommendation

- **Keep `OCR_ENGINE=rapid` as the default for now** (it is in the main environment, light,
  and the demo seed's evidence images are Latin text, where both engines find the same
  facts).
- **Use `OCR_ENGINE=paddle` when screenshots in Arabic script matter** (real Tunisian
  evidence: most is Arabic or mixed). It reads the text RapidOCR can't, keeps words apart,
  and never invents a phone number. Install: `cd backend && uv sync --extra ocr-paddle
  --inexact`, set `OCR_ENGINE=paddle` in `.env`, restart the worker (models download once,
  ~13 MB). If the package or its models are missing, RapidOCR reads instead (warning in the
  log), so turning it on can't stop the evidence pipeline.
- **Decide the default on the real screenshots**: run the benchmark on
  `benchmarks/ocr/real/`. Switch the default to `paddle` if it is at least as good on
  phones right with fewer wrong numbers, and better on the text.
- **Open point, both engines**: phone numbers after Arabic words. If the real screenshots
  confirm PaddleOCR drops them, a follow-up could read those lines a second time for
  digits only (the Latin recognizer on the same boxes, tried here: it finds part of the
  digits, not all). With an AI key, the vision model's reading is merged with the local OCR
  and also reads them.

## Why these versions (backend/pyproject.toml, extra `ocr-paddle`)

- `paddleocr>=3.4.1,<3.5`: newer versions need PaddleX 3.5+, which caps numpy below 2.4 and
  would downgrade the main environment's numpy.
- `paddlepaddle>=3.2.2,<3.3`: 3.3.x fails on Windows with oneDNN on
  (`ConvertPirAttribute2RuntimeAttribute not support`); with oneDNN off it works but is 7x
  slower. 3.2.2 with oneDNN: ~0.3 s per screenshot. `OCR_PADDLE_MKLDNN=false` turns oneDNN off.
- PaddleX asks for `opencv-contrib-python` 4.10, another build of the `cv2` module the
  backend already has (`opencv-python-headless`): both in one environment break `cv2`. It is
  blocked like `opencv-python`, and the adapter answers PaddleX's "is it installed?" check
  with the headless build (only that name, only when the real package is absent).
- PaddleX pins `pyyaml==6.0.2`: the lock moved pyyaml from 6.0.3 to 6.0.2 for everyone
  (same API, no other main package changed).

## Reproduce

```
cd backend
uv sync --extra ocr-paddle --inexact
uv run python scripts/ocr_benchmark.py draw
uv run python scripts/ocr_benchmark.py run --engines "rapid,paddle,paddle:latin_PP-OCRv5_mobile_rec,paddle:arabic_PP-OCRv5_mobile_rec:PP-OCRv5_server_det" --repeat 3 --markdown out.md
```
