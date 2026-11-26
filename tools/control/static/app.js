const WORDS = {
  fr: {
    demo: "Démo",
    timerStart: "Démarrer",
    timerPause: "Pause",
    timerReset: "Remettre à zéro",
    presentation: "Présentation",
    qr: "QR pour un vrai téléphone",
    qrHint: "Scannez avec le téléphone (même Wi-Fi que le portable) :",
    qrNone: "Le QR a besoin du backend installé (paquet qrcode).",
    dScript: "Script",
    dScenes: "Scènes",
    dShortcuts: "Raccourcis",
    dWall: "Mur des messages",
    dRehearsal: "Répétition générale",
    dPlanB: "Plan B",
    notes: "Mes notes",
    saved: "Enregistré.",
    openAs: "Ouvrir en tant que",
    phoneScene: "Téléphone",
    scenesHint: "Une scène est une copie de la base à un moment précis de la démo. Revenir à une scène remplace les données (le panneau garde d'abord une copie).",
    sceneName: "Nom de la scène",
    sceneNote: "Note (facultatif)",
    sceneSave: "Enregistrer cette scène",
    scenePrev: "◀ Précédente",
    sceneNext: "Suivante ▶",
    sceneGo: "Aller à cette scène",
    sceneDelete: "Supprimer",
    sceneJumpText: (n) => `Remettre la base dans l'état de la scène « ${n} ». Ce qui a changé depuis sera remplacé (le panneau garde d'abord une copie).`,
    sceneDeleteText: (n) => `Supprimer la scène « ${n} » ?`,
    current: "actuelle",
    noScenes: "Aucune scène enregistrée.",
    skipTitle: "Passer l'attente (litiges en attente de réponse)",
    skipHint: "« Délai dépassé » : le litige passe tout de suite en « sans réponse ». « Délai bientôt » : le rappel part. Les commandes n'ont pas encore cet outil dans le backend.",
    skipPassed: "Délai dépassé",
    skipSoon: "Délai bientôt",
    noClaims: "Aucun litige n'attend de réponse.",
    storyTitle: "Nouvelle histoire : un litige frais avec une photo",
    storyBuyer: "Acheteur",
    storyTarget: "Boutique ou numéro",
    storyTitleF: "Titre",
    storyText: "Ce qui s'est passé (des faits)",
    storyPhoto: "Photo",
    storySend: "Déposer le litige",
    storyDone: (s) => `Litige déposé (${s}). Il est dans la file du modérateur.`,
    wallHint: "Tout ce que l'application envoie : SMS, WhatsApp, e-mails (boîte de démo) et notifications dans l'app, en direct.",
    wallEmpty: "Rien d'envoyé depuis l'ouverture de cette page.",
    rehearsalHint: "Ouvre chaque page du script avec le bon compte dans un navigateur invisible, et dit quelle étape casse. À lancer la veille, quand tout tourne.",
    rehearsalRun: "Lancer la répétition",
    rehearsalRunning: (n) => `En cours (${n} pages, quelques minutes)…`,
    rehearsalDone: (ok, bad, d) => `${ok} page(s) OK, ${bad} cassée(s) — ${d}`,
    step: "Étape",
    reason: "Problème",
    shot: "Capture",
    recStart: "Enregistrer l'écran",
    recStop: "Arrêter et garder",
    recOn: "Enregistrement…",
    recSaved: (n) => `Vidéo gardée : ${n}`,
    videos: "Vidéos de secours",
    shots: "Captures d'écran",
    noVideos: "Aucune vidéo : enregistrez-en une avec « Enregistrer l'écran ».",
    why: "Pourquoi ça ne marche pas ?",
    changes: "Qu'est-ce qui a changé ?",
    help: "Aide",
    whyRun: "Tout vérifier",
    whyReport: "Écrire le rapport de santé",
    checking: "Vérification en cours…",
    allGood: "Tout va bien : rien à réparer.",
    problems: (n) => `${n} problème(s) trouvé(s). Commencez par le premier.`,
    checkedAt: (s, d) => `Vérifié à ${d} en ${s} s.`,
    byHand: "À la main :",
    reportWritten: (p) => `Rapport écrit : ${p}`,
    sinceLast: "Depuis la dernière fois où tout marchait",
    sinceYesterday: "Depuis hier",
    markGood: "Marquer l'état actuel comme bon",
    noGood: "Aucun « bon état » enregistré : il est noté tout seul quand tout est vert (ou cliquez « Marquer l'état actuel comme bon »).",
    since: (d) => `Comparé à l'état du ${d}.`,
    noChange: "Rien n'a changé depuis.",
    marked: "État actuel enregistré comme bon.",
    helpErrors: "Erreurs connues",
    helpRecipes: "Recettes",
    helpSearch: "Chercher dans la doc",
    helpCommands: "Commandes",
    filterErrors: "Filtrer…",
    seenNow: "Vues dans les journaux maintenant",
    allErrors: "Toutes les erreurs connues",
    errorsFile: "Ajoutez les vôtres dans tools/control/data/errors.local.json (même format que errors.json).",
    noneSeen: "Aucune erreur connue dans les journaux.",
    searchDocs: "Chercher dans README, docs, atlas…",
    close: "Fermer",
    commandsHint: "Chaque commande que le panneau lance. Cliquez pour la copier.",
    piece: "Pièce",
    what: "Quoi",
    folder: "Dossier",
    command: "Commande",
    run: "Lancer",
    danger: "efface ou remplace des données",
    typeWord: (word) => `Pour continuer, tapez ${word}`,
    restoreText: "Remettre la base de démo dans l'état de la sauvegarde (data/demo-snapshot.dump). Tout ce qui a changé depuis sera perdu. Le panneau fait d'abord une sauvegarde de l'état actuel.",
    seedText: "Effacer toutes les données et reconstruire le monde de démo. Le panneau fait d'abord une sauvegarde de l'état actuel. Cela prend quelques minutes.",
    stashText: "Mettre ces fichiers de côté avec git stash ? Ils reviennent avec « git stash pop ».",
    needs: "A besoin de",
    breaks: "Sans lui",
    status: { fail: "Problème", warn: "Attention", info: "Info", ok: "OK" },
    noHits: "Rien trouvé.",
    ignore: "Ignorer (déjà réglé)",
    stage: "Scène à trois",
    stageHint: "La scène montre les trois acteurs : l'acheteur sur le téléphone, la boutique et le modérateur sur le site. Ouvrez-la ici ou sur le projecteur, puis pilotez-la depuis cette page.",
    stageOpen: "Ouvrir la scène sur cet écran",
    stageProjector: "Ouvrir sur le projecteur",
    stagePlay: "Jouer (connecter les trois)",
    stagePlace: "Replacer le téléphone",
    stageClose: "Fermer la scène",
    stageBar: "Cacher la barre de la scène",
    buyer: "Acheteur",
    store: "Boutique",
    moderator: "Modérateur",
    equal: "Tous égaux",
    stageKeys: "Sur cette page, les touches 1, 2, 3 et 0 déplacent le focus de la scène.",
    ribbonTitle: "Ce qui passe entre les trois",
    oneScreen: "Un seul écran détecté : branchez le projecteur pour l'utiliser.",
    screens: (n) => `${n} écrans détectés.`,
    panel: "Panneau",
    dashboard: "Tableau de bord",
    logs: "Journaux",
    journal: "Actions du panneau",
    startAll: "Tout démarrer",
    stopAll: "Tout arrêter",
    presets: "Préréglages",
    devMode: "Site en mode développement (rechargement auto)",
    expoOffline: "Expo sans internet (--offline)",
    search: "Chercher…",
    errorsOnly: "Erreurs seulement",
    hideHealth: "Masquer les contrôles de santé",
    follow: "Suivre",
    copy: "Copier",
    copied: "Copié.",
    logHint: "Depuis le dernier démarrage de la pièce. Les lignes d'erreur sont en rouge.",
    journalHint: "Chaque action lancée par le panneau, la plus récente en haut (fichier tools/control/var/journal.jsonl).",
    when: "Quand",
    action: "Action",
    result: "Résultat",
    cancel: "Annuler",
    confirm: "Confirmer",
    theme: "Thème",
    start: "Démarrer",
    stop: "Arrêter",
    restart: "Redémarrer",
    seeLogs: "Journaux",
    port: "Port",
    cpu: "CPU",
    ram: "RAM",
    uptime: "Depuis",
    states: {
      running: "En marche",
      starting: "Démarrage…",
      building: "Construction du site (≈ 3 min)…",
      stopped: "Arrêté",
      error: "Erreur",
      external: "Lancé hors du panneau",
    },
    dockerAsleep: "Docker en veille",
    reversed: "adb reverse fait",
    reverse: "adb reverse",
    level: { error: "Erreur", warn: "Attention", info: "Info" },
    branch: "Branche",
    dirty: (n) => `${n} fichier(s) non validé(s)`,
    mem: "RAM libre",
    disk: "Disque libre",
    battery: "Batterie",
    migration: "Migration",
    outbox: "Outbox",
    pending: "en attente",
    failed: "échouées",
    busy: "Une suite d'actions est déjà en cours.",
    portBusy: (p, o) => `Le port ${p} est déjà pris${o ? ` par ${o}` : ""}.`,
    done: "Fait.",
    failedMsg: "Échec.",
    progressDone: "Terminé",
    progressFailed: "Arrêté sur une erreur",
    notYet: "pas encore",
    stopAllConfirm: "Tout arrêter, y compris la base, Redis et le stockage ?",
    unknownDb: "inconnue",
    upToDate: "à jour",
    behind: (n) => `${n} en retard`,
    panelLog: "Panneau",
  },
  en: {
    demo: "Demo",
    timerStart: "Start",
    timerPause: "Pause",
    timerReset: "Reset",
    presentation: "Presentation",
    qr: "QR for a real phone",
    qrHint: "Scan with the phone (same Wi-Fi as the laptop):",
    qrNone: "The QR code needs the backend installed (qrcode package).",
    dScript: "Script",
    dScenes: "Scenes",
    dShortcuts: "Shortcuts",
    dWall: "Message wall",
    dRehearsal: "Dress rehearsal",
    dPlanB: "Plan B",
    notes: "My notes",
    saved: "Saved.",
    openAs: "Open as",
    phoneScene: "Phone",
    scenesHint: "A scene is a copy of the database at one exact moment of the demo. Going back to a scene replaces the data (the panel first keeps a copy).",
    sceneName: "Scene name",
    sceneNote: "Note (optional)",
    sceneSave: "Save this scene",
    scenePrev: "◀ Previous",
    sceneNext: "Next ▶",
    sceneGo: "Go to this scene",
    sceneDelete: "Delete",
    sceneJumpText: (n) => `Put the database back to the scene '${n}'. What changed since is replaced (the panel first keeps a copy).`,
    sceneDeleteText: (n) => `Delete the scene '${n}'?`,
    current: "current",
    noScenes: "No scene saved yet.",
    skipTitle: "Skip the wait (disputes waiting for an answer)",
    skipHint: "'Deadline passed': the dispute becomes 'not answered' now. 'Deadline soon': the reminder goes out. Orders do not have this tool in the backend yet.",
    skipPassed: "Deadline passed",
    skipSoon: "Deadline soon",
    noClaims: "No dispute is waiting for an answer.",
    storyTitle: "New story: a fresh dispute with a photo",
    storyBuyer: "Buyer",
    storyTarget: "Store or number",
    storyTitleF: "Title",
    storyText: "What happened (facts)",
    storyPhoto: "Photo",
    storySend: "File the dispute",
    storyDone: (s) => `Dispute filed (${s}). It is in the moderator's queue.`,
    wallHint: "Everything the app sends: SMS, WhatsApp, e-mails (demo inbox) and in-app notifications, live.",
    wallEmpty: "Nothing sent since this page opened.",
    rehearsalHint: "Opens every page of the script with the right account in a hidden browser and says which step breaks. Run it the evening before, with everything running.",
    rehearsalRun: "Run the rehearsal",
    rehearsalRunning: (n) => `Running (${n} pages, a few minutes)…`,
    rehearsalDone: (ok, bad, d) => `${ok} page(s) OK, ${bad} broken — ${d}`,
    step: "Step",
    reason: "Problem",
    shot: "Screenshot",
    recStart: "Record the screen",
    recStop: "Stop and keep",
    recOn: "Recording…",
    recSaved: (n) => `Video kept: ${n}`,
    videos: "Backup videos",
    shots: "Screenshots",
    noVideos: "No video yet: record one with 'Record the screen'.",
    why: "Why does it not work?",
    changes: "What changed?",
    help: "Help",
    whyRun: "Check everything",
    whyReport: "Write the health report",
    checking: "Checking…",
    allGood: "All good: nothing to fix.",
    problems: (n) => `${n} problem(s) found. Start with the first one.`,
    checkedAt: (s, d) => `Checked at ${d} in ${s} s.`,
    byHand: "By hand:",
    reportWritten: (p) => `Report written: ${p}`,
    sinceLast: "Since the last time everything worked",
    sinceYesterday: "Since yesterday",
    markGood: "Mark the current state as good",
    noGood: "No 'good state' recorded yet: it is saved by itself when everything is green (or click 'Mark the current state as good').",
    since: (d) => `Compared with the state of ${d}.`,
    noChange: "Nothing changed since.",
    marked: "Current state saved as good.",
    helpErrors: "Known errors",
    helpRecipes: "Recipes",
    helpSearch: "Search the docs",
    helpCommands: "Commands",
    filterErrors: "Filter…",
    seenNow: "Seen in the logs now",
    allErrors: "All known errors",
    errorsFile: "Add your own in tools/control/data/errors.local.json (same format as errors.json).",
    noneSeen: "No known error in the logs.",
    searchDocs: "Search README, docs, atlas…",
    close: "Close",
    commandsHint: "Every command the panel runs. Click to copy.",
    piece: "Piece",
    what: "What",
    folder: "Folder",
    command: "Command",
    run: "Run",
    danger: "deletes or replaces data",
    typeWord: (word) => `To go on, type ${word}`,
    restoreText: "Put the demo database back to the snapshot (data/demo-snapshot.dump). Everything changed since is lost. The panel first saves the current state.",
    seedText: "Delete all data and build the demo world again. The panel first saves the current state. It takes a few minutes.",
    stashText: "Set these files aside with git stash? They come back with 'git stash pop'.",
    needs: "Needs",
    breaks: "Without it",
    status: { fail: "Problem", warn: "Warning", info: "Info", ok: "OK" },
    noHits: "Nothing found.",
    ignore: "Ignore (already fixed)",
    stage: "Three-actor stage",
    stageHint: "The stage shows the three actors: the buyer on the phone, the store and the moderator on the website. Open it here or on the projector, then drive it from this page.",
    stageOpen: "Open the stage on this screen",
    stageProjector: "Open on the projector",
    stagePlay: "Play (sign the three in)",
    stagePlace: "Place the phone again",
    stageClose: "Close the stage",
    stageBar: "Hide the stage bar",
    buyer: "Buyer",
    store: "Store",
    moderator: "Moderator",
    equal: "All equal",
    stageKeys: "On this page, the keys 1, 2, 3 and 0 move the stage focus.",
    ribbonTitle: "What passes between the three",
    oneScreen: "Only one screen found: plug in the projector to use it.",
    screens: (n) => `${n} screens found.`,
    panel: "Panel",
    dashboard: "Dashboard",
    logs: "Logs",
    journal: "Panel actions",
    startAll: "Start everything",
    stopAll: "Stop everything",
    presets: "Presets",
    devMode: "Website in development mode (auto reload)",
    expoOffline: "Expo without internet (--offline)",
    search: "Search…",
    errorsOnly: "Errors only",
    hideHealth: "Hide health checks",
    follow: "Follow",
    copy: "Copy",
    copied: "Copied.",
    logHint: "Since the piece last started. Error lines are red.",
    journalHint: "Every action the panel ran, newest first (file tools/control/var/journal.jsonl).",
    when: "When",
    action: "Action",
    result: "Result",
    cancel: "Cancel",
    confirm: "Confirm",
    theme: "Theme",
    start: "Start",
    stop: "Stop",
    restart: "Restart",
    seeLogs: "Logs",
    port: "Port",
    cpu: "CPU",
    ram: "RAM",
    uptime: "Up",
    states: {
      running: "Running",
      starting: "Starting…",
      building: "Building the website (≈ 3 min)…",
      stopped: "Stopped",
      error: "Error",
      external: "Started outside the panel",
    },
    dockerAsleep: "Docker asleep",
    reversed: "adb reverse done",
    reverse: "adb reverse",
    level: { error: "Error", warn: "Warning", info: "Info" },
    branch: "Branch",
    dirty: (n) => `${n} uncommitted file(s)`,
    mem: "Free RAM",
    disk: "Free disk",
    battery: "Battery",
    migration: "Migration",
    outbox: "Outbox",
    pending: "waiting",
    failed: "failed",
    busy: "A sequence of actions is already running.",
    portBusy: (p, o) => `Port ${p} is already taken${o ? ` by ${o}` : ""}.`,
    done: "Done.",
    failedMsg: "Failed.",
    progressDone: "Finished",
    progressFailed: "Stopped on an error",
    notYet: "not yet",
    stopAllConfirm: "Stop everything, including the database, Redis and storage?",
    unknownDb: "unknown",
    upToDate: "up to date",
    behind: (n) => `${n} behind`,
    panelLog: "Panel",
  },
};

