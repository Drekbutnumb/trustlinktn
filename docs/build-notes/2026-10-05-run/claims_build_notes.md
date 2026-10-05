# Section 5 (claims) build notes

Contract docs/contracts/section-5-claims.md. Schema by lead: migration 0029 (claim_drafts, claim_views,
dispute_follows, post_follows, evidence.reporter_masks, posts.shared_claim_id + uq_posts_shared_once,
comments.mentions, post kind row shared_dispute). Helpers (Sonnet, background): A claims (CLM-1..5, THR-5,
lane l2), B posts (COM-3, COM-6, lane l3 -n 1).

Pages by the lead (order): 1) Mes litiges `/disputes` (drawing disputes-desktop, + -store, -empty variants);
2) claim window `/disputes/new` (claim-desktop + states: -empty, -ready, -masking, -blocked, -duplicate, -sent,
-store, -store-ready); 3) post page `/posts/[id]` (post-desktop + -question, -mine, -host, -store-post,
-as-store). Existing endpoints to use before the join: GET /me/claims, GET /me/claims-against,
GET /claims/{id}, resolutions, POST /claims, POST /evidence/uploads + complete, POST /ai/claim-helper,
GET /lookup/carriers, GET /reference; posts: GET /posts/{id}, GET /posts/{id}/comments, POST comments,
reactions, accepted-answer, POST /ai/translate.
Drawings: dump with `uv run python <scratchpad>/dump_drawing.py <name>` from backend/; view at
http://127.0.0.1:8765/<name>.html (design server) or visual-compare --full + PIL crop.

Progress:
- HELPER B DONE: COM-3 shared_dispute posts (POST /posts kind shared_dispute + case_number; PostCardOut/PostOut.shared_dispute {available, poster_role, card: DisputeCardOut}; GET /feed?tab=shared; CommentOut.dispute_side store|reporter; store replies pinned first), COM-6 (PUT|DELETE /posts/{id}/follow -> {post_id, following}, PostViewerOut.following; replies media_ids may carry 1 PDF; POST /media/uploads accepts pdf; MediaOut.check {state ok|flag|masked|not_checked, phones, faces}; POST /media/{id}/mask; CommentOut.mentions + member_mentions). New notif kinds: community.followed_reply, community.mention, community.dispute_shared (frontend wording needed in shell/notifications.ts). Demo seed has no shared-dispute post (add one at join). Told helper A to rename its ClaimDraftOut (clash with public.py). Fixed E501 in models/claims.py.
- MES LITIGES drawing read (disputes_part0.png, dumps dd_disputes-desktop_*): title "Mes litiges"; 4 tiles
  (À vous + "prochain délai : 2 j 04 h" / En cours "en attente de l'autre partie ou d'un modérateur" / Terminés
  "résolus ou décidés" / Brouillons "gardés sur cet appareil" -> say "sur votre compte"); strip "Depuis votre
  dernière visite · n litiges ont bougé" + "Tout marquer comme vu"; tabs Tout / Déposés par moi / Sur moi /
  Suivis + search "Une boutique, un titre..."; groups with kicker "À VOUS · 3", "EN COURS · 4", then terminés;
  row: mark (initials), "Chic Store · déposé par vous" (red dot = moved), title bold, clock chip "2 j 04 h"
  (amber), chevron; under: red progress bar (time left) + next line ("À vous de répliquer avant dim. 27 sept.")
  + right red action ("Voir la proposition", "Ajouter la preuve"); EXPANDED row: status chip + 5 bars "4/5 ·
  Réplique" + state badge + "Ouvrir le litige ›"; facts grid MONTANT / REÇUE / TYPE / N°; sides "Vous 1 entrée ·
  4 preuves" / "Boutique 1 réponse · 2 preuves"; DERNIERS ÉVÉNEMENTS (date, line, "nouveau" chip); PREUVES · 6
  thumbs P1..; box "À VOUS" + text + red CTA "Répliquer". Compact rows (en cours): mark, title, "Montres Sousse ·
  réponse attendue avant le 7 oct.", small steps, chevron.
  Data: GET /me/claims + /me/claims-against (exist), CLM-5 counts/moved/seen + drafts + followed (helper A),
  expanded = GET /claims/{id} (reuse nothing from features/dispute: copy small bits or put shared in src/lib).
