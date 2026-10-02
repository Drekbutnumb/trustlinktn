"""Saved page: the logic that follows the shared shell inside renderVals."""

CONSTRUCTOR = r'''  constructor(props) {
    super(props);
    this.state = { theme: null, bell: false, readAll: false, acct: false, tab: props.tab || "all", view: props.view === "time" ? "time" : "grid", q: "", list: "", chg: "", removed: {}, last: null, alerts: {}, notes: { s1: "taille M · attendre la paie", s11: "pour l'anniversaire de Salma" }, noteOpen: "", noteDraft: "", listOpen: "", names: ["Cadeaux", "Pour la maison", "Été"], inList: {}, newOpen: false, newDraft: "" };
  }
  componentDidMount() {
    this.onDocDown = (e) => { if (this.state.bell && !(e.target.closest && e.target.closest("[data-pop]"))) this.setState({ bell: false }); };
    this.onDocKey = (e) => { const st = this.state; if (e.key === "Escape") { if (st.acct) this.setState({ acct: false }); else if (st.bell) this.setState({ bell: false }); else if (st.noteOpen || st.listOpen || st.newOpen) this.setState({ noteOpen: "", listOpen: "", newOpen: false }); else if (st.q) this.setState({ q: "" }); }
      else if (e.key === "/" && !/input|textarea/i.test(e.target.tagName || "")) { e.preventDefault(); const q = document.getElementById("sv-q"); if (q) q.focus(); } };
    document.addEventListener("mousedown", this.onDocDown);
    document.addEventListener("keydown", this.onDocKey);
  }
  componentWillUnmount() {
    document.removeEventListener("mousedown", this.onDocDown);
    document.removeEventListener("keydown", this.onDocKey);
  }
'''