const store = {
  get(key, fallback) {
    try {
      return localStorage.getItem(key) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      return;
    }
  },
};

let lang = store.get("panel.lang", "fr") === "en" ? "en" : "fr";
let state = null;
let view = "dashboard";
const cards = new Map();
const log = { piece: "api", offset: -1, text: "" };

const $ = (id) => document.getElementById(id);
const w = () => WORDS[lang];
const pick = (obj) => (obj && typeof obj === "object" ? (obj[lang] ?? obj.fr ?? "") : (obj ?? ""));

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

function panelToken() {
  try {
    return sessionStorage.getItem("panel.token") || "";
  } catch {
    return "";
  }
}

async function unlockDialog() {
  const pin = prompt(lang === "fr" ? "Panneau verrouillé : tapez le PIN" : "Panel locked: type the PIN");
  if (!pin) return false;
  const res = await fetch("/api/safety/unlock", { method: "POST", headers: { "Content-Type": "application/json", "X-Panel": "1" }, body: JSON.stringify({ pin }) }).then((r) => r.json());
  if (!res.ok) {
    toast(lang === "fr" ? "PIN faux." : "Wrong PIN.", true);
    return false;
  }
  try {
    sessionStorage.setItem("panel.token", res.token);
  } catch {
    return true;
  }
  return true;
}

