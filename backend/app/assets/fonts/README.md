# Receipt fonts

Fonts used by the PDF receipt (`app/services/receipts.py`) so one receipt can mix French and
Arabic: **Noto Sans** is the main font (Latin, accents), **Noto Naskh Arabic** is its fallback
(Arabic letters, shaped with HarfBuzz). The list and the order live in `fonts.json`.

If a file listed there is missing or broken, or `uharfbuzz` is not installed, receipts are still
issued with the standard PDF font (Helvetica, Latin-1 only: Arabic prints as `?`) and a warning is
logged.

## Files

| File | Size (bytes) | Made from |
|---|---|---|
| `NotoSans-Regular.ttf` | 626 220 | `NotoSans[wdth,wght].ttf`, instance wght 400, wdth 100 |
| `NotoSans-Bold.ttf` | 629 912 | `NotoSans[wdth,wght].ttf`, instance wght 700, wdth 100 |
| `NotoNaskhArabic-Regular.ttf` | 200 416 | `NotoNaskhArabic[wght].ttf`, instance wght 400 |
| `NotoNaskhArabic-Bold.ttf` | 200 524 | `NotoNaskhArabic[wght].ttf`, instance wght 700 |
| `OFL.txt` | 4 382 | licence of Noto Naskh Arabic, unchanged copy |
| `OFL-NotoSans.txt` | 4 396 | licence of Noto Sans, unchanged copy |
| `fonts.json` | | which fonts, in which order (main font first, then fallbacks) |

## Source

Official Google Fonts repository (`google/fonts`, branch `main`), downloaded 2026-10-08:

| Upstream file | Size (bytes) | SHA-256 |
|---|---|---|
| https://raw.githubusercontent.com/google/fonts/main/ofl/notonaskharabic/NotoNaskhArabic%5Bwght%5D.ttf | 307 592 | `67b5a525a661b607971fbd3f96a81b89d3a768e74534fca84f18ac97e6fab72f` |
| https://raw.githubusercontent.com/google/fonts/main/ofl/notonaskharabic/OFL.txt | 4 382 | `a7a5a25eb188bf1cd96982030d53e23c33485c69b1044a562254226857ee13af` |
| https://raw.githubusercontent.com/google/fonts/main/ofl/notosans/NotoSans%5Bwdth%2Cwght%5D.ttf | 2 049 096 | `bfb7bb691513f12e734dc346c03a03f784912432d7e3fa8e56efcf906fe86b3d` |
| https://raw.githubusercontent.com/google/fonts/main/ofl/notosans/OFL.txt | 4 396 | `cee9892f9f0cc8fe882c9e9537ee6a89621d86ee7ceaf70b02e2b2b1c25c061a` |

Last upstream change of the folders at download time: `ofl/notonaskharabic` commit `ad2e664`
(2026-04-27), `ofl/notosans` commit `8b0a1d0f` (2026-03-12).

## Why static instances

The upstream files are variable fonts. fpdf2 can use them directly (`"variations"` in
`fonts.json`), but it then builds each weight on every receipt: about 5 s per receipt with Noto
Sans. The static Regular / Bold files above load in about 0.01 s. They were made once with
fontTools (installed with fpdf2), nothing else changed:

```python
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

for src, family, axes, style in [
    ("NotoSans[wdth,wght].ttf", "NotoSans", {"wght": 400, "wdth": 100}, "Regular"),
    ("NotoSans[wdth,wght].ttf", "NotoSans", {"wght": 700, "wdth": 100}, "Bold"),
    ("NotoNaskhArabic[wght].ttf", "NotoNaskhArabic", {"wght": 400}, "Regular"),
    ("NotoNaskhArabic[wght].ttf", "NotoNaskhArabic", {"wght": 700}, "Bold"),
]:
    font = instancer.instantiateVariableFont(TTFont(src), axes, updateFontNames=True)
    font.save(f"{family}-{style}.ttf")
```

## Licence

SIL Open Font License 1.1 (`OFL.txt`, `OFL-NotoSans.txt`), Copyright 2022 The Noto Project
Authors. The static instances are Modified Versions under the same licence; Noto declares no
Reserved Font Name, so they keep their names. Fonts may be embedded in PDFs and bundled with
software; they may not be sold by themselves.

## Changing a font

Edit `fonts.json`: put the files in this folder, name them per family (`regular`, `bold`); the
first family is the main font, the next ones are tried in order for characters it lacks. A
variable font works too: `{"file": "X[wght].ttf", "variations": {"wght": 700}}` (slower).
