# Vérifier (section 4) build notes

Contract docs/contracts/section-4-verify.md. Helper (Sonnet, background agent) builds VER-1..4 + migration 0028,
lane l2; asked also to add store `profile_id` + `name` to the lookup `store` facts.
Section 3 done + documented (not committed). Questions file docs/open-questions.md (keep adding).

Drawing verify-desktop: dumps scratchpad dd_verify-desktop_{logic.js,tpl.html,css.css}; screenshot verify_part0.png (idle).
tpl map: 234 search (hero), 331 words note, 341 scan in place (steps), 394 done strip, 402 link unresolved,
423 idle (how it works 3 cards 01 COLLER / 02 RASSEMBLER / 03 DÉCIDER + recent checks: SUIVIES · VOUS ÊTES
PRÉVENU QUAND ÇA CHANGE / RÉCENTES; rows: initials, name + handle mono + "Suivie" chip, tier + facts, right: dot
+ when, change line (red/blue/green), "Revoir ›"), 490 report: header (initials, h2 name, owner verified / phone
"Rapport privé · filigrané", handle · platform · seen, follow/save/share (share pop: WhatsApp, Copier le lien,
"La carte partagée montre les faits et le niveau, jamais une preuve ni un nom de personne.")), a EN BREF lines +
"Vous décidez." + level badge + levelText + "Pourquoi ce niveau" (RÈGLE + tier bar), since last check
("Depuis votre dernière vérification (when) : ..."), b CHRONOLOGIE (when + label dots), c SIGNALEMENTS ("Chkoun
9al chnowa ?", note, tiles v/l/m bar, rows: type, state chip, sub, month, "Voir le litige ›" or locked "compte et
type seulement", note "Un litige public montre le récit, les captures masquées et la réponse de la boutique.
Jamais les preuves originales, jamais un nom de personne.", types "n × label"), d IDENTITÉ · RENOMMER N'EFFACE PAS
L'HISTORIQUE (Identifiant actuel, Anciens noms, Numéros liés "jamais affichés", Propriétaire) + RÉPONSES DE LA
BOUTIQUE (A répondu x/y, Réglé à l'amiable, Délai moyen) + "Voir tout", e PHOTOS (indexed, also elsewhere,
originals, examples side by side → viewer modal), f COMMANDES ET NOTES (confirmed orders, distinct buyers, ratings
by criterion; note "Les commandes et les notes sont des faits séparés des signalements..."), footer
("Rapport public : il décrit l'état des preuves, il ne juge personne." + "Signaler une erreur dans ce rapport"),
sticky actions ("Déposer une réclamation sur cette boutique", "Ajouter une preuve d'achat").
Darija subtitles in the drawing ("Bel mokhtasar", "Chkoun 9al chnowa ?", "Esm el boutique tbaddel ?",
"Jewbet wala la ?", "Taswira mte3hom wala mta3 ghirhom ?", "Chkoun chra w wsel ?") = little second lines.

Plan: src/features/verify (VerifyScreen, SearchBox, ScanSteps, Idle (how + MyChecks), Report (+ sections),
PhotoViewer), api via lib/api lookupStore/lookupPhone + new VER endpoints after regen. Route /check (ROUTES.check),
?q= store link runs on load (numbers never in URL).

Progress:
- built: VerifyScreen (?q= runs once, scan steps min 900ms, words/unresolved/error/signIn states), SearchBox, ScanSteps, Idle (how 3 cards + MyChecks stub), StoreReport (brief, tier + why + tier bar, since_last_check/timeline/reports via VerExtras placeholder types, tiles, identity, photos + compare dialog, orders, sticky file action), PhoneReport (gate / private counts / buyer report), verify.module.css, messages verify.json, route app/(app)/check/page.tsx (Suspense for useSearchParams), BUILT_ROUTES += check. Live OK on ?q=bestdeals. NEXT after helper: regen, replace VerExtras cast with real types, store name/profile_id (title + follow), MyChecks (GET /me/checks), share code (VER-4), tests + e2e verify.spec.ts, docs.

!!! USER RULE (2026-10-05 ~04:10): weekly usage must NOT pass 75% (all models). Check get_usage at every
checkpoint; stop at >= 74%. When I finish (sections done) OR stop because of the cap: 1) make sure no helper
agent is still running, 2) write the final report in chat (what is done, what is not, nothing committed unless
asked), 3) stop dev servers (preview_stop) and services (services-stop.cmd), 4) shut the PC down:
PowerShell `shutdown /s /t 120 /c "TrustLinkTN: work stopped"`. Shutdown permission tested OK (schedule+abort).
!!! UPDATE (user, ~04:12): the cap is now 82% weekly (stop at >= 81%). Same stop + shutdown plan.
