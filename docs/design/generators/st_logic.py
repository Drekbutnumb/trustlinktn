"""Store page: the logic that follows the shared shell (theme, menu, notifications) inside renderVals."""

CONSTRUCTOR = r'''  constructor(props) {
    super(props);
    const v = props.view || "";
    this.state = { theme: null, bell: false, readAll: false, tab: props.tab || "", layout: props.layout || "", tint: props.tint || "", pdisp: props.products || "grid", cover: props.cover || "photo", coverShot: 0, logoAlt: false, playing: false,
      omode: v === "edit" ? "edit" : v === "buyer" ? "buyer" : "mine", panel: v === "display", follow: false, notify: false, copied: false, tagOpen: v === "tag", menu: false, why: false, num: false,
      q: "", pcat: "", pband: "", stockOnly: false, psort: "new", pins: null, blocks: ["feat", "new", "top", "posts"], hidden: {}, bio: null, about: null, policy: null,
      draft: "", dprod: "", dkind: "big", dmedia: "", dcomm: "", pickOpen: false, posted: [], pf: "all", liked: {}, rf: "all", rsort: "useful", ruse: {}, replyTo: "", rdraft: "", replies: {}, faq: 0, added: [], pwBusy: false, pwNote: "", gov: "Sfax", govOpen: false, sfaq: -1, alert: {}, stuck: false };
  }
  // the product window is the dashboard's own (one window for the whole site): here it opens over this page
  openProductWindow(fromPost, dark) {
    if (this._pw) return;
    const f = document.createElement("iframe"); this._pw = f; f.title = "Nouveau produit"; f.setAttribute("allowtransparency", "true");
    f.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;border:0;z-index:60;background:transparent;opacity:0;transition:opacity .25s ease";
    const last = { name: "", price: 0, mode: "" }; let seen = false;
    const done = () => { clearInterval(this._pwT); if (f.parentNode) f.parentNode.removeChild(f); this._pw = null; const s = this.state; const saved = last.mode === "now" || last.mode === "date";
      if (!saved) { this.setState({ pwBusy: false, pwNote: last.mode === "draft" ? "Gardé en brouillon dans votre tableau de bord. Un brouillon n'apparaît pas encore sur votre page." : "" }); return; }
      const id = "n" + (s.added.length + 1);
      this.setState({ pwBusy: false, added: s.added.concat([{ id: id, name: last.name.trim() || "Nouveau produit", price: last.price, mode: last.mode }]), dprod: fromPost ? id : s.dprod, pickOpen: false, tab: fromPost ? s.tab : "products", q: "", pcat: "", pband: "",
        pwNote: fromPost ? "Produit créé et attaché à votre publication." : "Produit créé : il est dans votre catalogue." }); };
    f.addEventListener("load", () => { let d; try { d = f.contentDocument; } catch (e) { done(); return; }
      const css = d.createElement("style"); css.textContent = "html,body{background:transparent!important}body *{visibility:hidden!important}.db-veil,.db-veil *{visibility:visible!important}"; d.head.appendChild(css);
      d.addEventListener("click", (e) => { const b = e.target.closest && e.target.closest("button"); const x = b && b.getAttribute("aria-disabled") !== "true" && !b.hasAttribute("aria-pressed") ? (b.innerText || "").trim() : "";
        last.mode = /^Publier$/.test(x) ? "now" : /^Programmer : /.test(x) ? "date" : /^Garder en brouillon$/.test(x) ? "draft" : ""; }, true);
      let ticks = 0;
      this._pwT = setInterval(() => { ticks++; const v = d.querySelector(".db-veil");
        if (v) { if (!seen) { seen = true; if (!dark) { const tb = d.querySelector('button[aria-label="Changer de mode clair / sombre"]'); if (tb) tb.click(); } f.style.opacity = "1"; }
          const n = d.querySelector('input[aria-label="Nom du produit"]'); if (n) last.name = n.value; const pt = d.querySelector(".db-mbox .mk-tag"); if (pt) last.price = parseInt(pt.innerText, 10) || 0; }
        else if (seen || ticks > 60) done(); }, 150); });
    f.src = "dashboard-desktop-product.html"; document.body.appendChild(f); this.setState({ pwBusy: true, pwNote: "" });
  }
  componentDidMount() {
    this.onDocDown = (e) => {
      const st = this.state; const inPop = e.target.closest && e.target.closest("[data-sp-pop]");
      if (st.bell && !(e.target.closest && e.target.closest("[data-pop]"))) this.setState({ bell: false });
      if ((st.tagOpen || st.menu) && !inPop) this.setState({ tagOpen: false, menu: false });
    };
    this.onDocKey = (e) => {
      const st = this.state;
      if (e.key === "/" && !/input|textarea/i.test(e.target.tagName || "")) { e.preventDefault(); const qi = document.getElementById("sp-q"); if (qi) qi.focus(); return; }
      if (e.key === "Escape") { if (st.bell) this.setState({ bell: false }); else if (st.tagOpen || st.menu) this.setState({ tagOpen: false, menu: false }); else if (st.panel) this.setState({ panel: false }); else if (st.replyTo) this.setState({ replyTo: "", rdraft: "" }); }
    };
    document.addEventListener("mousedown", this.onDocDown);
    document.addEventListener("keydown", this.onDocKey);
    // once the top of the page is gone, the tabs bar carries the store's name and "Suivre"
    this.onScroll = () => { const h = document.querySelector(".sp-hero"); const stuck = !!h && h.getBoundingClientRect().bottom < 0; if (stuck !== this.state.stuck) this.setState({ stuck: stuck }); };
    window.addEventListener("scroll", this.onScroll, { passive: true });
  }
  componentWillUnmount() {
    document.removeEventListener("mousedown", this.onDocDown);
    document.removeEventListener("keydown", this.onDocKey);
    window.removeEventListener("scroll", this.onScroll);
  }
'''