async function api(path, body, retried = false) {
  const opts = body === undefined ? { headers: { "X-Panel-Token": panelToken() } } : { method: "POST", headers: { "Content-Type": "application/json", "X-Panel": "1", "X-Panel-Token": panelToken() }, body: JSON.stringify(body) };
  const res = await fetch(path, opts);
  if (res.status === 423 && !retried && (await unlockDialog())) return api(path, body, true);
  if (!res.ok && res.status !== 200) throw new Error(`${res.status}`);
  return res.json();
}

function toast(text, bad = false) {
  const t = $("toast");
  t.textContent = text;
  t.className = bad ? "toast bad" : "toast";
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), 6000);
}

function confirmBox(text) {
  const d = $("confirm");
  $("confirm-text").textContent = text;
  return new Promise((resolve) => {
    d.addEventListener("close", () => resolve(d.returnValue === "yes"), { once: true });
    d.showModal();
  });
}

function applyWords() {
  document.documentElement.lang = lang;
  for (const node of document.querySelectorAll("[data-i18n]")) node.textContent = w()[node.dataset.i18n];
  for (const node of document.querySelectorAll("[data-i18n-placeholder]")) node.placeholder = w()[node.dataset.i18nPlaceholder];
  for (const node of document.querySelectorAll("[data-i18n-aria]")) node.setAttribute("aria-label", w()[node.dataset.i18nAria]);
  $("lang").textContent = lang === "fr" ? "EN" : "FR";
  cards.clear();
  $("cards").replaceChildren();
  for (const tab of screenTabs) {
    const b = document.querySelector(`.tabs [data-view="${tab.id}"]`);
    if (b) b.textContent = pick(tab.label);
    const mod = screenMods[tab.id];
    if (mod && mod.refresh && view === tab.id) mod.refresh();
  }
  if (state) render();
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  store.set("panel.theme", theme);
}

