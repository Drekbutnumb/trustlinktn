# Traductions à relire — TrustLinkTN (web)

Généré par `node scripts/translations-review.mjs` (dans `frontend/`) à partir de `frontend/messages/{fr,ar,en}.json`. Le français vient du dessin approuvé (`docs/design/landing-desktop.dc.html`) ; l'arabe est en arabe standard moderne avec une touche tunisienne légère ; l'anglais est court et naturel. La ligne derja « ثبّت قبل ما تحصل » ne change jamais.

Colonne **à vérifier** : ce que le relecteur arabophone doit confirmer (vide = rien à signaler).

## Glossaire arabe (un mot par notion)

| Notion | FR | AR | EN |
|---|---|---|---|
| scanner (une boutique) | scanner / scan | فحص / افحص | scan |
| examiner (un modérateur) | examiner / examen | مراجعة / قيد المراجعة | review |
| vérifié (boutique, propriétaire) | vérifié | موثَّق | verified |
| vérifier (un numéro) | vérifier | تحقّق | check |
| signalement | signalement | تبليغ | report |
| réclamation (dossier) | réclamation | شكوى | claim |
| preuve(s) | preuve | دليل / أدلّة | evidence |
| modérateur | modérateur | مشرف | moderator |
| boutique | boutique | متجر | store |
| acheteur | acheteur | مشترٍ | buyer |
| niveau Corroborés | Corroborés | مؤكَّدة | Corroborated |
| niveau Contesté | Contesté | متنازَع عليه | Disputed |
| niveau Résolu à l'amiable | Résolu à l'amiable | مسوّى بالتراضي | Resolved by agreement |
| En examen / En examen final | En examen | قيد المراجعة / قيد المراجعة النهائية | Under review / Under final review |
| livraison / livreur | livraison / livreur | توصيل / عامل توصيل | delivery / delivery agent |
| faits seulement | faits seulement | وقائع فقط | facts only |
| étiquette (jamais) | étiquette | تصنيف | label |

## Points à décider (pas seulement de la traduction)

- `levels.legend.noLabel` (décidé) : le dessin affichait le mot « arnaqueur » (« نصّاب », “scammer”) pour dire qu'il n'existe pas sur le site ; la règle « jamais d'étiquette » et le test e2e `expectNoLabels` le refusent, sans exception. Texte retenu : « Aucune étiquette sur ce site : des faits, jamais un jugement. » / « لا تصنيفات على هذا الموقع: وقائع، لا أحكام. » / “No labels on this site: facts, never a judgement.” (cf. `docs/decisions.md`, Frontend design).
- `levels.badge` (à valider) : le dessin citait « de confiance » (“trusted”, «موثوق») pour dire que le badge ne veut pas dire cela ; ce mot est sur la liste « jamais affiché » (api map 2.7), même règle que pour « arnaqueur ». Texte proposé : « Badge « Propriétaire vérifié » à part — un fait, pas un avis sur la boutique » / «شارة «مالك موثَّق» على حدة — واقعة، لا رأي في المتجر» / “Owner verified” badge kept apart — a fact, not an opinion on the store (cf. `docs/decisions.md`, Frontend design).
- `console.errors.rateLimited.detail` (décidé) : plus de chiffre dans la phrase. La limite est le réglage admin `store_lookups_per_ip_per_hour` et la réponse 429 ne la renvoie pas : un nombre écrit en dur serait invérifiable. Le délai d'attente, lui, est un fait : la réponse 429 donne `retry_after_seconds` (et l'en-tête `Retry-After`), la console fait le compte à rebours, en minutes au-delà de 60 s (`console.errors.rateLimited.textMinutes`, `console.errors.retryInMinutes`), puis en secondes.
- Le signe « ≥ » et les flèches « → » sont inversés en écriture RTL : l'arabe écrit « 2 أو أكثر » et utilise « ← » ; vérifier le rendu de la carte des niveaux en `/ar` (miroir ou non).
- Les nombres restent en chiffres occidentaux (usage courant en Tunisie) ; « DT » devient « د.ت ».

## `common`

| Clé | FR | AR | EN | à vérifier |
|---|---|---|---|---|
| `common.actions.back` | Retour | رجوع | Back |  |
| `common.actions.backHome` | Retour à l'accueil | العودة إلى الصفحة الرئيسية | Back to home |  |
| `common.actions.cancel` | Annuler | إلغاء | Cancel |  |
| `common.actions.close` | Fermer | إغلاق | Close |  |
| `common.actions.confirm` | Confirmer | تأكيد | Confirm |  |
| `common.actions.continue` | Continuer | متابعة | Continue |  |
| `common.actions.copied` | Copié | تم النسخ | Copied |  |
| `common.actions.copy` | Copier | نسخ | Copy |  |
| `common.actions.learnMore` | En savoir plus | اعرف أكثر | Learn more |  |
| `common.actions.reload` | Recharger | إعادة التحميل | Reload |  |
| `common.actions.retry` | Réessayer | إعادة المحاولة | Try again |  |
| `common.actions.save` | Enregistrer | حفظ | Save |  |
| `common.actions.search` | Rechercher | بحث | Search |  |
| `common.actions.seeAll` | Voir tout | عرض الكل | See all |  |
| `common.actions.send` | Envoyer | إرسال | Send |  |
| `common.actions.share` | Partager | مشاركة | Share |  |
| `common.actions.shareWhatsApp` | Partager sur WhatsApp | مشاركة عبر واتساب | Share on WhatsApp |  |
| `common.appName` | TrustLinkTN | TrustLinkTN | TrustLinkTN | identique au français : volontaire ? |
| `common.demo` | démo | تجريبي | demo | « تجريبي » (démo) — ou « عرض » ? |
| `common.locales.ar` | العربية | العربية | العربية |  |
| `common.locales.en` | English | English | English | identique au français : volontaire ? |
| `common.locales.fr` | Français | Français | Français | identique au français : volontaire ? |
| `common.meta.description` | Scannez une boutique Facebook, Instagram, TikTok ou Tayara, ou un numéro tunisien, avant de payer ou d'expédier. Signalements avec preuves, droit de réponse, faits seulement : jamais d'étiquette. | افحص صفحة متجر على فيسبوك أو إنستغرام أو تيك توك أو تيّارة، أو رقمًا تونسيًا، قبل أن تدفع أو تشحن. تبليغات مدعومة بالأدلة، حقّ الردّ، ووقائع فقط: لا تصنيفات أبدًا. | Scan a Facebook, Instagram, TikTok or Tayara store, or a Tunisian phone number, before you pay or ship. Reports backed by evidence, a right of reply, facts only: never a label. | noms des plateformes en arabe (فيسبوك، إنستغرام، تيك توك، تيّارة) |
| `common.meta.title` | TrustLinkTN — Vérifiez avant de payer. Vérifiez avant d'expédier. | TrustLinkTN — تحقّق قبل الدفع. تحقّق قبل الشحن. | TrustLinkTN — Check before you pay. Check before you ship. |  |
| `common.meta.titleTemplate` | %s · TrustLinkTN | %s · TrustLinkTN | %s · TrustLinkTN | identique au français : volontaire ? |
| `common.separator` | · | · | · |  |
| `common.skipToContent` | Aller au contenu | الانتقال إلى المحتوى | Skip to content |  |
| `common.status.loading` | Chargement… | جارٍ التحميل… | Loading… |  |
| `common.status.offline` | Connexion impossible. Vérifiez votre réseau. | تعذّر الاتصال. تحقّق من شبكتك. | Can't connect. Check your network. |  |
| `common.status.saving` | Enregistrement… | جارٍ الحفظ… | Saving… |  |
| `common.status.servicesStarting` | Les services démarrent (environ 30 s)… | الخدمات قيد التشغيل (حوالي 30 ثانية)… | Services are starting (about 30 s)… |  |
| `common.tagline` | Vérifiez avant de payer. Vérifiez avant d'expédier. | تحقّق قبل الدفع. تحقّق قبل الشحن. | Check before you pay. Check before you ship. | ton : « تحقّق » (vérifie) ; alternative plus derja « ثبّت » comme le tampon |
| `common.tunisia` | Tunisie | تونس | Tunisia |  |
## `header`

| Clé | FR | AR | EN | à vérifier |
|---|---|---|---|---|
| `header.accountMenu` | Menu du compte | قائمة الحساب | Account menu |  |
| `header.closeMenu` | Fermer le menu | إغلاق القائمة | Close menu |  |
| `header.flag` | Tunisie | تونس | Tunisia |  |
| `header.home` | TrustLinkTN — accueil | TrustLinkTN — الصفحة الرئيسية | TrustLinkTN — home |  |
| `header.language` | Langue | اللغة | Language |  |
| `header.menu` | Menu | القائمة | Menu |  |
| `header.mySpace` | Mon espace | مساحتي | My space |  |
| `header.nav.account` | Compte | الحساب | Account |  |
| `header.nav.communities` | Communautés | المجتمعات | Communities | « المجتمعات » |
| `header.nav.delivery` | Livraison | التوصيل | Delivery |  |
| `header.nav.howWeVerify` | Comment on vérifie | كيف نتحقّق | How we verify |  |
| `header.nav.scanner` | Scanner | الفحص | Scanner | « الفحص » (le scan) — « افحص » (impératif) possible |
| `header.notifications` | Notifications | الإشعارات | Notifications |  |
| `header.primaryNav` | Navigation principale | التنقّل الرئيسي | Main navigation |  |
| `header.signIn` | Se connecter | تسجيل الدخول | Sign in |  |
| `header.signOut` | Se déconnecter | تسجيل الخروج | Sign out |  |
| `header.signUp` | Créer un compte | إنشاء حساب | Create an account | « إنشاء حساب » |
| `header.tabBar` | Navigation | التنقّل | Navigation |  |
| `header.theme.dark` | Mode sombre | الوضع الداكن | Dark mode |  |
| `header.theme.light` | Mode clair | الوضع الفاتح | Light mode |  |
| `header.theme.toggle` | Changer de mode clair / sombre | تبديل الوضع الفاتح / الداكن | Switch light / dark mode |  |
## `hero`

| Clé | FR | AR | EN | à vérifier |
|---|---|---|---|---|
| `hero.account.cta` | Créer un compte → | أنشئ حسابًا ← | Create an account → | flèche ← (sens de lecture RTL) ; vérifier le rendu à côté du texte |
| `hero.account.text` | Scanner une boutique : gratuit, sans compte. Un compte (30 s) sert à vérifier un numéro, signaler avec preuves et suivre vos commandes. | فحص متجر: مجّاني وبدون حساب. الحساب (30 ثانية) يخدمك للتحقّق من رقم، والتبليغ بالأدلّة، ومتابعة طلباتك. | Scanning a store is free, no account needed. An account (30 s) lets you check a number, report with evidence and track your orders. |  |
| `hero.derja.latin` | Thabet 9bal ma tohsel. | Thabet 9bal ma tohsel. | Thabet 9bal ma tohsel. | identique au français : volontaire ? |
| `hero.derja.stamp` | ثبّت قبل ما تحصل | ثبّت قبل ما تحصل | ثبّت قبل ما تحصل |  |
| `hero.live` | En direct | مباشر | Live |  |
| `hero.mode.buyer` | Je suis acheteur | أنا مشترٍ | I'm a buyer | « أنا مشترٍ » (tanwin) — « أنا مشتري » plus courant à l'oral |
| `hero.mode.label` | Je scanne en tant que | أفحص بصفتي | I am scanning as | libellé du groupe de boutons (aria) : « أفحص بصفتي » |
| `hero.mode.store` | Je suis une boutique | أنا متجر | I'm a store |  |
| `hero.newPlatform.text` | Nouvelle plateforme : elle grandit avec vos vrais signalements. | منصّة جديدة: تكبر مع تبليغاتكم الحقيقية. | A new platform: it grows with your real reports. |  |
| `hero.newPlatform.why` | Pourquoi ? | لماذا؟ | Why? |  |
| `hero.platforms.ai` | IA qui lit le derja | ذكاء اصطناعي يقرأ الدارجة | AI that reads Derja | « ذكاء اصطناعي يقرأ الدارجة » |
| `hero.platforms.facebook` | Facebook | فيسبوك | Facebook |  |
| `hero.platforms.instagram` | Instagram | إنستغرام | Instagram |  |
| `hero.platforms.numbers` | numéros tunisiens | أرقام تونسية | Tunisian numbers |  |
| `hero.platforms.tayara` | Tayara | تيّارة | Tayara |  |
| `hero.platforms.tiktok` | TikTok | تيك توك | TikTok |  |
| `hero.scrollHint` | Comment on vérifie | كيف نتحقّق | How we verify |  |
| `hero.title.line1` | Vérifiez avant de <nb><u>payer</u>.</nb> | تحقّق قبل أن <nb><u>تدفع</u>.</nb> | Check before you <nb><u>pay</u>.</nb> |  |
| `hero.title.line2` | Vérifiez avant <nb>d''<u>expédier</u>.</nb> | تحقّق قبل أن <nb><u>تشحن</u>.</nb> | Check before you <nb><u>ship</u>.</nb> |  |
## `scanner`

