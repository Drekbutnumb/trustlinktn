# Home (section 3) build notes

Contract: docs/contracts/section-3-home.md. Schema by lead: migration 0027 (dispute_feed_marks, user_tours,
community_proposals, community_animateurs, posts/comments pinned_*, community_follows.last_visit_at,
content_reports.source 16). Workflow wf_1910f9eb-8d1: helper H (HOME-1..7, lane l2) + helper C (COM-1,2,5, lane l3), Sonnet.

Drawing dumps: scratchpad dd_home-desktop_{logic.js,tpl.html,css.css}. Map (tpl):
- 266 main header (h1 Accueil, view switch Litiges/Communautés/Marché, live label, tabs)
- 296 mini scan box (sticky) / 321 hub scan box / 386 known store answers in place / 452 search results
- 489-663 À vous v2 (closed bar: urgent + clock + dots + cta; open: cats, urgent card with quote, rest rows, POUR INFO)
- 815 community composer / 1194 community feed / 1206 one community picked / 1229 hidden line / 1294 shared dispute / 1338 shared product / 1490 first replies / 1513 me too
- 1548-2155 Marché (NOT this section)
- 2155 public disputes: title, count, masqué tag, claim picker (C'EST À PROPOS DE: 4 kinds + draft), platform filter, loading skels, new pill, feed with day seps (AUJOURD'HUI/HIER/CETTE SEMAINE + count), "pas intéressé" line (undo), card: strip (LITIGE case · time · type · amount), header (mark, name, verify, · platform, Votre boutique/Votre réclamation, handle, state badge, menu: Pourquoi je vois ça / Suivre la boutique / Pas intéressé / Signaler), state note, why line ("Pourquoi ce litige : ... Jamais parce qu'une boutique est « mal notée » : rien n'est classé."), reported line, claim (Acheteur · facts, h3 title, masked text, evidence thumbs), other voice (reply first words / "n'a pas encore répondu."), steps + now line, ending (title + sub), open: thread in short.
- 3410-3619 Communautés right column; 3826-4115 Litiges right column (VOS ÉCHÉANCES 7 days; MES LITIGES 4 tiles / Ma boutique box; LIRE UN LITIGE states+edges filter; followed stores news + suggestions; CETTE SEMAINE SUR TRUSTLINKTN stats + bars; footer links)
Logic: tabs 750-830 (disputes: Pour vous/Récents/En cours/Résolus; platforms Tout/Facebook/Instagram/TikTok/Tayara/Sociétés de livraison), SHORTNOTE 1352, DAYS3 1378, cards 1380-1580, À vous 1780-1990, claimKinds 1993.

Decisions so far: Marché view hidden until CAT-6. "Pour vous" (disputes) needs backend tab → at join (followed stores first?) — else drop. Card needs reply first words + first proofs → add to DisputeCardOut at join (lead).
Shared: src/lib/masked-text.ts (Segment, toSegments, segmentsText) — dispute feature uses it.

Progress:
- home feed built: types/data/rules/api/adapters, FeedCard (+Masked, ThreadInShort), DisputesFeed (tabs latest/open/unanswered/resolved, platforms, claim picker, day groups, load more), HomeScreen (views switch; communities placeholder), messages home-feed.json; shared top-level messages outcomes/claimTypes/evidenceKinds (reserved in unused-keys test); launch config web-dev-e2e :3200 -> backend :8001. Seen live: OK.
- hub (scan box: store link -> brief/report, number -> private note + Vérifier, words -> GET /search results), CommunityView (tabs for_you/latest/unanswered/following, composer question/discussion with quick starts + API errors via errors.codes, chips, PostCard with Utile/Enregistrer/Partager/Ouvrir), unit tests rules.test.ts (6). Seen live OK. NEXT after helpers: wire HOME-1 À vous, HOME-2 agenda, HOME-3 week, HOME-4 store news, HOME-5 brief into Hub, HOME-6 not interested/why into card actions, HOME-7 tours; right columns (Litiges + Communautés with COM-5 for-you/pulse/subjects/proposal); card extras on backend (reply, proofs, viewer_role); regen openapi.
- LitigesSide (Mine via /me/counters, ReadingGuide filters feed by state/edge with counts, Suggested stores + follow, footer; extra slots agenda/news/week), CommunitySide (my communities, discover + join; extra slots forYou/pulse/propose/subjects), CommunityView takes community from HomeScreen; FeedCard.test (3) — home tests 9 pass; e2e/home.spec.ts written (not run). Usage 65% weekly at this point.