function fmtUptime(s) {
  if (!s && s !== 0) return "–";
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)}`;
}

const gb = (n) => (n ? `${(n / 1024 ** 3).toFixed(1)} GB` : "–");

async function act(promise, okText) {
  try {
    const res = await promise;
    if (res && res.ok === false) {
      if (res.error === "busy") toast(w().busy, true);
      else if (res.error === "port_busy") {
        const o = res.owner ? `${res.owner.name} (pid ${res.owner.pid ?? "?"})` : "";
        toast(w().portBusy(res.port, o), true);
      } else toast(`${w().failedMsg} ${res.error || res.detail || ""}`.trim(), true);
    } else if (okText) toast(okText);
    await refresh();
    return res;
  } catch (e) {
    toast(`${w().failedMsg} ${e.message}`, true);
    return null;
  }
}

function card(piece) {
  let c = cards.get(piece.key);
  if (!c) {
    const light = el("span", { class: "light" });
    const title = el("h2", { text: pick(piece.name) });
    const help = el("button", { class: "ghost small", type: "button", "aria-expanded": "false", text: "?" });
    const stateLine = el("div", { class: "state" });
    const facts = el("div", { class: "facts" });
    const about = el(
      "div",
      { class: "about", hidden: true },
      el("p", { text: pick(piece.about) }),
      piece.needs && piece.needs.length ? el("p", {}, el("strong", { text: `${w().needs}${lang === "fr" ? " : " : ": "}` }), piece.needs.join(", ")) : null,
      piece.breaks ? el("p", {}, el("strong", { text: `${w().breaks}${lang === "fr" ? " : " : ": "}` }), pick(piece.breaks)) : null,
    );
    const start = el("button", { class: "small", type: "button", text: w().start, onclick: () => act(api(`/api/piece/${piece.key}/start`, {})) });
    const stop = el("button", { class: "small", type: "button", text: w().stop, onclick: () => act(api(`/api/piece/${piece.key}/stop`, {})) });
    const restart = el("button", { class: "small", type: "button", text: w().restart, onclick: () => act(api(`/api/piece/${piece.key}/restart`, {})) });
    const logs = el("button", { class: "small", type: "button", text: w().seeLogs, onclick: () => openLogs(piece.key) });
    const extra = el("span");
    help.addEventListener("click", () => {
      about.hidden = !about.hidden;
      help.setAttribute("aria-expanded", String(!about.hidden));
    });
    const node = el(
      "article",
      { class: "card" },
      el("div", { class: "card-head" }, light, title, help),
      stateLine,
      facts,
      about,
      el("div", { class: "card-actions" }, start, stop, restart, logs, extra),
    );
    c = { node, light, stateLine, facts, start, stop, restart, extra };
    cards.set(piece.key, c);
    $("cards").append(node);
  }
  const st = piece.state || "stopped";
  c.node.className = `card ${st === "error" ? "error" : ""}`;
  c.light.className = `light ${st}`;
  let text = w().states[st] || st;
  if (piece.reason === "docker_asleep") text = `${w().states.stopped} · ${w().dockerAsleep}`;
  if (st === "external" && piece.owner) text += ` · ${piece.owner.name} (pid ${piece.owner.pid ?? "?"})`;
  if (st === "error" && piece.exit !== undefined && piece.exit !== null) text += ` · exit ${piece.exit}`;
  if (piece.key === "emulator" && piece.reversed) text += ` · ${w().reversed}`;
  c.stateLine.textContent = text;
  const facts = [
    [w().port, piece.port ?? "–"],
    [w().cpu, piece.cpu ?? "–"],
    [w().ram, piece.ram ?? "–"],
    [w().uptime, piece.kind === "docker" ? shortStatus(piece.uptime) : fmtUptime(piece.uptime_s)],
  ];
  c.facts.replaceChildren(...facts.map(([k, v]) => el("div", {}, el("span", { text: k }), el("span", { text: String(v) }))));
  const on = ["running", "starting", "building", "error"].includes(st) && !(piece.kind === "proc" && !piece.pid && st === "error");
  c.start.disabled = on || st === "external";
  c.stop.disabled = !on;
  c.restart.disabled = !on;
  if (piece.key === "emulator") {
    if (!c.reverseBtn) {
      c.reverseBtn = el("button", { class: "small", type: "button", text: w().reverse, onclick: () => act(api("/api/fix", { action: "reverse" }), w().done) });
      c.extra.append(c.reverseBtn);
    }
    c.reverseBtn.disabled = st !== "running";
  }
}

function shortStatus(s) {
  if (!s) return "–";
  return String(s).replace(/\s*\(.*\)$/, "").replace(/^Up\s+/i, "");
}

function renderWarnings() {
  const box = $("warnings");
  const items = (state.warnings || []).map((wa) => {
    const lvlClass = wa.level === "warn" ? "warn-level" : wa.level;
    const fix = wa.fix
      ? el("button", {
          class: wa.level === "error" ? "primary small" : "small",
          type: "button",
          text: pick(wa.fix.label),
          onclick: async () => {
            if (wa.fix.action === "logs") return openLogs(wa.fix.arg);
            runAction(wa.fix);
          },
        })
      : null;
    return el("div", { class: `warn ${lvlClass}`, "data-id": wa.id }, el("span", { class: "lvl", text: w().level[wa.level] }), el("span", { class: "txt", text: pick(wa.text) }), fix);
  });
  box.replaceChildren(...items);
}

function renderPresets() {
  const box = $("presets");
  if (box.childElementCount) return;
  for (const [key, p] of Object.entries(state.presets)) {
    box.append(el("button", { type: "button", class: key === "jury" ? "primary" : "", text: pick(p.name), onclick: () => act(api(`/api/run/${key}`, {})) }));
  }
}

function renderProgress() {
  const p = state.progress;
  const box = $("progress");
  if (!p || !p.steps || !p.steps.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const title = p.running ? pick(p.title) : `${pick(p.title)} · ${p.ok ? w().progressDone : w().progressFailed}`;
  box.replaceChildren(
    el("h3", { text: title }),
    el("ol", {}, p.steps.map((s) => el("li", { class: s.state, title: s.detail || "", text: pick(s.label) }))),
  );
}

function renderSys() {
  const s = state.system || {};
  const m = s.migrations || {};
  const mig = m.known ? `${m.current || "–"} (${m.behind ? w().behind(m.behind) : w().upToDate})` : w().unknownDb;
  const ob = s.outbox ? `${s.outbox.pending} ${w().pending} · ${s.outbox.failed} ${w().failed}` : "–";
  const chips = [
    `${w().mem}: ${gb(s.mem_available)}`,
    `${w().disk}: ${gb(s.disk_free)}`,
    s.battery !== null && s.battery !== undefined ? `${w().battery}: ${s.battery}%` : null,
    `${w().migration}: ${mig}`,
    `${w().outbox}: ${ob}`,
  ].filter(Boolean);
  $("sysline").replaceChildren(...chips.map((t) => el("span", { class: "chip mono", text: t })));
  $("branch").textContent = `${w().branch}: ${s.branch || "–"}`;
  $("branch").title = state.root;
  const dirty = $("dirty");
  dirty.hidden = !s.dirty;
  dirty.textContent = s.dirty ? w().dirty(s.dirty) : "";
  $("opt-dev").checked = state.settings.website_mode === "dev";
  $("opt-offline").checked = !!state.settings.expo_offline;
}

function renderLogPicker() {
  const sel = $("log-piece");
  if (sel.childElementCount) return;
  for (const p of state.pieces) sel.append(el("option", { value: p.key, text: pick(p.name) }));
  sel.value = log.piece;
}

function render() {
  renderWarnings();
  renderPresets();
  renderProgress();
  for (const p of state.pieces) card(p);
  renderSys();
  renderLogPicker();
}

async function refresh() {
  try {
    state = await api("/api/state");
    render();
  } catch {
    return;
  }
}

function openLogs(key) {
  log.piece = key;
  log.offset = -1;
  log.text = "";
  $("log-piece").value = key;
  show("logs");
  pollLog();
}

const ERR = /(error|exception|traceback|failed|fatal|critical|refused|cannot|eaddrinuse|etimedout)/i;
const WRN = /(warn|deprecat|retry)/i;
const HEALTH = /(\/health\/live|\/status HTTP|GET \/ HTTP\/1\.1" 200)/;

function renderLog() {
  const q = $("log-search").value.trim().toLowerCase();
  const onlyErr = $("log-errors").checked;
  const hideHealth = $("log-health").checked;
  const frag = document.createDocumentFragment();
  const lines = log.text.split("\n");
  const start = Math.max(0, lines.length - 4000);
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    if (q && !line.toLowerCase().includes(q)) continue;
    if (hideHealth && HEALTH.test(line)) continue;
    const isErr = ERR.test(line);
    if (onlyErr && !isErr) continue;
    const cls = line.startsWith("===== panel start") ? "mark" : isErr ? "err" : WRN.test(line) ? "wrn" : "";
    const span = el("span", { class: cls || undefined });
    if (q) {
      const idx = line.toLowerCase().indexOf(q);
      span.append(line.slice(0, idx), el("mark", { text: line.slice(idx, idx + q.length) }), line.slice(idx + q.length));
    } else span.textContent = line;
    frag.append(span, "\n");
  }
  const box = $("log");
  box.replaceChildren(frag);
  if ($("log-follow").checked) box.scrollTop = box.scrollHeight;
}

async function pollLog() {
  if (view !== "logs") return;
  try {
    const res = await api(`/api/logs/${log.piece}?offset=${log.offset}`);
    if (res.replace) log.text = res.text;
    else log.text += res.text;
    if (log.text.length > 2_000_000) log.text = log.text.slice(-1_500_000);
    log.offset = res.offset;
    if (res.replace || res.text) renderLog();
  } catch {
    return;
  }
}

async function renderJournal() {
  const rows = await api("/api/journal");
  $("journal").replaceChildren(
    ...rows.map((r) =>
      el(
        "tr",
        {},
        el("td", { class: "mono", text: r.at.replace("T", " ").slice(0, 19) }),
        el("td", { text: r.action }),
        el("td", { class: r.ok ? "" : "bad", text: r.result + (r.detail ? ` — ${r.detail.slice(-240)}` : "") }),
      ),
    ),
  );
}


function typedConfirm(text, word) {
  const d = $("typed");
  $("typed-text").textContent = text;
  $("typed-hint").textContent = w().typeWord(word);
  const input = $("typed-input");
  input.value = "";
  $("typed-ok").disabled = true;
  input.oninput = () => ($("typed-ok").disabled = input.value.trim() !== word);
  return new Promise((resolve) => {
    d.addEventListener("close", () => resolve(d.returnValue === "yes" && input.value.trim() === word), { once: true });
    d.showModal();
    input.focus();
  });
}

async function runAction(a) {
  if (!a) return null;
  const type = a.type || a.action;
  const arg = a.arg ?? null;
  if (a.confirm && !(await confirmBox(pick(a.confirm)))) return null;
  if (type === "preset") return act(api(`/api/run/${arg}`, {}));
  if (["start", "stop", "restart"].includes(type) && arg) return act(api(`/api/piece/${arg}/${type}`, {}), w().done);
  if (type === "stop_all") return (await confirmBox(w().stopAllConfirm)) ? act(api("/api/stop-all", {})) : null;
  if (type === "diagnose") {
    show("why");
    return runDiagnosis();
  }
  if (type === "open_stage") return act(api("/api/stage/window", { target: "auto" }));
  if (type === "logs") return openLogs(arg);
  if (type === "restore" || type === "seed") {
    const word = type === "restore" ? "RESTAURER" : "EFFACER";
    if (!(await typedConfirm(type === "restore" ? w().restoreText : w().seedText, word))) return null;
    toast(w().checking);
    return act(api("/api/fix", { action: type, confirm: word }), w().done);
  }
  return act(api("/api/fix", { action: type, arg }), w().done);
}

function fixButton(f, primary = false) {
  if (!f) return null;
  return el("button", { class: primary ? "primary small" : "small", type: "button", text: pick(f.label) || w().run, onclick: () => runAction(f) });
}

function richText(text) {
  const parts = String(text || "").split(/(`[^`]+`)/);
  return parts.map((p) => (p.startsWith("`") && p.endsWith("`") ? el("code", { class: "mono copy", title: w().copy, text: p.slice(1, -1), onclick: () => copyText(p.slice(1, -1)) }) : p));
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast(w().copied);
  } catch {
    toast(text);
  }
}

