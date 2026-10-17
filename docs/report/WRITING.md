# Writing the report: rules for every chapter

Read `STYLE.md` (the look) and `OUTLINE.md` (what each chapter holds) first. The reader is a jury of teachers and
engineers. The report must read as written by one careful engineering student, never as generated text.

## Voice
- American spelling everywhere, as in the reference and on the cover: "organized", "organization", "behavior",
  "fulfillment", "analyze", "color", "center", "modeling", "catalog" (but the product's own names stay as they are).
- Plain academic English, short to medium sentences, one idea per sentence. Present tense for the system ("The
  system stores…"), past tense for the work done ("During Sprint 2, I implemented…"). First person singular is used
  sparingly, as in the reference ("My internship was carried out at…").
- Facts, never selling: no "seamless", "robust", "cutting-edge", "state-of-the-art", "leverage", "delve",
  "comprehensive solution", "in today's fast-paced world", "plays a crucial role", "it is worth noting",
  "furthermore" chains, "not only … but also", rhetorical questions, exclamation marks, triplets of adjectives.
- Every paragraph says something specific about TrustLinkTN: a rule, a number, a component, a reason. No paragraph
  that could be pasted into another report.
- The project's own rules are part of the story and must be stated correctly: evidence is mandatory (a claim needs at
  least one photo or screenshot), facts are shown and labels never ("scammer", "fraud"…), disputes are controlled
  threads with a right of reply, public versus private (stores and delivery companies public; people, buyers, numbers
  and delivery agents private), the three public states of a dispute (Non vérifié, Revue finale, Vérifié par un
  modérateur), the AI assists and never decides, phone numbers stored as an HMAC plus an encrypted value, the trust
  score internal and never returned, the facts record kept by TrustLinkTN, Marché orders paid at delivery only.
- Product words appear as on screen, in French, in italic with `\ui{…}` the first time ("the claim window,
  \ui{Déposer une réclamation}"). Code identifiers in `\texttt{…}` only when they help (a table name, an endpoint).
- No invented data: numbers come from the code, the settings or the test suites. When a value is a setting, say it is
  a setting (an administrator changes it). Never claim users, revenue, adoption or field tests that did not happen.

## LaTeX conventions
- One file per chapter in `chapters/`. Chapter: `\chapter{Title}` then `\unnumberedsection{Introduction}`, numbered
  `\section`s, `\unnumberedsection{Conclusion}`. Unnumbered chapters: `\unnumberedchapter{General Introduction}`.
- Labels: `fig:<chapter>-<name>`, `tab:<chapter>-<name>`, `sec:<chapter>-<name>`. Refer as "Figure~\ref{…}".
- Every figure and table is introduced by a sentence before it ("Figure~\ref{fig:c2-usecase} presents the global use
  case diagram.") and commented after it when it needs reading.
- Figure:
  ```latex
  \begin{figure}[H]
    \centering
    \includegraphics[width=0.95\textwidth]{global-usecase}
    \caption{Global use case diagram of TrustLinkTN}
    \label{fig:c2-usecase}
  \end{figure}
  ```
- Table (small, full grid, coloured header, caption above), short:
  ```latex
  \begin{table}[H]
    \centering
    \caption{Non-functional requirements}
    \label{tab:c2-nfr}
    \small
    \begin{tabular}{|J{4cm}|J{11cm}|}
      \hline
      \headrow \hcell{Requirement} & \hcell{Description} \\ \hline
      Security & … \\ \hline
    \end{tabular}
  \end{table}
  ```
  Long (backlogs): `longtable` with `\caption{…}\label{…}\\` first, the header row, `\endfirsthead`, the header
  row again, `\endhead`; `\small` before it; group rows with `\grouprow{4}{Area}`. Columns add up to the text
  width (16 cm) minus the rules and padding (about 15.2 cm of `p{}` widths for 4 columns).
- Textual description of a use case: a 2-column table (Item / Description) with the rows Use case, Actor, Objective,
  Precondition, Main Scenario (numbered steps, one per line with `\newline`), Postcondition, Exception (or
  Alternative scenario). Introduced by `\runin{Textual Description – <Use case>}` and one sentence.
- Run-in headings inside a sprint's design: `\runin{Detailed Use Case Diagram}`, `\runin{Textual Description – …}`,
  `\runin{Sequence Diagram – …}`, `\runin{Object Class Diagram – …}`.
- "— Term: text" lists: `\begin{facts} \item \textbf{Term:} text \end{facts}`.
- Citations: `\cite{key}` right after the word, no space before it, as in the reference ("…Power Platform\cite{x}").
  Each chapter keeps its references in `chapters/bib-<chapter>.tex` as `\bibitem{key} Author, \textit{Title}.
  Accessed on: 16 October 2026. Available at: \url{https://…}.` (only official or well-known sources, real URLs).
- Placeholders still to fill: `\placeholder{…}` (red).

## Diagrams
- Every UML diagram is a PlantUML file in `uml/src/<name>.puml` that starts with `!include ../style.iuml` (the shared
  look: black on white, thin lines, Arial). The build renders them to `uml/out/<name>.png` (300 dpi); the chapter
  includes `<name>` (the graphics path has `uml/out/`).
- The content of a diagram comes from the code (entities and fields from `backend/app/models`, steps from the
  services and the API routes, actors from the roles). Sequence diagrams name the real layers: the actor, the screen
  (boundary), the API route (control), the service (control), the entities / database, the worker or an external
  service. Use `autonumber`, activation bars and an `sd` frame (`mainframe sd …`), `ref over` for an included use case,
  `alt` / `opt` for branches. Class diagrams show the attributes that matter (not every column) and the
  multiplicities.
- Keep a diagram readable at the page's width: at most about 12 classes, 8 lifelines or 12 use cases; split a large
  one.

## Screenshots
- `figures/screens/<chapter>-<name>.png`, taken from the running demo (light theme, French, website at 1440 × 900,
  phone app at 375 × 812), cropped to what the text discusses, no private data of a real person (the demo's people are
  invented).
