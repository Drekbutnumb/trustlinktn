"""Buyer profile: the logic that follows the shared shell inside renderVals."""

CONSTRUCTOR = r"""  constructor(props) {
    super(props);
    this.state = { theme: null, bell: false, readAll: false, eye: props.eye === "public" || props.eye === "store" ? props.eye : "me", edit: props.edit === "on", tab: props.tab || "posts", copied: false, menu: false, why: false, liked: {},
      bio: null, nick: null, tint: "", showDone: props.share === "on", showGov: false };
  }
  componentDidMount() {
    this.onDocDown = (e) => {
      const st = this.state;
      if (st.bell && !(e.target.closest && e.target.closest("[data-pop]"))) this.setState({ bell: false });
      if (st.menu && !(e.target.closest && e.target.closest("[data-sp-pop]"))) this.setState({ menu: false });
    };
    this.onDocKey = (e) => { const st = this.state; if (e.key === "Escape") { if (st.bell) this.setState({ bell: false }); else if (st.menu) this.setState({ menu: false }); else if (st.edit) this.setState({ edit: false }); } };
    document.addEventListener("mousedown", this.onDocDown);
    document.addEventListener("keydown", this.onDocKey);
  }
  componentWillUnmount() {
    document.removeEventListener("mousedown", this.onDocDown);
    document.removeEventListener("keydown", this.onDocKey);
  }
"""