async function runDiagnosis() {
  $("why-run").disabled = true;
  $("why-verdict").textContent = w().checking;
  $("why-list").replaceChildren();
  try {
    const res = await api("/api/diagnose", {});
    renderDiagnosis(res);
  } finally {
    $("why-run").disabled = false;
  }
}

function renderDiagnosis(res) {
  if (!res || !res.checks) return;
  $("why-verdict").textContent = res.ok ? w().allGood : w().problems(res.problems);
  $("why-verdict").className = `verdict ${res.ok ? "good" : "bad"}`;
  $("why-when").textContent = w().checkedAt(res.seconds, new Date(res.at * 1000).toTimeString().slice(0, 5));
  let firstFix = true;
  $("why-list").replaceChildren(
    ...res.checks.map((c) => {
      const btn = c.status === "fail" || c.status === "warn" ? fixButton(c.fix, firstFix && c.status === "fail") : null;
      if (btn && c.status === "fail") firstFix = false;
      return el(
        "li",
        { class: `check ${c.status}` },
        el("span", { class: "st", text: w().status[c.status] }),
        el(
          "div",
          { class: "body" },
          el("strong", { text: pick(c.label) }),
          el("p", {}, ...richText(pick(c.cause))),
          c.line ? el("code", { class: "mono line", text: c.line }) : null,
          c.manual && c.status !== "ok" ? el("p", { class: "manual" }, el("span", { text: `${w().byHand} ` }), ...richText(pick(c.manual))) : null,
        ),
        el("div", { class: "acts" }, btn, c.piece ? el("button", { class: "small ghost", type: "button", text: w().ignore, onclick: async () => {
          await api("/api/help/seen", { piece: c.piece });
          runDiagnosis();
        } }) : null),
      );
    }),
  );
}

async function writeReport() {
  const res = await api("/api/report", {});
  if (res.ok) {
    toast(w().reportWritten(res.path));
    $("why-report-text").textContent = res.text;
    $("why-report-text").hidden = false;
  }
}

async function renderChanges() {
  const mode = document.querySelector('input[name="since"]:checked').value;
  const res = await api(`/api/changes?mode=${mode}`);
  if (res.none) {
    $("changes-since").textContent = w().noGood;
    $("changes-list").replaceChildren();
    return;
  }
  $("changes-since").textContent = w().since(new Date(res.since * 1000).toLocaleString(lang === "fr" ? "fr-FR" : "en-GB"));
  if (!res.items.length) {
    $("changes-list").replaceChildren(el("li", { class: "check ok" }, el("span", { class: "st", text: w().status.ok }), el("div", { class: "body", text: w().noChange })));
    return;
  }
  $("changes-list").replaceChildren(
    ...res.items.map((it) => {
      let btn = null;
      if (it.undo) {
        btn = el("button", {
          class: "small",
          type: "button",
          text: pick(it.undo.label),
          onclick: async () => {
            if (it.undo.action === "stash") {
              if (!(await confirmBox(w().stashText))) return;
              await act(api("/api/changes/undo", { action: "stash", files: it.detail }), w().done);
            } else if (it.undo.action === "setting") {
              await act(api("/api/changes/undo", { action: "setting", arg: it.undo.arg, mode }), w().done);
            } else await runAction({ type: it.undo.action });
            renderChanges();
          },
        });
      }
      return el(
        "li",
        { class: "check warn" },
        el("span", { class: "st", text: it.kind }),
        el(
          "div",
          { class: "body" },
          el("strong", { text: pick(it.title) }),
          it.detail && it.detail.length ? el("ul", { class: "detail mono" }, it.detail.map((d) => el("li", { text: d }))) : null,
          it.manual ? el("p", { class: "manual" }, ...richText(pick(it.manual))) : null,
        ),
        btn,
      );
    }),
  );
}

let helpSub = "errors";
let errorsCache = [];

function errorItem(e, line) {
  return el(
    "li",
    { class: `check ${line ? "warn" : "info"}`, "data-text": `${e.id} ${pick(e.title)} ${pick(e.means)}`.toLowerCase() },
    el("span", { class: "st mono", text: (e.pieces || []).join(" ") }),
    el(
      "div",
      { class: "body" },
      el("strong", { text: pick(e.title) }),
      el("p", { text: pick(e.means) }),
      line ? el("code", { class: "mono line", text: line }) : null,
      e.manual ? el("p", { class: "manual" }, el("span", { text: `${w().byHand} ` }), ...richText(pick(e.manual))) : null,
    ),
    e.fix ? fixButton({ action: e.fix.action, arg: e.fix.arg, label: { fr: "Réparer", en: "Fix" }, confirm: e.fix.action === "free_port" ? { fr: "Arrêter le programme qui tient ce port ?", en: "Stop the program holding this port?" } : null }) : null,
  );
}

