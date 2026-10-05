# Open questions for the user

Collected during the build (user, 2026-10-05: "if you have questions, collect them for later").
Each has the choice taken for now, so nothing waits. Answer any time; one line is enough.

## Section 2 — public disputes
1. **Turns per side:** 3 reply turns each, then a moderator decides (setting `thread_max_rounds_per_side`).
   Keep 3?
2. **An open settlement proposal does not block writing.** The drawing greys out the composer while a
   proposal is open; the backend lets both sides keep writing. Keep it open, or block until accepted /
   refused?
3. **"Non vérifié" even when the AI disagrees on the type or did not read an image:** only the fast-track
   ("Revue finale") stops. The rule "the AI never gates publishing" says so. Confirm?
4. **Proofs added from the reply box get the evidence kind "other"** (labelled "Preuve"). Should the writer
   pick a kind (conversation, receipt, photo…) like in the claim window?

## Section 3 — home
5. **"Pour vous" tab of the public disputes:** it has no backend sort yet, so the feed opens on "Récents".
   What should "Pour vous" mean: the stores you follow first? your platforms? (never a ranking, never paid)
6. **The Marché view** of the home is hidden until the catalogue exists (CAT-6). OK?
7. **Demo communities have English names** ("Fashion", "Ask before you buy") while the drawing shows French
   ("#Avant d'acheter", "#Livraison"). Rename them in the demo seed to French?
8. **"Litiges partagés" tab and sharing a dispute in a post** come with COM-3 (section 5). OK to wait?

9. **Subjects of the week** show as chips with counts; they do not filter the feed yet (the feed API has no
   subject filter). Add one?
10. **"Mes litiges" in the right column** shows only "à vous" until the four numbers exist (CLM-5, section 5);
    the store owner's "Ma boutique" box (facts, orders, trust card) waits for the dashboard. OK?
11. **A community a member proposes** needs an admin decision with a written reason; the admin screen is a
    moderator screen (not drawn yet). Until then, decisions are made through the API. OK?

## Section 5 — claims
12. **Claim drafts are kept on the account** (not only on this device), so a draft started on the phone opens on
    the computer. The build map marked this "ask". Keep it on the account?

14. **Mes litiges "Suivis" tab** (disputes you follow without being a party) is not on the page yet; the API
    exists (`GET /me/followed-disputes`). Add it with the saved page (SAV) or now?
15. **Mes litiges rows show the type and the case number, not the store's name** (the list API has no target
    yet). Add the store name to `GET /me/claims` items?
16. **The post page's "Les règles, en 4 lignes"** are the platform's four rules for every community (the API has
    no per-community rules). Should each community write its own (an admin / animateur field)?
17. **Drawing a mask zone by hand** on a screenshot (the drawing's "draw a zone") is not built: the zones the
    automatic check proposes are applied in one click, and a moderator checks before anything is public. OK?

## Section 6 — catalogue and Marché
18. **The Marché's right column** shows only "Acheter ici, c'est": "Votre commande" waits for orders (section 7);
    "Vos questions aux boutiques", "Enregistrés", "Vus récemment" and "Recherches enregistrées" need list endpoints
    (saved products, my questions) and saved searches (SAV). Build them with the saved page (slice 8)?
19. **The product window's delivery toggles** ("Livraison offerte", "Je livre moi-même", "Échange possible",
    "Retrait en boutique", "Délai de préparation" per product) are not in the API: a product follows the store's
    delivery, plus its parcel size and the governorates it excludes. Add them per product, or keep store-wide?
20. **"Suivies"** (products of the stores you follow) is not among the Marché's sorts yet; and a feed card has no
    description lines (the card API gives no description). Add both?
21. **Search by photo** works in the API (`POST /market/search/photo`) but the page has no "Photo" button yet.
    Add it now or with the final touches?

## Section 7a — orders on the Marché
22. **Reviews as drawn (REV-1)**: stars + "comme annoncé" + text + photos, one store answer, useful votes. Today a
    finished order keeps the four-criteria rating (`POST /ratings`) and "how it went". Replace the criteria with
    the drawn review, or keep both?
