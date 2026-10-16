"""The proof locker "Mes preuves" and the in-app recorder (project-context 14, build step 4).

Modules: `settings` (the limits, settings rows), `rules` (pure: what a recording's times say, a
purchase's fields; the phone app mirrors them), `common` (errors and the shapes the routes give),
`locker` (purchases and their files, the Vérifier proof of purchase, the files a claim may take),
`recorder` (the capture sessions: open, upload, complete).

Everything here is private: the account that keeps it, and staff. A file is an ordinary evidence
row of the account; attaching it to a claim is the claim's own rule (`ClaimService.usable_evidence`)
and its originals rule. A video is never public (public disputes show checked photos only). The
`__init__` stays empty on purpose: the ratings service imports `locker` when a receipt is sent.
"""