async function renderHelp() {
  for (const b of document.querySelectorAll(".subtabs button")) b.setAttribute("aria-pressed", String(b.dataset.sub === helpSub));
  for (const s of document.querySelectorAll("#view-help .sub")) s.hidden = s.id !== `sub-${helpSub}`;
  if (helpSub === "errors") {
    const [all, seen] = await Promise.all([api("/api/help/errors"), api("/api/help/matches")]);
    errorsCache = all;
    $("err-seen").replaceChildren(...(seen.length ? seen.map((h) => errorItem(h.entry, `${h.piece}: ${h.line}`)) : [el("li", { class: "hint", text: w().noneSeen })]));
    $("err-all").replaceChildren(...all.map((e) => errorItem(e)));
    filterErrors();
  }
  if (helpSub === "recipes") {
    const list = await api("/api/help/recipes");
    $("recipes").replaceChildren(
      ...list.map((r) =>
        el(
          "details",
          { class: "recipe" },
          el("summary", {}, el("strong", { text: pick(r.title) }), el("span", { class: "hint", text: ` — ${pick(r.when)}` })),
          el(
            "ol",
            {},
            r.steps.map((s) =>
              el(
                "li",
                { class: s.danger ? "danger" : "" },
                el("span", { text: pick(s.text) }),
                s.danger ? el("span", { class: "tag", text: w().danger }) : null,
                s.command ? el("code", { class: "mono copy", title: w().copy, text: s.command, onclick: () => copyText(s.command) }) : null,
                s.action ? el("button", { class: "small", type: "button", text: w().run, onclick: () => runAction(s.action) }) : null,
              ),
            ),
          ),
        ),
      ),
    );
  }
  if (helpSub === "commands") {
    const list = await api("/api/help/commands");
    $("commands").replaceChildren(
      ...list.map((c) => el("tr", {}, el("td", { text: pick(c.group) }), el("td", { text: c.label }), el("td", { class: "mono", text: c.cwd }), el("td", {}, el("code", { class: "mono copy", text: c.cmd, onclick: () => copyText(c.cmd) })))),
    );
  }
}

function filterErrors() {
  const q = $("err-filter").value.trim().toLowerCase();
  for (const li of $("err-all").children) li.hidden = q && !li.dataset.text.includes(q);
}

let searchTimer = null;
async function searchDocs() {
  const q = $("doc-q").value.trim();
  if (q.length < 2) return $("doc-hits").replaceChildren();
  const hits = await api(`/api/help/search?q=${encodeURIComponent(q)}`);
  $("doc-hits").replaceChildren(
    ...(hits.length
      ? hits.map((h) => el("li", {}, el("button", { class: "ghost hit", type: "button", onclick: () => openDoc(h.path, h.line) }, el("span", { class: "mono", text: `${h.path}:${h.line}` }), el("span", { text: h.text }))))
      : [el("li", { class: "hint", text: w().noHits })]),
  );
}

async function openDoc(path, line) {
  const d = await api(`/api/help/doc?path=${encodeURIComponent(path)}`);
  if (!d.text) return;
  $("doc-view").hidden = false;
  $("doc-path").textContent = `${path}:${line}`;
  const lines = d.text.split("\n");
  $("doc-text").replaceChildren(...lines.map((l, i) => el("span", { class: i + 1 === line ? "here" : undefined, id: `L${i + 1}`, text: `${l}\n` })));
  const target = $("doc-text").children[line - 1];
  if (target) target.scrollIntoView({ block: "center" });
}

let demoSub = "script";
let wallSince = Date.now() / 1000 - 3600;
const wallItems = [];
let timer = { start: null, acc: 0, id: null };
let notesTimer = null;
let recorder = null;