23. **The order's "La boutique" card** shows the store's name only; the drawing's facts (confirmed orders, answers
    in, "comme sur la photo" 9 sur 10) come from the store's facts record. Build them with the store page?
24. **"Je ne serai pas là"** (the buyer asks for another day) is not in the API. A message to the store (7b), or a
    real order action that moves the expected day?
25. **A confirmed order cannot be cancelled by the store** (only declined before confirming; returned / not picked
    up after shipping). Add "the store cancels" with a reason code?
26. **"Refusée à la livraison"** exists as a state, but the store's buttons are "Colis revenu" and "Non retiré":
    nothing sets "refused". Merge it into "returned", or add a "Refusé par l'acheteur" button?
27. **The tracking number** is typed once at "Remis au livreur"; it cannot be corrected later. Add an edit
    (logged)?
28. **Two tabs**: the ordering page opens in its own tab; a basket change in one tab shows in the other after a
    reload only. OK for the demo?

## Section 7b — messages and tickets
29. **The order page links to its conversation** in Messages ("Messages avec …") instead of showing the thread inside
    the order page as drawn (one place for conversations). OK, or show the last messages there too?
30. **"Traduire"** needs an AI key; the demo has none, so it says the translation is not available. Show the
    internal Derja normaliser's plain reading as a fallback for the demo?
31. **A suspended account can still file a ticket** (to contest a decision). OK?
32. **An AI draft reply** in a conversation (the drawing has no button for it): add one for stores?
33. **"Dernier message" and unread on the order cards** (Mes commandes): add them to `GET /me/orders`?
34. **The FAQ proposal** (a question asked often becomes a line of the product's FAQ): build with the dashboard?
35. **A ticket about a delivery company** points at it through an id made from its code (no column for a code):
    add a `target_code` column with the moderator screens?

## Section 8a — the store page and the buyer profile
36. **Review authors:** the store page shows the reviewer's nickname (the older public ratings list showed nobody).
    Keep, or show "Acheteur vérifié" only?
37. **"Ouvert par ce compte"** (disputes she opened) is left out of her record: a store could link her to the
    anonymous "Acheteur" of a dispute about it. OK?
38. **"Comment ça s'est passé : un problème"** (a store's "no") counts in the record other stores see inside a
    confirmed order. Keep it, or show only the buyer's own facts?
39. **The store page's composer** ("Publier depuis votre page") and "Ajouter un produit" are not on the page yet
    (posts come from Communautés, products from Ma boutique). Add them?
40. **Buyer photos on reviews** (drawn) are left out: a parcel photo may show an address. Add them after a moderator
    checked the masking?
41. **A store in preparation** has no page, even for its owner: add an owner preview before opening?
42. **The facts' definitions** (finished = the buyer said "reçu"; rating = the mean of the four criteria; delivery
    days = order taken → delivered, over a year): confirm, or change one?

## Section 8b — the settings page
43. **The second number for the delivery person** is per address (the drawing also shows one account-level row). Keep
    it per address?
44. **Quiet hours also hold the alert of a new sign-in** (WhatsApp). Should that alert pass through at night?
45. **The pending e-mail change lives in Redis** (24 hours) instead of the e-mail token table. OK, or a migration?
46. **Changing the e-mail does not tell the old address.** Add a notice to the old one?

## Section 8c — the saved page
47. **One list per saved thing** (the schema keeps one list): is that enough, or should a thing sit in several lists?
48. **A saved dispute is its follow**, so saving also sends "the dispute moved" notices. OK, or keep a silent save?
49. **No route to remove everything no longer for sale at once** (the page would loop over them). Add a bulk route?
50. **"Prix à suivre": the nearest own product is the same category with the closest price** (a jacket can face a
    bag inside "Mode"). Use the close-products search of DSH-6 when it exists?
51. **A saved search never goes into a list** (lists are for products, posts, disputes, stores). OK?

## Words
13. Words written during the build that are not in the drawings are listed in `docs/decisions.md`
   ("Words written during the build, not in the drawings") for sections 1, 2 and 3: please read them once.
