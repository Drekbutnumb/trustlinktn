# Questions for the author (archived while the report is built; the choice taken is in the text)

## Round of 28 October 2026 (strict application of the three reviews)

Data only you have (red placeholders in the PDF):

1. **Dates.** Internship start and end dates and defense date (cover, Chapter 1), and the start week of Sprint 1
   (Gantt text, Chapter 2). The Gantt shows week numbers only (D-2.3 a). Note: the git history holds 216 commits from
   28 September to 22 October 2026, while the plan shows 22 weeks; a jury can compare the two.
2. **Academic year.** The cover says 2025/2026, as the rapporteur proposed (R2): confirm.
3. **Supervisors (R1, R21).** Names of the internship supervisor at AI4U (Product Owner) and of the academic
   supervisor (Scrum Master), cover, signature page, acknowledgements and Chapter 1. Confirm these two roles: the
   rapporteur asked for them. The ESB page lists Aymen Ben Brik as head of the unit; he is also the rapporteur, so the
   report does not assume he was the supervisor.
4. **AI4U facts not public (R1).** Legal form, year of creation, the team you were part of and its role, your
   supervisor's position, and one sentence on how the project relates to the unit's activity (Chapter 1, Table 1.1).
5. **Dedication and acknowledgements:** the names.
6. **Cover logo.** The AI4U logo stays a red placeholder box (no logo figure, your decision).
7. **AI coding assistant (R5).** The share of the code and of the text you wrote by hand ("My Own Share",
   Chapter 1). The section gives only facts from the git log and the docs: check it says what you want.
8. **Business model (R37).** Target values of the indicators, if you want to set any (Chapter 1).
9. **Usability test (R40).** The rapporteur asks you to run the SUS test with at least five people before the
   defense. The protocol is Appendix A; its results stay a red placeholder until the sessions are run.

Choices taken without you (tell me if one is wrong):

10. **Story actors (R17, DC2).** Every story now uses one actor of the list of Chapter 2 (Visitor, Buyer, Store
    owner, Delivery company representative, Moderator, Administrator), the same in Chapter 2, in the sprint tables
    (the full product backlog is Table 2.x in Chapter 2 again, your request of 28 October). Story 3.14 (abuse lab) is "visitor", because the code lets anyone run it when the demo tools are
    on. Story 4.11 (benchmark) keeps "the product owner" in both tables: no review item names it.
11. **Table 1.2 (R32, R33).** The columns on caller-ID apps and on the delivery companies' records are a judgment from
    the public descriptions of such services, and the text says so. Check them.
12. **Gantt (D-2.3 c, d).** The study phase, the mockup phase, the report writing and the milestones are not drawn,
    because no document places them in weeks; no baseline plan was kept. Give dates if you want them drawn.
13. **Not applied, false to the code:** D-4.14 a (AiPrediction keeps the model name as text, not a link) and e
    (DerjaTerm has no "confirmed by" field; a note says how staff confirm a term). The owner gets no notice when the
    automatic check verifies a store (D-3.4 d): the diagram shows the notice only after a moderator's decision.
14. **Deferred (your decision):** D-3.3 and the staff parts of D-3.1 b) and d) wait for the new staff sign-in.

## Earlier rounds

1. **Appeal window**: the setting says 7 days, an older decision says 30; the report says 7 (the code's value).
2. **The defence slides** are `docs/defence/index.html` (offline; PDF copy by `node docs/defence/export-pdf.mjs`).
   Their red brackets are the same as the report's (company, supervisors, year).
