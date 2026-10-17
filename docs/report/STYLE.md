# The report's style: measured from the reference report

The reference is a 90-page internship report made with LaTeX (pdfTeX, TeX Live 2025, Overleaf), class `report`.
Every rule below was measured from its PDF (text positions in points, colours from the drawing operators, page
images). Its content, names and project are not ours; only its structure and look are kept. Where the reference
contradicts itself (a duplicated table caption, chapters 3-4 set in `\small`), the consistent rule is kept and the
slip is not copied.

## Page and type

| Item | Rule |
|---|---|
| Paper | A4 (595.28 × 841.89 pt) |
| Margins | 2.5 cm on all four sides (text block 70.9 pt from each edge; text width 453.5 pt = 16 cm) |
| Class | `report`, 12 pt |
| Fonts | Times for text (Nimbus Roman: regular, italic, bold), Courier for URLs and code (Nimbus Mono); no sans serif anywhere: `\usepackage{times}` (or `mathptmx` + `courier`) |
| Body size | 12 pt (11.96 pt), justified, hyphenated |
| Line spacing | one and a half (baseline 17.9 pt): `setspace`, `\onehalfspacing` |
| Paragraphs | first paragraph after a heading not indented, the next ones indented 1.5 em (17.5 pt); no space between paragraphs |
| Small text | 10.95 pt (`\small`): tables, table captions, references list |

## Headings

| Level | Look | Size |
|---|---|---|
| `\chapter` | two lines, left aligned, bold: "Chapter N" then the title; 50 pt above, 20 pt between, 40 pt after | 24.79 pt both (`\Huge`) |
| `\chapter*` (Dedication, Acknowledgements, Contents, Lists, General Introduction / Conclusion, References, Abstract) | the title alone, same place and size | 24.79 pt |
| `\section` | number + 1 em + title, bold | 17.22 pt (`\Large`) |
| `\subsection` | number + 1 em + title, bold | 14.35 pt (`\large`) |
| Run-in headings ("Textual Description – Authenticate", "Sequence Diagram – …") | bold, own line, unnumbered (`\subsubsection*` styled) | 12 pt |
| Tool headings in "Technical Environment and Tools Used" ("Microsoft Power Platform:") | bold run-in at the start of a paragraph, followed by the text | 14.35 pt bold label, then 12 pt text |
| Introduction / Conclusion of each chapter | unnumbered `\section*`, added to the contents at section level | 17.22 pt |

Each chapter starts on a new page. A chapter is: Introduction, numbered sections, Conclusion.

## Running heads and page numbers

- Text pages: the chapter mark at the top right ("Chapter 1. General Framework of the Project", 12 pt regular,
  baseline 797.8 pt), a 0.4 pt rule under it across the text width; the page number at the bottom right
  (baseline 41 pt). Front matter pages (Dedication … List of Tables) and unnumbered chapters show the title as the
  mark ("Contents", "General Conclusion", "References").
- Chapter opening pages: no head; the page number at the bottom right (plain style).
- Numbering: the cover, the signature page and the front matter carry no number; arabic numbering starts at 1 on
  the General Introduction.

## Front matter, in this order

1. **Cover** (no number), everything centred:
   - the school (14.35 pt), the faculty / school line under it (12 pt);
   - two logos on one line: the school's on the left, the host organisation's on the right (about 3.5 cm wide);
   - "INTERNSHIP REPORT" (or the report's kind) in bold, 39.85 pt, colour dark red RGB(139,0,0);
   - a horizontal rule (0.4 pt, about 12.5 cm), "In partial fulfillment of the requirements for the …" (12 pt),
     the programme in bold 17.22 pt, the same rule again;
   - the project title in italic 14.35 pt, between typographic quotes, on two lines;
   - "Defended on:" and "Prepared by:" (bold labels, values in regular), each on its own line;
   - the internship period ("03 February 2026 – 15 July 2026");
   - "Internship Supervisor:" and "Academic Supervisor:" (bold labels, aligned values);
   - "Academic Year 2025/2026" in bold at the bottom.
2. **Signature page** (no number): one table, three columns (role, "Full Name", "Date and Signature"), a grey
   header row, two tall rows (internship supervisor, academic supervisor) with room for the date and the signature.
3. **Dedication**: `\chapter*` title, then centred paragraphs (12 pt), separated by blank lines, starting about a
   third down the page.
4. **Acknowledgements**: `\chapter*` title, justified paragraphs.
5. **Contents**: LaTeX's table of contents (chapters in bold with their page numbers, sections and subsections
   with dot leaders; Introduction / Conclusion entries at section level).