LOGIC = r"""
    // ---------- the buyer's profile ----------
    const PX = { eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", store: "M4 10V20h16V10M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z", thumb: "M7 11v9H4v-9zM7 11l4-8a2 2 0 0 1 2 2v4h5a2 2 0 0 1 2 2.3l-1 6A2 2 0 0 1 17 19H7",
      shirt: "M8 4l4 2 4-2 4 3-2 4-2-1v10H8V10l-2 1-2-4 4-3z", phones: "M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H5a1 1 0 0 1-1-1v-5zM20 14h-3v6h2a1 1 0 0 0 1-1v-5z", shoe: "M3 16l1-5 4 1 3 3 6 1a3 3 0 0 1 3 3H3v-3z", bag: "M6 8h12l1 12H5L6 8zM9 8V6a3 3 0 0 1 6 0v2", drop: "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z", chip: "M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4" };
    const TINTS = [["sable", "Sable", "#DCC6A6", "#9C7B55"], ["terracotta", "Terracotta", "#E9A58C", "#B0553B"], ["olive", "Olive", "#BFC98F", "#6B7A3C"], ["ocean", "Océan", "#8DB4E3", "#3B5D97"], ["prune", "Prune", "#CDA6D6", "#74487F"], ["ardoise", "Ardoise", "#B4BDC9", "#5A6370"]];
    const T = TINTS.filter((t) => t[0] === (s.tint || "terracotta"))[0];
    const bg = (t) => "radial-gradient(70% 55% at 50% 36%, rgba(255,255,255,.3), transparent 70%), linear-gradient(135deg, " + t[0] + ", " + t[1] + ")";
    // who looks: the buyer herself (and she can borrow the public's eyes or a store's), another buyer, or a store
    const isMe = !isStore && this.props.as !== "visitor"; const eye = isMe ? s.eye : isStore ? "store" : "public"; const orderOk = this.props.order !== "no"; const editing = isMe && eye === "me" && s.edit;
    const nick = s.nick == null ? "amira" : s.nick; const bio = s.bio == null ? "J'achète surtout du lin et des soins. Je dis toujours si c'est comme sur la photo." : s.bio;
    const bad = (t) => this.guard(t).length > 0 || /\d{6,}/.test(String(t).replace(/[\s.+-]/g, "")); const nickClean = nick.trim().toLowerCase(); const nickTaken = ["nadia", "hedi", "karim", "salma"].indexOf(nickClean) >= 0; const nickBad = nickClean.length < 3 || nickTaken || bad(nick);
    const avBg = "linear-gradient(150deg, " + T[3] + ", color-mix(in srgb, " + T[3] + " 55%, #000))";
    const months = [1, 0, 1, 2, 1, 1, 2]; const mMax = 2;
    const dotOn = { background: "var(--green)" }, dotOff = { border: "1.5px solid var(--line-hi)" };
    const logo = (px) => ({ width: px + "px", height: px + "px", borderRadius: Math.round(px / 3.2) + "px", flexShrink: 0, background: "var(--avatar-bg)", color: "var(--avatar-text)", fontFamily: "'Space Grotesk', sans-serif", fontSize: Math.round(px / 3) + "px", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" });
    const stars = (n) => [1, 2, 3, 4, 5].map((i) => ({ o: i <= n ? 1 : 0.22 }));
    const POSTS = [{ id: "a1", comm: "Fashion", when: "il y a 2 j", text: "Reçue hier : la chemise en lin blanc de Chic Store. Le tissu est épais, la coupe est droite. Je mets la photo du colis.", photo: true, prod: ["Chemise en lin blanc", "Chic Store · 65 DT", PX.shirt, ["#ECE9E1", "#ACA79A"], "home-desktop-market.html#p=p6"], useful: 12, com: 3 },
      { id: "a2", comm: "Beauté et soins", when: "il y a 1 sem.", text: "Quelqu'un a essayé les savons à l'huile d'olive ? Je cherche un savon sans parfum, pour une peau sensible.", q: true, useful: 4, com: 7 },
      { id: "a3", comm: "Électronique", when: "il y a 3 sem.", text: "Écouteurs reçus en deux jours. Le son est bon pour le prix ; la boîte de charge se raye vite.", prod: ["Écouteurs sans fil", "Tech Monastir · 59 DT", PX.phones, ["#8FCBAA", "#3A8763"], "home-desktop-market.html#p=p4"], useful: 9, com: 2 }];
    const REVIEWS = [["Chic Store", "CS", "store-desktop.html", "Chemise en lin blanc", "commande terminée le 28/08", 5, true, "Reçue en deux jours à Sfax. Le lin est épais, la taille L va bien.", "", "7 personnes ont trouvé cet avis utile"],
      ["Tech Monastir", "TM", "#", "Écouteurs sans fil", "commande terminée le 12/09", 4, true, "Bon son pour le prix. La boîte de charge se raye vite.", "Merci. Une housse est maintenant proposée avec la boîte.", "9 personnes ont trouvé cet avis utile"],
      ["Sport Ariana", "SA", "#", "Baskets running", "commande terminée le 03/07", 5, false, "Légères et solides. Elles taillent petit : prenez une pointure au-dessus.", "", "7 personnes ont trouvé cet avis utile"]];
    const COMMS = [["Fashion", "depuis mars 2025 · 4 publications", "12 480", I.dress, ["#DCC6A6", "#9C7B55"]], ["Beauté et soins", "depuis mai 2025 · 2 publications", "6 210", PX.drop, ["#E7B5C0", "#A8566B"]], ["Électronique", "depuis juillet 2026 · 1 publication", "9 034", PX.chip, ["#8FCBAA", "#3A8763"]]];
    const profile = {
      mainStyle: { gridColumn: "2 / -1", gridRow: "1", "--st": T[3], "--stx": dark ? T[2] : T[3] },
      u: { nick: "@" + (nick.trim() || "amira"), ini: (nick.trim()[0] || "a").toUpperCase(), kind: "Compte acheteur", since: "membre depuis mars 2025", gov: "Sfax" },
      isMe: isMe, notMe: !isMe, editing: editing, notEditing: !editing, toggleEdit: () => this.setState({ edit: !s.edit, eye: "me" }), editLabel: editing ? "Terminer" : "Modifier le profil", backHref: isStore ? "orders-desktop-store-confirmed.html" : "home-desktop.html",
      eyes: [["me", "Mon profil", I.user], ["public", "Le public", PX.eye], ["store", "Une boutique", PX.store]].map((x) => ({ label: x[1], icon: x[2], on: eye === x[0], pick: () => this.setState({ eye: x[0], edit: false }) })),
      eyeIcon: eye === "store" ? PX.store : eye === "public" ? PX.eye : I.user, eyeLabel: eye === "me" ? "votre vue" : eye === "public" ? (isMe ? "vu par tout le monde" : "profil public") : isMe ? "vu par une boutique" : orderOk ? "vu pour la commande #CS-1048" : "vu par une boutique",
      eyeNote: isMe && eye !== "me", backToMe: () => this.setState({ eye: "me" }), eyeNoteText: eye === "public" ? "Voici votre profil comme tout le monde le voit : pas de commandes, pas de colis, pas de litiges." : "Voici ce qu'une boutique voit pendant une commande confirmée des deux côtés, et seulement pendant ce temps.",
      bandStyle: { background: "radial-gradient(60% 120% at 22% 0, rgba(255,255,255,.34), transparent 70%), linear-gradient(110deg, " + T[2] + ", " + T[3] + ")" }, avStyle: { background: avBg },
      avSm: { width: "38px", height: "38px", borderRadius: "50%", flexShrink: 0, background: avBg, color: "#FFFFFF", fontFamily: "'Space Grotesk', sans-serif", fontSize: "14px", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" },
      showGov: s.showGov, bio: bio, onBio: (e) => this.setState({ bio: e.target.value }), bioCount: bio.length + " / 120", bioBad: editing && bad(bio),
      nickDraft: nick, onNick: (e) => this.setState({ nick: e.target.value.replace(/[^a-zA-Z0-9_.]/g, "") }), nickColor: nickBad ? "var(--warn-text)" : "var(--faint)", nickNote: nickTaken ? "Ce pseudo est déjà pris." : nickClean.length < 3 ? "Trois lettres au moins." : "Public et unique. Vous pouvez le changer une fois tous les 30 jours.",
      tints: TINTS.map((t) => ({ label: t[1], on: T[0] === t[0], pick: () => this.setState({ tint: t[0] }), style: { width: "26px", height: "26px", padding: 0, borderRadius: "50%", cursor: "pointer", background: "linear-gradient(135deg, " + t[2] + ", " + t[3] + ")", border: T[0] === t[0] ? "2px solid var(--text)" : "2px solid transparent", boxShadow: T[0] === t[0] ? "inset 0 0 0 2px var(--bg)" : "none" } })),
      chips: [["E-mail confirmé", I.check, "var(--muted)"]].map((x) => ({ label: x[0], icon: x[1], color: x[2] })),
      counts: [["7", "publications"], ["5", "avis"], ["3", "communautés"]].map((x) => ({ v: x[0], k: x[1] })),
      copyLink: () => { this.setState({ copied: true }); setTimeout(() => this.setState({ copied: false }), 1800); }, copyLabel: s.copied ? "Lien copié ✓" : "Partager",
      toggleMenu: () => this.setState({ menu: !s.menu }), menuOpen: s.menu, claimHref2: isStore ? "claim-desktop-store.html" : "#", menuReport: isStore ? "Signaler avec preuve" : "Signaler ce profil",
      // the record: what she sees, and what a store sees inside a confirmed order
      showRecord: eye === "me" || (eye === "store" && (isMe || orderOk)), showStrip: eye === "public", storeLocked: eye === "store" && !isMe && !orderOk,
      rec: { style: { "--stc": TIER.mint }, serial: "N° A-0008 · à jour aujourd'hui", state: "Numéro confirmé", stateSub: "e-mail confirmé · aucun signalement revu contre ce compte",
        conf: "8", confSub: "9 passées, 1 annulée avant la confirmation", months: months.map((m, i) => ({ style: { flex: 1, maxWidth: "16px", height: Math.max(12, Math.round((m / mMax) * 100)) + "%", borderRadius: "3px 3px 1px 1px", background: i === months.length - 1 ? "var(--st)" : "var(--line-hi)" } })),
        done: "6", doneOf: "bien passées", doneSub: "2 en cours · aucun colis retourné", parcels: [1, 1, 1, 1, 1, 1, 0, 0].map((on) => ({ style: { width: "14px", height: "14px", borderRadius: "4px", boxSizing: "border-box", border: on ? "1.5px solid var(--green)" : "1.5px dashed var(--line-hi)", background: on ? "color-mix(in srgb, var(--green) 30%, transparent)" : "transparent" } })),
        ack: "~1 jour", dial: (0.86 * 106.8).toFixed(1) + " 107", ackSub: "après « livré », en moyenne",
        rep: "Aucun", repRows: [["contre ce compte : 0", true], ["ouvert par ce compte : 1, en cours", false]].map((x) => ({ t: x[0], dot: Object.assign({ width: "8px", height: "8px", borderRadius: "50%", boxSizing: "border-box", flexShrink: 0 }, x[1] ? { background: "var(--green)" } : { border: "1.5px solid var(--line-hi)" }) })), repSub: "seuls ceux qu'un modérateur a revus comptent",
        note: eye === "me" ? "Vous seule, et une boutique pendant une commande confirmée des deux côtés, voyez cette fiche. Jamais le public." : isMe ? "Une boutique voit exactement ceci, et rien de plus. Chaque consultation est enregistrée." : "Vue pour la commande #CS-1048 seulement. Cette consultation est enregistrée, et l'acheteur la voit." },
      wmOn: eye === "store", wm: [8, 34, 60, 86].map((y) => ({ t: "CHIC STORE · COMMANDE #CS-1048 · 02/10/2026 14:02 · CONSULTATION ENREGISTRÉE · CHIC STORE · COMMANDE #CS-1048 · 02/10/2026 14:02 · CONSULTATION ENREGISTRÉE", style: { top: y + "%" } })),
      toggleWhy: () => this.setState({ why: !s.why }), whyOpen: s.why,
      whys: [["Les commandes", "comptées ici, sur TrustLinkTN : passées, confirmées par la boutique, puis terminées."], ["« Bien passée »", "après chaque commande terminée, la boutique répond à une seule question. Sans réponse après 7 jours : « bien passée »."], ["Les signalements", "seuls ceux qu'un modérateur a revus comptent. L'acheteur peut toujours répondre avec ses preuves."]].map((x) => ({ k: x[0], v: x[1] })),
      strip: [["Numéro confirmé", I.check, "var(--green)"], ["Membre depuis mars 2025", I.clock, "var(--muted)"], ["5 avis d'achats vérifiés", I.star, "var(--muted)"], ["23 « utile » reçus", PX.thumb, "var(--muted)"]].concat(s.showDone ? [["6 commandes terminées", I.orders, "var(--muted)"]] : []).map((x) => ({ label: x[0], icon: x[1], color: x[2] })),
      tabs: [["posts", "Publications", "7"], ["reviews", "Avis", "5"], ["comms", "Communautés", "3"]].map((x) => ({ label: x[1], n: x[2], on: s.tab === x[0], pick: () => this.setState({ tab: x[0] }) })),
      showPosts: s.tab === "posts", showReviews: s.tab === "reviews", showComms: s.tab === "comms",
      posts: POSTS.map((po) => { const liked = !!s.liked[po.id]; const p = po.prod; return { when: po.when, comm: po.comm, text: po.text, isQ: !!po.q, hasPhoto: !!po.photo, hasProd: !!p, media: { background: bg(p ? p[3] : [T[2], T[3]]), height: "200px" }, picon: p ? p[2] : I.image, pname: p ? p[0] : "", pshop: p ? p[1] : "", href: p ? p[4] : "#",
        shot: { width: "64px", height: "64px", borderRadius: "10px", display: "flex", alignItems: "center", justifyContent: "center", color: "rgba(255,255,255,.85)", background: bg(p ? p[3] : [T[2], T[3]]) }, liked: liked, like: () => this.setState({ liked: Object.assign({}, s.liked, { [po.id]: !liked }) }), useful: String(po.useful + (liked ? 1 : 0)), com: String(po.com) }; }),
      reviews: REVIEWS.map((r) => ({ shop: r[0], ini: r[1], shopHref: r[2], prod: r[3], fact: r[4], stars: stars(r[5]), okLabel: r[6] ? "comme annoncé" : "taille différente de l'annonce", okColor: r[6] ? "var(--green)" : "var(--warn-text)", text: r[7], hasReply: !!r[8], reply: r[8], useful: r[9], logo: logo(38) })),
      comms: COMMS.map((c) => ({ name: c[0], sub: c[1], n: c[2], nk: "membres", icon: c[3], logo: { width: "52px", height: "52px", borderRadius: "16px", display: "flex", alignItems: "center", justifyContent: "center", color: "rgba(255,255,255,.9)", background: bg(c[4]) } })),
      // the side
      sideMe: eye === "me", sideStore: eye === "store" && (isMe || orderOk), sidePublic: eye === "public" || (eye === "store" && !isMe && !orderOk),
      matrix: [["Pseudo, bio, publications, avis", 1, 1], ["Le fait « numéro confirmé »", 1, 1], ["Commandes terminées (le nombre)", s.showDone ? 1 : 0, 1], ["La fiche de fiabilité", 0, 1], ["Numéro et adresse, pour livrer", 0, 1], ["Vos litiges, en détail", 0, 0]].map((x) => ({ k: x[0], a: x[1] ? dotOn : dotOff, b: x[2] ? dotOn : dotOff, c: dotOn })),
      switches: [["Montrer « 6 commandes terminées » au public", "Ce nombre seulement. Éteint au départ.", s.showDone, () => this.setState({ showDone: !s.showDone })], ["Montrer mon gouvernorat", "« Sfax », à côté de votre pseudo.", s.showGov, () => this.setState({ showGov: !s.showGov })]].map((x) => ({ k: x[0], sub: x[1], on: x[2], flip: x[3] })),
      looks: [["Chic Store", "CS", "a regardé votre fiche de fiabilité", "aujourd'hui 09:12 · commande #CS-1048"], ["Chic Store", "CS", "a regardé votre adresse", "hier 18:40 · commande #CS-1048"], ["Tech Monastir", "TM", "a regardé votre numéro", "28/09 · commande #TM-0412"]].map((x) => ({ shop: x[0], ini: x[1], what: x[2], when: x[3], logo: logo(30) })),
      shorts: [["Mes commandes", I.orders, "2 en cours", "orders-desktop-list.html", "var(--warn-text)"], ["Mes litiges", I.claims, "1 réponse attendue", "disputes-desktop.html", "var(--warn-text)"], ["Enregistrés", I.bookmark, "12", "#", "var(--muted)"], ["Mon panier", PX.bag, "2 produits", "home-desktop-market.html", "var(--muted)"]].map((x) => ({ k: x[0], icon: x[1], v: x[2], href: x[3], color: x[4] })),
      ord: { name: "Chemise en lin blanc", id: "#CS-1048", state: "en route", icon: PX.shirt, thumb: { width: "44px", height: "44px", borderRadius: "12px", display: "flex", alignItems: "center", justifyContent: "center", color: "rgba(255,255,255,.85)", background: bg(["#ECE9E1", "#ACA79A"]) } },
    };
"""