LOGIC = r'''
    // ---------- the store page ----------
    const PX = { time: "M6 3v18M6 7h.01M6 12h.01M6 17h.01M11 7h9M11 12h6M11 17h9", play: "M8 5v14l11-7z", pause: "M8 5v14M16 5v14", grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z", list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01", look: "M3 4h18v11H3zM3 19h8M15 19h6",
      rings: "M5 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0M11 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0", link: "M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1", pencil: "M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4",
      eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", store: "M4 10V20h16V10M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z", minus: "M6 12h12",
      shirt: "M8 4l4 2 4-2 4 3-2 4-2-1v10H8V10l-2 1-2-4 4-3z", pants: "M7 3h10l1 18h-5l-1-10-1 10H6L7 3z", bottle: "M9 3h6v4H9zM7 9h10l1 3v8a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-8l1-3z", drop: "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z",
      cushion: "M5 5c4 1.5 10 1.5 14 0 1.5 4 1.5 10 0 14-4-1.5-10-1.5-14 0C3.5 15 3.5 9 5 5z", candle: "M9 10h6v11H9zM12 10V7M12 3c1.5 1.5 1.5 3 0 4-1.5-1-1.5-2.5 0-4z", soap: "M4 10h16v9H4zM7 10V7a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v3", box: "M3 8l9-5 9 5v8l-9 5-9-5V8zM3 8l9 5 9-5M12 13v8" };
    // six ready tints: [key, name, light tone, deep tone]
    const TINTS = [["sable", "Sable", "#DCC6A6", "#9C7B55"], ["terracotta", "Terracotta", "#E9A58C", "#B0553B"], ["olive", "Olive", "#BFC98F", "#6B7A3C"], ["ocean", "Océan", "#8DB4E3", "#3B5D97"], ["prune", "Prune", "#CDA6D6", "#74487F"], ["ardoise", "Ardoise", "#B4BDC9", "#5A6370"]];
    const bg = (t) => "radial-gradient(70% 55% at 50% 36%, rgba(255,255,255,.3), transparent 70%), linear-gradient(135deg, " + t[0] + ", " + t[1] + ")";
    const mk = (id, name, price, cat, tone, icon, opts, colors, stock, ok, orders, extra) => Object.assign({ id: id, name: name, price: price, cat: cat, tone: tone, icon: icon, opts: opts, colors: colors, stock: stock, ok: ok, orders: orders, tags: [] }, extra || {});
    const REGS = [["Grand Tunis", ["Tunis", "Ariana", "Ben Arous", "Manouba"]], ["Nord-Est", ["Nabeul", "Bizerte", "Zaghouan"]], ["Nord-Ouest", ["Béja", "Jendouba", "Le Kef", "Siliana"]], ["Sahel", ["Sousse", "Monastir", "Mahdia"]], ["Centre", ["Kairouan", "Kasserine", "Sidi Bouzid"]], ["Sfax", ["Sfax"]], ["Sud", ["Gabès", "Médenine", "Tataouine", "Gafsa", "Tozeur", "Kébili"]]];
    const key = this.props.store === "jasmin" ? "jasmin" : "chic";
    // two kinds of verified stores: proved by its other accounts ("social"), or born here and proved by number + e-mail ("native")
    const STORES = {
      chic: { name: "Chic Store", ini: "CS", slug: "chic-store", gov: "Tunis", since: "depuis mars 2025", kind: "social", type: "Je fabrique", stags: ["#lin", "#faitmain", "#tunis"], place: { addr: "12 rue des Jasmins, La Marsa", gov: "Tunis", hours: "Lun-Sam · 9 h-19 h", days: [1, 1, 1, 1, 1, 1, 0], today: "ouvert · ferme à 19 h" }, tint: "sable", layout: "vitrine", followers: 1284, orders: 214, lv: ["Résolu à l'amiable", TIER.mint], lvSub: "2 litiges, tous résolus avec l'acheteur", ok: [9, 10], nok: 87, reply: "2 h", days: "2 à 3 jours", stars: "4,6", nrev: 87, dist: [61, 19, 5, 1, 1],
        bio: "Vêtements en lin, coupés et cousus à Tunis. Petites séries, tailles S à XL.", about: "Nous sommes un petit atelier de La Marsa. Chaque pièce est coupée et cousue ici, en lin lavé, par séries de vingt. Nous ajoutons peu à peu des soins et des objets pour la maison, faits par des artisans que nous connaissons.",
        policy: "Échange sous 7 jours si l'article n'a pas été porté. Les frais de retour sont à notre charge si l'article n'est pas comme sur la photo.", pick: "La Marsa, Tunis", num: "+216 71 555 204", pins: ["p1", "c6", "c5"],
        accounts: [["Page Facebook « Chic Store Tunis »", "propriété confirmée le 12/03/2025"], ["Instagram @chicstore.tn", "propriété confirmée le 12/03/2025"], ["TikTok @chicstore.tn", "propriété confirmée le 02/05/2025"]], socials: ["Facebook", "Instagram", "TikTok"],
        fees: { "Grand Tunis": ["7 DT", "1 à 2 jours"], "Nord-Est": ["7 DT", "2 jours"], "Nord-Ouest": ["8 DT", "2 à 3 jours"], "Sahel": ["7 DT", "2 jours"], "Centre": ["8 DT", "2 à 3 jours"], "Sfax": ["7 DT", "2 à 3 jours"], "Sud": ["9 DT", "3 à 4 jours"] }, no: ["Tataouine", "Kébili"],
        tags: [["#lin", 14], ["#faitàtunis", 9], ["#robe", 6], ["#petitesérie", 4]], hours: [80, 90, 70, 95, 60, 40, 12], months: [8, 14, 19, 23, 28, 31, 38, 53], replyH: 2, seen: "il y a 12 min",
        ret: ["Échange", "sous 7 jours", [[true, "Retour à ses frais si l'article n'est pas comme sur la photo."], [false, "Article porté ou lavé : pas d'échange."]]],
        mine: [["Chemise en lin blanc", "#CS-1048", "en route", "var(--blue)", "p6", "orders-desktop.html"], ["Robe lin beige", "#CS-1042", "litige ouvert", "var(--warn-text)", "p1", "orders-desktop-problem.html"]],
        went: [["Commandes bien passées", "208 sur 214"], ["Colis retournés", "4"], ["Livrées dans le délai annoncé", "9 sur 10"], ["Réponses aux avis", "12"]], parts: [["La couleur", 86], ["La taille", 94], ["La matière", 97]],
        products: [mk("p1", "Robe lin beige, coupe droite", 89, "Fashion", ["#DCC6A6", "#9C7B55"], I.dress, "S · M · L", ["#DCC6A6", "#C9785A", "#3E4654"], 6, [9, 10], 38, { old: 99, tags: ["#lin", "#robe", "#faitàtunis"], ev: [0, "price", "prix baissé le 28/09 : 99 → 89 DT", 3] }),
          mk("p6", "Chemise en lin blanc", 65, "Fashion", ["#ECE9E1", "#ACA79A"], PX.shirt, "M · L · XL", ["#ECE9E1"], 3, [3, 3], 21, { tags: ["#lin", "#faitàtunis"], ev: [1, "new", "ajoutée le 02/09", 6] }),
          mk("c3", "Pantalon lin ample", 79, "Fashion", ["#C9B79A", "#7E6A4B"], PX.pants, "S · M · L · XL", ["#C9B79A", "#2F3540"], 9, [6, 6], 17, { isNew: true, tags: ["#lin", "#petitesérie"], ev: [0, "new", "ajouté il y a 5 jours", 4] }),
          mk("c4", "Veste en lin sable", 119, "Fashion", ["#D9C3A0", "#8A6F47"], PX.shirt, "M · L", ["#D9C3A0"], 0, [4, 5], 9, { tags: ["#lin"], ev: [2, "out", "épuisée depuis le 15/08", 8] }),
          mk("c5", "Top lin rayé", 49, "Fashion", ["#E3DCCB", "#9A917B"], PX.shirt, "S · M · L", ["#E3DCCB", "#8FA7C4"], 12, [11, 12], 26, { tags: ["#lin", "#petitesérie"], ev: [1, "back", "de retour en stock le 18/09", 5] }),
          mk("c6", "Eau de parfum Fleur d'oranger", 59, "Beauté et soins", ["#F0C9A0", "#C07A3A"], PX.bottle, "50 ml · 100 ml", [], 14, [5, 5], 14, { isNew: true, tags: ["#parfum"], ev: [0, "new", "ajouté il y a 3 jours", 2] }),
          mk("c7", "Crème mains au jasmin", 22, "Beauté et soins", ["#E9D5E0", "#A8748E"], PX.drop, "75 ml", [], 30, [12, 13], 31, { tags: ["#soin"], ev: [2, "new", "ajoutée le 21/08", 7] }),
          mk("c8", "Coussin en lin lavé", 35, "Meubles et maison", ["#BFC7B4", "#6F7C61"], PX.cushion, "45 × 45 cm", ["#BFC7B4", "#DCC6A6"], 8, [3, 3], 12, { isNew: true, tags: ["#lin", "#maison"], ev: [0, "new", "ajouté il y a 2 jours", 1] })],
        posts: [{ id: "s1", comm: "Fashion", when: "il y a 3 h", text: "La robe lin beige revient en S, M et L. Coupe droite, lin lavé, doublée au buste. On a filmé le tissu à la lumière du jour.", prod: "p1", kind: "big", media: "video", useful: 42, com: 9, reach: [1240, 38, 4], pinned: true, tags: ["#lin", "#robe"] },
          { id: "s2", comm: "Beauté et soins", when: "hier", text: "Nouveau chez nous : l'eau de parfum Fleur d'oranger, en 50 ml et 100 ml. Fabriquée à Nabeul, en petite série.", prod: "c6", kind: "mini", media: "photo", useful: 18, com: 3, reach: [640, 21, 2], tags: ["#parfum"] },
          { id: "s3", comm: "Fashion", when: "il y a 4 j", text: "Le guide des tailles est maintenant dans chaque fiche : mesures à plat, en centimètres, pour chaque taille.", prod: "", kind: "", media: "", useful: 27, com: 6, reach: [910, 0, 0], tags: ["#guide"] },
          { id: "s4", comm: "Maison", when: "il y a 1 sem.", text: "Les coussins en lin lavé sont arrivés : 45 × 45 cm, deux couleurs.", prod: "c8", kind: "mini", media: "photo", useful: 11, com: 2, reach: [380, 9, 1], tags: ["#maison"] }],
        reviews: [{ id: "r1", who: "@nadia", ini: "N", fact: "a commandé · reçue le 21/09", stars: 5, prod: "p1", ok: true, photos: 2, useful: 14, text: "Reçue comme sur la photo, le lin est épais. Je prends du M d'habitude : le M est parfait.", reply: "" },
          { id: "r2", who: "@hedi", ini: "H", fact: "a commandé · reçue le 02/09", stars: 4, prod: "p1", ok: false, photos: 1, useful: 9, text: "La couleur est un peu plus foncée que sur la photo. Le reste est conforme.", reply: "Merci Hedi. Nous avons refait la photo à la lumière du jour le 05/09." },
          { id: "r3", who: "@karim", ini: "K", fact: "a commandé · reçue le 28/08", stars: 5, prod: "p6", ok: true, photos: 1, useful: 7, text: "Très belle coupe, livrée en deux jours à Sousse.", reply: "" },
          { id: "r4", who: "@salma", ini: "S", fact: "a commandé · reçue le 14/09", stars: 5, prod: "c7", ok: true, photos: 0, useful: 5, text: "Texture légère, parfum discret. Colis bien emballé.", reply: "" }],
        disputes: [{ title: "Robe reçue dans une autre couleur", type: "produit non conforme", when: "septembre 2026", said: "couleur différente de la photo, photo du colis jointe", answer: "avec preuve, en 5 heures", outcome: "Résolu : échange accepté par les deux" },
          { title: "Colis arrivé avec six jours de retard", type: "retard de livraison", when: "juillet 2026", said: "délai annoncé dépassé, suivi du colis joint", answer: "avec preuve, en 2 heures", outcome: "Résolu : frais de livraison remboursés" }],
        faq: [["Comment choisir ma taille ?", "Le guide des tailles est dans chaque fiche, avec les mesures à plat en centimètres."], ["Puis-je échanger un article ?", "Oui, sous 7 jours, s'il n'a pas été porté."], ["Livrez-vous à Gabès ?", "Oui : 9 DT, en 3 à 4 jours. Vous payez au livreur."]] },
      jasmin: { name: "Dar Jasmin", ini: "DJ", slug: "dar-jasmin", gov: "Nabeul", since: "depuis juin 2026", kind: "native", type: "Je fabrique", stags: ["#parfum", "#nabeul", "#faitmain"], place: null, tint: "prune", layout: "journal", followers: 312, orders: 31, lv: ["Aucun signalement", TIER.review], lvSub: "aucun litige ouvert contre elle", ok: [14, 15], nok: 15, reply: "3 h", days: "2 à 3 jours", stars: "4,8", nrev: 12, dist: [10, 2, 0, 0, 0],
        bio: "Parfums et soins faits à Nabeul, à partir de fleurs de la région.", about: "Dar Jasmin est née sur TrustLinkTN : nous n'avons pas d'autre page. Nous distillons à Nabeul, par petites quantités, et nous vendons seulement ici.",
        policy: "Un produit ouvert ne peut pas être repris. Un colis abîmé est remplacé, sur photo, sous 48 heures.", pick: "Nabeul, centre", num: "+216 72 555 113", pins: ["p11", "j3"],
        accounts: [], socials: [],
        fees: { "Grand Tunis": ["7 DT", "2 jours"], "Nord-Est": ["6 DT", "1 à 2 jours"], "Nord-Ouest": ["8 DT", "3 jours"], "Sahel": ["7 DT", "2 jours"], "Centre": ["8 DT", "3 jours"], "Sfax": ["7 DT", "2 à 3 jours"], "Sud": ["9 DT", "4 jours"] }, no: ["Tataouine", "Kébili", "Tozeur"],
        tags: [["#parfum", 8], ["#jasmin", 5], ["#nabeul", 4]], hours: [60, 70, 65, 80, 50, 30, 10], months: [4, 7, 9, 11], replyH: 3, seen: "il y a 1 h",
        ret: ["Remplacé", "sous 48 heures", [[true, "Colis abîmé : remplacé, sur photo."], [false, "Produit ouvert : pas de reprise."]]],
        went: [["Commandes bien passées", "31 sur 31"], ["Colis retournés", "aucun"], ["Livrées dans le délai annoncé", "9 sur 10"], ["Réponses aux avis", "3"]], parts: [["Le parfum", 93], ["La contenance", 100], ["L'emballage", 96]],
        products: [mk("p11", "Eau de parfum Jasmin", 59, "Beauté et soins", ["#E7B5C0", "#A8566B"], PX.bottle, "50 ml · 100 ml", [], 11, [14, 15], 19, { tags: ["#parfum", "#jasmin"], ev: [0, "back", "de retour en stock le 27/09", 3] }),
          mk("j2", "Savon à l'huile d'olive", 12, "Beauté et soins", ["#CFD6A8", "#7C8A46"], PX.soap, "100 g", [], 40, [8, 8], 22, { tags: ["#savon", "#nabeul"], ev: [1, "new", "ajouté le 09/09", 4] }),
          mk("j3", "Huile de figue de barbarie", 45, "Beauté et soins", ["#F1D79A", "#B98A2E"], PX.drop, "30 ml", [], 6, [6, 6], 9, { isNew: true, tags: ["#huile", "#nabeul"], ev: [0, "new", "ajoutée il y a 4 jours", 2] }),
          mk("j4", "Bougie parfumée ambre", 28, "Meubles et maison", ["#E2B48C", "#9A5A2E"], PX.candle, "180 g", [], 0, [3, 3], 5, { tags: ["#bougie", "#nabeul"], ev: [1, "out", "épuisée depuis le 20/09", 5] }),
          mk("j5", "Coffret découverte", 79, "Beauté et soins", ["#D9C2D8", "#84588A"], PX.box, "4 produits", [], 4, [2, 2], 3, { isNew: true, tags: ["#coffret", "#parfum"], ev: [0, "new", "ajouté il y a 1 jour", 1] })],
        posts: [{ id: "j1", comm: "Beauté et soins", when: "il y a 5 h", text: "Notre eau de parfum Jasmin est de retour, en 50 ml et 100 ml. Distillée la semaine dernière.", prod: "p11", kind: "big", media: "photo", useful: 16, com: 4, reach: [420, 17, 3], pinned: true, tags: ["#parfum", "#jasmin"] },
          { id: "j2", comm: "Maison", when: "il y a 3 j", text: "Comment on coule nos bougies : une courte vidéo de l'atelier.", prod: "", kind: "", media: "video", useful: 9, com: 1, reach: [210, 0, 0], tags: ["#atelier"] }],
        reviews: [{ id: "r1", who: "@ines", ini: "I", fact: "a commandé · reçue le 24/09", stars: 5, prod: "p11", ok: true, photos: 1, useful: 6, text: "Le parfum tient toute la journée. Flacon bien protégé dans le colis.", reply: "" },
          { id: "r2", who: "@youssef", ini: "Y", fact: "a commandé · reçu le 11/09", stars: 4, prod: "j2", ok: true, photos: 0, useful: 2, text: "Bon savon, un peu petit pour le prix.", reply: "Merci Youssef : le poids, 100 g, est maintenant écrit en haut de la fiche." }],
        disputes: [], faq: [["Les parfums contiennent-ils de l'alcool ?", "Oui, de l'alcool végétal. La composition complète est dans chaque fiche."], ["Puis-je retirer ma commande ?", "Oui, à Nabeul centre, le lendemain. Vous payez sur place."]] },
    };
    const st = STORES[key]; const isOwner = isStore && key === "chic";
    const omode = isOwner ? s.omode : "buyer"; const ownTools = isOwner && omode !== "buyer"; const editing = isOwner && omode === "edit";
    const layout = s.layout || st.layout; const T = TINTS.filter((t) => t[0] === (s.tint || st.tint))[0] || TINTS[0];
    const PR = st.products.concat((isOwner ? s.added : []).map((x) => mk(x.id, x.name, x.price, st.products[0].cat, [T[2], T[3]], I.tag, x.mode === "date" ? "sortie programmée" : "vient d'être ajouté", [], 10, [0, 0], 0, { isNew: true }))); const byId = (id) => PR.filter((p) => p.id === id)[0];
    const hrefOf = (id) => "home-desktop-market.html#p=" + (/^p\d+$/.test(id) ? id : PR[0].id);
    const pins = (s.pins || st.pins).filter((id) => byId(id));
    const bad = (t) => this.guard(t).length > 0 || /\d{6,}/.test(String(t).replace(/[\s.+-]/g, ""));
    const bio = s.bio == null ? st.bio : s.bio; const about = s.about == null ? st.about : s.about; const policy = s.policy == null ? st.policy : s.policy;
    const LAY = { vitrine: [["vitrine", "Vitrine"], ["products", "Produits"], ["posts", "Publications"], ["buyers", "Acheteurs"], ["disputes", "Litiges"], ["infos", "Infos"]],
      journal: [["posts", "Journal"], ["products", "Produits"], ["buyers", "Acheteurs"], ["disputes", "Litiges"], ["infos", "Infos"]],
      catalogue: [["products", "Catalogue"], ["posts", "Publications"], ["buyers", "Acheteurs"], ["disputes", "Litiges"], ["infos", "Infos"]] };
    const tab = LAY[layout].some((t) => t[0] === s.tab) ? s.tab : LAY[layout][0][0];
    const toTab = (t, extra) => () => { this.setState(Object.assign({ tab: t }, extra || {})); const el = document.querySelector(".sp-tabs"); if (el) { const y = el.getBoundingClientRect().top + window.scrollY - 4; if (window.scrollY > y) window.scrollTo(0, y); } };
    const segs = (a, b, w, h) => { const n = b ? Math.round((a / b) * 10) : 0; return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => ({ style: { width: w + "px", height: h + "px", borderRadius: "1.5px", flex: w ? "0 0 auto" : 1, background: i < n ? "var(--green)" : "var(--line-hi)" } })); };
    const allPosts = s.posted.concat(st.posts);
    // one product, as every card shows it
    const EV = { new: ["NOUVEAU", "var(--stx)", "var(--st)"], back: ["DE RETOUR", "var(--green)", "var(--green)"], price: ["PRIX BAISSÉ", "var(--warn-text)", "var(--warn-text)"], out: ["ÉPUISÉ", "var(--faint)", "var(--line-hi)"] };
    const evOf = (p) => p.ev || [0, "new", "ajouté à l'instant", -1];
    const pv = (p) => { const pinned = pins.indexOf(p.id) >= 0; const sold = p.stock === 0; const pinOff = !pinned && pins.length >= 3; const ev = evOf(p); const warned = !!s.alert[p.id];
      return { low: !sold && p.stock <= 4, canAlert: sold && !ownTools, alerted: warned, alertLabel: warned ? "Vous serez prévenu ✓" : "Me prévenir quand il revient", alert: () => this.setState({ alert: Object.assign({}, s.alert, { [p.id]: !warned }) }),
        evKind: EV[ev[1]][0], evColor: EV[ev[1]][1], evText: ev[2], evDot: { background: EV[ev[1]][2] }, id: p.id, name: p.name, price: String(p.price), hasOld: !!p.old, old: p.old ? String(p.old) : "", cat: p.cat, opts: p.opts, icon: p.icon, href: hrefOf(p.id), aria: p.name + ", " + p.price + " DT", isNew: !!p.isNew && !sold, sold: sold, isPinned: pinned,
        card: { "--glow": p.tone[1] }, shot: { background: bg(p.tone), filter: sold ? "grayscale(.75) brightness(.8)" : "none" }, shotRow: { background: bg(p.tone), aspectRatio: "auto", height: "100%", minHeight: "128px", filter: sold ? "grayscale(.75) brightness(.8)" : "none" },
        thumb: { width: "64px", height: "64px", borderRadius: "14px", background: bg(p.tone), color: "rgba(255,255,255,.85)", display: "flex", alignItems: "center", justifyContent: "center", textDecoration: "none" },
        dots: p.colors.slice(0, 3).map((c) => ({ style: { width: "9px", height: "9px", borderRadius: "50%", flexShrink: 0, background: c, boxShadow: "0 0 0 1px var(--line-hi)" } })),
        segs: segs(p.ok[0], p.ok[1], 4, 9), okText: p.ok[1] ? p.ok[0] + " sur " + p.ok[1] + " comme sur la photo" : "pas encore de réponse", okShort: p.ok[1] ? p.ok[0] + " sur " + p.ok[1] : "nouveau", orders: p.orders + " commandés",
        stock: sold ? "épuisé" : p.stock <= 4 ? "plus que " + p.stock : "en stock", stockColor: sold || p.stock <= 4 ? "var(--warn-text)" : "var(--muted)",
        own: ownTools, pinned: pinned, pinOff: pinOff, pinLabel: pinned ? "À la une ✓" : "Épingler", pinTitle: pinOff ? "Trois produits au plus à la une : retirez-en un d'abord" : pinned ? "Retirer de la une" : "Mettre à la une",
        pin: () => { if (pinOff) return; this.setState({ pins: pinned ? pins.filter((x) => x !== p.id) : pins.concat([p.id]) }); },
        share: () => { toTab("posts", { dprod: p.id, pickOpen: false })(); setTimeout(() => { const el = document.getElementById("sp-draft"); if (el) { el.scrollIntoView({ block: "center" }); el.focus(); } }, 90); } }; };
    const feat = pins.map(byId);
    const ql = s.q.trim().toLowerCase(); const BANDS = [["a", "Moins de 50 DT", (p) => p.price < 50], ["b", "50 à 100 DT", (p) => p.price >= 50 && p.price <= 100], ["c", "Plus de 100 DT", (p) => p.price > 100]];
    const band = BANDS.filter((b) => b[0] === s.pband)[0];
    let plist = PR.filter((p) => (!s.pcat || p.cat === s.pcat) && (!band || band[2](p)) && (!s.stockOnly || p.stock > 0) && (!ql || (p.name + " " + p.cat + " " + p.tags.join(" ")).toLowerCase().indexOf(ql) >= 0));
    if (s.psort === "price") plist = plist.slice().sort((a, b) => a.price - b.price); else if (s.psort === "top") plist = plist.slice().sort((a, b) => b.orders - a.orders); else plist = plist.filter((p) => p.isNew).concat(plist.filter((p) => !p.isNew));
    const cats = PR.map((p) => p.cat).filter((c, i, a) => a.indexOf(c) === i);
    const railBtn = (on) => ({ display: "flex", alignItems: "center", gap: "8px", width: "100%", height: "34px", marginTop: "2px", padding: "0 9px", border: 0, borderRadius: "9px", background: on ? "var(--panel2)" : "transparent", color: on ? "var(--text)" : "var(--muted)", fontFamily: "inherit", fontSize: "13px", fontWeight: on ? 700 : 600, cursor: "pointer", boxShadow: on ? "inset 2px 0 0 var(--st)" : "none" });
    // posts
    const COMM = { "Fashion": "Fashion", "Beauté et soins": "Beauté et soins", "Meubles et maison": "Maison" };
    const comms = cats.map((c) => COMM[c] || c); const dprod = s.dprod ? byId(s.dprod) : null; const dcomm = s.dcomm || (dprod ? COMM[dprod.cat] : comms[0]);
    const draftBad = bad(s.draft); const canPub = s.draft.trim().length > 0 && !draftBad;
    const logoBg = s.logoAlt ? "linear-gradient(150deg, #2A2F3A, #0B0D11)" : "linear-gradient(150deg, " + T[3] + ", color-mix(in srgb, " + T[3] + " 55%, #000))";
    const tagColor = st.kind === "social" ? "var(--red-text)" : "var(--muted)";
    const postV = (po) => { const p = po.prod ? byId(po.prod) : null; const liked = !!s.liked[po.id]; const tone = p ? p.tone : [T[2], T[3]];
      return { when: po.when, comm: po.comm, text: po.text, pinned: !!po.pinned, hasMedia: !!po.media, isVideo: po.media === "video", isPhoto: po.media === "photo", media: { background: bg(tone) }, icon: p ? p.icon : PX.store,
        big: !!p && po.kind === "big", mini: !!p && po.kind !== "big", href: p ? hrefOf(p.id) : "#", pname: p ? p.name : "", pcat: p ? p.cat.toUpperCase() : "", pprice: p ? String(p.price) : "", picon: p ? p.icon : PX.store,
        pfact: p ? (p.ok[1] ? p.ok[0] + " acheteurs sur " + p.ok[1] + " : comme sur la photo" : "pas encore de réponse d'acheteur") + " · " + p.orders + " commandés" : "",
        shot: { display: "flex", alignItems: "center", justifyContent: "center", minHeight: "150px", color: "rgba(255,255,255,.85)", background: bg(tone) }, shotMini: { width: "64px", height: "64px", borderRadius: "10px", display: "flex", alignItems: "center", justifyContent: "center", color: "rgba(255,255,255,.85)", background: bg(tone) }, glow: { "--glow": tone[1] },
        liked: liked, like: () => this.setState({ liked: Object.assign({}, s.liked, { [po.id]: !liked }) }), useful: String(po.useful + (liked ? 1 : 0)), com: String(po.com), tags: po.tags.map((t) => ({ t: t })),
        showReach: ownTools, reach: [[po.reach[0], "vues"], [po.reach[1], "clics sur le produit"], [po.reach[2], "commandes"]].map((x) => ({ v: x[0].toLocaleString("fr-FR"), k: x[1] })), box: po.fresh ? { borderColor: "var(--st)" } : {} }; };
    const PF = [["all", "Toutes", () => true], ["prod", "Avec un produit", (p) => !!p.prod], ["video", "Vidéos", (p) => p.media === "video"]];
    // reviews
    const RV = st.reviews.map((r, i) => Object.assign({ i: i }, r)); const RF = [["all", "Tous", () => true], ["photo", "Avec photo", (r) => r.photos > 0], ["no", "Pas tout à fait comme annoncé", (r) => !r.ok]];
    const rsel = RV.filter(RF.filter((f) => f[0] === s.rf)[0][2]).sort((a, b) => (s.rsort === "useful" ? b.useful - a.useful : a.i - b.i));
    const rbad = bad(s.rdraft);
    const stars = (n) => [1, 2, 3, 4, 5].map((i) => ({ o: i <= n ? 1 : 0.22 }));
    const you = st.fees["Sfax"]; const maxO = Math.max.apply(null, PR.map((p) => p.orders)); const maxD = Math.max.apply(null, st.dist);
    const BL = { feat: "À la une", new: "Nouveautés", top: "Les plus commandés", posts: "Dernières publications" };
    const moveBlock = (i, d) => () => { const b = s.blocks.slice(); const j = i + d; if (j < 0 || j >= b.length) return; const x = b[i]; b[i] = b[j]; b[j] = x; this.setState({ blocks: b }); };
    const WIRE = { vitrine: [[6, 8, 88, 30, 1], [6, 46, 40, 46], [50, 46, 44, 21], [50, 71, 44, 21]], journal: [[6, 8, 88, 20, 1], [43, 20, 14, 26, 2], [22, 54, 56, 14], [22, 72, 56, 22]], catalogue: [[6, 8, 88, 11, 1], [6, 25, 20, 67], [30, 25, 19, 31], [52, 25, 19, 31], [74, 25, 20, 31], [30, 61, 19, 31], [52, 61, 19, 31], [74, 61, 20, 31]] };
    const regOf = (g) => REGS.filter((r) => r[1].indexOf(g) >= 0)[0][0]; const gov = s.gov; const noWay = st.no.indexOf(gov) >= 0; const fee = st.fees[regOf(gov)]; const pickAt = st.pick.split(",")[0];
    const tagCount = {}; PR.forEach((p) => p.tags.forEach((x) => { tagCount[x] = (tagCount[x] || 0) + 1; })); const tagList = Object.keys(tagCount).sort((a, b) => tagCount[b] - tagCount[a]).slice(0, 7); const tagMax = tagList.length ? tagCount[tagList[0]] : 1;
    const GROUPS = ["CETTE SEMAINE", "SEPTEMBRE 2026", "AOÛT 2026"]; const tsorted = plist.slice().sort((a, b) => evOf(a)[3] - evOf(b)[3]); const monthMax = Math.max.apply(null, st.months);
    const store = {
      mainStyle: { gridColumn: "2 / -1", gridRow: "1", "--st": T[3], "--stx": dark ? T[2] : T[3] },
      // the facts, as a record: a seal for the evidence state, and one small instrument per number
      rec: { style: { "--stc": st.lv[1] }, mark: st.disputes.length ? I.check : I.shield, state: st.lv[0], stateSub: st.lvSub, serial: "N° " + st.ini + "-" + String(st.orders).padStart(4, "0") + " · à jour aujourd'hui",
        orders: String(st.orders), ordersSub: st.since + ", mois par mois", months: st.months.map((m, i) => ({ style: { flex: 1, maxWidth: "16px", height: Math.max(12, Math.round((m / monthMax) * 100)) + "%", borderRadius: "3px 3px 1px 1px", background: i === st.months.length - 1 ? "var(--st)" : "var(--line-hi)" } })),
        ok: String(st.ok[0]), okOf: String(st.ok[1]), okSub: st.nok + " acheteurs ont répondu", frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => { const on = i < Math.round((st.ok[0] / st.ok[1]) * 10); return { style: { width: "13px", height: "17px", borderRadius: "3px", boxSizing: "border-box", border: on ? "1.5px solid var(--green)" : "1.5px dashed var(--line-hi)", background: on ? "color-mix(in srgb, var(--green) 30%, transparent)" : "transparent" } }; }),
        reply: "~" + st.reply, dial: (Math.max(0.08, 1 - Math.min(st.replyH, 12) / 12) * 106.8).toFixed(1) + " 107", replySub: "livre en " + st.days, speed: st.replyH <= 3 ? "rapide" : st.replyH <= 8 ? "dans la journée" : "lent", ordersSub2: "",
        stars: st.stars, starW: Math.round((parseFloat(st.stars.replace(",", ".")) / 5) * 100) + "%", starsSub: st.nrev + " avis d'achats vérifiés", dist: st.dist.map((n, i) => ({ style: { flex: Math.max(n, 0.6), background: "var(--text)", opacity: [1, 0.6, 0.38, 0.24, 0.14][i] } })) },
      tabsCls: "sp-tabs" + (s.stuck ? " sp-stuck" : ""), stuck: s.stuck, stuckFollow: s.stuck && !ownTools, toTop: () => window.scrollTo({ top: 0, behavior: "smooth" }),
      logoXs: { width: "30px", height: "30px", borderRadius: "10px", flexShrink: 0, background: logoBg, color: "#FFFFFF", fontFamily: "'Space Grotesk', sans-serif", fontSize: "11px", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" },
      hasQ: s.q.trim().length > 0, noQ: !s.q.trim().length, clearQ: () => this.setState({ q: "" }),
      pTime: s.pdisp === "time", showSort: s.pdisp !== "time", emptyText: ql ? "Aucun produit pour « " + s.q.trim() + " » chez " + st.name + "." : "Aucun produit ne correspond.",
      tgroups: GROUPS.map((g, i) => ({ label: g, items: tsorted.filter((p) => evOf(p)[0] === i).map(pv) })).filter((g) => g.items.length).map((g) => Object.assign(g, { n: g.items.length + (g.items.length > 1 ? " produits" : " produit") })),
      // the side cards
      you: { name: gov, open: s.govOpen, flip: () => this.setState({ govOpen: !s.govOpen }), cls: noWay ? "sp-route sp-noway" : "sp-route", fee: noWay ? "—" : fee[0].replace(" DT", ""), feeUnit: noWay ? "" : "DT", days: noWay ? "—" : fee[1].replace(/ jours?$/, "").replace(" à ", "–"), daysUnit: noWay ? "pas livré" : "jours",
        text: noWay ? "Pas de livraison à " + gov + ". Retrait possible à " + pickAt + ", payé sur place." : "Par ColisExpress. Vous payez au livreur, jamais avant. Retrait possible à " + pickAt + ".",
        line: noWay ? "Pas de livraison à " + gov + "." : "Livré à " + gov + " : " + fee[0] + ", en " + fee[1] + ".",
        regs: REGS.map((r) => ({ name: r[0].toUpperCase(), govs: r[1].map((g) => ({ label: g, cls: "sp-gov" + (st.no.indexOf(g) >= 0 ? " sp-off" : "") + (g === gov ? " sp-me" : ""), pick: () => this.setState({ gov: g, govOpen: false }) })) })) },
      live: { k: "ACTIVE AUJOURD'HUI", ago: "vue " + st.seen, title: "Répond en ~" + st.reply + ", en moyenne", days: ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"].map((d, i) => ({ d: d, c: i === 4 ? "var(--text)" : "var(--faint)", w: i === 4 ? 700 : 400,
        bar: { width: "100%", height: Math.max(10, st.hours[i]) + "%", borderRadius: "5px", background: i === 4 ? "var(--green)" : st.hours[i] >= 50 ? "var(--text)" : "var(--line-hi)", boxShadow: i === 4 ? "0 0 0 3px color-mix(in srgb, var(--green) 22%, transparent)" : "none" } })) },
      sfaqs: st.faq.slice(0, 2).map((f, i) => ({ q: f[0], a: f[1], open: s.sfaq === i, mark: s.sfaq === i ? "−" : "+", flip: () => this.setState({ sfaq: s.sfaq === i ? -1 : i }), border: i ? "1px solid var(--line2)" : "0", mt: i ? "0" : "4px" })),
      ret: { a: st.ret[0], b: st.ret[1], rows: st.ret[2].map((x) => ({ t: x[1], icon: x[0] ? I.check : "M6 6l12 12M18 6L6 18", color: x[0] ? "var(--green)" : "var(--faint)", tc: x[0] ? "var(--text)" : "var(--muted)" })) },
      hashtags: tagList.map((x) => ({ t: x, n: String(tagCount[x]), on: ql === x, size: (12 + Math.round((tagCount[x] / tagMax) * 5)) + "px", pick: () => { if (ql === x) this.setState({ q: "" }); else toTab("products", { q: x, pcat: "", pband: "", stockOnly: false })(); } })),
      mine: { has: !isStore && !!st.mine, title: st.mine ? st.mine.length + " commandes chez elle" : "", rows: (st.mine || []).map((m) => { const mp = byId(m[4]); return { name: m[0], id: m[1], state: m[2], color: m[3], href: m[5], icon: mp.icon, thumb: { width: "38px", height: "38px", borderRadius: "10px", background: bg(mp.tone), color: "rgba(255,255,255,.85)", display: "flex", alignItems: "center", justifyContent: "center" } }; }) }, heroCls: "sp-" + layout,
      shop: { name: st.name, ini: st.ini, slug: st.slug, gov: st.gov, govUp: st.gov.toUpperCase(), since: st.since, pick: st.pick },
      isOwner: isOwner, notOwner: !isOwner, ownTools: ownTools, isPublic: !ownTools, editing: editing, notEditing: !editing, isPreview: isOwner && omode === "buyer", backToMine: () => this.setState({ omode: "mine" }),
      omodes: [["mine", "Ma vue", PX.store], ["edit", "Modifier", PX.pencil], ["buyer", "Vue acheteur", PX.eye]].map((m) => ({ label: m[1], icon: m[2], on: omode === m[0], pick: () => this.setState({ omode: m[0], panel: m[0] === "buyer" ? false : s.panel }) })),
      panelOpen: isOwner && s.panel, togglePanel: () => this.setState({ panel: !s.panel, omode: omode === "buyer" ? "mine" : omode }), previewFromPanel: () => this.setState({ panel: false, omode: "buyer" }),
      copyLink: () => { this.setState({ copied: true, menu: false }); setTimeout(() => this.setState({ copied: false }), 1800); }, copyLabel: s.copied ? "lien copié ✓" : "copier le lien",
      cover: { style: { background: "radial-gradient(60% 90% at " + [78, 30, 60][s.coverShot % 3] + "% 20%, rgba(255,255,255,.34), transparent 70%), linear-gradient(" + [120, 205, 45][s.coverShot % 3] + "deg, " + T[2] + ", " + T[3] + ")" },
        isPhoto: s.cover === "photo", isVideo: s.cover === "video", isSlide: s.cover === "slide", ticket: "répond en ~" + st.reply,
        art: feat.slice(0, 3).map((p, i) => ({ icon: p.icon, style: { width: [150, 200, 130][i] + "px", height: [150, 200, 130][i] + "px", opacity: [0.55, 0.9, 0.5][i], transform: "rotate(" + [-8, 0, 7][i] + "deg)" } })),
        slides: feat.slice(0, 3).map((p) => ({ href: hrefOf(p.id), name: p.name, price: String(p.price), icon: p.icon, style: { background: bg(p.tone) } })),
        play: () => this.setState({ playing: !s.playing }), playIcon: s.playing ? PX.pause : PX.play, videoLabel: s.playing ? "lecture · sans le son" : "vidéo de présentation · 0:24" },
      coverKinds: [["photo", "Photo"], ["video", "Vidéo"], ["slide", "Diaporama"]].map((k) => ({ label: k[1], on: s.cover === k[0], pick: () => this.setState({ cover: k[0] }) })), nextCover: () => this.setState({ coverShot: s.coverShot + 1 }), nextLogo: () => this.setState({ logoAlt: !s.logoAlt }),
      logoStyle: { background: logoBg }, logoSm: { width: "38px", height: "38px", borderRadius: "12px", flexShrink: 0, background: logoBg, color: "#FFFFFF", fontFamily: "'Space Grotesk', sans-serif", fontSize: "13px", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" },
      tag: { cls: st.kind === "social" ? "sp-tag-s" : "sp-tag-n", color: tagColor, icon: st.kind === "social" ? I.verify : PX.rings, label: st.kind === "social" ? "Vérifiée" : "Vérifiée sur TrustLinkTN", mini: st.kind === "social" ? "FB · IG · TikTok" : "", open: s.tagOpen, toggle: () => this.setState({ tagOpen: !s.tagOpen, menu: false }),
        title: st.kind === "social" ? "Vérifiée par ses comptes" : "Vérifiée sur TrustLinkTN seulement",
        checks: (st.kind === "social" ? st.accounts.concat([["Numéro professionnel", "confirmé par SMS"]]).map((x) => [x[0], x[1], I.check, "var(--green)"]) : [["Numéro professionnel", "confirmé par SMS", I.check, "var(--green)"], ["Adresse e-mail", "confirmée", I.check, "var(--green)"], ["Aucun autre compte vérifié", "elle n'a pas de page ailleurs : elle est née ici", PX.minus, "var(--faint)"]]).map((x) => ({ k: x[0], v: x[1], icon: x[2], color: x[3] })),
        note: st.kind === "social" ? "La boutique a prouvé qu'elle possède ces comptes. Un litige déposé contre l'un d'eux est donc rattaché à cette page." : "Ce badge vaut pour TrustLinkTN seulement : aucune page ailleurs n'a été vérifiée. Ses faits (commandes, avis, litiges) viennent uniquement d'ici." },
      bio: bio, onBio: (e) => this.setState({ bio: e.target.value }), bioCount: bio.length + " / 160", bioBad: editing && bad(bio), aboutBad: editing && bad(about), bioWarn: "Retirez le numéro ou le mot signalé : seul votre numéro professionnel confirmé s'affiche sur la page.",
      about: about, onAbout: (e) => this.setState({ about: e.target.value }), policy: policy, onPolicy: (e) => this.setState({ policy: e.target.value }), policyShort: policy.length > 118 ? policy.slice(0, 116).replace(/\s+\S*$/, "") + "…" : policy,
      shopTags: st.stags.map((t) => ({ t: t, href: "home-desktop-market.html" })),
      place: st.place ? { has: true, mine: isOwner, addr: st.place.addr, gov: st.place.gov, hours: st.place.hours, today: st.place.today, copy: () => { this.setState({ mapCopied: true }); setTimeout(() => this.setState({ mapCopied: false }), 1800); }, copyLabel: s.mapCopied ? "Lien copié ✓" : "Copier le lien Maps", go: () => { this.setState({ mapGo: true }); setTimeout(() => this.setState({ mapGo: false }), 1800); }, goLabel: s.mapGo ? "Ouverture…" : "Ouvrir dans Maps",
        days: ["L", "M", "M", "J", "V", "S", "D"].map((d, i) => ({ d: d, style: { display: "flex", alignItems: "center", justifyContent: "center", height: "26px", borderRadius: "8px", fontFamily: "'JetBrains Mono', monospace", fontSize: "11px", fontWeight: 700, background: i === 4 ? "var(--text)" : st.place.days[i] ? "var(--panel2)" : "transparent", color: i === 4 ? "var(--bg)" : st.place.days[i] ? "var(--text)" : "var(--faint)", border: st.place.days[i] ? "1px solid transparent" : "1px dashed var(--line-hi)", textDecoration: st.place.days[i] ? "none" : "line-through" } })) } : { has: false, none: true },
      chips: [{ label: st.type, icon: "M4 10V20h16V10M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z", color: "var(--text)", border: "solid" }].concat(cats.map((c) => ({ label: c, icon: I.tag, color: "var(--muted)", border: "solid" })).concat(st.socials.map((x) => ({ label: x + " ✓", icon: PX.link, color: "var(--text)", border: "solid" }))).concat(st.kind === "native" ? [{ label: "Née sur TrustLinkTN", icon: PX.rings, color: "var(--text)", border: "dashed" }] : [])),
      flipNum: () => this.setState({ num: !s.num }), numLabel: s.num ? st.num : "Afficher le numéro", numFull: st.num,
      counts: [[(st.followers + (s.follow ? 1 : 0)).toLocaleString("fr-FR"), "abonnés"], [String(PR.length), "produits"], [String(allPosts.length), "publications"]].map((x) => ({ v: x[0], k: x[1] })),
      follow: { on: s.follow, flip: () => this.setState({ follow: !s.follow, notify: false }), label: s.follow ? "Suivie ✓" : "Suivre", cls: s.follow ? "hm-ghost" : "hm-go",
        mini: Object.assign({ height: "34px", margin: "0 0 7px 8px", padding: "0 14px", borderRadius: "10px", fontFamily: "'Space Grotesk', sans-serif", fontSize: "13px", fontWeight: 700, cursor: "pointer", flexShrink: 0 }, s.follow ? { border: "1px solid var(--line-hi)", background: "transparent", color: "var(--text)" } : {}), bell: s.notify, flipBell: () => this.setState({ notify: !s.notify }), bellTitle: s.notify ? "Vous serez prévenu de ses nouveautés" : "Me prévenir de ses nouveautés",
        style: Object.assign({ height: "42px", padding: "0 22px", borderRadius: "12px", fontFamily: "'Space Grotesk', sans-serif", fontSize: "15px", fontWeight: 700, cursor: "pointer" }, s.follow ? { border: "1px solid var(--line-hi)", background: "transparent", color: "var(--text)" } : {}),
        bellStyle: { width: "42px", height: "42px", borderRadius: "12px", display: "flex", alignItems: "center", justifyContent: "center", border: s.notify ? "1px solid var(--text)" : "1px solid var(--line-hi)", background: s.notify ? "var(--panel2)" : "transparent", color: "var(--text)", boxShadow: s.notify ? "inset 0 -2px 0 var(--st)" : "none" } },
      goCompose: () => { toTab("posts")(); setTimeout(() => { const el = document.getElementById("sp-draft"); if (el) { el.scrollIntoView({ block: "center" }); el.focus(); } }, 90); },
      toggleMenu: () => this.setState({ menu: !s.menu, tagOpen: false }), menuOpen: s.menu,
      facts: [["ÉTAT DES PREUVES", st.lv[0], st.lvSub, st.lv[1], null, "18px"], ["COMMANDES TERMINÉES", String(st.orders), "sur TrustLinkTN, " + st.since, null, null, "21px"], ["REÇU COMME SUR LA PHOTO", st.ok[0] + " sur " + st.ok[1], st.nok + " réponses d'acheteurs", null, segs(st.ok[0], st.ok[1], 0, 6), "21px"],
        ["RÉPOND EN", "~" + st.reply, "livre en " + st.days, null, null, "21px"], ["NOTE DES ACHETEURS", st.stars + " sur 5", st.nrev + " avis d'achats vérifiés", null, null, "21px"]].map((x) => ({ k: x[0], v: x[1], sub: x[2], hasDot: !!x[3], dot: { width: "9px", height: "9px", borderRadius: "50%", flexShrink: 0, background: x[3] || "transparent" }, hasSegs: !!x[4], segs: x[4] || [], size: x[5] })),
      factsNote: ownTools ? "Vous ne pouvez ni modifier ni cacher cette fiche. Elle se met à jour seule." : "La boutique ne peut ni modifier ni cacher cette fiche.", toggleWhy: () => this.setState({ why: !s.why }), whyOpen: s.why,
      whys: [["Les commandes", "comptées quand l'acheteur a dit « reçu », ici, sur TrustLinkTN."], ["Comme sur la photo", "une seule question, posée à l'acheteur après la réception."], ["L'état des preuves", "vient des litiges revus par un modérateur. Jamais des notes, ni des réactions."]].map((x) => ({ k: x[0], v: x[1] })),
      tabs: LAY[layout].map((t) => { const n = t[0] === "products" ? PR.length : t[0] === "posts" ? allPosts.length : t[0] === "buyers" ? st.nrev : t[0] === "disputes" ? st.disputes.length : 0; return { label: t[1], on: tab === t[0], pick: toTab(t[0]), hasN: n > 0, n: String(n), locked: ownTools && (t[0] === "buyers" || t[0] === "disputes") }; }),
      showVitrine: tab === "vitrine", showProducts: tab === "products", showPosts: tab === "posts", showBuyers: tab === "buyers", showDisputes: tab === "disputes", showInfos: tab === "infos",
      goProducts: toTab("products"), goPosts: toTab("posts"), goInfos: toTab("infos"),
      vblocks: s.blocks.filter((b) => !s.hidden[b]).map((b) => ({ isFeat: b === "feat", isNew: b === "new", isTop: b === "top", isPosts: b === "posts" })), pinNote: pins.length + " sur 3 produits épinglés",
      featBig: feat.slice(0, 1).map(pv), featSmall: feat.slice(1, 3).map(pv), newest: PR.filter((p) => p.isNew).slice(0, 3).map(pv),
      tops: PR.slice().sort((a, b) => b.orders - a.orders).slice(0, 3).map((p, i) => ({ rank: "0" + (i + 1), name: p.name, cat: p.cat, orders: p.orders + " commandés", price: String(p.price), href: hrefOf(p.id), icon: p.icon, border: i ? "1px solid var(--line2)" : "0", bar: { width: Math.round((p.orders / maxO) * 100) + "%" },
        thumb: { width: "52px", height: "52px", borderRadius: "13px", background: bg(p.tone), color: "rgba(255,255,255,.85)", display: "flex", alignItems: "center", justifyContent: "center" } })),
      lastPosts: allPosts.slice(0, 1).map(postV),
      sideProds: tab === "posts", featured: feat.map((p) => ({ href: hrefOf(p.id), name: p.name, icon: p.icon, orders: p.orders + " commandés", price: String(p.price), thumb: { width: "46px", height: "46px", borderRadius: "12px", background: bg(p.tone), color: "rgba(255,255,255,.85)", display: "flex", alignItems: "center", justifyContent: "center" } })),
      q: s.q, onQ: (e) => this.setState({ q: e.target.value, tab: e.target.value.trim() ? "products" : s.tab }), qPh: "Chercher chez " + st.name, hasRail: layout === "catalogue", noRail: layout !== "catalogue",
      pcats: [["", "Tous", PR.length]].concat(cats.map((c) => [c, c, PR.filter((p) => p.cat === c).length])).map((c) => ({ label: c[1], n: String(c[2]), on: s.pcat === c[0], pick: () => this.setState({ pcat: c[0] }), rail: railBtn(s.pcat === c[0]) })),
      prices: BANDS.map((b) => ({ label: b[1], n: String(PR.filter(b[2]).length), on: s.pband === b[0], pick: () => this.setState({ pband: s.pband === b[0] ? "" : b[0] }), rail: railBtn(s.pband === b[0]) })),
      stockOnly: s.stockOnly, flipStock: () => this.setState({ stockOnly: !s.stockOnly }), psorts: [["new", "Nouveautés"], ["top", "Les plus commandés"], ["price", "Prix"]].map((x) => ({ label: x[1], on: s.psort === x[0], pick: () => this.setState({ psort: x[0] }) })),
      pdisps: [["grid", "Grille", PX.grid], ["time", "Fil", PX.time], ["list", "Liste", PX.list], ["look", "Lookbook", PX.look]].map((x) => ({ label: x[1], icon: x[2], on: s.pdisp === x[0], pick: () => this.setState({ pdisp: x[0] }) })),
      prodWrap: layout === "catalogue" ? { display: "grid", gridTemplateColumns: "214px minmax(0, 1fr)", gap: "22px", marginTop: "16px", alignItems: "start" } : { marginTop: "16px" },
      prodCount: plist.length + (plist.length > 1 ? " produits" : " produit") + (plist.length < PR.length ? " sur " + PR.length : ""), pGrid: s.pdisp === "grid", pLook: s.pdisp === "look", pList: s.pdisp === "list", gridCls: layout === "catalogue" ? "sp-grid sp-g3" : "sp-grid",
      prods: plist.map(pv), prodsEmpty: plist.length === 0, resetProds: () => this.setState({ q: "", pcat: "", pband: "", stockOnly: false }),
      newProduct: () => this.openProductWindow(false, dark), newProductPost: () => this.openProductWindow(true, dark), newLabel: s.pwBusy ? "Ouverture…" : "Produit", pwNote: s.pwNote, hasPwNote: !!s.pwNote,
      draft: s.draft, onDraft: (e) => this.setState({ draft: e.target.value }), draftBad: draftBad, draftWarn: "Retirez le numéro ou le mot signalé. Les acheteurs vous écrivent depuis un produit ou une commande.",
      dp: dprod ? { has: true, name: dprod.name, icon: dprod.icon, kindText: s.dkind === "big" ? "grande carte : photo, prix, bouton" : "mini carte : une ligne sous votre texte", clear: () => this.setState({ dprod: "" }), shot: { width: "64px", height: "64px", borderRadius: "10px", display: "flex", alignItems: "center", justifyContent: "center", color: "rgba(255,255,255,.85)", background: bg(dprod.tone) } } : { has: false },
      dkinds: [["big", "Grande carte"], ["mini", "Mini carte"]].map((x) => ({ label: x[1], on: s.dkind === x[0], pick: () => this.setState({ dkind: x[0] }) })),
      pickOpen: s.pickOpen, togglePick: () => this.setState({ pickOpen: !s.pickOpen }), pickList: PR.filter((p) => p.stock > 0).map((p) => ({ name: p.name, dot: { width: "14px", height: "14px", borderRadius: "5px", background: bg(p.tone) }, pick: () => this.setState({ dprod: p.id, pickOpen: false, dcomm: COMM[p.cat] || s.dcomm }) })),
      dPhoto: s.dmedia === "photo", dVideo: s.dmedia === "video", flipPhoto: () => this.setState({ dmedia: s.dmedia === "photo" ? "" : "photo" }), flipVideo: () => this.setState({ dmedia: s.dmedia === "video" ? "" : "video" }),
      dcomms: comms.map((c) => ({ label: c, on: dcomm === c, pick: () => this.setState({ dcomm: c }) })), pubOff: !canPub, pubCursor: canPub ? "pointer" : "not-allowed",
      publish: () => { if (!canPub) return; this.setState({ posted: [{ id: "n" + (s.posted.length + 1), comm: dcomm, when: "à l'instant", text: s.draft.trim(), prod: s.dprod, kind: s.dkind, media: s.dmedia, useful: 0, com: 0, reach: [0, 0, 0], tags: [], fresh: true }].concat(s.posted), draft: "", dprod: "", dmedia: "", pickOpen: false, pf: "all" }); },
      pfilters: PF.map((f) => ({ label: f[1], n: String(allPosts.filter(f[2]).length), on: s.pf === f[0], pick: () => this.setState({ pf: f[0] }) })), posts: allPosts.filter(PF.filter((f) => f[0] === s.pf)[0][2]).map(postV),
      bs: { ok: st.ok[0] + " sur " + st.ok[1], okSub: st.nok + " acheteurs ont répondu", segs: segs(st.ok[0], st.ok[1], 0, 9), parts: st.parts.map((x) => ({ k: x[0], v: x[1] + " %", bar: { width: x[1] + "%", background: "var(--green)" } })),
        stars: st.stars, starIcons: stars(Math.round(parseFloat(st.stars.replace(",", ".")))), starSub: st.nrev + " avis, tous d'achats vérifiés", dist: st.dist.map((n, i) => ({ k: String(5 - i), n: String(n), bar: { width: Math.round((n / maxD) * 100) + "%" } })), went: st.went.map((x) => ({ k: x[0], v: x[1] })) },
      rfilters: RF.map((f) => ({ label: f[1], n: String(RV.filter(f[2]).length), on: s.rf === f[0], pick: () => this.setState({ rf: f[0] }) })), rsorts: [["useful", "Les plus utiles"], ["recent", "Les plus récents"]].map((x) => ({ label: x[1], on: s.rsort === x[0], pick: () => this.setState({ rsort: x[0] }) })),
      reviews: rsel.map((r) => { const p = byId(r.prod) || PR[0]; const liked = !!s.ruse[r.id]; const reply = s.replies[r.id] || r.reply; return { who: r.who, ini: r.ini, fact: r.fact, text: r.text, prod: p.name, href: hrefOf(p.id), stars: stars(r.stars), okLabel: r.ok ? "comme annoncé" : "pas tout à fait comme annoncé", okColor: r.ok ? "var(--green)" : "var(--warn-text)",
        av: { width: "38px", height: "38px", borderRadius: "50%", flexShrink: 0, background: "var(--avatar-bg)", color: "var(--avatar-text)", fontFamily: "'Space Grotesk', sans-serif", fontSize: "14px", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" },
        hasPhotos: r.photos > 0, photos: [0, 1].slice(0, r.photos).map((k) => ({ icon: p.icon, style: { width: "74px", height: "74px", borderRadius: "12px", display: "flex", alignItems: "center", justifyContent: "center", color: "rgba(255,255,255,.85)", background: "linear-gradient(" + (k ? 200 : 140) + "deg, " + p.tone[0] + ", " + p.tone[1] + ")" } })),
        hasReply: !!reply, reply: reply, canReply: ownTools && !reply && s.replyTo !== r.id, replying: ownTools && !reply && s.replyTo === r.id, openReply: () => this.setState({ replyTo: r.id, rdraft: "" }), send: () => { const t = s.rdraft.trim(); if (!t || rbad) return; this.setState({ replies: Object.assign({}, s.replies, { [r.id]: t }), replyTo: "", rdraft: "" }); },
        liked: liked, like: () => this.setState({ ruse: Object.assign({}, s.ruse, { [r.id]: !liked }) }), useful: String(r.useful + (liked ? 1 : 0)) }; }),
      reviewsEmpty: rsel.length === 0, rdraft: s.rdraft, onRdraft: (e) => this.setState({ rdraft: e.target.value }), rsendOff: !s.rdraft.trim() || rbad,
      dstats: [["RÉSOLUS AVEC L'ACHETEUR", String(st.disputes.length), st.disputes.length ? "les deux ont accepté l'issue" : "aucun litige déposé", TIER.mint], ["EN COURS", "0", "aucun litige ouvert", TIER.amber], ["SANS RÉPONSE DE LA BOUTIQUE", "0", st.disputes.length ? "elle a répondu à tous, avec preuve" : "rien à quoi répondre", TIER.review]].map((x) => ({ k: x[0], v: x[1], sub: x[2], dot: { width: "8px", height: "8px", borderRadius: "50%", background: x[3] } })),
      dispNote: ownTools ? "Vous ne pouvez pas retirer un litige de votre page. Vous pouvez y répondre avec vos preuves, dans le fil." : "Chaque litige est un fil public : le récit, les captures masquées, la réponse de la boutique et l'issue. Les noms, numéros et visages sont masqués.",
      disputes: st.disputes.map((d) => ({ title: d.title, type: d.type, when: d.when, state: "Vérifié par un modérateur", dot: { width: "7px", height: "7px", borderRadius: "50%", background: TIER.mint }, rows: [["CE QUE DIT L'ACHETEUR", d.said], ["LA BOUTIQUE A RÉPONDU", d.answer], ["ISSUE", d.outcome]].map((x) => ({ k: x[0], v: x[1] })),
        foot: "L'acheteur apparaît comme « Acheteur ». Les originaux des preuves restent privés.", box: { display: "block", color: "var(--text)", textDecoration: "none", "--st": TIER.mint } })),
      disputesEmpty: st.disputes.length === 0, dispEmptyText: st.kind === "native" ? "Cette boutique ne vend que sur TrustLinkTN : s'il y avait un litige, il serait ici." : "S'il y en avait un, il serait ici, avec la réponse de la boutique.",
      zones: REGS.map((r) => ({ name: r[0], fee: st.fees[r[0]][0], days: st.fees[r[0]][1], govs: r[1].map((g) => ({ label: g, cls: st.no.indexOf(g) >= 0 ? "sp-off" : g === gov && !ownTools ? "sp-me" : "" })) })),
      shipHow: "ColisExpress · retrait possible à " + st.pick.split(",")[0], shipNote: "Non livré : " + st.no.join(", ") + ". Ces frais sont ceux de la boutique ; vous payez au livreur, jamais avant.",
      faqs: st.faq.map((f, i) => ({ q: f[0], a: f[1], open: s.faq === i, mark: s.faq === i ? "−" : "+", flip: () => this.setState({ faq: s.faq === i ? -1 : i }), border: i ? "1px solid var(--line2)" : "0" })),
      hours: ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"].map((d, i) => ({ d: d, bar: { width: "100%", height: Math.max(8, st.hours[i]) + "%", borderRadius: "6px", background: st.hours[i] >= 50 ? "var(--text)" : "var(--line-hi)" } })), hoursNote: "en moyenne ~" + st.reply,
      layouts: [["vitrine", "Vitrine", "grande couverture, vos produits d'abord"], ["journal", "Journal", "comme un profil : vos publications d'abord"], ["catalogue", "Catalogue", "dense, avec filtres : pour un grand choix"]].map((l) => ({ label: l[1], sub: l[2], on: layout === l[0], pick: () => { this.setState({ layout: l[0], tab: "" }); window.scrollTo(0, 0); },
        bars: WIRE[l[0]].map((b) => ({ style: { left: b[0] + "%", top: b[1] + "%", width: b[2] + "%", height: b[3] + "%", borderRadius: b[4] === 2 ? "50%" : "3px", background: b[4] ? "var(--st)" : "var(--line-hi)", opacity: b[4] === 1 ? 0.75 : 1 } })) })),
      tints: TINTS.map((t) => ({ label: t[1], on: T[0] === t[0], pick: () => this.setState({ tint: t[0] }), style: { background: "linear-gradient(135deg, " + t[2] + ", " + t[3] + ")" } })), tintName: T[1].toUpperCase(),
      blockRows: s.blocks.map((b, i) => ({ i: String(i + 1), label: BL[b], on: !s.hidden[b], color: s.hidden[b] ? "var(--faint)" : "var(--text)", upOff: i === 0, downOff: i === s.blocks.length - 1, up: moveBlock(i, -1), down: moveBlock(i, 1), flip: () => this.setState({ hidden: Object.assign({}, s.hidden, { [b]: !s.hidden[b] }) }), border: i ? "1px solid var(--line2)" : "0" })),
    };
'''