| Clé | FR | AR | EN | à vérifier |
|---|---|---|---|---|
| `scanner.detected.kinds.facebook` | Facebook | فيسبوك | Facebook |  |
| `scanner.detected.kinds.facebookShare` | lien de partage Facebook | رابط مشاركة فيسبوك | Facebook share link |  |
| `scanner.detected.kinds.instagram` | Instagram | إنستغرام | Instagram |  |
| `scanner.detected.kinds.link` | lien | رابط | link |  |
| `scanner.detected.kinds.phone` | numéro tunisien | رقم تونسي | Tunisian number |  |
| `scanner.detected.kinds.tayara` | annonce Tayara | إعلان تيّارة | Tayara listing |  |
| `scanner.detected.kinds.tiktok` | TikTok | تيك توك | TikTok |  |
| `scanner.detected.kinds.tiktokShare` | lien de partage TikTok | رابط مشاركة تيك توك | TikTok share link |  |
| `scanner.detected.label` | Détecté : {platform} | تمّ التعرّف: {platform} | Detected: {platform} | « تمّ التعرّف: … » pour « Détecté : … » |
| `scanner.helper.buyer` | Boutiques : sans inscription · Numéros : compte vérifié par code SMS | المتاجر: بدون تسجيل · الأرقام: حساب موثَّق برمز SMS | Stores: no sign-up · Numbers: account verified by SMS code |  |
| `scanner.helper.buyerShort` | Boutiques : sans inscription · Numéros : code SMS | المتاجر: بدون تسجيل · الأرقام: رمز SMS | Stores: no sign-up · Numbers: SMS code |  |
| `scanner.helper.store` | Boutiques vérifiées · connexion requise · numéro complet exact · rapport privé et filigrané | متاجر موثَّقة · تسجيل الدخول مطلوب · الرقم الكامل بالضبط · تقرير خاص بعلامة مائية | Verified stores · sign-in required · exact full number · private, watermarked report | quatre segments séparés par « · », ordre RTL à contrôler à l'écran |
| `scanner.label` | Lien de boutique ou numéro | رابط المتجر أو الرقم | Store link or number |  |
| `scanner.labelShort` | Lien ou numéro | رابط أو رقم | Link or number |  |
| `scanner.placeholder` | Collez un lien ou un numéro | ألصق رابطًا أو رقمًا | Paste a link or a number |  |
| `scanner.submit.buyer` | Scanner | افحص | Scan | « افحص » (impératif) sur le bouton ; « فحص » (nom) possible |
| `scanner.submit.store` | Vérifier | تحقّق | Check | « تحقّق » pour « Vérifier » en mode boutique |
| `scanner.unresolved` | Impossible d'ouvrir ce lien de partage. Collez l'adresse de la page. | تعذّر فتح رابط المشاركة هذا. ألصق عنوان الصفحة. | We couldn't open that share link. Paste the page address. |  |
## `console`

