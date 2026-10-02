
    // ---------- messages: only around a product (a question) or an order ----------
    const MONO = "'JetBrains Mono', monospace"; const SGF = "'Space Grotesk', sans-serif";
    const PX = { chat: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z", box: "M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8", rings: "M5 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0M11 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0", eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", scale: "M12 4v16M6 20h12M4 9l3-5 3 5a3 3 0 0 1-6 0zM14 9l3-5 3 5a3 3 0 0 1-6 0z", flag: "M5 21V4h11l-1.5 4L16 12H5" };
    const EV = { box: PX.box, check: I.check, truck: I.truck };
    // the two kinds of conversation, told apart by one colour each (text-safe in both themes)
    const KC = dark ? { order: TIER.blue, ask: TIER.amber } : { order: "#3550C0", ask: "#8A5200" };
    const SHOP = { chic: { name: "Chic Store", ini: "CS", a: "#9C7B55", b: "#DCC6A6", kind: "social", href: "store-desktop.html", facts: [["Répond en", "~2 h"], ["Commandes terminées", "214"], ["État des preuves", "résolu à l'amiable"]] },
      sfax: { name: "Mode Sfax", ini: "MX", a: "#3B5D97", b: "#8DB4E3", kind: "social", href: "store-desktop.html", facts: [["Répond en", "~6 h"], ["Commandes terminées", "7"], ["Litiges", "2, avec 2 réponses"]] },
      jasmin: { name: "Dar Jasmin", ini: "DJ", a: "#74487F", b: "#CDA6D6", kind: "native", href: "store-desktop-native.html", facts: [["Répond en", "~3 h"], ["Commandes terminées", "31"], ["Litiges", "aucun"]] },
      tech: { name: "Tech Monastir", ini: "TM", a: "#5A6370", b: "#B4BDC9", kind: "social", href: "store-desktop.html", facts: [["Répond en", "~4 h"], ["Commandes terminées", "12"], ["Litiges", "aucun"]] } };
    const STEPS = ["passée", "confirmée", "expédiée", "arrivée", "reçue"];
    // a message: [who, text, time, extras]; "sys" lines are the order's own events, "day" a date
    const C1 = [["day", "MARDI 30 SEPTEMBRE"], ["sys", "Commande passée · paiement à la livraison", "18:12", "box"], ["me", "Bonjour, vous pouvez livrer après 17 h ? Je travaille la journée.", "18:14", { seen: "vu 18:40" }], ["sys", "Commande confirmée par la boutique", "19:02", "check"], ["them", "Bonjour Amira, c'est noté pour le livreur : après 17 h.", "19:03"],
      ["day", "MERCREDI 1 OCTOBRE"], ["sys", "Colis remis à ColisExpress", "08:30", "truck"], ["them", "Votre colis est parti ce matin. Voici l'étiquette.", "08:32", { photo: true }], ["me", "Merci !", "08:40", { seen: "vu 08:41" }], ["them", "Le livreur vous appelle avant de passer.", "09:41"]];
    const BUYER = [
      { id: "c1", kind: "order", shop: "chic", ref: "#CS-1048", prod: "Chemise en lin blanc", opt: "taille M · blanc", price: 79, fee: 7, to: "Sfax", carrier: "ColisExpress", step: 2, when: "09:41", unread: 1, dates: ["30/09 · 18:12", "30/09 · 19:02", "01/10 · 08:30", "", ""], msgs: C1 },
      { id: "c2", kind: "ask", shop: "sfax", prod: "Veste en jean", price: 120, when: "hier", unread: 1, note: "En stock · tailles M et L · livraison en 3 à 4 jours",
        msgs: [["day", "MARDI 30 SEPTEMBRE"], ["me", "Bonjour, la veste existe en taille L ?", "15:20", { seen: "vu 15:31" }], ["them", "Oui, la taille L est disponible. Pour la réserver, envoyez 30 DT par D17 avant l'envoi.", "15:32", { warn: true }]] },
      { id: "c3", kind: "ask", shop: "jasmin", prod: "Eau de parfum Fleur d'oranger", price: 59, when: "lun.", unread: 0, note: "En stock · 50 ml · livraison en 2 à 3 jours",
        msgs: [["day", "LUNDI 29 SEPTEMBRE"], ["me", "Bonjour, le parfum part avant l'Aïd si je commande aujourd'hui ?", "11:05", { seen: "vu 11:20" }], ["them", "Ey, tawa nab3thouh fi 48 se3a. Yousel 9bal el 3id.", "11:21", { tr: "Oui, nous l'envoyons sous 48 heures. Il arrive avant l'Aïd." }]] },
      { id: "c4", kind: "order", shop: "tech", ref: "#TM-0412", prod: "Écouteurs sans fil", opt: "noir", price: 149, fee: 7, to: "Sfax", carrier: "ColisExpress", step: 4, when: "21/09", unread: 0, closed: "28/09", dates: ["14/09", "14/09", "15/09", "17/09", "21/09"],
        msgs: [["day", "DIMANCHE 21 SEPTEMBRE"], ["sys", "Colis reçu · confirmé par vous", "17:44", "check"], ["me", "Bien reçu, tout marche. Merci.", "17:45", { seen: "vu 18:02" }], ["them", "Merci à vous, bonne écoute.", "18:02"], ["sys", "Chacun a dit comment ça s'est passé", "18:10", "check"]] }];
    const flip = (m) => (m[0] === "me" ? ["them", m[1], m[2], { photo: m[3] && m[3].photo }] : m[0] === "them" ? ["me", m[1], m[2], Object.assign({}, m[3] || {}, { seen: "vu" })] : m);
    const STORE = [
      { id: "s1", kind: "order", who: "@yassine", ini: "Y", since: "acheteur depuis 2026", ref: "#CS-1052", prod: "Robe lin beige", opt: "taille S · beige", price: 89, fee: 9, to: "Gabès", carrier: "ColisExpress", step: 0, when: "10:02", unread: 2, todo: true, confirmed: false, dates: ["01/10 · 09:58", "", "", "", ""],
        msgs: [["day", "MERCREDI 1 OCTOBRE"], ["sys", "Nouvelle commande · à confirmer avant demain 09:58", "09:58", "box"], ["them", "Salem, tnajem tab3athha l Gabès 9bal el jem3a ?", "10:01", { tr: "Bonjour, pouvez-vous l'envoyer à Gabès avant vendredi ?" }], ["them", "W nheb na3ref ken el S sghira barcha.", "10:02", { tr: "Et je voudrais savoir si le S taille très petit." }]] },
      { id: "s2", kind: "order", who: "@amira", ini: "A", since: "acheteuse depuis 2025", ref: "#CS-1048", prod: "Chemise en lin blanc", opt: "taille M · blanc", price: 79, fee: 7, to: "Sfax", carrier: "ColisExpress", step: 2, when: "09:41", unread: 0, confirmed: true, dates: ["30/09 · 18:12", "30/09 · 19:02", "01/10 · 08:30", "", ""], msgs: C1.map(flip) },
      { id: "s3", kind: "ask", who: "@salma_b", ini: "S", since: "acheteuse depuis 2026", prod: "Robe lin beige", price: 89, when: "hier", unread: 1, todo: true, note: "8 en stock · tailles S à XL · 3 questions cette semaine",
        msgs: [["day", "MARDI 30 SEPTEMBRE"], ["them", "Bonjour, elle existe en taille XL ? Et la longueur fait combien ?", "21:40"]] },
      { id: "s4", kind: "order", who: "@karim.t", ini: "K", since: "acheteur depuis 2025", ref: "#CS-1039", prod: "Chemise en lin blanc", opt: "taille L · blanc", price: 79, fee: 7, to: "Tunis", carrier: "ColisExpress", step: 4, when: "20/09", unread: 0, closed: "27/09", confirmed: true, dates: ["15/09", "15/09", "16/09", "18/09", "20/09"],
        msgs: [["day", "SAMEDI 20 SEPTEMBRE"], ["sys", "Colis reçu · confirmé par l'acheteur", "12:20", "check"], ["them", "Reçu, la taille est parfaite.", "12:21"], ["me", "Merci Karim, à bientôt.", "12:40", { seen: "vu 13:05" }]] }];
    const ALL = isNew ? [] : isStore ? STORE : BUYER;
    const sentOf = (id) => s.sent[id] || [];
    const unOf = (c) => (c.id === s.sel || s.read[c.id] ? 0 : c.unread || 0);
    const todoOf = (c) => !!c.todo && !sentOf(c.id).length;
    const nameOf = (c) => (isStore ? c.who : SHOP[c.shop].name);
    const grad = (a, b) => "linear-gradient(140deg, " + b + ", " + a + ")";
    const tintOf = (c) => (isStore ? SHOP.chic : SHOP[c.shop]);
    const FIL = [["all", "Toutes"], ["orders", "Commandes"], ["questions", "Questions"], ["unread", "Non lues"]].concat(isStore ? [["todo", "À répondre"]] : []);
    const inFil = (c, f) => f === "all" || (f === "orders" && c.kind === "order") || (f === "questions" && c.kind === "ask") || (f === "unread" && unOf(c) > 0) || (f === "todo" && todoOf(c));
    const ql = s.q.trim().toLowerCase();
    const list = ALL.filter((c) => inFil(c, s.filter) && (!ql || (nameOf(c) + " " + c.prod + " " + (c.ref || "")).toLowerCase().indexOf(ql) >= 0));
    const cur = ALL.filter((c) => c.id === s.sel)[0] || ALL[0] || null;
    const openTicket = ((st) => @@TICKET@@)(isStore);
    const kcOf = (c) => ({ "--kc": KC[c.kind] });
    const thumbOf = (c) => ({ background: grad(tintOf(c).a, tintOf(c).b) });
    const all = (c) => c.msgs.concat(sentOf(c.id));
    const lastOf = (c) => { const m = all(c).filter((x) => x[0] === "me" || x[0] === "them").pop(); return m ? (m[0] === "me" ? "Vous : " : "") + (m[1] || "Photo") : ""; };
    // the words that never pass, the numbers that are hidden, and a store asking to be paid first
    const LABELS = /(arnaqu|escroc|voleu|fraud|sra9|sar9)/i; const PHONE = /(\+?216[\s.-]?)?\d{2}[\s.-]?\d{3}[\s.-]?\d{3}/; const PAY = /(d17|flouci|acompte|avance|virement|mandat)/i;
    const draft = cur ? s.drafts[cur.id] || "" : ""; const hasLabel = LABELS.test(draft); const hasNum = PHONE.test(draft); const payFirst = isStore && PAY.test(draft);
    const canSend = !!cur && !cur.closed && (draft.trim().length > 0 || !!s.file) && !hasLabel;
    const setDraft = (v) => this.setState({ drafts: Object.assign({}, s.drafts, { [cur.id]: v }) });
    const send = () => { if (!canSend) return; const text = draft.replace(new RegExp(PHONE.source, "g"), "•• ••• •••").trim(); const m = ["me", text, "à l'instant", s.file ? { photo: true, url: s.file.url } : {}];
      this.setState({ sent: Object.assign({}, s.sent, { [cur.id]: sentOf(cur.id).concat([m]) }), drafts: Object.assign({}, s.drafts, { [cur.id]: "" }), file: null }); };
    const shop = cur && !isStore ? SHOP[cur.shop] : null;
    const tagOf = (k) => ({ cls: "sp-tag " + (k === "native" ? "sp-tag-n" : "sp-tag-s"), label: k === "native" ? "Vérifiée sur TrustLinkTN" : "Vérifiée" });
    const node = (st, c) => ({ background: st === 2 ? c : st === 1 ? "var(--card-solid)" : "var(--line-hi)", border: st === 1 ? "3px solid " + c : "0", boxShadow: st === 1 ? "0 0 0 3px color-mix(in srgb, " + c + " 22%, transparent)" : "none" });
    const stOf = (c, i) => (i < c.step ? 2 : i === c.step ? 1 : 0);
    const unreadAll = ALL.reduce((n, c) => n + unOf(c), 0); const todoAll = ALL.filter(todoOf).length;
    const messages = {
      mainStyle: { gridColumn: "2 / -1", gridRow: "1" },
      heads: [unreadAll ? { t: unreadAll + (unreadAll > 1 ? " non lus" : " non lu"), c: "var(--red-text)" } : { t: "tout est lu", c: "var(--green)" }].concat(isStore && todoAll ? [{ t: todoAll + " à répondre", c: "var(--warn-text)" }] : []),
      q: s.q, onQ: (e) => this.setState({ q: e.target.value }), qPh: isStore ? "Un acheteur, un produit, un numéro de commande" : "Une boutique, un produit, un numéro de commande",
      filters: FIL.map((f) => ({ label: f[1], n: String(ALL.filter((c) => inFil(c, f[0])).length), on: s.filter === f[0], pick: () => this.setState({ filter: f[0] }) })),
      rows: list.map((c) => { const un = unOf(c); const t = tintOf(c); return { cur: cur && c.id === cur.id ? "true" : null, open: () => this.setState({ sel: c.id, read: Object.assign({}, s.read, { [c.id]: true }), file: null, shown: false }), kc: kcOf(c), thumb: thumbOf(c), icon: c.kind === "order" ? PX.box : I.tag,
        av: { background: isStore ? "#5A6370" : t.a }, ini: isStore ? c.ini : t.ini, name: nameOf(c), todo: todoOf(c), hasFoot: c.kind === "order" || todoOf(c), kind: c.kind === "order" ? "COMMANDE " + c.ref + " · " + c.prod : "QUESTION · " + c.prod,
        last: lastOf(c), lastC: un ? "var(--text)" : "var(--muted)", lastW: un ? 700 : 400, isOrder: c.kind === "order", stepTitle: c.kind === "order" ? "commande " + STEPS[c.step] : "",
        steps: STEPS.map((x, i) => ({ style: { background: c.kind === "order" && i <= c.step ? KC.order : "var(--line-hi)" } })), when: sentOf(c.id).length ? "à l'instant" : c.when, hasUnread: un > 0, unread: String(un) }; }),
      noRows: list.length === 0, noRowsText: isNew ? "Vos conversations s'affichent ici." : "Aucune conversation ne correspond.",
      conv: cur ? { has: true, none: false, kc: kcOf(cur), thumb: thumbOf(cur), icon: cur.kind === "order" ? PX.box : I.tag, kind: cur.kind === "order" ? "COMMANDE " + cur.ref : "QUESTION SUR UN PRODUIT", title: cur.prod, with: "avec " + nameOf(cur),
        hasTag: !isStore, tagCls: shop ? tagOf(shop.kind).cls : "", tag: shop ? tagOf(shop.kind).label : "", isOrder: cur.kind === "order", isAsk: cur.kind === "ask", price: String(cur.price), railAria: cur.kind === "order" ? "Commande " + STEPS[cur.step] : "",
        rail: STEPS.map((x, i) => { const st = cur.kind === "order" ? stOf(cur, i) : 0; return { k: x, wrap: { "--lc": st ? KC.order : "var(--line-hi)" }, node: node(st, KC.order), lab: { fontFamily: MONO, fontSize: "10px", letterSpacing: ".04em", color: st === 1 ? "var(--text)" : "var(--faint)", fontWeight: st === 1 ? 700 : 400 } }; }) }
        : { has: false, none: true, kc: {}, rail: [] },
      none: { k: "Aucune conversation pour l'instant", v: isStore ? "Un acheteur vous écrit depuis la fiche d'un produit, ou depuis sa commande. Ses messages arrivent ici." : "Une conversation commence quand vous posez une question sur un produit, ou quand vous commandez. Pas de message libre entre inconnus.", go: isStore ? "Voir mes produits" : "Aller au Marché", href: isStore ? "dashboard-desktop-products.html" : "home-desktop-market.html" },
      msgs: cur ? all(cur).map((m, i) => { const k = m[0]; if (k === "day") return { isDay: true, t: m[1] }; if (k === "sys") return { isSys: true, t: m[1], time: m[2], icon: EV[m[3]] || I.check };
        const o = m[3] || {}; const me = k === "me"; const key = cur.id + ":" + i; const trOn = !!s.tr[key]; const t = tintOf(cur);
        return { isMsg: true, side: me ? "ms-r" : "ms-l", cls: me ? "ms-me" : "ms-them", t: m[1], time: m[2], seen: me && o.seen ? " · " + o.seen : "", hasPhoto: !!o.photo, photo: { background: o.url ? "center / cover no-repeat url(" + JSON.stringify(o.url) + ")" : grad(t.a, t.b), color: o.url ? "transparent" : "#FFFFFF" },
          canTr: !me && !!o.tr, trOpen: trOn, tr: o.tr || "", trLabel: trOn ? "Masquer la traduction" : "Traduire", flipTr: () => this.setState({ tr: Object.assign({}, s.tr, { [key]: !trOn }) }), canReport: !me, report: openTicket, hasWarn: !me && !isStore && !!o.warn }; }) : [],
      comp: { open: !!cur && !cur.closed, closed: !!cur && !!cur.closed, closedK: cur && cur.closed ? "Conversation fermée le " + cur.closed + "." : "", closedV: "Elle se ferme 7 jours après la fin de la commande et reste lisible. Un problème avec cette commande ?",
        hasReady: isStore, ready: ["Oui, disponible.", "Envoi sous 24 h, livraison en 2 à 3 jours.", "Le guide des tailles est sur la fiche du produit."].map((t) => ({ t: t, use: () => { setDraft((draft ? draft + " " : "") + t); const a = document.getElementById("ms-ta"); if (a) a.focus(); } })),
        guards: [hasLabel ? { t: "Ce mot est une étiquette : décrivez les faits, ou ouvrez un litige.", c: "var(--red-text)" } : null, hasNum ? { t: isStore ? "Le numéro sera masqué : celui de l'acheteur est déjà sur la commande." : "Le numéro sera masqué : la boutique reçoit le vôtre quand vous commandez.", c: "var(--warn-text)" } : null, payFirst ? { t: "Vous demandez un paiement à l'avance : l'acheteur verra un avertissement sous ce message.", c: "var(--warn-text)" } : null].filter(Boolean),
        text: draft, on: (e) => setDraft(e.target.value), key: (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } }, send: send, off: !canSend, cursor: canSend ? "pointer" : "not-allowed",
        ph: cur && cur.kind === "ask" ? (isStore ? "Répondre à la question…" : "Votre question sur ce produit…") : "Écrire au sujet de cette commande…", note: isStore ? "L'acheteur voit votre temps de réponse sur votre page." : "Pas de paiement à l'avance, pas de numéro : tout se règle à la livraison.",
        hasFile: !!s.file, fileName: s.file ? s.file.name + " · " + s.file.size : "", fileThumb: { width: "40px", height: "40px", borderRadius: "9px", flexShrink: 0, border: "1px solid var(--line-hi)", background: s.file ? "center / cover no-repeat url(" + JSON.stringify(s.file.url) + ")" : "var(--panel2)" }, dropFile: () => this.setState({ file: null }),
        onFile: (e) => { const f = e.target.files && e.target.files[0]; if (!f) return; const kb = f.size / 1024; this.setState({ file: { name: f.name, size: kb >= 1024 ? (kb / 1024).toFixed(1).replace(".", ",") + " Mo" : Math.max(1, Math.round(kb)) + " Ko", url: URL.createObjectURL(f) } }); e.target.value = ""; } },
      ctx: cur ? { isOrder: cur.kind === "order", isAsk: cur.kind === "ask", ref: cur.ref || "", state: cur.kind === "order" ? STEPS[cur.step] : "", claimHref: isStore ? "claim-desktop-store.html" : "claim-desktop.html",
        rows: cur.kind === "order" ? [["Article", cur.prod], ["Option", cur.opt], ["Prix", cur.price + " DT"], ["Livraison", cur.fee + " DT · " + cur.to], ["Total, payé au livreur", cur.price + cur.fee + " DT"]].map((x, i) => ({ k: x[0], v: x[1], style: i === 4 ? { fontFamily: MONO } : {} })) : [],
        steps: cur.kind === "order" ? STEPS.map((x, i) => { const st = stOf(cur, i); return { k: x, date: cur.dates[i] || "—", node: node(st, KC.order), c: st ? "var(--text)" : "var(--faint)", w: st === 1 ? 700 : 400 }; }) : [],
        orderHref: isStore ? "dashboard-desktop-orders.html" : "orders-desktop.html", orderLabel: isStore && cur.step === 0 ? "Confirmer la commande" : "Voir la commande",
        hasContact: isStore && cur.kind === "order" && !cur.closed, contact: [["Téléphone", s.shown ? "+216 20 123 418" : "+216 •• ••• 418", { fontFamily: MONO, whiteSpace: "nowrap" }], ["Adresse", s.shown ? "Route de Tunis km 4, " + cur.to : "•••••• · " + cur.to, {}]].map((x) => ({ k: x[0], v: x[1], style: x[2] })),
        flipShown: () => this.setState({ shown: !s.shown }), shownLabel: s.shown ? "Masquer" : "Afficher", shownNote: s.shown ? "Affichage enregistré · aujourd'hui 10:14. L'acheteur le voit dans ses paramètres." : "Chaque affichage est enregistré, et l'acheteur le voit.",
        prod: cur.prod, price: String(cur.price), prodNote: cur.note || "", shot: { display: "flex", alignItems: "center", justifyContent: "center", height: "68px", borderRadius: "14px", color: "#FFFFFF", background: grad(tintOf(cur).a, tintOf(cur).b) }, canOrder: !isStore,
        seeHref: isStore ? "dashboard-desktop-products.html" : "home-desktop-market.html", seeLabel: isStore ? "Ouvrir la fiche" : "Voir le produit" }
        : { isOrder: false, isAsk: false, rows: [], steps: [], contact: [], claimHref: "#" },
      party: !cur ? { k: "", rows: [] } : isStore ? { k: "L'ACHETEUR", name: cur.who, sub: cur.since, ini: cur.ini, hasTag: false, hasHref: false,
          logo: { width: "42px", height: "42px", borderRadius: "50%", flexShrink: 0, background: "var(--panel2)", border: "1px solid var(--line-hi)", fontFamily: SGF, fontSize: "15px", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" },
          open: cur.kind === "order" && !!cur.confirmed, rows: [["Commandes terminées", "6"], ["Colis refusés", "0"], ["Litiges", "aucun"]].map((x) => ({ k: x[0], v: x[1], style: { fontFamily: MONO } })), hasMark: true, mark: "VU PAR CHIC STORE · " + (cur.ref || "") + " · ENREGISTRÉ",
          locked: !(cur.kind === "order" && !!cur.confirmed), lockText: cur.kind === "order" ? "Sa fiche de fiabilité s'affiche quand la commande est confirmée des deux côtés." : "Une question reste anonyme : ni numéro, ni fiche de fiabilité sans commande confirmée." }
        : { k: "LA BOUTIQUE", name: shop.name, sub: "sur le Marché", ini: shop.ini, hasTag: true, tagCls: tagOf(shop.kind).cls, tag: tagOf(shop.kind).label, hasHref: true, href: shop.href,
          logo: { width: "42px", height: "42px", borderRadius: "13px", flexShrink: 0, background: grad(shop.a, shop.b), color: "#FFFFFF", fontFamily: SGF, fontSize: "14px", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" },
          open: true, rows: shop.facts.map((x) => ({ k: x[0], v: x[1], style: {} })), hasMark: false, mark: "", locked: false, lockText: "" },
      rules: [[PX.eye, cur ? "Cette conversation : vous et " + (isStore ? "l'acheteur" : "la boutique") + ". Personne d'autre ne la lit." : "Une conversation : vous et l'autre partie. Personne d'autre ne la lit."], [PX.scale, "Un litige ouvert depuis une commande emporte sa conversation comme preuve."], [PX.flag, "Un message signalé est lu par un modérateur. Rien d'autre."]].map((x) => ({ icon: x[0], t: x[1] })),
    };
