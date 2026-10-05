"""The saved page "Enregistrés" (build map 8c, SAV-1 and SAV-2): everything a member keeps, what
changed since, their lists and private notes.

What is saved stays where it lives (a product or a post = a `reactions` row of kind "save", a
public dispute = `dispute_follows`, a store = `store_follows`, a saved search = `saved_searches`);
this package only reads those tables together and keeps what the page adds around them
(`saved_lists`, `saved_details`). Modules: `refs` (the member's saved things), `details` (the row
around one thing), `unseen` (what changed since the last look), `lists`, `items` (the page), `build`
(the cards and the facts of a page of items).

Nothing is public: only the member reads, lists and notes. Never a person: only products, posts,
public disputes (through their public card), stores and searches can be saved. The `__init__` stays
empty on purpose: the catalogue imports `details` when a product is saved.
"""