| Clé | FR | AR | EN | à vérifier |
|---|---|---|---|---|
| `console.checks.buyer.identity.text` | Numéro du chat, numéro sur le colis, ancienne page : la même boutique sous plusieurs noms. | رقم الدردشة، الرقم على الطرد، الصفحة القديمة: المتجر نفسه بأسماء متعدّدة. | Chat number, number on the parcel, old page: the same store under several names. | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « رقم الدردشة، الرقم على الطرد، الصفحة القديمة : المتجر نفسه بأسماء متعدّدة. » |
| `console.checks.buyer.identity.title` | Identité liée | هوية مرتبطة | Linked identity |  |
| `console.checks.buyer.photos.text` | Photos déjà vues sur d'autres boutiques ou copiées d'un vendeur vérifié. | صور شوهدت من قبل في متاجر أخرى أو نُسخت من بائع موثَّق. | Photos already seen on other stores or copied from a verified seller. |  |
| `console.checks.buyer.photos.title` | Photos réutilisées | صور مُعاد استعمالها | Reused photos |  |
| `console.checks.buyer.replies.text` | La boutique a-t-elle répondu ? Le litige a-t-il été réglé ? | هل ردّ المتجر؟ هل سُوّي النزاع؟ | Did the store answer? Was the dispute settled? | « هل سُوّي النزاع؟ » pour « le litige a-t-il été réglé ? » · harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « هل ردّ المتجر ؟ هل سُوّي النزاع ؟ » |
| `console.checks.buyer.replies.title` | Réponses et résolutions | الردود والتسويات | Replies and resolutions |  |
| `console.checks.buyer.verified.text` | Seules les réclamations examinées par un modérateur comptent, avec leurs preuves. | لا تُحتسب إلا الشكاوى التي راجعها مشرف، مع أدلّتها. | Only claims reviewed by a moderator count, with their evidence. |  |
| `console.checks.buyer.verified.title` | Signalements vérifiés | تبليغات مُتحقَّق منها | Verified reports |  |
| `console.checks.store.fields.text` | Jamais le jour exact, jamais qui a signalé, jamais les preuves. | أبدًا اليوم بالضبط، أبدًا من بلّغ، أبدًا الأدلّة. | Never the exact day, never who reported, never the evidence. |  |
| `console.checks.store.fields.title` | Mois, type, statut, résultat, réponse | الشهر، النوع، الحالة، النتيجة، الردّ | Month, type, status, outcome, reply |  |
| `console.checks.store.reviewed.text` | Colis refusés, retours abusifs, injoignable : seulement ce qu'un modérateur a vérifié. | طرود مرفوضة، إرجاعات تعسّفية، تعذّر الاتصال: فقط ما تحقّق منه مشرف. | Refused parcels, abusive returns, unreachable: only what a moderator has checked. | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « طرود مرفوضة، إرجاعات تعسّفية، تعذّر الاتصال : فقط ما تحقّق منه مشرف. » |
| `console.checks.store.reviewed.title` | Signalements examinés uniquement | تبليغات مُراجَعة فقط | Reviewed reports only |  |
| `console.checks.store.stores.text` | 3 refus chez 3 boutiques pèsent plus que 3 refus chez une seule. | 3 رفضات عند 3 متاجر أثقل من 3 رفضات عند متجر واحد. | 3 refusals at 3 stores weigh more than 3 refusals at one. |  |
| `console.checks.store.stores.title` | Combien de boutiques différentes | كم متجرًا مختلفًا | How many different stores |  |
| `console.checks.store.verified.text` | Réservé aux propriétaires vérifiés. Chaque rapport porte le code de votre boutique. | مخصّص للمالكين الموثَّقين. كلّ تقرير يحمل رمز متجرك. | Verified owners only. Every report carries your store's code. |  |
| `console.checks.store.verified.title` | Connexion et boutique vérifiée | تسجيل دخول ومتجر موثَّق | Sign-in and verified store |  |
| `console.claimTypes.different_product` | produit différent | منتج مختلف | different product |  |
| `console.claimTypes.fake_listing` | photos prises ailleurs | صور مأخوذة من مكان آخر | photos taken from elsewhere |  |
| `console.claimTypes.paid_not_received` | payé, rien reçu | دُفع الثمن ولم يصل شيء | paid, nothing received |  |
| `console.claimTypes.preorder_not_delivered` | précommande jamais livrée | طلب مسبق لم يُسلَّم أبدًا | pre-order never delivered |  |
| `console.claimTypes.refused_on_delivery` | colis refusé ou acheteur injoignable | طرد مرفوض أو مشترٍ يتعذّر الاتصال به | parcel refused or buyer unreachable |  |
| `console.claimTypes.return_manipulation` | retour d'un article différent ou vide | إرجاع سلعة مختلفة أو فارغة | returned a different or empty item |  |
| `console.claimTypes.wrong_variant` | mauvaise taille, couleur ou modèle | مقاس أو لون أو طراز خاطئ | wrong size, colour or model |  |
| `console.empty.addReceipt` | Vous avez commandé ici ? Ajoutez votre reçu | اشتريت من هنا؟ أضف إيصالك | Ordered here? Add your receipt | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « اشتريت من هنا ؟ أضف إيصالك » |
| `console.empty.chip` | Aucun signalement pour l'instant | لا تبليغات حتى الآن | No reports on record |  |
| `console.empty.fileClaim` | Un problème ? Déposez une réclamation | مشكلة؟ قدّم شكوى | A problem? File a claim | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « مشكلة ؟ قدّم شكوى » |
| `console.empty.text` | Page enregistrée, photos indexées : le prochain scan saura si elle change de nom ou réutilise des photos. | سُجّلت الصفحة وفُهرست الصور: الفحص القادم سيعرف إن غيّر اسمه أو أعاد استعمال الصور. | Page recorded, photos indexed: the next scan will know if it changes its name or reuses photos. | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « سُجّلت الصفحة وفُهرست الصور : الفحص القادم سيعرف إن غيّر اسمه أو أعاد استعمال الصور. » |
| `console.empty.title` | Nouvelle sur notre radar — ça ne veut pas dire sans risque. | جديد على رادارنا — وهذا لا يعني أنّه بلا مخاطر. | New on our radar — that does not mean risk-free. |  |
| `console.errors.blocked.sendScreenshot` | Envoyer une capture | إرسال لقطة شاشة | Send a screenshot |  |
| `console.errors.blocked.text` | Nous n'avons pas pu relier ce lien à une page de boutique. Collez l'adresse de la boutique ou du profil du vendeur, ou envoyez une capture d'écran : un modérateur vérifie. | تعذّر ربط هذا الرابط بصفحة متجر. ألصق عنوان المتجر أو حساب البائع، أو أرسل لقطة شاشة: مشرف يتحقّق. | We could not match this link to a store page. Paste the address of the store or of the seller's profile, or send a screenshot: a moderator checks. | nouveau texte (revue 2) : « relier ce lien à une page de boutique » = « ربط هذا الرابط بصفحة متجر » ; « profil du vendeur » = « حساب البائع » |
| `console.errors.blocked.title` | Lien non relié à une boutique | رابط غير مرتبط بمتجر | Link not matched to a store | nouveau texte (revue 2) : « lien non relié à une boutique » = « رابط غير مرتبط بمتجر » |
| `console.errors.code` | code {code} | الرمز {code} | code {code} |  |
| `console.errors.generic.text` | Réessayez dans un instant. | أعد المحاولة بعد قليل. | Try again in a moment. |  |
| `console.errors.generic.title` | Le scan n'a pas abouti | لم يكتمل الفحص | The scan did not complete |  |
| `console.errors.rateLimited.detail` | Le scan de boutiques est limité par heure et par connexion. | عدد فحوصات المتاجر محدود لكلّ ساعة ولكلّ اتصال. | Store scans are limited per hour and per connection. | sans chiffre : la limite est un réglage admin (\`store_lookups_per_ip_per_hour\`) que la réponse 429 ne renvoie pas ; le délai d'attente, lui, vient de la réponse (\`retry_after_seconds\`) |
| `console.errors.rateLimited.text` | Réessayez dans {seconds, plural, one {# seconde} other {# secondes}}. | أعد المحاولة بعد {seconds, plural, one {ثانية واحدة} two {ثانيتين} few {# ثوانٍ} many {# ثانية} other {# ثانية}}. | Try again in {seconds, plural, one {# second} other {# seconds}}. | harmonisé (pluriel arabe complété (few 3-10 / many 11-99 / other)) — avant : « أعد المحاولة بعد {seconds, plural, one {ثانية واحدة} two {ثانيتين} other {# ثوانٍ}}. » |
| `console.errors.rateLimited.textMinutes` | Réessayez dans {minutes, plural, one {# minute} other {# minutes}}. | أعد المحاولة بعد {minutes, plural, one {دقيقة واحدة} two {دقيقتين} few {# دقائق} many {# دقيقة} other {# دقيقة}}. | Try again in {minutes, plural, one {# minute} other {# minutes}}. | pluriel arabe de دقيقة (دقيقتين / دقائق / دقيقة) ; affiché quand l'attente dépasse 60 s |
| `console.errors.rateLimited.textNoDelay` | Réessayez dans un instant. | أعد المحاولة بعد قليل. | Try again in a moment. |  |
| `console.errors.rateLimited.title` | Trop de scans pour l'instant | فحوصات كثيرة في الوقت الحالي | Too many scans for now |  |
| `console.errors.retry` | Réessayer | إعادة المحاولة | Try again |  |
| `console.errors.retryIn` | Réessayer ({seconds} s) | إعادة المحاولة ({seconds} ث) | Try again ({seconds} s) |  |
| `console.errors.retryInMinutes` | Réessayer ({minutes} min) | إعادة المحاولة ({minutes} د) | Try again ({minutes} min) | abréviation « د » pour minutes (comme « ث » pour secondes) |
| `console.errors.unreachable.starting` | Les services démarrent (environ 30 s). Réessayez dans un instant. | الخدمات قيد التشغيل (حوالي 30 ثانية). أعد المحاولة بعد قليل. | Services are starting (about 30 s). Try again in a moment. |  |
| `console.errors.unreachable.text` | Impossible de joindre TrustLinkTN. Vérifiez votre connexion, puis réessayez. | تعذّر الوصول إلى TrustLinkTN. تحقّق من اتصالك ثمّ أعد المحاولة. | TrustLinkTN cannot be reached. Check your connection, then try again. |  |
| `console.errors.unreachable.title` | Service injoignable | تعذّر الوصول إلى الخدمة | Service unreachable |  |
| `console.examples.aNumber` | un numéro | رقم هاتف | a number |  |
| `console.examples.buyerNumber` | un numéro d'acheteur | رقم مشترٍ | a buyer's number |  |
| `console.examples.newStore` | sans signalement | بدون تبليغات | no reports |  |
| `console.examples.reportedStore` | boutique signalée | متجر مُبلَّغ عنه | reported store |  |
| `console.log.aiEmpty` | IA : page enregistrée · {photos, plural, =0 {aucune photo indexée} one {# photo indexée} other {# photos indexées}} | الذكاء الاصطناعي: تسجيل الصفحة · {photos, plural, =0 {لا صورة مفهرسة} one {صورة واحدة مفهرسة} two {صورتان مفهرستان} few {# صور مفهرسة} many {# صورة مفهرسة} other {# صورة مفهرسة}} | AI: page recorded · {photos, plural, =0 {no photo indexed} one {# photo indexed} other {# photos indexed}} | harmonisé (pas d'espace avant la ponctuation en arabe ; préfixe « IA : » = الذكاء الاصطناعي:) — avant : « ذكاء اصطناعي : تسجيل الصفحة · {photos, plural, =0 {لا صورة مفهرسة} one {صورة واحدة مفهرسة} two {صورتان مفهرستان} other {# صور مفهرسة}} » |
| `console.log.aiReport` | IA : {photos, plural, =0 {aucune photo indexée} one {# photo comparée} other {# photos comparées}} · {reviewed, plural, =0 {aucun signalement examiné} one {# signalement examiné} other {# signalements examinés}} | الذكاء الاصطناعي: {photos, plural, =0 {لا صورة مفهرسة} one {مقارنة صورة واحدة} two {مقارنة صورتين} few {مقارنة # صور} many {مقارنة # صورة} other {مقارنة # صورة}} · {reviewed, plural, =0 {لا تبليغ مُراجَع} one {تبليغ واحد مُراجَع} two {تبليغان مُراجَعان} few {# تبليغات مُراجَعة} many {# تبليغًا مُراجَعًا} other {# تبليغ مُراجَع}} | AI: {photos, plural, =0 {no photo indexed} one {# photo compared} other {# photos compared}} · {reviewed, plural, =0 {no reviewed report} one {# reviewed report} other {# reviewed reports}} | harmonisé (pas d'espace avant la ponctuation en arabe ; préfixe « IA : » = الذكاء الاصطناعي:) — avant : « ذكاء اصطناعي : {photos, plural, =0 {مقارنة الصور} one {مقارنة صورة واحدة} two {مقارنة صورتين} other {مقارنة # صور}} · {reviewed, plural, =0 {لا تبليغ مُراجَع} one {تبليغ واحد مُراجَع} two {تبليغان مُراجَعان} other {# تبليغات مُراجَعة}} » |
| `console.log.failed` | scan interrompu · {code} | توقّف الفحص · {code} | scan stopped · {code} |  |
| `console.log.identity` | {numbers, plural, =0 {aucun numéro lié} one {# numéro lié} other {# numéros liés}} · {handles, plural, =0 {aucun ancien nom} one {# ancien nom trouvé} other {# anciens noms trouvés}} | {numbers, plural, =0 {لا رقم مرتبط} one {رقم مرتبط واحد} two {رقمان مرتبطان} few {# أرقام مرتبطة} many {# رقمًا مرتبطًا} other {# رقم مرتبط}} · {handles, plural, =0 {لا اسم قديم} one {اسم قديم واحد} two {اسمان قديمان} few {# أسماء قديمة} many {# اسمًا قديمًا} other {# اسم قديم}} | {numbers, plural, =0 {no linked number} one {# linked number} other {# linked numbers}} · {handles, plural, =0 {no old name} one {# old name found} other {# old names found}} | harmonisé (pluriel arabe complété (few 3-10 / many 11-99 / other)) — avant : « {numbers, plural, =0 {لا رقم مرتبط} one {رقم مرتبط واحد} two {رقمان مرتبطان} other {# أرقام مرتبطة}} · {handles, plural, =0 {لا اسم قديم} one {اسم قديم واحد} two {اسمان قديمان} other {# أسماء قديمة}} » |
| `console.log.readyEmpty` | rapport prêt · rien à signaler pour l'instant | التقرير جاهز · لا شيء للتبليغ حاليًا | report ready · nothing to report for now |  |
| `console.log.readyReport` | rapport prêt · faits seulement | التقرير جاهز · وقائع فقط | report ready · facts only |  |
| `console.log.recognized` | {platform} reconnu | تمّ التعرّف على {platform} | {platform} recognised |  |
| `console.outcomes.cash_remitted` | Résolu : espèces reversées | سُوّي: أُعيد المبلغ نقدًا | Resolved: cash paid back | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « سُوّي : أُعيد المبلغ نقدًا » |
| `console.outcomes.contradicted` | A répondu avec des preuves contradictoires | ردّ بأدلّة مناقضة | Answered with contradicting evidence |  |
| `console.outcomes.delivery_fee_paid` | Résolu : frais de livraison payés | سُوّي: دُفعت رسوم التوصيل | Resolved: delivery fee paid | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « سُوّي : دُفعت رسوم التوصيل » |
| `console.outcomes.dismissed` | Non retenu par la modération | لم تُقبل من الإشراف | Not retained by moderation |  |
| `console.outcomes.dismissed_insufficient` | Non retenu : preuves insuffisantes | لم تُقبل: أدلّة غير كافية | Not retained: insufficient evidence | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « لم تُقبل : أدلّة غير كافية » |
| `console.outcomes.dismissed_manipulated` | Non retenu : preuves modifiées | لم تُقبل: أدلّة معدَّلة | Not retained: manipulated evidence | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « لم تُقبل : أدلّة معدَّلة » |
| `console.outcomes.dismissed_out_of_scope` | Non retenu : hors périmètre | لم تُقبل: خارج النطاق | Not retained: out of scope | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « لم تُقبل : خارج النطاق » |
| `console.outcomes.misunderstanding` | Résolu : malentendu | سُوّي: سوء فهم | Resolved: misunderstanding | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « سُوّي : سوء فهم » |
| `console.outcomes.not_contradicted` | A répondu, réclamation non contredite | ردّ دون دحض الشكوى | Answered, claim not contradicted |  |
| `console.outcomes.parcel_found` | Résolu : colis retrouvé ou livré | سُوّي: عُثر على الطرد أو سُلّم | Resolved: parcel found or delivered | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « سُوّي : عُثر على الطرد أو سُلّم » |
| `console.outcomes.partially_compensated` | Résolu : compensation partielle | سُوّي: تعويض جزئي | Resolved: partially compensated | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « سُوّي : تعويض جزئي » |
| `console.outcomes.refunded` | Résolu : remboursé | سُوّي: استُرجع المبلغ | Resolved: refunded | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « سُوّي : استُرجع المبلغ » |
| `console.outcomes.replaced` | Résolu : remplacé ou renvoyé | سُوّي: استُبدل أو أُعيد الإرسال | Resolved: replaced or re-sent | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « سُوّي : استُبدل أو أُعيد الإرسال » |
| `console.outcomes.returned_refunded` | Résolu : retourné et remboursé | سُوّي: أُرجع واستُرجع المبلغ | Resolved: returned and refunded | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « سُوّي : أُرجع واستُرجع المبلغ » |
| `console.outcomes.unanswered` | Sans réponse | بلا ردّ | Not answered |  |
| `console.phoneGate.check` | Vérifier ce numéro | فحص هذا الرقم | Check this number |  |
| `console.phoneGate.haveAccount` | Déjà un compte ? | لديك حساب؟ | Already have an account? | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « لديك حساب ؟ » |
| `console.phoneGate.signedIn` | Vous êtes connecté : la vérification d'un numéro se fait depuis votre compte, jamais depuis un lien. | أنت مسجَّل الدخول: فحص الأرقام يتمّ من حسابك، لا من رابط أبدًا. | You are signed in: numbers are checked from your account, never from a link. | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « أنت مسجَّل الدخول : فحص الأرقام يتمّ من حسابك، لا من رابط أبدًا. » |
| `console.phoneGate.signIn` | Se connecter | تسجيل الدخول | Sign in |  |
| `console.phoneGate.signUp` | Créer un compte · 30 s | إنشاء حساب · 30 ثانية | Create an account · 30 s | harmonisé (secondes en toutes lettres sur un bouton) — avant : « إنشاء حساب · 30 ث » |
| `console.phoneGate.text` | Pour protéger les particuliers, la recherche par numéro est réservée aux comptes vérifiés par code SMS. Gratuit, 30 secondes. Votre propre numéro ? Vous verrez tout ce qui le concerne. | حماية للأفراد، البحث بالرقم مخصّص للحسابات الموثَّقة برمز SMS. مجّانًا، 30 ثانية. رقمك أنت؟ سترى كلّ ما يخصّه. | To protect individuals, searching by number is reserved to accounts verified by SMS code. Free, 30 seconds. Your own number? You will see everything about it. | « رقمك أنت؟ سترى كلّ ما يخصّه » pour « Votre propre numéro ? … » · harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « حماية للأفراد، البحث بالرقم مخصّص للحسابات الموثَّقة برمز SMS. مجّانًا، 30 ثانية. رقمك أنت ؟ سترى كلّ ما يخصّه. » |
| `console.phoneGate.title` | Vérifier un numéro demande un compte | فحص رقم يتطلّب حسابًا | Checking a number needs an account |  |
| `console.platforms.facebook` | Facebook | فيسبوك | Facebook |  |
| `console.platforms.facebook_share` | lien de partage Facebook | رابط مشاركة فيسبوك | Facebook share link |  |
| `console.platforms.instagram` | Instagram | إنستغرام | Instagram |  |
| `console.platforms.link` | lien | رابط | link |  |
| `console.platforms.phone` | numéro tunisien | رقم تونسي | Tunisian number |  |
| `console.platforms.tayara` | annonce Tayara | إعلان تيّارة | Tayara listing |  |
| `console.platforms.tiktok` | TikTok | تيك توك | TikTok |  |
| `console.platforms.tiktok_share` | lien de partage TikTok | رابط مشاركة تيك توك | TikTok share link |  |
| `console.report.copied` | Copié | تم النسخ | Copied |  |
| `console.report.copy` | Copier l'identifiant | نسخ المعرّف | Copy the identifier |  |
| `console.report.factsOnly` | faits seulement | وقائع فقط | facts only |  |
| `console.report.fullReport` | Rapport complet | التقرير الكامل | Full report |  |
| `console.report.handle` | Identifiant de la boutique | معرّف المتجر | Store identifier |  |
| `console.report.history.empty` | Rien d'autre pour l'instant. | لا شيء آخر حاليًا. | Nothing else for now. |  |
| `console.report.history.firstSeen` | Première fois vue sur TrustLinkTN | أوّل ظهور على TrustLinkTN | First seen on TrustLinkTN |  |
| `console.report.history.renamed` | Renommée : {from} → {to} | تغيير الاسم: {from} ← {to} | Renamed: {from} → {to} | flèche → entre deux identifiants latins (rendu LTR dans la phrase arabe) · harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « تغيير الاسم : {from} ← {to} » |
| `console.report.history.reviewed` | {count, plural, one {# signalement examiné} other {# signalements examinés}} · niveau <b>{tier}</b> | {count, plural, one {تبليغ واحد مُراجَع} two {تبليغان مُراجَعان} few {# تبليغات مُراجَعة} many {# تبليغًا مُراجَعًا} other {# تبليغ مُراجَع}} · المستوى <b>{tier}</b> | {count, plural, one {# reviewed report} other {# reviewed reports}} · level <b>{tier}</b> | harmonisé (pluriel arabe complété (few 3-10 / many 11-99 / other)) — avant : « {count, plural, one {تبليغ واحد مُراجَع} two {تبليغان مُراجَعان} other {# تبليغات مُراجَعة}} · المستوى <b>{tier}</b> » |
| `console.report.history.undated` | — | — | — |  |
| `console.report.history.underReview` | {count, plural, one {# signalement en examen} other {# signalements en examen}} | {count, plural, one {تبليغ واحد قيد المراجعة} two {تبليغان قيد المراجعة} few {# تبليغات قيد المراجعة} many {# تبليغًا قيد المراجعة} other {# تبليغ قيد المراجعة}} | {count, plural, one {# report under review} other {# reports under review}} | harmonisé (pluriel arabe complété (few 3-10 / many 11-99 / other)) — avant : « {count, plural, one {تبليغ واحد قيد المراجعة} two {تبليغان قيد المراجعة} other {# تبليغات قيد المراجعة}} » |
| `console.report.history.verified` | Propriétaire vérifié | المالك موثَّق | Owner verified |  |
| `console.report.meta.firstSeenToday` | première fois vue : aujourd'hui | أوّل ظهور: اليوم | first seen: today | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « أوّل ظهور : اليوم » |
| `console.report.meta.formerName` | ancien nom {handle} | الاسم القديم {handle} | old name {handle} |  |
| `console.report.meta.linkUnresolved` | lien de partage non résolu | رابط مشاركة لم يُحلّ | share link not resolved |  |
| `console.report.meta.ownerVerified` | propriétaire vérifié | المالك موثَّق | owner verified |  |
| `console.report.meta.seenSince` | vue depuis {date} | على رادارنا منذ {date} | seen since {date} | harmonisé (« vue depuis » = على رادارنا منذ) — avant : « مرئي منذ {date} » |
| `console.report.replies.both` | Les réponses restent visibles à côté des signalements. Les deux versions, toujours. | تبقى الردود ظاهرة إلى جانب التبليغات. الروايتان، دائمًا. | Replies stay visible next to the reports. Both versions, always. |  |
| `console.report.replies.count` | {answered, plural, =0 {0 réponse} one {# réponse} other {# réponses}} sur {total} | {answered, plural, =0 {0 ردّ} one {ردّ واحد} two {ردّان} other {# ردود}} من {total} | {answered, plural, =0 {0 replies} one {# reply} other {# replies}} out of {total} | pluriel de ردّ : ردود / ردًّا |
| `console.report.replies.item` | {count} · {label} | {count} · {label} | {count} · {label} | identique au français : volontaire ? |
| `console.report.replies.lateReply` | La boutique peut encore répondre : une réponse tardive avec preuves rouvre le dossier et le passe en <b>Contesté</b>. | ما زال بإمكان المتجر الردّ: ردّ متأخّر بأدلّة يعيد فتح الملفّ وينقله إلى <b>متنازَع عليه</b>. | The store can still answer: a late reply with evidence reopens the case and moves it to <b>Disputed</b>. | Contesté = « متنازَع عليه » · harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « ما زال بإمكان المتجر الردّ : ردّ متأخّر بأدلّة يعيد فتح الملفّ وينقله إلى <b>متنازَع عليه</b>. » |
| `console.report.replies.outcomes` | Résultats | النتائج | Outcomes |  |
| `console.report.replies.statuses` | Statuts | الحالات | Statuses |  |
| `console.report.replies.window` | Fenêtre de réponse de {days} jours pour chaque signalement. | مهلة الردّ {days} يومًا لكلّ تبليغ. | Reply window of {days} days for every report. | « pour chaque signalement » = « لكلّ تبليغ » |
| `console.report.share` | Partager | مشاركة | Share |  |
| `console.report.shareFacts.nameChanges` | {count, plural, one {# changement de nom} other {# changements de nom}} | {count, plural, one {تغيير اسم واحد} two {تغييرا اسم} few {# تغييرات اسم} many {# تغييرًا للاسم} other {# تغيير اسم}} | {count, plural, one {# name change} other {# name changes}} | harmonisé (pluriel arabe complété (few 3-10 / many 11-99 / other)) — avant : « {count, plural, one {تغيير اسم واحد} two {تغييرا اسم} other {# تغييرات اسم}} » |
| `console.report.shareFacts.orders` | {count, plural, one {# commande confirmée} other {# commandes confirmées}} | {count, plural, one {طلب واحد مؤكَّد} two {طلبان مؤكَّدان} few {# طلبات مؤكَّدة} many {# طلبًا مؤكَّدًا} other {# طلب مؤكَّد}} | {count, plural, one {# confirmed order} other {# confirmed orders}} | harmonisé (pluriel arabe complété (few 3-10 / many 11-99 / other)) — avant : « {count, plural, one {طلب واحد مؤكَّد} two {طلبان مؤكَّدان} other {# طلبات مؤكَّدة}} » |
| `console.report.shareFacts.photos` | {also}/{indexed} photos vues sur d'autres boutiques | {also}/{indexed} صور شوهدت في متاجر أخرى | {also}/{indexed} photos seen on other stores |  |
| `console.report.shareFacts.replies` | {answered}/{total} réponses | {answered}/{total} ردود | {answered}/{total} replies |  |
| `console.report.shareLabel` | Partager sur WhatsApp | مشاركة عبر واتساب | Share on WhatsApp |  |
| `console.report.shareText` | TrustLinkTN · {handle} · {level} · {facts} · {link} | TrustLinkTN · {handle} · {level} · {facts} · {link} | TrustLinkTN · {handle} · {level} · {facts} · {link} | identique au français : volontaire ? |
| `console.report.tabs.facts` | Faits | الوقائع | Facts |  |
| `console.report.tabs.history` | Historique | السجلّ | History |  |
| `console.report.tabs.label` | Rapport | التقرير | Report |  |
| `console.report.tabs.replies` | Réponses | الردود | Replies |  |
| `console.report.tiles.nameChanges` | {count, plural, one {changement de nom} other {changements de nom}} | {count, plural, one {تغيير اسم} two {تغييرا اسم} other {تغييرات اسم}} | {count, plural, one {name change} other {name changes}} |  |
| `console.report.tiles.orders` | commandes confirmées par des acheteurs | طلبات أكّدها المشترون | orders confirmed by buyers |  |
| `console.report.tiles.photos` | photos vues sur d'autres boutiques | صور شوهدت في متاجر أخرى | photos seen on other stores |  |
| `console.report.tiles.replies` | réponses de la boutique | ردود المتجر | replies from the store |  |
| `console.report.tree.chatNumber` | numéro du chat WhatsApp | رقم دردشة واتساب | WhatsApp chat number |  |
| `console.report.tree.eyebrow` | Identité liée : même boutique, plusieurs identifiants | هوية مرتبطة: المتجر نفسه، معرّفات متعدّدة | Linked identity: same store, several identifiers | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « هوية مرتبطة : المتجر نفسه، معرّفات متعدّدة » |
| `console.report.tree.formerName` | ancien nom de la page | الاسم القديم للصفحة | old name of the page |  |
| `console.report.tree.linkedNumber` | numéro lié | رقم مرتبط | linked number |  |
| `console.report.tree.parcelNumber` | numéro sur l'étiquette du colis | الرقم على ملصق الطرد | number on the parcel label |  |
| `console.status.analysing` | Analyse | تحليل | Analysing |  |
| `console.status.announce.empty` | Rapport prêt : aucun signalement pour l'instant | التقرير جاهز: لا تبليغات حتى الآن | Report ready: no reports on record | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « التقرير جاهز : لا تبليغات حتى الآن » |
| `console.status.announce.error` | Le scan n'a pas abouti | لم يكتمل الفحص | The scan did not complete |  |
| `console.status.announce.gate` | Un compte est nécessaire pour continuer | يلزم حساب للمتابعة | An account is needed to continue |  |
| `console.status.announce.report` | Rapport prêt : {level} | التقرير جاهز: {level} | Report ready: {level} | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « التقرير جاهز : {level} » |
| `console.status.announce.scanning` | Scan en cours : {input} | فحص جارٍ: {input} | Scanning: {input} | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « فحص جارٍ : {input} » |
| `console.status.announce.unknown` | Entrée non reconnue | مُدخَل غير معروف | Input not recognised |  |
| `console.status.clock` | Heure locale | التوقيت المحلي | Local time |  |
| `console.status.newScan` | Nouveau scan | فحص جديد | New scan |  |
| `console.status.scanId` | scan #{id} | فحص #{id} | scan #{id} |  |
| `console.status.scanLine` | scan #{id} · {time} | فحص #{id} · {time} | scan #{id} · {time} |  |
| `console.status.try` | Essayer : | جرّب: | Try: | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « جرّب : » |
| `console.status.waiting` | EN ATTENTE | في الانتظار | STANDING BY |  |
| `console.statuses.awaiting_response` | en attente de la réponse de l'autre partie | بانتظار ردّ الطرف الآخر | waiting for the other side's answer |  |
| `console.statuses.closed_by_moderation` | résultat enregistré | النتيجة مسجَّلة | outcome recorded |  |
| `console.statuses.disputed` | les deux parties ont répondu | ردّ الطرفان | both sides answered |  |
| `console.statuses.removed_by_moderation` | non publié | غير منشور | not published |  |
| `console.statuses.resolved_by_agreement` | résolu à l'amiable | سُوّي بالتراضي | resolved by agreement |  |
| `console.statuses.submitted` | en examen | قيد المراجعة | in review |  |
| `console.statuses.unanswered` | sans réponse (pas définitif : une réponse tardive rouvre le dossier) | بلا ردّ (ليس نهائيًا: ردّ متأخّر يعيد فتح الملفّ) | not answered (not final: a late reply reopens it) | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « بلا ردّ (ليس نهائيًا : ردّ متأخّر يعيد فتح الملفّ) » |
| `console.steps.ai` | IA : preuves lues, photos comparées | الذكاء الاصطناعي: قراءة الأدلّة، مقارنة الصور | AI: evidence read, photos compared | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « الذكاء الاصطناعي : قراءة الأدلّة، مقارنة الصور » |
| `console.steps.identity` | Identité résolue : numéros liés, anciens noms | حلّ الهوية: أرقام مرتبطة، أسماء قديمة | Identity resolved: linked numbers, old names | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « حلّ الهوية : أرقام مرتبطة، أسماء قديمة » |
| `console.steps.platform` | Plateforme et identifiant reconnus | التعرّف على المنصّة والمعرّف | Platform and identifier recognised |  |
| `console.steps.ready` | Rapport prêt | التقرير جاهز | Report ready |  |
| `console.storeGate.demo.delivered` | commandes livrées | طلبات مسلَّمة | orders delivered |  |
| `console.storeGate.demo.reports` | signalements, 2 boutiques | تبليغات، متجران | reports, 2 stores |  |
| `console.storeGate.demo.results.confirmed` | confirmé | مؤكَّد | confirmed |  |
| `console.storeGate.demo.results.settledReplied` | réglé · a répondu | سُوّي · ردّ | settled · answered |  |
| `console.storeGate.demo.results.unanswered` | sans réponse | بلا ردّ | not answered |  |
| `console.storeGate.demo.rows.delivered` | Livré | مسلَّم | Delivered |  |
| `console.storeGate.demo.rows.refusedSettled` | Colis refusé | طرد مرفوض | Parcel refused |  |
| `console.storeGate.demo.rows.refusedUnanswered` | Colis refusé | طرد مرفوض | Parcel refused |  |
| `console.storeGate.demoNote` | Aperçu flouté d'un rapport de démonstration. | معاينة مموّهة لتقرير تجريبي. | Blurred preview of a demo report. |  |
| `console.storeGate.signIn` | Se connecter | تسجيل الدخول | Sign in |  |
| `console.storeGate.signUp` | Créer un compte | إنشاء حساب | Create an account |  |
| `console.storeGate.text` | Le rapport acheteur (mois, type, résultat, réponse, filigrane) s'ouvre en deux étapes : un compte (30 s), puis la vérification de votre boutique par un code dans votre bio (48 h). | تقرير المشتري (الشهر، النوع، النتيجة، الردّ، العلامة المائية) يُفتح على خطوتين: حساب (30 ثانية)، ثمّ توثيق متجرك برمز في نبذتك (48 ساعة). | The buyer report (month, type, outcome, reply, watermark) opens in two steps: an account (30 s), then your store's verification with a code in your bio (48 h). | harmonisé (pas d'espace avant la ponctuation en arabe ; secondes en toutes lettres dans une phrase ; heures en toutes lettres dans une phrase) — avant : « تقرير المشتري (الشهر، النوع، النتيجة، الردّ، العلامة المائية) يُفتح على خطوتين : حساب (30 ث)، ثمّ توثيق متجرك برمز في نبذتك (48 س). » |
| `console.storeGate.title` | Réservé aux boutiques vérifiées | مخصّص للمتاجر الموثَّقة | Verified stores only |  |
| `console.tiers.corroborated.label` | Signalements corroborés | تبليغات مؤكَّدة | Corroborated reports | harmonisé (Corroborés = مؤكَّدة partout) — avant : « تبليغات متطابقة » |
| `console.tiers.corroborated.text` | {count} indépendants, confirmés par un modérateur | {count} مستقلّة، أكّدها مشرف | {count} independent, confirmed by a moderator |  |
| `console.tiers.disputed.label` | Contesté | متنازَع عليه | Disputed |  |
| `console.tiers.disputed.text` | la partie signalée a répondu avec des preuves : les deux versions sont visibles | الطرف المُبلَّغ عنه ردّ بأدلّة: الروايتان ظاهرتان | the reported party answered with evidence: both versions are visible | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « الطرف المُبلَّغ عنه ردّ بأدلّة : الروايتان ظاهرتان » |
| `console.tiers.multiple_reports.label` | Plusieurs signalements | عدّة تبليغات | Several reports |  |
| `console.tiers.multiple_reports.text` | {count} signalements examinés, sous le seuil | {count} تبليغات مُراجَعة، دون العتبة | {count} reviewed reports, below the threshold |  |
| `console.tiers.no_reports.label` | Aucun signalement | لا تبليغات | No reports |  |
| `console.tiers.no_reports.text` | rien sur le dossier pour l'instant | لا شيء في الملفّ حتى الآن | nothing on record for now |  |
| `console.tiers.resolved.label` | Résolu à l'amiable | سُوّي بالتراضي | Resolved by agreement |  |
| `console.tiers.resolved.text` | réglé par accord des deux parties, jamais par une seule | سُوّي باتفاق الطرفين، لا بطرف واحد أبدًا | settled by agreement of both parties, never by one alone |  |
| `console.tiers.single_report.label` | Un signalement | تبليغ واحد | One report |  |
| `console.tiers.single_report.text` | 1 signalement indépendant, examiné par un modérateur | تبليغ مستقلّ واحد، راجعه مشرف | 1 independent report, reviewed by a moderator |  |
| `console.tiers.under_final_review.label` | En examen final | قيد المراجعة النهائية | Under final review |  |
| `console.tiers.under_final_review.text` | {count, plural, one {# signalement publié après les contrôles automatiques} other {# signalements publiés après les contrôles automatiques}} · un modérateur confirme encore | {count, plural, one {تبليغ واحد نُشر بعد الفحوصات الآلية} two {تبليغان نُشرا بعد الفحوصات الآلية} few {# تبليغات نُشرت بعد الفحوصات الآلية} many {# تبليغًا نُشر بعد الفحوصات الآلية} other {# تبليغ نُشر بعد الفحوصات الآلية}} · مشرف يؤكّد لاحقًا | {count, plural, one {# report published after the automatic checks} other {# reports published after the automatic checks}} · a moderator still confirms | harmonisé (pluriel arabe complété (few 3-10 / many 11-99 / other)) — avant : « {count, plural, one {تبليغ واحد نُشر بعد الفحوصات الآلية} two {تبليغان نُشرا بعد الفحوصات الآلية} other {# تبليغات نُشرت بعد الفحوصات الآلية}} · مشرف يؤكّد لاحقًا » |
| `console.tiers.under_review.label` | En examen | قيد المراجعة | Under review |  |
| `console.tiers.under_review.text` | {count, plural, one {# signalement reçu, pas encore examiné} other {# signalements reçus, pas encore examinés}} : compte et type seulement | {count, plural, one {تبليغ واحد وصل ولم يُراجَع بعد} two {تبليغان وصلا ولم يُراجَعا بعد} few {# تبليغات وصلت ولم تُراجَع بعد} many {# تبليغًا وصل ولم يُراجَع بعد} other {# تبليغ وصل ولم يُراجَع بعد}}: العدد والنوع فقط | {count, plural, one {# report received, not yet reviewed} other {# reports received, not yet reviewed}}: count and type only | harmonisé (pas d'espace avant la ponctuation en arabe) — avant : « {count, plural, one {تبليغ واحد وصل ولم يُراجَع بعد} two {تبليغان وصلا ولم يُراجَعا بعد} other {# تبليغات وصلت ولم تُراجَع بعد}} : العدد والنوع فقط » |
| `console.title.buyer` | Console de scan | وحدة الفحص | Scan console | « لوحة الفحص » pour « Console de scan » |
| `console.title.store` | Rapport acheteur | تقرير المشتري | Buyer report |  |
| `console.types.count` | {type} · {count} | {type} · {count} | {type} · {count} | identique au français : volontaire ? |
| `console.types.unclassified` | type à préciser | نوع يُحدَّد لاحقًا | type to be set |  |
| `console.unknown.buyer.text` | Collez un lien Facebook, Instagram, TikTok ou Tayara, un lien de partage, ou un numéro tunisien à 8 chiffres. | الصق رابط فيسبوك أو إنستغرام أو تيك توك أو تيّارة، أو رابط مشاركة، أو رقمًا تونسيًا من 8 أرقام. | Paste a Facebook, Instagram, TikTok or Tayara link, a share link, or an 8-digit Tunisian number. |  |
| `console.unknown.buyer.title` | Entrée non reconnue | مُدخَل غير معروف | Input not recognised |  |
| `console.unknown.store.text` | La vérification d'un acheteur demande son numéro exact, à 8 chiffres, jamais une recherche partielle. | فحص مشترٍ يتطلّب رقمه بالضبط، 8 أرقام، لا بحثًا جزئيًا أبدًا. | Checking a buyer needs their exact 8-digit number, never a partial search. |  |
| `console.unknown.store.title` | Entrez le numéro complet | أدخل الرقم كاملًا | Enter the full number |  |
## `journey`

| Clé | FR | AR | EN | à vérifier |
|---|---|---|---|---|
| `journey.demo.askEvidence` | Demander des preuves | طلب أدلّة | Request evidence |  |
| `journey.demo.chatCapture` | Capture chat | لقطة محادثة | Chat capture |  |
| `journey.demo.checks.amount` | ✓ montant | ✓ المبلغ | ✓ amount |  |
| `journey.demo.checks.number` | ✓ numéro | ✓ الرقم | ✓ number |  |
| `journey.demo.checks.unique` | ✓ jamais réutilisée | ✓ لم تُستعمل من قبل | ✓ never reused |  |
| `journey.demo.claimBubble` | Colis reçu ≠ photos. <muted>2 preuves</muted> | الطرد المستلَم ≠ الصور. <muted>دليلان</muted> | Parcel received ≠ photos. <muted>2 pieces of evidence</muted> |  |
| `journey.demo.classified` | → produit différent | ← منتج مختلف | → different product |  |
| `journey.demo.confidence` | 92 % | 92 % | 92 % |  |
| `journey.demo.confirm` | Confirmer | تأكيد | Confirm |  |
| `journey.demo.corroborated` | Signalements corroborés | تبليغات مؤكَّدة | Corroborated reports |  |
| `journey.demo.count` | 3 · produit différent | 3 · منتج مختلف | 3 · different product |  |
| `journey.demo.fileFacts` | 3 contrôles ✓ · confiance 92 % · boutique présente dans les preuves | 3 فحوص ✓ · ثقة 92 % · المتجر موجود في الأدلّة | 3 checks ✓ · confidence 92 % · store present in the evidence |  |
| `journey.demo.fileReceived` | Dossier IA reçu | وصل ملف الذكاء الاصطناعي | AI file received |  |
| `journey.demo.privateEvidence` | preuves privées | أدلّة خاصّة | private evidence |  |
| `journey.demo.quote` | « ba3athli produit 8alet » | «ba3athli produit 8alet» | “ba3athli produit 8alet” | harmonisé (guillemets sans espace intérieur) — avant : « « ba3athli produit 8alet » » |
| `journey.demo.receipt` | Reçu | وصل | Receipt |  |
| `journey.demo.replyBubble` | Voici le suivi et la photo d'envoi. | هذا التتبّع وصورة الإرسال. | Here is the tracking and the shipping photo. |  |
| `journey.demo.replyChip` | preuve jointe · suivi + photo | دليل مرفق · تتبّع + صورة | evidence attached · tracking + photo |  |
| `journey.demo.required` | obligatoire | إجباري | required |  |
| `journey.demo.underReview` | En cours d'examen | قيد المراجعة | Under review | harmonisé (En examen = قيد المراجعة (فحص = scan)) — avant : « قيد الفحص » |
| `journey.eyebrow` | Comment on vérifie | كيف نتحقّق | How we verify |  |
| `journey.label` | Comment on vérifie | كيف نتحقّق | How we verify |  |
| `journey.note` | L'IA prépare le dossier. <b>Une personne décide.</b> Toujours. | الذكاء الاصطناعي يجهّز الملف. <b>إنسان يقرّر.</b> دائمًا. | AI prepares the file. <b>A person decides.</b> Always. |  |
| `journey.steps.ai.demo.amount` | 89,500 DT | 89,500 د.ت | 89.500 DT |  |
| `journey.steps.ai.demo.confidence` | 92 % | 92 % | 92% |  |
| `journey.steps.ai.demo.date` | 12/09 | 12/09 | 12/09 |  |
| `journey.steps.ai.demo.number` | 22 123 456 | 22 123 456 | 22 123 456 |  |
| `journey.steps.ai.demo.quote` | « ba3athli produit 8alet » | «ba3athli produit 8alet» | “ba3athli produit 8alet” |  |
| `journey.steps.ai.demo.result` | → produit différent | ← منتج مختلف | → different product | flèche ← en tête de ligne (sens RTL) |
| `journey.steps.ai.text` | Derja, arabizi, français. Elle extrait, compare, prépare. <b>Ne décide jamais.</b> | دارجة، عربيزي، فرنسية. يستخرج، يقارن، يجهّز. <b>لا يقرّر أبدًا.</b> | Derja, Arabizi, French. It extracts, compares, prepares. <b>Never decides.</b> | « دارجة، عربيزي، فرنسية » ; « لا يقرّر أبدًا » |
| `journey.steps.ai.title` | L'IA lit et vérifie | الذكاء الاصطناعي يقرأ ويتحقّق | AI reads and checks |  |
| `journey.steps.evidence.demo.amount` | 89,500 DT | 89,500 د.ت | 89.500 DT |  |
| `journey.steps.evidence.demo.chat` | CAPTURE CHAT | لقطة الدردشة | CHAT SCREENSHOT | « لقطة الدردشة » pour CAPTURE CHAT (étiquette capitale) |
| `journey.steps.evidence.demo.receipt` | REÇU | وصل | RECEIPT |  |
| `journey.steps.evidence.demo.required` | obligatoire | إلزامي | required |  |
| `journey.steps.evidence.text` | Capture, reçu, vidéo ou suivi de colis. Sans preuve, rien ne part. | لقطة شاشة، وصل، فيديو أو تتبّع طرد. بدون دليل، لا شيء يُرسل. | Screenshot, receipt, video or parcel tracking. Without evidence, nothing goes out. |  |
| `journey.steps.evidence.title` | Preuves obligatoires | أدلّة إلزامية | Evidence required |  |
| `journey.steps.human.demo.askEvidence` | Demander des preuves | طلب أدلّة | Ask for evidence |  |
| `journey.steps.human.demo.confirm` | Confirmer | تأكيد | Confirm |  |
| `journey.steps.human.text` | Le modérateur confirme que la boutique ou le numéro apparaît dans les preuves. Voie rapide ≥ 90 % : « en examen final », toujours confirmé. | المشرف يؤكّد أنّ المتجر أو الرقم يظهر في الأدلّة. المسار السريع 90 % أو أكثر: «قيد المراجعة النهائية»، ويُؤكَّد دائمًا. | The moderator confirms that the store or the number appears in the evidence. Fast track ≥ 90%: “under final review”, always confirmed. | « ≥ 90 % » écrit « 90 % أو أكثر » ; « المسار السريع » pour « voie rapide » |
| `journey.steps.human.title` | Une personne examine | إنسان يراجع | A person reviews |  |
| `journey.steps.public.demo.before` | En cours d'examen | قيد المراجعة | Under review |  |
| `journey.steps.public.demo.count` | 3 · produit différent | 3 · منتج مختلف | 3 · different product |  |
| `journey.steps.public.demo.privateEvidence` | preuves privées | أدلّة خاصة | private evidence |  |
| `journey.steps.public.text` | Nombre, type, réponses, résolution. Preuves privées. Jamais d'étiquette. | العدد، النوع، الردود، التسوية. الأدلّة خاصة. لا تصنيف أبدًا. | Count, type, replies, resolution. Evidence stays private. Never a label. |  |
| `journey.steps.public.title` | Public : des faits | للعموم: وقائع | Public: facts |  |
| `journey.steps.reply.demo.claim` | Colis reçu ≠ photos. | الطرد المستلَم ≠ الصور. | Parcel received ≠ photos. |  |
| `journey.steps.reply.demo.claimEvidence` | 2 preuves | دليلان | 2 pieces of evidence |  |
| `journey.steps.reply.text` | La partie signalée répond avec ses preuves. Les deux versions restent visibles. | الطرف المُبلَّغ عنه يردّ بأدلّته. الروايتان تبقيان ظاهرتين. | The reported party replies with its own evidence. Both versions stay visible. |  |
| `journey.steps.reply.title` | Droit de réponse | حقّ الردّ | Right of reply |  |
| `journey.steps.review.text` | Le modérateur confirme que la boutique ou le numéro apparaît dans les preuves. Voie rapide ≥ 90 % : « en examen final », toujours confirmé. | المشرف يتأكّد أنّ المتجر أو الرقم يظهر في الأدلّة. المسار السريع ≥ 90 %: «قيد المراجعة النهائية»، مؤكَّد دائمًا. | The moderator confirms that the store or the number appears in the evidence. Fast track ≥ 90 %: “under final review”, always confirmed. | flèche ou signe ≥ dans une phrase RTL : vérifier le sens à l'écran · harmonisé (guillemets sans espace intérieur) — avant : « المشرف يتأكّد أنّ المتجر أو الرقم يظهر في الأدلّة. المسار السريع ≥ 90 %: « قيد المراجعة النهائية »، مؤكَّد دائمًا. » |
| `journey.steps.review.title` | Une personne examine | إنسان يراجع | A person reviews |  |
| `journey.stepsList` | Les cinq étapes de la vérification | الخطوات الخمس للتحقّق | The five steps of a verification |  |
| `journey.title` | De la preuve au résultat public, en cinq étapes | من الدليل إلى النتيجة العلنية، في خمس خطوات | From evidence to a public result, in five steps |  |
## `levels`

| Clé | FR | AR | EN | à vérifier |
|---|---|---|---|---|
| `levels.axis.less` | moins de preuves | أدلّة أقلّ | less evidence |  |
| `levels.axis.more` | plus de preuves indépendantes | أدلّة مستقلّة أكثر | more independent evidence |  |
| `levels.badge` | Badge « Propriétaire vérifié » à part — un fait, pas un avis sur la boutique | شارة «مالك موثَّق» على حدة — واقعة، لا رأي في المتجر | “Owner verified” badge kept apart — a fact, not an opinion on the store | remplace la citation « de confiance » / «موثوق» du dessin (mot de la liste « jamais affiché ») ; « un fait, pas un avis » = « واقعة، لا رأي » — en attente de validation |
| `levels.legend.contested` | Réponse avec preuves → <b>Contesté</b> | ردّ مع أدلّة ← <b>متنازَع عليه</b> | Reply with evidence → <b>Disputed</b> |  |
| `levels.legend.disputed` | Réponse avec preuves → <b>Contesté</b> | ردّ مع أدلّة ← <b>متنازَع عليه</b> | Reply with evidence → <b>Disputed</b> |  |
| `levels.legend.more` | Plus de signalements indépendants → vers la droite | تبليغات مستقلّة أكثر ← نحو اليمين | More independent reports → to the right | flèche ← et « نحو اليمين » : si la carte n'est pas inversée en RTL, garder « la droite » |
| `levels.legend.moreVertical` | Plus de signalements indépendants → vers le bas | تبليغات مستقلّة أكثر ← نحو الأسفل | More independent reports → downwards |  |
| `levels.legend.noLabel` | Aucune étiquette sur ce site : des faits, jamais un jugement. | لا تصنيفات على هذا الموقع: وقائع، لا أحكام. | No labels on this site: facts, never a judgement. | remplace la citation du mot « arnaqueur » du dessin (règle « jamais d'étiquette », sans exception) |
| `levels.legend.resolved` | Accord des deux parties → <g>Résolu</g> | اتفاق الطرفين ← <g>مسوّى</g> | Both parties agree → <g>Resolved</g> |  |
| `levels.scanResult` | résultat du scan | نتيجة الفحص | scan result |  |
| `levels.tiers.corroborated.chip` | Signalements corroborés | تبليغات مؤكَّدة | Corroborated reports | « تبليغات مؤكَّدة » |
| `levels.tiers.corroborated.count` | ≥ 2 · confirmés | 2 أو أكثر · مؤكَّدة | ≥ 2 · confirmed | idem : « 2 أو أكثر · مؤكَّدة » |
| `levels.tiers.corroborated.label` | Corroborés | مؤكَّدة | Corroborated | Corroborés = « مؤكَّدة » ; alternatives « متطابقة », « متعاضدة » |
| `levels.tiers.corroborated.text` | ≥ 2 signalements indépendants, confirmés par un modérateur | تبليغان مستقلّان أو أكثر، أكّدها مشرف | ≥ 2 independent reports, confirmed by a moderator |  |
| `levels.tiers.disputed.chip` | Contesté | متنازَع عليه | Disputed |  |
| `levels.tiers.disputed.count` | réponse avec preuves | ردّ مع أدلّة | reply with evidence |  |
| `levels.tiers.disputed.hint` | réponse avec preuves | ردّ مع أدلّة | reply with evidence |  |
| `levels.tiers.disputed.label` | Contesté | متنازَع عليه | Disputed | Contesté = « متنازَع عليه » (alternative « مُعترَض عليه ») |
| `levels.tiers.disputed.text` | la partie signalée a répondu avec des preuves : les deux versions sont visibles | الطرف المُبلَّغ عنه ردّ بأدلّة: الروايتان ظاهرتان | the reported party answered with evidence: both versions are visible |  |
| `levels.tiers.multiple_reports.chip` | Plusieurs signalements | عدّة تبليغات | Several reports |  |
| `levels.tiers.multiple_reports.count` | ≥ 2 indépendants | 2 أو أكثر · مستقلّة | ≥ 2 independent | « ≥ 2 » écrit « 2 أو أكثر » : le signe ≥ est inversé en RTL |
| `levels.tiers.multiple_reports.label` | Plusieurs signalements | عدّة تبليغات | Several reports |  |
| `levels.tiers.multiple_reports.text` | ≥ 2 signalements indépendants, sous le seuil | تبليغان مستقلّان أو أكثر، دون العتبة | ≥ 2 independent reports, below the threshold |  |
| `levels.tiers.no_reports.chip` | Aucun signalement pour l'instant | لا تبليغات حتى الآن | No reports for now |  |
| `levels.tiers.no_reports.count` | 0 | 0 | 0 |  |
| `levels.tiers.no_reports.label` | Aucun signalement | لا تبليغات | No reports |  |
| `levels.tiers.no_reports.text` | rien sur le dossier pour l'instant | لا شيء في الملف حتى الآن | nothing on record for now |  |
| `levels.tiers.resolved.chip` | Résolu à l'amiable | مسوّى بالتراضي | Resolved by agreement |  |
| `levels.tiers.resolved.count` | accord des deux parties | اتفاق الطرفين | both parties agree |  |
| `levels.tiers.resolved.hint` | accord des deux parties | اتفاق الطرفين | both parties agree |  |
| `levels.tiers.resolved.label` | Résolu à l'amiable | مسوّى بالتراضي | Resolved by agreement | Résolu à l'amiable = « مسوّى بالتراضي » (alternative « محلول بالتراضي ») |
| `levels.tiers.resolved.text` | réglé par accord des deux parties, jamais par une seule | سُوّي باتفاق الطرفين، لا بطرف واحد أبدًا | settled by agreement of both parties, never by one alone |  |
| `levels.tiers.single_report.chip` | Un signalement | تبليغ واحد | One report |  |
| `levels.tiers.single_report.count` | 1 indépendant | مستقلّ واحد | 1 independent |  |
| `levels.tiers.single_report.label` | Un signalement | تبليغ واحد | One report |  |
| `levels.tiers.single_report.text` | 1 signalement indépendant, examiné par un modérateur | تبليغ مستقلّ واحد، راجعه مشرف | 1 independent report, reviewed by a moderator |  |
| `levels.tiers.under_final_review.chip` | En examen final | قيد المراجعة النهائية | Under final review |  |
| `levels.tiers.under_final_review.count` | en attente | في الانتظار | pending |  |
| `levels.tiers.under_final_review.label` | En examen final | قيد المراجعة النهائية | Under final review |  |
| `levels.tiers.under_final_review.text` | publié après les contrôles automatiques des preuves ; un modérateur confirme encore | نُشر بعد الفحوص الآلية للأدلّة؛ وما زال مشرف يؤكّده | published after automatic evidence checks; a moderator still confirms it | « ما زال مشرف يؤكّده » |
| `levels.tiers.under_review.chip` | En cours d'examen | قيد المراجعة | Under review |  |
| `levels.tiers.under_review.count` | en attente | في الانتظار | pending |  |
| `levels.tiers.under_review.label` | En examen | قيد المراجعة | Under review |  |
| `levels.tiers.under_review.text` | signalements reçus, pas encore examinés : compte et type seulement | تبليغات مستلَمة لم تُراجَع بعد: العدد والنوع فقط | reports received, not yet reviewed: count and type only |  |
| `levels.title` | Carte des niveaux | خريطة المستويات | Level map |  |
## `roles`

| Clé | FR | AR | EN | à vérifier |
|---|---|---|---|---|
| `roles.buyers.demo.channel` | WhatsApp | واتساب | WhatsApp |  |
| `roles.buyers.demo.message` | Salut ! Le sac est dispo, 89 DT + 7 DT livraison. Tu confirmes ? | سلام! الساك موجود، 89 د.ت + 7 د.ت توصيل. تأكّد؟ | Hi! The bag is available, 89 DT + 7 DT delivery. Do you confirm? | message WhatsApp en derja légère : « سلام! الساك موجود… تأكّد؟ » |
| `roles.buyers.demo.nudge` | Scanner ce numéro | افحص هذا الرقم | Scan this number |  |
| `roles.buyers.demo.number` | +216 50 610 201 | +216 50 610 201 | +216 50 610 201 |  |
| `roles.buyers.demo.unknown` | inconnu | مجهول | unknown |  |
| `roles.buyers.eyebrow` | Acheteurs | المشترون | Buyers |  |
| `roles.buyers.link` | Vérifier un numéro | تحقّق من رقم | Check a number |  |
| `roles.buyers.title` | Scannez la boutique, puis le numéro qui vous écrit. | افحص المتجر، ثمّ الرقم الذي يراسلك. | Scan the store, then the number that messages you. |  |
| `roles.delivery.demo.chip` | Un signalement | تبليغ واحد | One report |  |
| `roles.delivery.demo.count` | Un signalement | تبليغ واحد | One report |  |
| `roles.delivery.demo.header` | Signalement livraison · <b>ColisExpress</b> | تبليغ توصيل · <b>ColisExpress</b> | Delivery report · <b>ColisExpress</b> |  |
| `roles.delivery.demo.heading` | Signalement livraison · <b>{company}</b> | تبليغ توصيل · <b>{company}</b> | Delivery report · <b>{company}</b> |  |
| `roles.delivery.demo.marked` | « Livré » sur le suivi — jamais reçu, aucun appel | «تم التسليم» في التتبّع — لم يصل أبدًا، ولا مكالمة | Tracking: “Delivered” — never received, no call |  |
| `roles.delivery.demo.ordered` | Commandé · confirmé WhatsApp | تمّ الطلب · مؤكَّد عبر واتساب | Ordered · confirmed on WhatsApp |  |
| `roles.delivery.demo.orderedDate` | 12/09 | 12/09 | 12/09 |  |
| `roles.delivery.demo.problemDate` | 15/09 | 15/09 | 15/09 |  |
| `roles.delivery.demo.proofCalls` | journal d'appels | سجلّ المكالمات | call log |  |
| `roles.delivery.demo.proofTracking` | suivi du colis | تتبّع الطرد | parcel tracking |  |
| `roles.delivery.demo.reply` | <c>{company} · </c>Colis au dépôt, relivraison demain. | <c>{company} · </c>الطرد في المستودع، إعادة التسليم غدًا. | <c>{company} · </c>At the depot, redelivery tomorrow. |  |
| `roles.delivery.eyebrow` | Livraison | التوصيل | Delivery |  |
| `roles.delivery.link` | Voir les sociétés | عرض الشركات | See the companies |  |
| `roles.delivery.note` | Sociétés publiques, livreurs jamais exposés. Taux de livraison et délais calculés sur des commandes confirmées. | الشركات علنية، وعمّال التوصيل لا يُكشفون أبدًا. نسب التسليم والآجال محسوبة على طلبات مؤكَّدة. | Companies are public, delivery agents never exposed. Delivery rates and times computed on confirmed orders. |  |
| `roles.delivery.text` | Sociétés publiques, livreurs jamais exposés. Taux de livraison et délais calculés sur des commandes confirmées. | الشركات علنية، وعمّال التوصيل لا يُكشفون أبدًا. نسب التسليم والآجال تُحسب على طلبات مؤكَّدة. | Companies are public, delivery agents never exposed. Delivery rates and delays computed on confirmed orders. | « عمّال التوصيل لا يُكشفون أبدًا » (livreurs jamais exposés) |
| `roles.delivery.title` | Signalez une livraison qui s'est mal passée. Avec preuves. | بلّغ عن توصيل لم يسر كما يجب. بالأدلّة. | Report a delivery that went wrong. With evidence. | « توصيل لم يسر كما يجب » pour « qui s'est mal passée » |
| `roles.sectionLabel` | Acheteurs, boutiques, livraison | المشترون، المتاجر، التوصيل | Buyers, stores, delivery |  |
| `roles.stores.demo.carrier` | ColisExpress | ColisExpress | ColisExpress | identique au français : volontaire ? |
| `roles.stores.demo.checking` | Vérification acheteur automatique… | تحقّق تلقائي من المشتري… | Automatic buyer check… |  |
| `roles.stores.demo.confirmed` | confirmé WhatsApp | مؤكَّد عبر واتساب | confirmed on WhatsApp |  |
| `roles.stores.demo.delivered` | {count, number} commandes livrées et confirmées | {count, number} طلبات مسلَّمة ومؤكَّدة | {count, number} orders delivered and confirmed |  |
| `roles.stores.demo.item` | Sac cuir noir · 89 DT · à la livraison | حقيبة جلد سوداء · 89 د.ت · الدفع عند التسليم | Black leather bag · 89 DT · cash on delivery | « د.ت » pour DT ; « الدفع عند التسليم » pour « à la livraison » |
| `roles.stores.demo.number` | +216 29 510 107 | +216 29 510 107 | +216 29 510 107 |  |
| `roles.stores.demo.order` | Commande · Sfax | طلب · صفاقس | Order · Sfax |  |
| `roles.stores.demo.refused` | {refused, number} colis refusés · {stores, number} boutiques différentes | {refused, number} طرود مرفوضة · {stores, number} متاجر مختلفة | {refused, number} refused parcels · {stores, number} different stores |  |
| `roles.stores.demo.report` | Rapport acheteur | تقرير المشتري | Buyer report |  |
| `roles.stores.demo.verified` | Propriétaire vérifié | مالك موثَّق | Verified owner |  |
| `roles.stores.demo.watermark` | filigrane {code} | علامة مائية {code} | watermark {code} |  |
| `roles.stores.eyebrow` | Boutiques | المتاجر | Stores |  |
| `roles.stores.link` | Vérifier ma boutique | وثّق متجري | Verify my store |  |
| `roles.stores.title` | Vérifiez l'acheteur avant d'expédier. Signalez colis refusés et retours abusifs, avec preuves. | تحقّق من المشتري قبل الشحن. بلّغ عن الطرود المرفوضة والإرجاعات التعسّفية، بالأدلّة. | Check the buyer before you ship. Report refused parcels and abusive returns, with evidence. |  |
## `auth`

| Clé | FR | AR | EN | à vérifier |
|---|---|---|---|---|
| `auth.code.changeNumber` | Changer de numéro | تغيير الرقم | Change number |  |
| `auth.code.expired` | Code expiré. Demandez-en un nouveau. | انتهت صلاحية الرمز. اطلب رمزًا جديدًا. | Code expired. Request a new one. |  |
| `auth.code.expiresIn` | Le code expire dans {time} | تنتهي صلاحية الرمز خلال {time} | The code expires in {time} |  |
| `auth.code.hint` | 6 chiffres envoyés au {phone} | 6 أرقام أُرسلت إلى {phone} | 6 digits sent to {phone} |  |
| `auth.code.label` | Code reçu par SMS | الرمز المستلَم عبر SMS | Code received by SMS |  |
| `auth.code.resend` | Renvoyer le code | إعادة إرسال الرمز | Resend the code |  |
| `auth.code.resendIn` | Renvoyer dans {seconds} s | إعادة الإرسال خلال {seconds} ث | Resend in {seconds} s | abréviation « ث » pour secondes dans un compte à rebours |
| `auth.code.sent` | Code envoyé. | تمّ إرسال الرمز. | Code sent. |  |
| `auth.code.submit` | Confirmer | تأكيد | Confirm |  |
| `auth.phone.hint` | 8 chiffres, ou avec +216. Un code SMS arrive tout de suite. | 8 أرقام، أو مع +216. يصلك رمز SMS فورًا. | 8 digits, or with +216. An SMS code arrives right away. | « أو مع +216 » |
| `auth.phone.label` | Numéro de téléphone | رقم الهاتف | Phone number |  |
| `auth.phone.placeholder` | 22 123 456 | 22 123 456 | 22 123 456 |  |
| `auth.phone.privacy` | Votre numéro n'est jamais affiché en entier. | رقمك لا يُعرض كاملًا أبدًا. | Your number is never shown in full. |  |
| `auth.phone.submit` | Recevoir le code | أرسل الرمز | Get the code |  |
| `auth.profile.displayName` | Nom affiché | الاسم المعروض | Display name |  |
| `auth.profile.displayNameHint` | Jamais votre numéro. | ليس رقمك أبدًا. | Never your number. |  |
| `auth.profile.language` | Langue | اللغة | Language |  |
| `auth.profile.skip` | Plus tard | لاحقًا | Later |  |
| `auth.profile.submit` | Terminer | إنهاء | Finish |  |
| `auth.profile.text` | Un nom affiché et votre langue. Modifiable à tout moment. | اسم للعرض ولغتك. يمكن تغييرهما في أيّ وقت. | A display name and your language. You can change them any time. | « يمكن تغييرهما في أيّ وقت » |
| `auth.profile.title` | Bienvenue sur TrustLinkTN | مرحبًا بك في TrustLinkTN | Welcome to TrustLinkTN |  |
| `auth.returnTo` | Après connexion, vous reviendrez sur la page demandée. | بعد تسجيل الدخول، ستعود إلى الصفحة المطلوبة. | After signing in, you'll return to the page you asked for. |  |
| `auth.signedOut` | Vous êtes déconnecté. | تمّ تسجيل خروجك. | You are signed out. |  |
| `auth.signIn.subtitle` | Numéro tunisien + code SMS. Gratuit, 30 secondes. | رقم تونسي + رمز SMS. مجّاني، 30 ثانية. | Tunisian number + SMS code. Free, 30 seconds. |  |
| `auth.signIn.title` | Se connecter | تسجيل الدخول | Sign in |  |
| `auth.signUp.subtitle` | Un compte sert à vérifier un numéro, signaler avec preuves et suivre vos commandes. | الحساب يخدمك للتحقّق من رقم، والتبليغ بالأدلّة، ومتابعة طلباتك. | An account lets you check a number, report with evidence and track your orders. |  |
| `auth.signUp.title` | Créer un compte | إنشاء حساب | Create an account |  |
| `auth.signUp.why` | Pourquoi un compte ? | لماذا حساب؟ | Why an account? |  |
| `auth.signUp.whyText` | Pour protéger les particuliers : vérifier un numéro demande un numéro vérifié par SMS. Scanner une boutique reste gratuit, sans compte. | لحماية الأفراد: التحقّق من رقم يتطلّب رقمًا موثَّقًا برسالة SMS. فحص متجر يبقى مجّانيًا وبدون حساب. | To protect private individuals: checking a number needs a number verified by SMS. Scanning a store stays free, no account needed. |  |
| `auth.storeVerification` | Vous êtes une boutique ? La vérification (code dans votre bio, 48 h) se fait dans le compte. | أنت متجر؟ التوثيق (رمز في نبذتك، 48 ساعة) يتمّ داخل الحساب. | Are you a store? Verification (a code in your bio, 48 h) happens inside the account. |  |
| `auth.switch.hasAccount` | Déjà un compte ? | لديك حساب؟ | Already have an account? |  |
| `auth.switch.noAccount` | Pas encore de compte ? | ليس لديك حساب بعد؟ | No account yet? |  |
| `auth.switch.signIn` | Se connecter | تسجيل الدخول | Sign in |  |
| `auth.switch.signUp` | Créer un compte | إنشاء حساب | Create an account |  |
## `assistant`

| Clé | FR | AR | EN | à vérifier |
|---|---|---|---|---|
| `assistant.actions` | Liens proposés | روابط مقترحة | Suggested links |  |
| `assistant.button` | Assistant | المساعد | Assistant |  |
| `assistant.close` | Fermer l'assistant | إغلاق المساعد | Close the assistant |  |
| `assistant.disclaimer` | Suggestion seulement : l'assistant ne juge personne et ne décide de rien. | اقتراح فقط: المساعد لا يحكم على أحد ولا يقرّر شيئًا. | Suggestion only: the assistant judges no one and decides nothing. |  |
| `assistant.engine.external` | modèle externe | نموذج خارجي | external model |  |
| `assistant.engine.internal` | modèle interne | نموذج داخلي | internal model |  |
| `assistant.engine.rules` | règles | قواعد | rules |  |
| `assistant.engineLabel` | Réponse : {engine} | الإجابة: {engine} | Answer: {engine} |  |
| `assistant.errors.generic` | Je n'ai pas pu répondre. Réessayez. | لم أتمكّن من الإجابة. أعد المحاولة. | I couldn't answer. Try again. |  |
| `assistant.errors.network` | Connexion impossible. Vérifiez votre réseau et réessayez. | تعذّر الاتصال. تحقّق من شبكتك ثم أعد المحاولة. | Can't connect. Check your network and try again. |  |
| `assistant.errors.rateLimited` | Trop de questions pour l'instant. Réessayez dans quelques minutes. | أسئلة كثيرة في الوقت الحالي. أعد المحاولة بعد بضع دقائق. | Too many questions for now. Try again in a few minutes. |  |
| `assistant.feedback.helpful` | Oui, utile | نعم، مفيد | Yes, helpful |  |
| `assistant.feedback.notHelpful` | Non, pas utile | لا، غير مفيد | No, not helpful |  |
| `assistant.feedback.question` | Cette réponse vous a aidé ? | هل أفادك هذا الجواب؟ | Did this answer help? |  |
| `assistant.feedback.thanks` | Merci pour votre retour. | شكرًا على ملاحظتك. | Thanks for your feedback. |  |
| `assistant.greeting` | Besoin d'aide ? Je réponds en derja, en français ou en arabe. | تحتاج مساعدة؟ أجيبك بالدارجة أو الفرنسية أو العربية. | Need help? I answer in Derja, French or Arabic. | « تحتاج مساعدة؟ أجيبك بالدارجة أو الفرنسية أو العربية. » |
| `assistant.helpful` | Cette réponse vous a aidé ? | هل أفادتك هذه الإجابة؟ | Was this answer helpful? |  |
| `assistant.log` | Conversation avec l'assistant | المحادثة مع المساعد | Conversation with the assistant |  |
| `assistant.no` | Non | لا | No |  |
| `assistant.online` | en ligne | متصل | online | « متصل » (en ligne) |
| `assistant.open` | Ouvrir l'assistant | فتح المساعد | Open the assistant |  |
| `assistant.placeholder` | Posez votre question… | اطرح سؤالك… | Ask your question… |  |
| `assistant.restoring` | Reprise de la conversation… | جارٍ استئناف المحادثة… | Picking up the conversation… |  |
| `assistant.retry` | Réessayer | إعادة المحاولة | Try again |  |
| `assistant.send` | Envoyer | إرسال | Send |  |
| `assistant.sources` | Depuis le centre d'aide : | من مركز المساعدة: | From the help center: |  |
| `assistant.suggestion` | Suggestion | اقتراح | Suggestion |  |
| `assistant.suggestions` | Questions suggérées | أسئلة مقترحة | Suggested questions |  |
| `assistant.thanks` | Merci. | شكرًا. | Thanks. |  |
| `assistant.thinking` | L'assistant écrit… | المساعد يكتب… | The assistant is writing… |  |
| `assistant.title` | Assistant | المساعد | Assistant |  |
| `assistant.unavailable` | L'assistant n'est pas disponible pour le moment. | المساعد غير متاح في الوقت الحالي. | The assistant isn't available right now. |  |
| `assistant.yes` | Oui | نعم | Yes |  |
| `assistant.you` | Vous | أنت | You |  |
## `footer`

| Clé | FR | AR | EN | à vérifier |
|---|---|---|---|---|
| `footer.madeIn` | Fait en Tunisie | صُنع في تونس | Made in Tunisia |  |
| `footer.principles.claims` | Réclamations immuables | شكاوى لا تُعدَّل | Immutable claims | « immuables » rendu par « لا تُعدَّل » (non modifiables) |
| `footer.principles.evidence` | Preuves privées | أدلة خاصة | Private evidence |  |
| `footer.principles.reply` | Droit de réponse pour tous | حقّ الردّ للجميع | Right of reply for everyone | « حقّ الردّ للجميع » |
## `errors`

| Clé | FR | AR | EN | à vérifier |
|---|---|---|---|---|
| `errors.codes.account_inactive` | Compte suspendu : certaines actions sont limitées. | الحساب موقوف: بعض الإجراءات محدودة. | Account suspended: some actions are limited. |  |
| `errors.codes.admin_only` | Réservé aux administrateurs. | مخصّص للمديرين. | Administrators only. |  |
| `errors.codes.assigned_to_other` | Dossier pris en charge par un autre modérateur. | الملف بعهدة مُشرف آخر. | Case handled by another moderator. | مُشرف = modérateur, مدير = administrateur |
| `errors.codes.auth_required` | Cette action demande un compte. | هذا الإجراء يتطلّب حسابًا. | This action needs an account. |  |
| `errors.codes.claim_not_open` | Cette réclamation n'est plus ouverte. | هذه الشكوى لم تعد مفتوحة. | This claim is no longer open. |  |
| `errors.codes.conflict` | Modifié entre-temps. Rechargez et réessayez. | تغيّر في الأثناء. أعد التحميل ثم حاول من جديد. | Changed in the meantime. Reload and try again. |  |
| `errors.codes.conflict_of_interest` | Vous ne pouvez pas agir sur ce dossier : vous y êtes partie. | لا يمكنك التصرّف في هذا الملف لأنك طرف فيه. | You can't act on this case: you are a party to it. | formulation « لأنك طرف فيه » |
| `errors.codes.content_blocked` | Ce texte contient un numéro ou un mot non autorisé. Décrivez les faits, pas la personne. | يحتوي هذا النص على رقم أو كلمة غير مسموح بها. صِف ما حدث، لا الشخص. | This text contains a number or a word that isn't allowed. Describe what happened, not the person. | formulation de « décrivez les faits, pas la personne » |
| `errors.codes.duplicate_claim` | Une réclamation similaire est déjà ouverte. | توجد شكوى مماثلة مفتوحة بالفعل. | A similar claim is already open. |  |
| `errors.codes.evidence_rejected` | Preuve refusée. | تم رفض الدليل. | Evidence rejected. |  |
| `errors.codes.file_too_large` | Fichier trop volumineux. | حجم الملف كبير جدًا. | File too large. |  |
| `errors.codes.filing_suspended` | Le dépôt de réclamations est suspendu pour votre compte. | إيداع الشكاوى موقوف لحسابك. | Filing claims is suspended for your account. |  |
| `errors.codes.forbidden` | Action non autorisée. | إجراء غير مسموح به. | Action not allowed. |  |
| `errors.codes.internal_error` | Erreur interne. Réessayez. | خطأ داخلي. أعد المحاولة. | Internal error. Try again. |  |
| `errors.codes.invalid_cursor` | Liste périmée. Rechargez. | القائمة قديمة. أعد التحميل. | List out of date. Reload. |  |
| `errors.codes.invalid_file_type` | Type de fichier non accepté. | نوع الملف غير مقبول. | File type not accepted. |  |
| `errors.codes.invalid_identifier` | Lien ou numéro non reconnu. | الرابط أو الرقم غير معروف. | Link or number not recognised. |  |
| `errors.codes.invalid_input` | Vérifiez les champs indiqués. | تحقّق من الحقول المشار إليها. | Check the highlighted fields. |  |
| `errors.codes.invalid_kind` | Type de preuve non reconnu. | نوع الدليل غير معروف. | Evidence type not recognised. |  |
| `errors.codes.lookups_suspended` | Les vérifications sont suspendues pour votre compte. | عمليات التحقّق موقوفة لحسابك. | Lookups are suspended for your account. |  |
| `errors.codes.missing_evidence` | Preuve manquante. | الدليل ناقص. | Evidence missing. |  |
| `errors.codes.newer_claim_open` | Une réclamation plus récente est déjà ouverte. | توجد شكوى أحدث مفتوحة بالفعل. | A more recent claim is already open. |  |
| `errors.codes.not_found` | Introuvable. | غير موجود. | Not found. |  |
| `errors.codes.not_published` | Non disponible. | غير متاح. | Not available. |  |
| `errors.codes.otp_invalid` | Code incorrect. | الرمز غير صحيح. | Wrong code. |  |
| `errors.codes.otp_locked` | Trop d'essais. Demandez un nouveau code. | محاولات كثيرة. اطلب رمزًا جديدًا. | Too many tries. Request a new code. |  |
| `errors.codes.posting_paused` | Publication en pause pour le moment. | النشر متوقّف مؤقتًا. | Posting is paused for now. |  |
| `errors.codes.rate_limited` | Trop de tentatives. Réessayez plus tard. | محاولات كثيرة. أعد المحاولة لاحقًا. | Too many attempts. Try again later. |  |
| `errors.codes.refresh_superseded` | Session mise à jour dans un autre onglet. Réessayez. | تم تحديث الجلسة في تبويب آخر. أعد المحاولة. | Session refreshed in another tab. Try again. | تبويب = onglet |
| `errors.codes.store_required` | Réservé aux boutiques vérifiées. | مخصّص للمتاجر الموثَّقة. | Verified stores only. |  |
| `errors.codes.token_expired` | Session expirée. Reconnectez-vous. | انتهت الجلسة. سجّل الدخول من جديد. | Your session expired. Sign in again. |  |
| `errors.codes.too_many_checks` | Trop de vérifications. Réessayez plus tard. | عمليات تحقّق كثيرة. أعد المحاولة لاحقًا. | Too many checks. Try again later. |  |
| `errors.codes.unauthorized` | Connectez-vous pour continuer. | سجّل الدخول للمتابعة. | Sign in to continue. |  |
| `errors.codes.upload_mismatch` | Le fichier reçu ne correspond pas. Réessayez. | الملف المستلَم لا يطابق. أعد المحاولة. | The received file doesn't match. Try again. |  |
| `errors.codes.upload_missing` | Envoi non reçu. Réessayez. | لم يصل الملف. أعد المحاولة. | Upload not received. Try again. |  |
| `errors.generic.text` | Réessayez dans un instant. | أعد المحاولة بعد لحظات. | Try again in a moment. |  |
| `errors.generic.title` | Une erreur est survenue | حدث خطأ | Something went wrong |  |
| `errors.network` | Connexion impossible. Vérifiez votre réseau et réessayez. | تعذّر الاتصال. تحقّق من شبكتك ثم أعد المحاولة. | Can't connect. Check your network and try again. |  |
| `errors.notFound.code` | 404 | 404 | 404 |  |
| `errors.notFound.text` | Cette page n'existe pas ou n'est plus disponible. | هذه الصفحة غير موجودة أو لم تعد متاحة. | This page doesn't exist or is no longer available. |  |
| `errors.notFound.title` | Page introuvable | الصفحة غير موجودة | Page not found |  |

_533 clés, 107 lignes à vérifier._
