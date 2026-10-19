from app.demo.seed_posts_later import DEMO_POSTS_LATER
from app.demo.seed_world import (
    DemoPost,
    talk,
)

DEMO_POSTS = [
    DemoPost(
        "beauty_cream",
        "beauty",
        "salma",
        "discussion",
        "شكون جرّب كريمة الوجه متاع البيوتي بوكس؟",
        "نحب نعرف رايكم قبل ما نشري. البشرة متاعي حساسة وما نحبش نغلط، "
        "والكريمة تتباع في برشا صفحات بأسوام مختلفة.",
        100,
        [
            talk(
                "ines",
                "أنا جربتها شهرين، باهية للبشرة الناشفة. أما جرّبي شوية على يدك قبل.",
                talk("salma", "يعيشك، باش نعمل هكا."),
                up="salma",
            ),
            talk(
                "amira", "ثبتي في تاريخ الصلوحية كي توصلك، مرة جاتني علبة قريبة تفوت.", up="salma"
            ),
        ],
        up="ines amira",
    ),
    DemoPost(
        "electronics_charger",
        "electronics",
        "mehdi",
        "discussion",
        "Chargeur original ou copie : vous vérifiez quoi à la réception ?",
        "Le poids, l'emballage, les inscriptions... J'ai reçu un chargeur plus léger que "
        "celui du magasin. Qu'est-ce que vous vérifiez avant d'accepter le colis ?",
        90,
        [
            talk(
                "youssef",
                "Nchouf el poids w el ktiba 3al chargeur. El copie dima khfifa w el ktiba "
                "mouch wadh7a.",
                up="mehdi karim",
            ),
            talk(
                "karim",
                "W jarrbou 9bal ma tkhallsou ken el livreur yestanna. Barcha ma ya9blouch, "
                "ama tnajjem tatlob.",
                up="mehdi",
            ),
        ],
        up="youssef karim",
    ),
    DemoPost(
        "chic_shirt",
        "beauty",
        "chic",
        "store_post",
        "Chemise en lin blanc — nouvelle collection",
        "Lin lavé, manches longues retroussables, tailles S à XL. Livraison 48 h partout en "
        "Tunisie, paiement à la livraison.",
        75,
        [
            talk(
                "salma",
                "Famma taille M? W tenkmech ba3d el lavage?",
                talk(
                    "chic",
                    "Ey, M w L disponibles. El lin maghsoul 9bal el 9os, ma yenkmech: lavage "
                    "30° w barra.",
                    as_store=True,
                ),
            ),
        ],
        price="65.000",
        photos=["chemise"],
        up="karim youssef",
        saves="salma",
    ),
    DemoPost(
        "electronics_earbuds",
        "electronics",
        "youssef",
        "question",
        "Écouteurs sans fil à 35 DT : ça vaut le coup ?",
        "Nlawej 3la écouteurs bluetooth, lgit barcha pages ybi3ou b 35 DT. Chkoun "
        "jarrabhom? El batterie t3ich?",
        70,
        [
            talk(
                "mehdi",
                "Jarrabt kif kif: t3ich sa3tin bark w el son yet9atta3. Zid chwaya w khoudh "
                "marque ma3roufa b garantie.",
                up="karim",
                helpful="youssef",
            ),
            talk(
                "karim",
                "Talbou facture w garantie, w thabtou ken el page 3andha avis 9dom.",
                talk("youssef", "Merci, taw nlawej 3la page b garantie."),
                up="youssef",
            ),
        ],
        up="mehdi karim salma",
    ),
    DemoPost(
        "electronics_warranty",
        "electronics",
        "youssef",
        "question",
        "كيفاش نثبت ضمان التليفون كي نشري أونلاين؟",
        "شريت تليفون من صفحة وقالولي فيه ضمان عام. كيفاش نعرف إذا الضمان صحيح قبل ما نفتح العلبة؟",
        65,
        [
            talk(
                "mehdi",
                "اطلب الفاتورة وورقة الضمان فيها اسم المحل، وثبت الـ IMEI في الإعدادات.",
                up="youssef",
            ),
        ],
        up="karim mehdi",
    ),
    DemoPost(
        "mode_evening",
        "fashion",
        "mode",
        "store_post",
        "Robe longue en lin — nouvelle arrivée",
        "Robe longue en lin, tailles S à XL, 4 couleurs. Essayage possible au magasin à Sfax, "
        "échange sous 3 jours.",
        60,
        [
            talk(
                "salma",
                "Famma couleur bordeaux?",
                talk("mode", "Ey, bordeaux w noir disponibles en M w L.", as_store=True),
            ),
        ],
        price="82.000",
        photos=["robe_mode"],
        up="salma amira",
    ),
    DemoPost(
        "delivery_agent",
        "delivery",
        "mehdi",
        "question",
        "Livreur kteb 'client injoignable' w 7atta appel ma jani: chnowa na3mel?",
        "El colis rja3 lel boutique w fel suivi mektoub 'client injoignable', ama fel "
        "journal d'appels mte3i 7atta appel. Chnowa na3mel bech ma yet3awedch?",
        55,
        [
            talk(
                "karim",
                "Khoudh capture mte3 journal d'appels w capture mte3 el suivi, w a3mel "
                "signalement livraison 3al site. El boutique zeda tnajjem tchouf el preuves.",
                key="agent_answer",
                up="mehdi",
                helpful="mehdi problem",
            ),
            talk(
                "rep",
                "Côté société de livraison : envoyez le numéro de suivi au service client "
                "avec la capture, on vérifie l'historique des appels du livreur.",
                up="mehdi",
            ),
            talk(
                "problem",
                "Sar m3aya nafs el 7aja: 3malt signalement b les captures.",
                up="karim",
            ),
        ],
        up="karim problem ines",
        accepted="agent_answer",
    ),
    DemoPost(
        "chic_dress",
        "fashion",
        "chic",
        "store_post",
        "Robe lin rayée — tailles S à XL",
        "Lin léger, manches courtes. Guide des tailles en commentaire. Échange possible sous "
        "3 jours si la taille ne convient pas.",
        50,
        [
            talk(
                "chic",
                "Guide des tailles : S = 36, M = 38, L = 40, XL = 42 (longueur 110 cm).",
                as_store=True,
            ),
            talk(
                "ines",
                "Chrit menha el sif elli fet: el 9mach mezyen w ma tbadlech ba3d el lavage.",
                up="salma",
            ),
        ],
        price="75.000",
        photos=["robe_rayee"],
        up="salma ines",
        saves="amira",
    ),
    DemoPost(
        "tiktok_returns",
        "tiktok-shops",
        "mehdi",
        "discussion",
        "Retour d'un article acheté en live : ça se passe comment chez vous ?",
        "Chrit casque men live, jani fih mochkla fel son. El page 9alet retour possible "
        "ama el livraison 3liya. C'est normal ?",
        48,
        [
            talk(
                "karim",
                "Ça dépend de la page. Demande-leur d'écrire les conditions de retour dans "
                "le chat et garde la capture.",
                up="mehdi",
            ),
            talk(
                "salma",
                "Ken el mochkla men 3andhom, el livraison mte3 el retour 3lihom. 7ott el "
                "captures fel chat.",
                up="mehdi",
            ),
        ],
        up="karim youssef",
    ),
    DemoPost(
        "ask_tips",
        "ask-before-you-buy",
        "ines",
        "discussion",
        "Vos astuces pour vérifier une boutique avant de commander ?",
        "Moi je regarde l'ancienneté de la page, si elle a changé de nom, les avis avec "
        "photos, et si la boutique est vérifiée ici. Vous faites quoi d'autre ?",
        44,
        [
            talk(
                "amira",
                "N7ott el lien mte3 el page fel recherche mte3 TrustLink: tchouf ken fama "
                "réclamations w chnowa sar fihom.",
                up="ines karim",
            ),
            talk(
                "karim",
                "W dima paiement à la livraison ki tnajjem: ma nkhallas avance l page ma "
                "na3rafhech.",
                talk(
                    "youssef",
                    "Ena khallast avance mara w ndemt. Taw ma n3awedhech.",
                    talk(
                        "karim",
                        "Barcha sar m3ahom. El mouhem khallit el preuves (captures, reçu).",
                    ),
                ),
                up="ines",
            ),
        ],
        up="amira karim youssef salma",
        saves="salma",
    ),
    DemoPost(
        "beauty_perfume_q",
        "beauty",
        "ines",
        "question",
        "Parfum b 45 DT w fel magasin b 280: kifech na3ref ken original?",
        "Lgit page 3al Instagram ti3redh nafs el parfum b 45 DT. Chnowa nthabbet 9bal ma nechri?",
        40,
        [
            talk(
                "salma",
                "Talbi taswira mte3 el code batch elli ta7t el flacon w thabtih 3al site "
                "mte3 el marque. W chouf el cellophane w el ktiba 3al boîte.",
                key="perfume_answer",
                up="ines",
                helpful="ines amira",
            ),
            talk(
                "amira",
                "Ken el soum a9al mel nos, ghaleb el dhann mouch original. 9ra les avis w "
                "chouf ken el page badlet esmha.",
                up="ines",
            ),
        ],
        up="amira salma mehdi",
        accepted="perfume_answer",
    ),
    DemoPost(
        "fashion_sizes",
        "fashion",
        "amira",
        "discussion",
        "Kifech na3ref taille mte3i ki nechri men Instagram?",
        "Kol marra nechri robe men page, tji sghira wala kbira. Chnowa ta3mlou enti? "
        "Tatalbou mesures bel cm?",
        30,
        [
            talk(
                "salma",
                "Dima nitlob el mesures bel cm (poitrine, taille, longueur). Page elli ma "
                "ta3tich mesures, ma nechrich menha.",
                talk(
                    "amira",
                    "Fekra behya, merci !",
                    talk(
                        "salma",
                        "3la chnowa. W itlob video mte3 el 9at3a ken tnajjem.",
                        talk("amira", "Behi, taw na3mel hakka."),
                    ),
                ),
                up="amira ines",
                helpful="amira",
            ),
            talk(
                "ines",
                "Ena nkhayer les pages elli ta3mel échange. Chic Store 3malouli échange bla "
                "mochkla.",
                up="amira",
            ),
            talk(
                "chic",
                "Chez nous : guide des tailles en cm sur chaque article, et échange sous 3 jours.",
                as_store=True,
            ),
        ],
        up="salma ines karim newshop",
    ),
    DemoPost(
        "tiktok_preorder",
        "tiktok-shops",
        "youssef",
        "discussion",
        "Précommande fel live: 9adech testannaw 3adatan?",
        "Chrit montre men live TikTok, 9aloli précommande 10 jours. Normal? 9adech tstannaw enti?",
        26,
        [
            talk(
                "salma",
                "Ena stannit 3 jem3at w ma jatni chay. 3malt réclamation b el captures mte3 "
                "el chat.",
                talk(
                    "youssef",
                    "Ya3tik essa7a. W jawbouk?",
                    talk("salma", "Mazel, el délai mte3 el réponse ma wfech."),
                ),
                up="youssef",
            ),
            talk(
                "karim",
                "Ken men l'étranger, 7 l 15 jours normal. Talbou numéro de suivi.",
            ),
        ],
        up="salma karim amira",
    ),
    DemoPost(
        "delivery_cod",
        "delivery",
        "mode",
        "discussion",
        "COD: flous el colis tji ba3d 3 jem3at, kifech tsayrou?",
        "Les sociétés de livraison yraj3ouna el contre-remboursement ba3d 3 jem3at w "
        "akther, w marrat ne9sin colis fel relevé. Kifech tsayrou el paiements enti? "
        "Tableau? Relevé kol jem3a?",
        22,
        [
            talk(
                "chic",
                "Na3mlou tableau: kol colis livré, el montant w nhar el reversement. Ki "
                "ifout 10 jours bla flous, nab3thou réclamation b el relevé w les numéros "
                "de suivi.",
                talk(
                    "mode",
                    "Behi. W ki ma yjawbouch?",
                    talk(
                        "chic",
                        "3malna signalement livraison 3al site b el relevés. El société "
                        "jawbet w khalset fi jem3a.",
                        as_store=True,
                    ),
                ),
                as_store=True,
                up="mode karim newshop",
            ),
            talk(
                "rep",
                "Côté société de livraison : les reversements sont hebdomadaires après "
                "rapprochement des colis livrés. Envoyez votre relevé avec les numéros de "
                "suivi, ça accélère le traitement.",
                up="mode chic",
            ),
            talk(
                "newshop",
                "Ena boutique jdida, merci 3al conseils. Nesta3mel paiement à la livraison "
                "barka taw.",
                up="mode",
            ),
        ],
        up="chic rep amira karim youssef newshop promo",
        saves="chic newshop",
        shares="chic",
    ),
    DemoPost(
        "chic_bag",
        "fashion",
        "chic",
        "store_post",
        "Sac cuir camel — nouvelle collection",
        "Cuir véritable, 30 x 22 cm, fermeture éclair, bandoulière réglable. Livraison "
        "48 h partout en Tunisie, paiement à la livraison. Photos prises dans notre "
        "atelier.",
        20,
        [
            talk(
                "amira",
                "Famma lon ak7el?",
                talk("chic", "Ey, ak7el w camel disponibles.", as_store=True),
                up="ines",
            ),
            talk(
                "ines",
                "Chrit menkom sac el 3am elli fet, el jeld mazel kif ma howa. Merci!",
                up="amira salma",
            ),
        ],
        price="89.000",
        photos=["sac"],
        up="amira youssef salma karim ines mehdi",
        saves="amira salma ines",
        shares="karim ines",
    ),
    *DEMO_POSTS_LATER,
]