function timerText() {
  const ms = timer.acc + (timer.start ? Date.now() - timer.start : 0);
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function tickTimer() {
  $("timer").textContent = timerText();
}

async function openAs(key, page) {
  const res = await api(`/api/demo/open?key=${encodeURIComponent(key)}${page ? `&page=${encodeURIComponent(page)}` : ""}`);
  window.open(res.url, "_blank", "noopener");
}

async function renderScript() {
  const data = await api("/api/demo/script");
  if (document.activeElement !== $("notes")) $("notes").value = data.notes;
  const progress = data.progress || {};
  $("script").replaceChildren(
    ...data.sections.map((sec, i) => {
      const done = sec.items.filter((it) => progress[it.id]).length;
      return el(
        "details",
        { class: "recipe", open: i === 1 ? true : undefined },
        el("summary", {}, el("strong", { text: sec.title }), el("span", { class: "hint", text: ` — ${done}/${sec.items.length}` })),
        el(
          "ol",
          { class: "script-items" },
          sec.items.map((it) => {
            const box = el("input", { type: "checkbox", checked: progress[it.id] ? true : undefined, "aria-label": it.title });
            box.addEventListener("change", async () => {
              await api("/api/demo/progress", { id: it.id, done: box.checked });
            });
            return el(
              "li",
              { class: progress[it.id] ? "done" : "" },
              box,
              el("span", { class: "num mono", text: it.number }),
              el("details", { class: "item" }, el("summary", { text: it.title }), el("p", { class: "hint", text: it.summary })),
              it.phone ? el("span", { class: "tag phone", text: w().phoneScene }) : null,
              ...it.personas.map((k) => el("button", { class: "small", type: "button", title: `${w().openAs} ${k}`, text: k, onclick: () => openAs(k, it.pages[0]) })),
              ...it.pages.slice(0, 3).map((pg) => el("code", { class: "mono copy", text: pg, onclick: () => copyText(pg) })),
            );
          }),
        ),
      );
    }),
  );
}

async function renderScenes() {
  const data = await api("/api/demo/scenes");
  window.__scenes = data;
  $("scenes").replaceChildren(
    ...(data.items.length
      ? data.items.map((sc) =>
          el(
            "li",
            { class: `check ${sc.id === data.current ? "ok" : "info"}` },
            el("span", { class: "st mono", text: sc.id === data.current ? w().current : sc.id.slice(0, 2) }),
            el("div", { class: "body" }, el("strong", { text: sc.name }), el("p", { class: "hint", text: `${new Date(sc.at * 1000).toLocaleString(lang === "fr" ? "fr-FR" : "en-GB")} · ${sc.migration || ""}${sc.note ? ` · ${sc.note}` : ""}` })),
            el(
              "div",
              { class: "acts" },
              el("button", { class: "small", type: "button", text: w().sceneGo, onclick: () => jumpScene(sc) }),
              el("button", {
                class: "small ghost",
                type: "button",
                text: w().sceneDelete,
                onclick: async () => {
                  if (await confirmBox(w().sceneDeleteText(sc.name))) {
                    await act(api("/api/demo/scene/delete", { id: sc.id }), w().done);
                    renderScenes();
                  }
                },
              }),
            ),
          ),
        )
      : [el("li", { class: "hint", text: w().noScenes })]),
  );
}

async function jumpScene(sc) {
  if (!(await typedConfirm(w().sceneJumpText(sc.name), "SCENE"))) return;
  toast(w().checking);
  await act(api("/api/demo/scene/jump", { id: sc.id, confirm: "SCENE" }), w().done);
  renderScenes();
}

function stepScene(delta) {
  const data = window.__scenes;
  if (!data || !data.items.length) return;
  const i = data.items.findIndex((s) => s.id === data.current);
  const next = data.items[Math.min(data.items.length - 1, Math.max(0, (i < 0 ? 0 : i + delta)))];
  if (next && next.id !== data.current) jumpScene(next);
}

async function renderShortcuts() {
  const [claims, opts] = await Promise.all([api("/api/demo/claims"), api("/api/demo/story-options")]);
  $("claims-wait").replaceChildren(
    ...(claims.length
      ? claims.map((c) =>
          el(
            "li",
            { class: "check info" },
            el("span", { class: "st mono", text: c.case || c.id.slice(0, 8) }),
            el("div", { class: "body" }, el("strong", { text: c.title }), el("p", { class: "hint", text: c.deadline ? `→ ${c.deadline} UTC` : "" })),
            el(
              "div",
              { class: "acts" },
              el("button", { class: "small", type: "button", text: w().skipPassed, onclick: async () => { await act(api("/api/demo/skip", { id: c.id, when: "passed" }), w().done); renderShortcuts(); } }),
              el("button", { class: "small", type: "button", text: w().skipSoon, onclick: async () => { await act(api("/api/demo/skip", { id: c.id, when: "soon" }), w().done); renderShortcuts(); } }),
            ),
          ),
        )
      : [el("li", { class: "hint", text: w().noClaims })]),
  );
  const buyers = opts.personas.filter((p) => p.kind === "buyer");
  $("story-buyer").replaceChildren(...buyers.map((p) => el("option", { value: p.key, text: p.label })));
  $("story-stores").replaceChildren(...opts.stores.map((u) => el("option", { value: u })));
  $("story-photo").replaceChildren(...opts.photos.map((f) => el("option", { value: f, text: f })));
}

async function sendStory(e) {
  e.preventDefault();
  const res = await act(
    api("/api/demo/story", {
      buyer: $("story-buyer").value,
      target: $("story-target").value,
      title: $("story-title").value,
      text: $("story-text").value,
      photo: $("story-photo").value,
    }),
  );
  if (res && res.ok) toast(w().storyDone(res.status || "submitted"));
}

async function pollWall() {
  if (view !== "demo" || demoSub !== "wall") return;
  try {
    const list = await api(`/api/demo/wall?since=${wallSince}`);
    if (list.length) {
      wallSince = Math.max(wallSince, ...list.map((m) => m.at));
      wallItems.unshift(...list);
      wallItems.length = Math.min(wallItems.length, 200);
    }
    $("wall").replaceChildren(
      ...(wallItems.length
        ? wallItems.map((m) => el("li", {}, el("span", { class: "mono", text: new Date(m.at * 1000).toTimeString().slice(0, 8) }), el("span", { class: `chan ${m.channel}`, text: m.channel }), el("strong", { text: m.to }), el("span", { text: m.text })))
        : [el("li", { class: "hint", text: w().wallEmpty })]),
    );
  } catch {
    return;
  }
}

async function renderRehearsal() {
  const data = await api("/api/demo/rehearsal");
  $("rehearsal-run").disabled = !!data.running;
  if (data.running) $("rehearsal-state").textContent = w().rehearsalRunning("…");
  else if (data.results) {
    const bad = data.results.filter((r) => !r.ok).length;
    $("rehearsal-state").textContent = w().rehearsalDone(data.results.length - bad, bad, new Date(data.at * 1000).toLocaleString(lang === "fr" ? "fr-FR" : "en-GB"));
  }
  const rows = (data.results || []).slice().sort((a, b) => Number(a.ok) - Number(b.ok));
  $("rehearsal").replaceChildren(
    ...rows.map((r) =>
      el(
        "tr",
        {},
        el("td", { class: r.ok ? "" : "bad", text: r.ok ? "OK" : "✕" }),
        el("td", { text: r.label }),
        el("td", { class: r.ok ? "" : "bad", text: r.reason || (r.consoleErrors && r.consoleErrors.length ? `console: ${r.consoleErrors[0]}` : "") }),
        el("td", {}, el("a", { href: r.screenshot, target: "_blank", rel: "noopener", text: "png" })),
      ),
    ),
  );
  if (data.running) setTimeout(() => view === "demo" && demoSub === "rehearsal" && renderRehearsal(), 4000);
}

async function renderPlanB() {
  const data = await api("/api/demo/planb");
  $("pres-link").hidden = !data.presentation;
  $("videos").replaceChildren(
    ...(data.videos.length
      ? data.videos.map((v) => el("li", {}, el("strong", { text: v.name }), v.url ? el("video", { src: v.url, controls: true, preload: "metadata" }) : el("span", { class: "mono", text: v.path })))
      : [el("li", { class: "hint", text: w().noVideos })]),
  );
  $("shots").replaceChildren(...data.shots.map((s) => el("a", { href: s.url, target: "_blank", rel: "noopener" }, el("img", { src: s.url, alt: s.name, loading: "lazy" }))));
}

async function startRecording() {
  let stream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
  } catch {
    return;
  }
  const chunks = [];
  recorder = new MediaRecorder(stream, { mimeType: "video/webm" });
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    const blob = new Blob(chunks, { type: "video/webm" });
    const res = await fetch("/api/demo/recording", { method: "POST", headers: { "Content-Type": "video/webm", "X-Panel": "1" }, body: blob }).then((r) => r.json());
    $("rec-state").textContent = res.ok ? w().recSaved(res.name) : w().failedMsg;
    $("rec-start").disabled = false;
    $("rec-stop").disabled = true;
    renderPlanB();
  };
  stream.getVideoTracks()[0].addEventListener("ended", () => recorder && recorder.state === "recording" && recorder.stop());
  recorder.start(1000);
  $("rec-state").textContent = w().recOn;
  $("rec-start").disabled = true;
  $("rec-stop").disabled = false;
}

function renderDemo() {
  for (const b of document.querySelectorAll("#demo-subs button")) b.setAttribute("aria-pressed", String(b.dataset.dsub === demoSub));
  for (const d of document.querySelectorAll("#view-demo .dsub")) d.hidden = d.id !== `dsub-${demoSub}`;
  if (demoSub === "script") renderScript();
  if (demoSub === "scenes") renderScenes();
  if (demoSub === "shortcuts") renderShortcuts();
  if (demoSub === "wall") pollWall();
  if (demoSub === "rehearsal") renderRehearsal();
  if (demoSub === "planb") renderPlanB();
}

let stageInfo = null;
let ribbonSince = Date.now() / 1000 - 600;
const ribbonItems = [];

const remote = (body) => act(api("/api/stage/remote", body));

async function renderStage() {
  stageInfo = await api("/api/stage");
  const n = stageInfo.monitors.length;
  $("monitors").textContent = n > 1 ? w().screens(n) : w().oneScreen;
  $("stage-projector").disabled = n < 2;
}

async function pollRibbon() {
  if (view !== "stage") return;
  try {
    const list = await api(`/api/stage/events?since=${ribbonSince}`);
    if (!list.length) return;
    ribbonSince = Math.max(ribbonSince, ...list.map((e) => e.at));
    ribbonItems.unshift(...list.reverse());
    ribbonItems.length = Math.min(ribbonItems.length, 40);
    $("ribbon-list").replaceChildren(
      ...ribbonItems.map((e) => el("li", { "data-role": e.role }, el("span", { class: "mono", text: new Date(e.at * 1000).toTimeString().slice(0, 8) }), " ", pick(e.text))),
    );
  } catch {
    return;
  }
}

const screenMods = {};
let screenTabs = [];

