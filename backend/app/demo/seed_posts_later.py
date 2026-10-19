from app.demo.seed_world import (
    CHIC,
    CHIC_ORIGINALS,
    REPOSTED,
    DemoPost,
    talk,
)

DEMO_POSTS_LATER = [
    DemoPost(
        "ask_chic",
        "ask-before-you-buy",
        "amira",
        "question",
        "Chic Store (Instagram): chkoun chra menhom?",
        f"Nheb nechri sac men {CHIC} — chkoun jarrab? El livraison 9adech t5ou?",
        14,
        [
            talk(
                "ines",
                "Chrit menhom zouz marrat. Mara jatni couleur okhra, 7kit m3ahom w "
                "rajja3ouli flousi. Tnajjem tchouf zeda kifech tsakkret el réclamation fel "
                "fiche mte3hom.",
                talk(
                    "chic",
                    "Merci Ines ! Ay mochkla, ahna houni.",
                    talk("ines", "3al sa77a !"),
                    as_store=True,
                ),
                key="chic_answer",
                helpful="amira karim salma youssef",
            ),
            talk(
                "karim",
                "Ena zeda: livraison 3 jours l Sousse w conforme lel taswira.",
                up="amira",
                helpful="salma",
            ),
            talk(
                "mehdi",
                "Chouf zeda el fiche mte3 el boutique: vérifiée, 9dima, w 3andha avis m3a "
                "commandes confirmées.",
                up="youssef",
            ),
        ],
        up="youssef salma karim mehdi ines",
        saves="salma mehdi",
        accepted="chic_answer",
    ),
    DemoPost(
        "promo_nike",
        "fashion",
        "promo",
        "store_post",
        "Jupe plissée — promo -60 %",
        "Jupe plissée, toutes tailles. Stock limité, livraison gratuite partout en Tunisie. "
        "Paiement à la livraison.",
        10,
        [
            talk(
                "karim",
                "Nafs el taswira elli 3and Chic Store. 3andkom taswira okhra mte3 el jupe?",
            ),
        ],
        price="23.000",
        photos=[CHIC_ORIGINALS[REPOSTED]],
        reposted=True,
        up="mehdi",
    ),
    DemoPost(
        "tiktok_advance",
        "tiktok-shops",
        "karim",
        "discussion",
        "Live TikTok: nkhallas avance wala lé?",
        "Ba3dh les lives ytalbou avance 30 % 3al D17 9bal ma yab3thou. Chnowa ra2yekom?",
        8,
        [
            talk(
                "amira",
                "Ena ma nkhallas chay 9bal ma nchouf el colis. Paiement à la livraison barka.",
                talk(
                    "karim",
                    "3andek 7a9. Ama ken el page vérifiée w 9dima, tnajjem tfakker.",
                ),
                up="karim salma",
            ),
            talk(
                "newshop",
                "Ziyarou page mte3na 3al Instagram, promo -50 % 3al kol chay lyoum barka !!",
                key="spam",
            ),
            talk(
                "youssef",
                "Khallast avance mara l live w ma jani chay. Taw nthabbet el page 9bal.",
                up="karim",
            ),
        ],
        up="salma youssef",
    ),
    DemoPost(
        "ask_iphone",
        "ask-before-you-buy",
        "salma",
        "question",
        "Page TikTok ti3redh iPhone 13 b 900 DT, logique?",
        "Lgit page 3al TikTok ti3redh iPhone 13 b 900 DT w ytalbou avance 100 DT 3al D17. "
        "El soum hedha logique?",
        5,
        [
            talk(
                "youssef",
                "El soum b3id 3al marché barcha. 9bal ma tkhallsi avance, 7ott el lien mte3 "
                "el page fel recherche mte3 el site w chouf chnowa yetla3.",
                talk(
                    "mehdi",
                    "W thabbet ken el page badlet esmha: ba3dh les pages ybadlou esmhom "
                    "ba3d les réclamations.",
                    up="salma",
                ),
                up="salma",
            ),
        ],
        up="youssef mehdi",
    ),
    DemoPost(
        "ask_tayara",
        "ask-before-you-buy",
        "karim",
        "question",
        "Tayara: telephone occasion, chnowa nthabbet 9bal ma nkhalles?",
        "Nheb nechri telephone occasion men annonce 3al Tayara. IMEI, facture, test fel "
        "blasa... chnowa zeda?",
        3,
    ),
    DemoPost(
        "fashion_soldes",
        "fashion",
        "ines",
        "discussion",
        "Soldes d'été : vous attendez ou vous commandez maintenant ?",
        "Les soldes commencent dans deux semaines. Ama el tailles el behya dima tetbaa3 "
        "9bal. Vous faites comment, vous ?",
        30,
        [
            talk(
                "amira",
                "Moi je mets les articles dans Enregistrés avec une alerte prix. Ki yahbet "
                "el prix, je reçois une notification et je décide.",
                talk("ines", "Ah behya, ma kontech na3ref elli famma alerte prix !"),
                up="ines salma",
            ),
            talk(
                "salma",
                "W ken el taille ma3doudech, ma t5alich: el ba9i dima yarja3 fel soldes.",
                up="ines",
            ),
        ],
        up="amira salma karim",
        saves="karim",
    ),
    DemoPost(
        "beauty_argan",
        "beauty",
        "amira",
        "question",
        "زيت الأرقان الطبيعي: كيفاش نعرفو الأصلي؟",
        "لقيت قارورة 50 مل بـ 25 دينار وأخرى بـ 60. شنوة الفرق؟ وشنوة نثبت فيه كي توصلني؟",
        26,
        [
            talk(
                "salma",
                "الأصلي ريحتو خفيفة وما يكونش شفاف برشا. ثبتي في الملصقة: بلاد المنشأ وتاريخ "
                "الصلوحية، والقارورة لازم تكون مسكّرة مزيان.",
                key="argan_label",
                up="amira ines",
                helpful="amira",
            ),
            talk(
                "ines",
                "وكان تنجم اطلب صورة الملصقة قبل ما تخلص، الصفحات الجدية ما يقلقوش.",
                up="amira",
            ),
        ],
        up="ines salma",
        accepted="argan_label",
    ),
    DemoPost(
        "electronics_refurb",
        "electronics",
        "karim",
        "discussion",
        "Refurbished phones: what do you check in the first 7 days?",
        "Got a reconditioned phone with a store warranty. I want a checklist for the first "
        "week, while I can still send it back.",
        48,
        [
            talk(
                "youssef",
                "Battery health in the settings, all cameras, both speakers, charging with a "
                "cable AND wireless if it has it. Batterie ta7t 85 % = nraj3ou.",
                key="refurb_list",
                up="karim mehdi",
            ),
            talk(
                "mehdi",
                "Also check the IMEI in the settings matches the box and the invoice. And keep "
                "the unboxing video, just in case.",
                talk("karim", "Good one, merci les gars."),
                up="karim",
            ),
        ],
        up="youssef mehdi ines",
        saves="mehdi",
    ),
    DemoPost(
        "delivery_depot",
        "delivery",
        "salma",
        "question",
        "Colis 9a3ed 5 ayyem fel dépôt, chnowa na3mel?",
        "El suivi y9oul « au dépôt de Sfax » men nhar el jem3a. El boutique t9oul mouch "
        "mte3ha, el livreur ma yjawebch. Chkoun 3adda b hal 7ala?",
        20,
        [
            talk(
                "mehdi",
                "Sa3at el dépôt yestanna yekmel el tournée. Ama ba3d 5 ayyem, ab3ath lel "
                "boutique numéro el suivi bel écrit, w ken ma tet7arrakch, a3mel réclamation "
                "3al société de livraison m3a capture mta3 el suivi.",
                key="depot_steps",
                up="salma karim",
                helpful="salma",
            ),
            talk(
                "rep",
                "Bonjour, côté ColisExpress : un colis qui reste plus de 72 h au dépôt doit "
                "être signalé avec son numéro de suivi, on le traite dans la journée.",
                up="salma",
            ),
        ],
        up="mehdi amira",
        accepted="depot_steps",
    ),
    DemoPost(
        "tiktok_live_notes",
        "tiktok-shops",
        "ines",
        "question",
        "Live TikTok : comment garder une trace de ce qu'on a commandé ?",
        "Pendant les lives tout va vite : « kteb fel commentaire », prix au micro... Après, "
        "difficile de prouver le prix annoncé. Vous faites comment ?",
        14,
        [
            talk(
                "youssef",
                "Capture d'écran au moment où le prix s'affiche, avec l'heure visible. Et je "
                "redemande le prix en message privé pour l'avoir par écrit.",
                key="live_capture",
                up="ines amira",
                helpful="ines",
            ),
            talk(
                "amira",
                "Moi j'enregistre l'écran pendant le live, ça prend 2 minutes de vidéo et c'est "
                "une preuve claire.",
                up="ines",
            ),
        ],
        up="youssef amira karim",
        accepted="live_capture",
    ),
    DemoPost(
        "ask_aid",
        "ask-before-you-buy",
        "youssef",
        "discussion",
        "Commandes pour l'Aïd : 9addech 9bal lazem tcommandi ?",
        "L'année passée commandit 7wayej lel sghar 5 jours 9bal, wselouni ba3d el 3id. "
        "Cette année je veux m'organiser.",
        40,
        [
            talk(
                "karim",
                "Au moins 10 jours, w ekhtar boutique tab3ath m3a société de livraison elli "
                "ta3ref el délai mte3ha. Fel Marché, el délai mektoub 3al produit.",
                up="youssef",
            ),
            talk(
                "salma",
                "W 7ott el commande 9bal el weekend: el dépôts y3abbiw barcha 9bal el 3id.",
                up="youssef karim",
            ),
        ],
        up="karim salma",
    ),
    DemoPost(
        "fashion_shoes",
        "fashion",
        "mehdi",
        "question",
        "Shoe sizes: does EU 43 run small with local brands?",
        "I'm a 43 in international brands. Two pairs from local pages came tight. Do you "
        "go one size up?",
        10,
        [
            talk(
                "amira",
                "Ask for the insole length in cm before ordering: 43 is around 27.5 cm. "
                "Ça évite les surprises.",
                key="shoe_cm",
                up="mehdi ines",
                helpful="mehdi",
            ),
        ],
        up="amira",
        accepted="shoe_cm",
    ),
    DemoPost(
        "electronics_charger_watts",
        "electronics",
        "salma",
        "question",
        "شاحن سريع للسامسونغ: 25 واط ولا 45؟",
        "التليفون متاعي يقبل 25 واط بالكل. فما فايدة كي نشري 45 واط؟ والسوم يفرق برشا.",
        8,
        [
            talk(
                "youssef",
                "ما فما حتى فايدة: التليفون ياخو كان اللي يقبلو. شري 25 واط أصلي خير من 45 مقلّد.",
                key="watts",
                up="salma mehdi",
                helpful="salma",
            ),
        ],
        up="youssef",
        accepted="watts",
    ),
    DemoPost(
        "beauty_gift",
        "beauty",
        "karim",
        "discussion",
        "Cadeau pour ma mère : coffret parfum ou soins ? Budget 80 DT",
        "Elle aime les odeurs légères, jasmin, fleur d'oranger. Fama chkoun 3andou idée "
        "fel Marché ?",
        5,
        [
            talk(
                "ines",
                "Les eaux de parfum au jasmin faites à Nabeul sont dans ce budget, et souvent "
                "avec un échantillon. Vérifie la date d'expiration sur la fiche.",
                up="karim",
            ),
            talk(
                "salma",
                "Ou un coffret soins + savon artisanal, ça plaît toujours. Demande l'emballage "
                "cadeau, beaucoup de boutiques le font gratuitement.",
                up="karim ines",
            ),
        ],
        up="ines salma",
    ),
    DemoPost(
        "delivery_south",
        "delivery",
        "amira",
        "discussion",
        "Livraison vers Médenine et Tataouine : vos délais réels ?",
        "Les fiches disent 48 h, mais pour le Sud c'est souvent plus. Partagez vos délais, "
        "ça aidera tout le monde.",
        60,
        [
            talk(
                "karim",
                "Un meuble d'Atelier Bois Sousse vers Médenine : 4 jours, comme écrit sur sa "
                "fiche, avec un supplément pour le Sud annoncé avant la commande.",
                up="amira",
            ),
            talk(
                "mehdi",
                "Petit colis vers Tataouine : 3 jours. Le livreur appelle la veille.",
                up="amira karim",
            ),
        ],
        up="karim mehdi",
        saves="karim",
    ),
    DemoPost(
        "ask_new_page",
        "ask-before-you-buy",
        "mehdi",
        "question",
        "Page jdida 3andha 2 semaines, tbi3 écouteurs b 60 DT. Kifech nverifi ?",
        "El page jdida w el prix mzyen barcha. Ma n7ebbech nkhalles 9bal. Chnowa el khatawet ?",
        4,
        [
            talk(
                "youssef",
                "Hott lien el page fi Vérifier 9bal: yfarrjek chnowa mektoub 3leha (wala "
                "chay, wala réclamations, wala propriétaire vérifié). W ekhtar paiement à la "
                "livraison, w 7ell el colis 9eddem el livreur.",
                key="verify_first",
                up="mehdi karim ines",
                helpful="mehdi",
            ),
            talk(
                "ines",
                "Ken page jdida, normal ma ykounch 3andha historique. Ça ne veut pas dire "
                "risque, ama a3mel el khatawet el 3adiya.",
                up="mehdi",
            ),
        ],
        up="youssef ines",
        accepted="verify_first",
    ),
    DemoPost(
        "fashion_handmade",
        "fashion",
        "salma",
        "discussion",
        "Handmade bags from Sfax: brodé main, worth the price?",
        "Saw embroidered clutches at 45 DT from Safa Créations, a store born on "
        "TrustLinkTN. Anyone ordered handmade bags? Finitions, délais ?",
        12,
        [
            talk(
                "amira",
                "J'ai pris une pochette brodée chez eux : 3 jours de délai, broderie propre, "
                "doublure solide. La couleur du fil était un peu plus foncée que la photo, "
                "c'était écrit sur la fiche.",
                up="salma ines",
            ),
            talk(
                "ines",
                "For handmade I always ask for a photo of the real piece before shipping, "
                "chaque pièce est unique.",
                up="salma",
            ),
        ],
        up="amira ines karim",
        saves="ines",
    ),
]