LOGIC = r'''
    // ---------- what the user saved ----------
    const PX = { grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z", time: "M6 3v18M6 7h.01M6 12h.01M6 17h.01M11 7h9M11 12h6M11 17h9", store: "M4 10V20h16V10M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z", chat: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z",
      shirt: "M8 4l4 2 4-2 4 3-2 4-2-1v10H8V10l-2 1-2-4 4-3z", phones: "M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H5a1 1 0 0 1-1-1v-5zM20 14h-3v6h2a1 1 0 0 0 1-1v-5z", bag: "M6 8h12l1 12H5L6 8zM9 8V6a3 3 0 0 1 6 0v2", bottle: "M9 3h6v4H9zM7 9h10l1 3v8a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-8l1-3z", table: "M3 8h18M5 8v11M19 8v11M3 8l2-3h14l2 3" };
    const bg = (t) => "radial-gradient(70% 55% at 50% 36%, rgba(255,255,255,.3), transparent 70%), linear-gradient(135deg, " + t[0] + ", " + t[1] + ")";
    const KIND = { prod: ["PRODUIT", TIER.amber, I.tag], post: ["PUBLICATION", TIER.blue, PX.chat], disp: ["LITIGE", TIER.mint, I.claims], search: ["RECHERCHE", TIER.review, I.search], shop: ["BOUTIQUE SUIVIE", "#E70013", PX.store] };
    // one saved thing: [id, kind, title, sub, href, when, group, lists, extra]
    const ITEMS = [
      ["s1", "prod", "Robe lin beige, coupe droite", "Chic Store · S, M, L", "home-desktop-market.html#p=p1", "il y a 6 j", 0, ["Été"], { tone: ["#DCC6A6", "#9C7B55"], icon: I.dress, price: 89, hist: [99, 99, 99, 89, 89], chg: "down" }],
      ["s3", "prod", "Table basse en hêtre", "Atelier Bois Sousse · plateau rond", "home-desktop-market.html#p=p13", "il y a 3 j", 0, ["Pour la maison"], { tone: ["#D9B98A", "#8A6234"], icon: PX.table, price: 240, hist: [240, 240, 240, 240, 240] }],
      ["s7", "post", "« La robe lin beige revient en S, M et L… »", "Chic Store · dans Fashion", "post-desktop.html", "il y a 3 h", 0, [], { news: ["4 nouveaux commentaires", "var(--blue)"], chg: "news" }],
      ["s10", "disp", "Colis jamais livré", "contre Mode Sfax · en revue finale", "dispute-desktop.html", "il y a 5 j", 0, [], { news: ["la boutique a répondu, avec preuve", "var(--green)"], chg: "news" }],
      ["s11", "search", "robe lin moins de 80", "compris : hashtag #lin · moins de 80 DT", "home-desktop-market.html", "il y a 4 j", 0, [], { news: ["2 nouveaux résultats", "var(--warn-text)"], chg: "news", alert: true }],
      ["s2", "prod", "Écouteurs sans fil", "Tech Monastir · boîtier de charge", "home-desktop-market.html#p=p4", "il y a 2 sem.", 1, ["Cadeaux"], { tone: ["#8FCBAA", "#3A8763"], icon: PX.phones, price: 59, hist: [59, 59, 59, 59, 59], stamp: "plus que 2" }],
      ["s5", "prod", "Eau de parfum Jasmin", "Dar Jasmin · 50 ml, 100 ml", "home-desktop-market.html#p=p11", "il y a 3 sem.", 1, ["Cadeaux"], { tone: ["#E7B5C0", "#A8566B"], icon: PX.bottle, price: 65, hist: [59, 59, 59, 65, 65] }],
      ["s9", "disp", "Robe reçue dans une autre couleur", "contre Chic Store · vérifié par un modérateur", "dispute-desktop.html", "il y a 2 sem.", 1, [], { news: ["résolu : échange accepté par les deux", "var(--muted)"] }],
      ["s8", "post", "« Annoncé / reçu : la chemise en lin blanc »", "@nour · dans Fashion", "post-desktop.html", "il y a 3 sem.", 1, ["Été"], {}],
      ["s12", "search", "kattan taille M", "compris : « kattan » = lin · taille M", "home-desktop-market.html", "il y a 3 sem.", 1, [], {}],
      ["s4", "prod", "Panier en osier, petit modèle", "Maison Lina · modèle unique", "home-desktop-market.html", "il y a 1 mois", 2, ["Pour la maison"], { tone: ["#D8BE94", "#8F744A"], icon: PX.bag, price: 35, hist: [35, 35, 35, 35, 35], stamp: "de retour en stock", chg: "back", alert2: true }],
      ["s6", "prod", "Veste en jean, coupe large", "Mode Sfax · retirée par la boutique", "home-desktop-market.html", "il y a 2 mois", 2, [], { tone: ["#7D97C9", "#34497A"], icon: PX.shirt, price: 110, hist: [110, 110, 110, 110, 110], stamp: "plus en vente", gone: true, chg: "gone" }],
      ["f1", "shop", "Chic Store", "vérifiée · Tunis · 2 nouveautés cette semaine", "store-desktop.html", "suivie depuis mars", 2, [], { ini: "CS", news: ["2 nouveautés", "var(--green)"] }],
      ["f2", "shop", "Dar Jasmin", "vérifiée sur TrustLinkTN · Nabeul", "store-desktop-native.html", "suivie depuis juillet", 2, [], { ini: "DJ", news: ["1 nouveauté", "var(--green)"] }],
      ["f3", "shop", "Maison Lina", "vérifiée · Sousse", "store-desktop.html", "suivie depuis août", 2, [], { ini: "ML" }],
    ].map((x) => Object.assign({ id: x[0], kind: x[1], title: x[2], sub: x[3], href: x[4], when: x[5], grp: x[6], base: x[7] }, x[8])).filter((x) => !s.removed[x.id]);
    const listsOf = (it) => s.inList[it.id] || it.base; const ql = s.q.trim().toLowerCase();
    const TABS = [["all", "Tout", () => true], ["prod", "Produits", (x) => x.kind === "prod"], ["post", "Publications", (x) => x.kind === "post"], ["disp", "Litiges", (x) => x.kind === "disp"], ["search", "Recherches", (x) => x.kind === "search"], ["shop", "Boutiques suivies", (x) => x.kind === "shop"]].concat(isStore ? [["watch", "Prix à suivre", () => false]] : []);
    const tabF = TABS.filter((t) => t[0] === s.tab)[0] || TABS[0];
    const shown = ITEMS.filter((x) => tabF[2](x) && (!s.list || listsOf(x).indexOf(s.list) >= 0) && (!s.chg || x.chg === s.chg) && (!ql || (x.title + " " + x.sub + " " + (s.notes[x.id] || "")).toLowerCase().indexOf(ql) >= 0));
    // removing a saved thing can be undone for five seconds
    const drop = (ids, text) => { const prev = s.removed; const rem = Object.assign({}, prev); ids.forEach((i) => { rem[i] = true; }); const n = (this._n || 0) + 1; this._n = n; this.setState({ removed: rem, last: { prev: prev, text: text, n: n } }); clearTimeout(this._t); this._t = setTimeout(() => { if (this.state.last && this.state.last.n === n) this.setState({ last: null }); }, 5000); };
    const vItem = (it) => { const K = KIND[it.kind]; const isProd = it.kind === "prod"; const d = isProd ? it.price - it.hist[0] : 0; const mx = isProd ? Math.max.apply(null, it.hist) : 1; const lists = listsOf(it); const note = s.notes[it.id] || "";
      const alerts = isProd && !it.gone ? [["p", "prix", !!it.hist && it.chg === "down", "si le prix baisse"], ["s", "stock", !!it.alert2, "s'il revient en stock"]] : it.kind === "search" ? [["n", "nouveaux résultats", !!it.alert, "quand il y a de nouveaux résultats"]] : [];
      return { cls: "sv-card" + (it.gone ? " sv-gone" : ""), card: { "--kc": K[1] }, kind: K[0], kicon: K[2], title: it.title, sub: it.sub, href: it.href, when: it.when, isProd: isProd, isSearch: it.kind === "search", notSearch: it.kind !== "search",
        unsave: () => drop([it.id], it.kind === "shop" ? "Vous ne suivez plus " + it.title + "." : "Retiré de vos enregistrés."), unAria: "Retirer " + it.title + " des enregistrés",
        shot: isProd ? { background: bg(it.tone) } : {}, icon: it.icon || K[2], price: isProd ? String(it.price) : "", hasStamp: !!it.stamp, stamp: it.stamp || "",
        hasBars: isProd && !it.gone, bars: isProd ? it.hist.map((h, i) => ({ style: { width: "7px", height: Math.max(22, Math.round((h / mx) * 100)) + "%", borderRadius: "2px", background: i === it.hist.length - 1 ? (d < 0 ? "var(--green)" : d > 0 ? "var(--warn-text)" : "var(--text)") : "var(--line-hi)" } })) : [],
        delta: d < 0 ? "↓ " + (-d) + " DT" : d > 0 ? "↑ " + d + " DT" : "même prix", dc: d < 0 ? "var(--green)" : d > 0 ? "var(--warn-text)" : "var(--muted)",
        hasNews: !!it.news, news: it.news ? it.news[0] : "", nc: it.news ? it.news[1] : "var(--muted)",
        hasAlerts: alerts.length > 0, alerts: alerts.map((a) => { const k = it.id + a[0]; const on = s.alerts[k] === undefined ? a[2] : s.alerts[k]; return { label: a[1], on: on, title: (on ? "Vous serez prévenu " : "Me prévenir ") + a[3], flip: () => this.setState({ alerts: Object.assign({}, s.alerts, { [k]: !on }) }) }; }),
        noteShow: s.noteOpen !== it.id && !!note, canNote: s.noteOpen !== it.id && !note && it.kind !== "shop", note: note, editNote: () => this.setState({ noteOpen: it.id, noteDraft: note, listOpen: "" }), noteOpen: s.noteOpen === it.id,
        saveNote: () => this.setState({ notes: Object.assign({}, s.notes, { [it.id]: s.noteDraft.trim() }), noteOpen: "" }), noteKey: (e) => { if (e.key === "Enter") this.setState({ notes: Object.assign({}, s.notes, { [it.id]: s.noteDraft.trim() }), noteOpen: "" }); },
        lists: lists.map((l) => ({ t: l })), listOpen: s.listOpen === it.id, flipList: () => this.setState({ listOpen: s.listOpen === it.id ? "" : it.id, noteOpen: "" }),
        picks: s.names.map((n) => { const on = lists.indexOf(n) >= 0; return { t: n, on: on, flip: () => this.setState({ inList: Object.assign({}, s.inList, { [it.id]: on ? lists.filter((x) => x !== n) : lists.concat([n]) }) }) }; }) }; };
    const GR = ["CETTE SEMAINE", "SEPTEMBRE 2026", "PLUS TÔT"]; const timeV = s.view === "time";
    const groups = (timeV ? GR.map((g, i) => ({ label: g, hasHead: true, items: shown.filter((x) => x.grp === i) })) : [{ label: "", hasHead: false, items: shown }]).filter((g) => g.items.length).map((g) => ({ label: g.label, hasHead: g.hasHead, n: g.items.length + (g.items.length > 1 ? " enregistrés" : " enregistré"), items: g.items.map(vItem) }));
    const CH = [["down", "prix en baisse", "var(--green)"], ["back", "de retour en stock", "var(--green)"], ["news", "du nouveau", "var(--blue)"], ["gone", "plus en vente", "var(--faint)"]].map((c) => [c[0], ITEMS.filter((x) => x.chg === c[0]).length, c[1], c[2]]).filter((c) => c[1] > 0);
    const swOf = (name) => { const its = ITEMS.filter((x) => (!name || listsOf(x).indexOf(name) >= 0) && x.tone).slice(0, 3); return (its.length ? its : [{ tone: ["#3E4856", "#1E2530"] }]).map((x, i) => ({ style: { left: (i * 10) + "px", background: "linear-gradient(135deg, " + x.tone[0] + ", " + x.tone[1] + ")", zIndex: 3 - i } })); };
    const WATCH = [["w1", "Robe en lin terracotta", "Maison Lina", 75, [79, 79, 79, 75, 75], "votre Robe lin beige : 89 DT", ["#EFA48C", "#B9523D"], I.dress, "home-desktop-market.html#p=p8"], ["w2", "Veste en jean, coupe large", "Mode Sfax", 110, [110, 110, 110, 110, 110], "pas de produit proche chez vous", ["#7D97C9", "#34497A"], PX.shirt, "home-desktop-market.html#p=p5"],
      ["w3", "Eau de parfum Jasmin", "Dar Jasmin", 65, [59, 59, 59, 65, 65], "votre Eau de parfum Fleur d'oranger : 59 DT", ["#E7B5C0", "#A8566B"], PX.bottle, "home-desktop-market.html#p=p11"]];
    const saved = {
      mainStyle: { gridColumn: "2 / -1", gridRow: "1", "--st": dark ? "#B4BDC9" : "#5A6370", "--stx": "var(--text)" }, isStore: isStore,
      q: s.q, onQ: (e) => this.setState({ q: e.target.value }), hasQ: !!s.q, clearQ: () => this.setState({ q: "" }),
      changes: CH.map((c) => ({ label: c[1] + " " + c[2], on: s.chg === c[0], pick: () => this.setState({ chg: s.chg === c[0] ? "" : c[0], tab: "all" }), dot: { width: "7px", height: "7px", borderRadius: "50%", background: c[3] } })),
      hasGone: ITEMS.some((x) => x.gone), cleanGone: () => drop(ITEMS.filter((x) => x.gone).map((x) => x.id), "Retiré : ce qui n'est plus en vente."),
      tabs: TABS.map((t) => ({ label: t[1], n: String(t[0] === "watch" ? WATCH.length : ITEMS.filter(t[2]).length), on: tabF[0] === t[0], pick: () => this.setState({ tab: t[0], chg: "" }) })),
      views: [["grid", "Grille", PX.grid], ["time", "Fil", PX.time]].map((v) => ({ label: v[1], icon: v[2], on: s.view === v[0], pick: () => this.setState({ view: v[0] }) })),
      showMain: tabF[0] !== "watch", showWatch: tabF[0] === "watch",
      lists: [["", "Tout"]].concat(s.names.map((n) => [n, n])).map((l) => ({ name: l[1], n: String(ITEMS.filter((x) => !l[0] || listsOf(x).indexOf(l[0]) >= 0).length), on: s.list === l[0], pick: () => this.setState({ list: l[0] }), sw: swOf(l[0]) })),
      newOpen: s.newOpen, newClosed: !s.newOpen, flipNew: () => this.setState({ newOpen: true, newDraft: "" }), newDraft: s.newDraft, onNew: (e) => this.setState({ newDraft: e.target.value }),
      newGo: () => { const n = s.newDraft.trim(); if (n && s.names.indexOf(n) < 0) this.setState({ names: s.names.concat([n]), newOpen: false, newDraft: "" }); else this.setState({ newOpen: false }); }, newKey: (e) => { if (e.key === "Enter") { const n = s.newDraft.trim(); if (n && s.names.indexOf(n) < 0) this.setState({ names: s.names.concat([n]), newOpen: false, newDraft: "" }); } },
      groups: groups, empty: groups.length === 0, emptyK: ql ? "Rien pour « " + s.q.trim() + " »." : "Rien ici pour le moment.", emptyV: s.list ? "Cette liste est vide : rangez-y un enregistré avec « + liste »." : "Le petit signet, sur un produit, une publication ou un litige, le range ici.", reset: () => this.setState({ q: "", list: "", chg: "", tab: "all" }),
      noteDraft: s.noteDraft, onNote: (e) => this.setState({ noteDraft: e.target.value }),
      watch: WATCH.map((x) => { const d = x[3] - x[4][0]; const mx = Math.max.apply(null, x[4]); const on = s.alerts[x[0]] === undefined ? true : s.alerts[x[0]];
        return { name: x[1], shop: x[2], price: String(x[3]), mine: x[5], icon: x[7], href: x[8], thumb: { width: "56px", height: "56px", borderRadius: "14px", display: "flex", alignItems: "center", justifyContent: "center", color: "rgba(255,255,255,.85)", background: bg(x[6]) },
          bars: x[4].map((h, i) => ({ style: { width: "8px", height: Math.max(22, Math.round((h / mx) * 100)) + "%", borderRadius: "2px", background: i === 4 ? (d < 0 ? "var(--green)" : d > 0 ? "var(--warn-text)" : "var(--text)") : "var(--line-hi)" } })),
          delta: d < 0 ? "↓ " + (-d) + " DT cette semaine" : d > 0 ? "↑ " + d + " DT cette semaine" : "prix inchangé", dc: d < 0 ? "var(--green)" : d > 0 ? "var(--warn-text)" : "var(--muted)", on: on, alert: on ? "alerte prix ✓" : "alerte prix", flip: () => this.setState({ alerts: Object.assign({}, s.alerts, { [x[0]]: !on }) }) }; }),
      toast: !!s.last, toastText: s.last ? s.last.text : "", undo: () => { if (s.last) this.setState({ removed: s.last.prev, last: null }); },
    };
'''