function screenCtx() {
  return {
    el,
    api,
    act,
    toast,
    confirmBox,
    typedConfirm,
    pick,
    copyText,
    richText,
    runAction,
    openLogs,
    lang: () => lang,
    t: (fr, en) => (lang === "fr" ? fr : en),
  };
}

async function loadScreenTabs() {
  try {
    screenTabs = await api("/api/screens");
  } catch {
    screenTabs = [];
  }
  const nav = document.querySelector(".tabs");
  const before = nav.querySelector('[data-view="help"]');
  const main = document.querySelector("main");
  for (const tab of screenTabs) {
    if (document.getElementById(`view-${tab.id}`)) continue;
    const btn = el("button", { role: "tab", "data-view": tab.id, "aria-selected": "false", "data-screen": "1", text: pick(tab.label) });
    btn.addEventListener("click", () => show(tab.id));
    nav.insertBefore(btn, before);
    main.append(el("section", { id: `view-${tab.id}`, class: "view", hidden: true }, el("div", { class: "screen-root" })));
  }
}

async function showScreen(id) {
  const root = document.querySelector(`#view-${id} .screen-root`);
  try {
    if (!screenMods[id]) {
      screenMods[id] = await import(`/screens/${id}.js`);
      await screenMods[id].mount(root, screenCtx());
    } else if (screenMods[id].refresh) {
      await screenMods[id].refresh();
    }
  } catch (e) {
    root.replaceChildren(el("p", { class: "verdict bad", text: `${w().failedMsg} ${e.message}` }));
  }
}

function show(name) {
  view = name;
  for (const b of document.querySelectorAll(".tabs button")) b.setAttribute("aria-selected", String(b.dataset.view === name));
  for (const v of document.querySelectorAll(".view")) v.hidden = v.id !== `view-${name}`;
  if (name === "journal") renderJournal();
  if (name === "logs") pollLog();
  if (screenTabs.some((t) => t.id === name)) showScreen(name);
  if (name === "changes") renderChanges();
  if (name === "demo") renderDemo();
  if (name === "help") renderHelp();
  if (name === "why") api("/api/diagnose/last").then(renderDiagnosis);
  if (name === "stage") {
    renderStage();
    pollRibbon();
  }
}

function wire() {
  for (const b of document.querySelectorAll(".tabs button")) b.addEventListener("click", () => show(b.dataset.view));
  $("lang").addEventListener("click", () => {
    lang = lang === "fr" ? "en" : "fr";
    store.set("panel.lang", lang);
    applyWords();
  });
  $("theme").addEventListener("click", () => applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));
  $("start-all").addEventListener("click", () => act(api("/api/run/site", {})));
  $("stop-all").addEventListener("click", async () => {
    if (await confirmBox(w().stopAllConfirm)) act(api("/api/stop-all", {}));
  });
  $("opt-dev").addEventListener("change", (e) => act(api("/api/settings", { website_mode: e.target.checked ? "dev" : "prod" })));
  $("opt-offline").addEventListener("change", (e) => act(api("/api/settings", { expo_offline: e.target.checked })));
  $("log-piece").addEventListener("change", (e) => openLogs(e.target.value));
  for (const b of document.querySelectorAll("#demo-subs button"))
    b.addEventListener("click", () => {
      demoSub = b.dataset.dsub;
      renderDemo();
    });
  $("timer-go").addEventListener("click", () => {
    if (timer.start) {
      timer.acc += Date.now() - timer.start;
      timer.start = null;
      clearInterval(timer.id);
      $("timer-go").textContent = w().timerStart;
    } else {
      timer.start = Date.now();
      timer.id = setInterval(tickTimer, 500);
      $("timer-go").textContent = w().timerPause;
    }
    tickTimer();
  });
  $("timer-reset").addEventListener("click", () => {
    timer.acc = 0;
    if (timer.start) timer.start = Date.now();
    tickTimer();
  });
  $("notes").addEventListener("input", () => {
    clearTimeout(notesTimer);
    notesTimer = setTimeout(async () => {
      await api("/api/demo/notes", { text: $("notes").value });
      $("notes-state").textContent = w().saved;
    }, 800);
  });
  $("qr-open").addEventListener("click", async () => {
    const res = await api("/api/demo/qr");
    $("qr-url").textContent = res.url;
    if (res.svg) $("qr-img").src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(res.svg)}`;
    else $("qr-url").textContent = `${res.url} — ${w().qrNone}`;
    $("qr-dialog").showModal();
  });
  $("scene-save").addEventListener("click", async () => {
    await act(api("/api/demo/scene/save", { name: $("scene-name").value, note: $("scene-note").value }), w().done);
    $("scene-name").value = "";
    $("scene-note").value = "";
    renderScenes();
  });
  $("scene-prev").addEventListener("click", () => stepScene(-1));
  $("scene-next").addEventListener("click", () => stepScene(1));
  $("story").addEventListener("submit", sendStory);
  $("rehearsal-run").addEventListener("click", async () => {
    const res = await act(api("/api/demo/rehearsal", {}));
    if (res && res.ok) $("rehearsal-state").textContent = w().rehearsalRunning(res.steps);
    setTimeout(renderRehearsal, 2000);
  });
  $("rec-start").addEventListener("click", startRecording);
  $("rec-stop").addEventListener("click", () => recorder && recorder.state === "recording" && recorder.stop());
  $("why-run").addEventListener("click", runDiagnosis);
  $("why-report").addEventListener("click", writeReport);
  for (const r of document.querySelectorAll('input[name="since"]')) r.addEventListener("change", renderChanges);
  $("changes-mark").addEventListener("click", async () => {
    await act(api("/api/changes/record", {}), w().marked);
    renderChanges();
  });
  for (const b of document.querySelectorAll(".subtabs button"))
    b.addEventListener("click", () => {
      helpSub = b.dataset.sub;
      renderHelp();
    });
  $("err-filter").addEventListener("input", filterErrors);
  $("doc-q").addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(searchDocs, 250);
  });
  $("doc-close").addEventListener("click", () => ($("doc-view").hidden = true));
  $("stage-open").addEventListener("click", () => act(api("/api/stage/window", { target: "primary" })));
  $("stage-projector").addEventListener("click", () => act(api("/api/stage/window", { target: "projector" })));
  $("stage-play").addEventListener("click", () => remote({ type: "play" }));
  $("stage-place").addEventListener("click", () => remote({ type: "place" }));
  $("stage-close").addEventListener("click", () => act(api("/api/stage/close", {})));
  $("stage-bar").addEventListener("change", (e) => remote({ type: "bar", hidden: e.target.checked }));
  for (const b of document.querySelectorAll("#focus-remote button")) b.addEventListener("click", () => remote({ type: "focus", n: Number(b.dataset.n) }));
  document.addEventListener("keydown", (e) => {
    if (view !== "stage" || e.target.closest("input, select, textarea")) return;
    if (["0", "1", "2", "3"].includes(e.key)) remote({ type: "focus", n: Number(e.key) });
  });
  $("log-search").addEventListener("input", renderLog);
  $("log-errors").addEventListener("change", renderLog);
  $("log-health").addEventListener("change", renderLog);
  $("log-copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("log").textContent);
      toast(w().copied);
    } catch {
      const r = document.createRange();
      r.selectNodeContents($("log"));
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    }
  });
}

applyTheme(store.get("panel.theme", "dark") === "light" ? "light" : "dark");
wire();
applyWords();
await loadScreenTabs();
refresh();
setInterval(refresh, 2000);
setInterval(pollLog, 1500);
setInterval(pollRibbon, 2000);
setInterval(pollWall, 3000);