6. **List of Figures**, then **List of Tables** (dot leaders, "1.1 Title . . . page").

## Body

- **General Introduction** (unnumbered chapter): context, problem, aim, and the plan of the report chapter by
  chapter.
- **Chapter 1 – General Framework of the Project**: Introduction; host organisation (with its logo and identity
  figures); project context; study of the existing system (analysis, critique); problem statement; proposed
  solution; work methodology (approaches, a comparison table of methodologies, the agile methods, the chosen method
  with a Scrum figure and the Scrum roles); Conclusion.
- **Chapter 2 – Requirements Analysis and Global Design**: Introduction; requirements specification (actors,
  functional requirements, non-functional requirements as a table); global use case diagram; project management
  with Scrum (product backlog as a long table grouped by feature area with ID / Functionality / User Story /
  Priority, MoSCoW legend; sprint structure and planning); global class diagram; global technical architecture
  (architecture study with a comparison table, the chosen architecture and its tiers, technical environment and
  tools, each with its logo); Conclusion.
- **Chapters 3 … n – one per pair of sprints**: Introduction; for each sprint: its backlog (table), its design
  (detailed use case diagram, a "Textual Description – …" table per main use case: Use case / Actor / Objective /
  Precondition / Main Scenario (numbered steps) / Postcondition / Exception; "Sequence Diagram – …" per use case;
  "Object Class Diagram – …"), its realization (screenshots of the real application, each with a sentence before
  it); Conclusion.
- **General Conclusion** (unnumbered chapter): what was done, what was learned, perspectives.
- **References** (unnumbered chapter): numbered `[n]`, `\small`; "Author, *Title in italic*. Accessed on: D Month
  YYYY. Available at: `URL`" (URL in Courier, broken at any character). Cited in the text as "…solutions[1]".
- **Abstract** and **Résumé** on the last page: each a short paragraph block, then "**Keywords:**" /
  "**Mots-clés :**" with three to five terms. The page has the abstract as its `\chapter*` title and "Résumé" as a
  `\section*`-sized title.

## Floats

- **Figures**: centred, caption under it, "Figure 2.1: Title" (12 pt, regular, "Figure n.m:" then the title), no
  full stop. A sentence before every figure introduces it ("Figure 1.1 illustrates …"). Logos small (about 2.5 cm);
  diagrams and screenshots up to the text width.
- **Tables**: caption above, `\small`, "Table 1.1: Title", centred, at most about two thirds of the text width
  (wraps on a second line); the table in `\small`, full grid (0.4 pt rules), header row filled RGB(207,226,243)
  (#CFE2F3) with bold labels, cells top-aligned and justified, a little vertical padding; long tables continue on
  the next page with the header row repeated (`longtable`). Group rows (backlog by area) span all columns, filled
  with the header colour, bold.
- **Lists**: definition-like items start with an em dash and a bold term ("— **Authenticate:** The system must …"),
  not indented, a small space between items.

## Diagrams (UML)

Made with a UML tool, never drawn by hand: the reference's class diagrams are PlantUML (class markers "C", grey
boxes), its use case and sequence diagrams come from a UML modeller (stick-figure actors, a system boundary,
«include» dashed arrows, an "sd" frame with "ref" fragments, numbered messages, activation bars). Black and white,
thin lines, sans serif inside the diagrams. Kinds used: global use case diagram, detailed use case diagram per
sprint, sequence diagram per main use case ("object sequence diagram": actor, interface, controller / service,
entities), global class diagram, object class diagram per use case, plus architecture figures.

## Colours used anywhere

Black text; dark red RGB(139,0,0) only for the cover title; RGB(207,226,243) table header fill; light grey for the
signature table header. Links are not coloured (hyperref without colour boxes).