- HELPER A DONE (CLM-1..5, THR-5): POST /claims -> ClaimFiledOut (+open_dispute {claim_id, case_number|null}), request draft_id; POST /claims/open-check {target, incident_date?, order_id?} -> {open_dispute, duplicate}; drafts GET /me/claim-drafts, PUT|DELETE /me/claim-drafts/{id} (MyClaimDraftOut {id, data, evidence_ids, evidence, created_at, updated_at}, client makes uuid, data encrypted at rest); masks GET /evidence/{id}/mask-suggestions, POST /evidence/{id}/reporter-masks {boxes}; moderator adopt/dismiss; claim-helper missing [{field, code}] + inputs type, incident_date, amount, platform, carrier_code, evidence_kinds, photos; GET /me/claims/counts {to_answer, open, finished, drafts, moved_since_visit, followed}; POST /me/claims/seen; POST /claims/{id}/seen; /me/claims + /me/claims-against -> MyClaimOut (+moved, seen_at); THR-5 PUT|DELETE /public/disputes/{case}/follow, GET /me/followed-disputes, POST /me/followed-disputes/{case}/seen; notif dispute.moved {case_number, move}. Settings claim_drafts_max 10, claim_draft_max_kb 64, reporter_masks_max_boxes 20, dispute_moved_notice_hours 24.
- TODO lead (join): migration 0030 = uq_claims_active_pair with incident_date + COALESCE(order_id) (helper's SQL in its report; model Index too), then the 2 skipped tests in test_claim_window.py run; consider narrowing newer_active_claim to is_same_incident; notif words for dispute.moved, community.followed_reply, community.mention, community.dispute_shared; demo seed shared-dispute post; regen client; pages.
- JOIN BACKEND DONE: migration 0030 (uq_claims_active_pair + incident_date + COALESCE(order_id), model synced, both ways OK, alembic check clean, e2e DB at 0030); test_claim_window+claims+community_api 52 passed (0 skipped); ruff clean; client regenerated; fixtures (assistant/chrome community limits) completed; notif kinds dispute.moved / community.followed_reply / community.mention / community.dispute_shared + case_number link. NOT done: newer_active_claim narrowing (left as is), demo seed shared-dispute post. NEXT: pages (Mes litiges, claim window, post page), then full backend run, e2e, docs.
- PAGES: Mes litiges feature = src/features/my-disputes (api.ts written: getFiled, getAbout, getCounts, getDrafts, deleteDraft, markAllSeen, markSeen, getClaim). NEXT: components/MyDisputesScreen.tsx (tiles from counts, moved strip + mark all seen, tabs all/filed/about/followed + search, groups à vous/en cours/terminés, rows + expanded detail from GET /claims/{id}), messages my-disputes.json, route app/[locale]/(app)/disputes/page.tsx + BUILT_ROUTES ROUTES.disputes, tests, e2e.
- Mes litiges built: MyDisputesScreen (RequireAuth, tiles from /me/claims/counts, moved strip + markAllSeen, tabs all/filed/about + search, groups due (from /me/todo claim items)/open/done + drafts (resume ?draft=, delete)), messages my-disputes.json, route app/(app)/disputes/page.tsx, BUILT_ROUTES += disputes. Gap: list items have no store name (ClaimSummaryOut lacks target) -> row shows type + case. NEXT: check live, then claim window.
- Mes litiges LIVE OK (tiles, moved strip, groups, rows -> /disputes/{id}). NEXT: claim window /disputes/new (drawing claim-desktop + states; ROUTES.newClaim; reads ?about=store|number|company|buyer and ?draft=<id>): steps 1 who (store link via lookup, number, company via GET /lookup/carriers; store: buyers/companies) + open-check notice (POST /claims/open-check), 2 what happened + helper (POST /ai/claim-helper missing[]), 3 proofs (uploadEvidence from lib/api/uploads; photo required; mask: GET mask-suggestions + POST reporter-masks), 4 who sees what + preview, send POST /claims (draft_id) -> sent state; autosave PUT /me/claim-drafts/{uuid}. Then post page /posts/[id]. Then e2e + full run + docs.
- CLAIM WINDOW drawing read (claim_part0.png 1440x900; dumps dd_claim-desktop_*): a big window over the page
  (route /disputes/new renders it as a full panel). Header: red "+" disc, "Déposer une réclamation", sub
  "depuis le rapport de Chic Store", right "● Brouillon enregistré" + close (×). LEFT column: 4 accordion steps,
  done step = green check + summary ("Qui · Chic Store · Instagram"); open step has red left edge + number ring:
  1 Qui (store link / number / company; store user: buyer or company), 2 "Ce qui s'est passé": label "Racontez
  avec vos mots · derja, français, arabe" textarea; row: "Mettre en forme" (sparkles) + "L'aide en tire un récit
  factuel, un titre, la date. Vous relisez tout." + count "152 / 2000"; "Sera masqué au public :" + dashed amber
  number chips; "Titre · le fait, en une ligne" input (ph "Ex. : Robe reçue dans une autre couleur que la
  photo"); grid "Date de l'incident" (jj/mm/aaaa) + "Montant · facultatif" (DT suffix); "Type · facultatif ; il
  choisit les preuves demandées" chips + "Je ne sais pas"; "Continuer ⌄" button. 3 "Les preuves" (summary "2
  preuves · 1 capture à masquer" amber), 4 envoi. RIGHT column: "APERÇU PUBLIC · LA CARTE DU LITIGE" + "en
  direct": preview card (store mark/name/verify/link, "Non vérifié" badge, Acheteur line, title placeholder bar,
  masked story, PREUVES P1..Pn thumbs, footer chip "En attente de réponse · ne compte pas encore dans le
  niveau"); "AVANT L'ENVOI · 3 SUR 7" checklist rows (check/dot/! icons): La boutique est reconnue; Un titre et un
  récit; La date de l'incident; Des faits, pas d'étiquette; Les preuves requises; Infos personnelles à masquer :
  1 capture; (+ photo required). FOOTER: 7 small bars + "3 sur 7 prêts", amber dot "Un modérateur vérifiera le
  masquage d'abord", kbd "Ctrl ↵", big button "Envoyer la réclamation →" (disabled until ready).
- claim feature: src/features/claim/api.ts written + typechecks (getCarriers, getReference, openCheck, helper (AiClaimHelpOut {draft {title,text,timeline,type_suggestion,required_evidence,label_words_found}, missing}), getDraft, saveDraft, maskSuggestions, setMasks, fileClaim). ClaimIn {title, type?, direction buyer_to_seller|seller_to_buyer|to_delivery, target {type phone|profile|payment_handle|carrier, value, provider?}, platform?, incident_date, amount?, text, evidence_ids, order_id?, carrier_code?} + draft_id. Uploads: lib/api/uploads uploadEvidence(file,{kind}). NEXT: rules.ts (checklist of 7: target, title+story, date, no labels, required evidence, photo required, masking) + components/ClaimWindow.tsx (+ Preview card) + messages claim.json + route app/(app)/disputes/new/page.tsx (ROUTES.newClaim; static segment new beats [id]) + BUILT_ROUTES.
- claim rules.ts (checklist 7 keys target/story/date/facts/required/photo/masking, canSend (masking only warns), directionOf, numbersIn) + __tests__/rules.test.ts 4 passed. NEXT: components/ClaimWindow.tsx (steps accordion, preview card, checklist, footer send; autosave draft PUT uuid via crypto.randomUUID, ?draft= resume, ?about=), messages claim.json, route app/(app)/disputes/new/page.tsx, BUILT_ROUTES newClaim, e2e claim.spec.ts (signed-in buyer files a claim against Chic Store with a photo -> lands on /disputes/{id}).
- ClaimWindow.tsx WRITTEN (not yet typechecked; needs messages claim.json + route). Keys used: claim.title, saved, who.{title,aboutAria,about.{store,number,company,buyer},company,pickCompany,placeholder.{store,number,buyer},confirm,note.{store,number,company,buyer},notRecognised,open,openWithCase}, story.{title,label,langs,helper,helperNote,willMask,labels,missing,titleLabel,titleHint,titlePh,date,amount,optional,type,typeHint}, proofs.{title,summary,note,mask,masked,add,failed}, preview.{k,noTarget,state,buyer,foot}, checks.{k,target,story,date,facts,required,photo,masking}, send, sendNote, failed.
- CLAIM WINDOW DONE + LIVE OK (10:40): messages claim.json, index.ts, route app/(app)/disputes/new/page.tsx, BUILT_ROUTES newClaim, store-only "buyer" chip, as_store for company when verified store, Enter confirms target (form), one column below 1180px. e2e/claims.spec.ts (Mes litiges + claim with photo) 4/4 pass on :3200. Also fixed comment order in shell/notifications.ts. Usage 67%. NEXT: post page /posts/[id] (drawing post-desktop), then join (pnpm check, full backend run, rebuild web-e2e, e2e, visual compare, docs).
- POST PAGE DONE + LIVE OK (11:00): src/features/post (api, rules+7 tests, PostScreen/CommentItem/Composer/parts, messages post.json), route app/(app)/posts/[id]; waits for session (useAuth isRestoring) before loading; members shown @nick. e2e/post.spec.ts 4/4 on :3200. NEXT: join = full backend run (bg), pnpm check, rebuild web-e2e, e2e claims/post/dispute/home/verify/frame on :3100, visual compare, docs.
