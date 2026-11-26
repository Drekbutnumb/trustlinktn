let ctx;
let root;
let box;
let state = null;

const MAX = 15 * 1024 * 1024;

function stateText(d) {
  const t = ctx.t;
  if (d.state === "device") return t("prêt", "ready");
  if (d.state === "unauthorized") return t("non autorisé : acceptez la fenêtre sur le téléphone", "unauthorized: accept the prompt on the phone");
  if (d.state === "offline") return t("hors ligne : rebranchez le câble", "offline: replug the cable");
  return d.state;
}

function readB64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",", 2)[1] || "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

async function sendFiles(serial, files, list) {
  for (const file of files) {
    const row = ctx.el("div", { class: "hint", text: `${file.name} …` });
    list.append(row);
    if (!/\.(jpe?g|png|webp)$/i.test(file.name)) {
      row.textContent = `${file.name}: ${ctx.t("seulement des images (jpg, png, webp)", "images only (jpg, png, webp)")}`;
      continue;
    }
    if (file.size > MAX) {
      row.textContent = `${file.name}: ${ctx.t("plus de 15 Mo", "over 15 MB")}`;
      continue;
    }
    try {
      row.textContent = `${file.name}: ${ctx.t("envoi…", "sending…")}`;
      const r = await ctx.api("/api/phone/push", { serial, name: file.name, data_b64: await readB64(file) });
      row.textContent = r.ok ? `${file.name}: ${ctx.t("envoyée dans la galerie", "sent to the gallery")}` : `${file.name}: ${ctx.t("échec", "failed")} (${r.error})`;
    } catch (e) {
      row.textContent = `${file.name}: ${ctx.t("échec", "failed")}`;
    }
  }
}

function dropZone(serial) {
  const list = ctx.el("div", { class: "checks" });
  const input = ctx.el("input", { type: "file", accept: ".jpg,.jpeg,.png,.webp,image/*", multiple: "multiple", hidden: true });
  const zone = ctx.el("div", {
    class: "hint phone-drop",
    text: ctx.t("Glissez des photos ici pour les envoyer dans la galerie du téléphone", "Drop photos here to send them to the phone gallery"),
  });
  zone.onclick = () => input.click();
  zone.ondragover = (e) => {
    e.preventDefault();
    zone.classList.add("over");
  };
  zone.ondragleave = () => {
    zone.classList.remove("over");
  };
  zone.ondrop = (e) => {
    e.preventDefault();
    zone.classList.remove("over");
    sendFiles(serial, [...e.dataTransfer.files], list);
  };
  input.onchange = () => {
    sendFiles(serial, [...input.files], list);
    input.value = "";
  };
  return ctx.el("div", {}, zone, input, list);
}

function deviceCard(d) {
  const t = ctx.t;
  const ready = d.state === "device";
  const hasExpo = state.expo_go && state.expo_go[d.serial];
  const shot = ctx.el("div", {});
  const kind = d.emulator ? t("émulateur", "emulator") : t("téléphone USB", "USB phone");
  const head = ctx.el(
    "div",
    { class: "bar" },
    ctx.el("strong", { text: d.model || d.serial }),
    ctx.el("span", { class: "chip mono", text: d.serial }),
    ctx.el("span", { class: "chip", text: kind }),
    ctx.el("span", { class: "chip", text: stateText(d) }),
  );
  if (!ready) return ctx.el("div", { class: "check warn" }, head);
  const expoLine = hasExpo
    ? ctx.el("span", { class: "chip", text: t("Expo Go installé", "Expo Go installed") })
    : ctx.el("span", { class: "hint", text: t("Expo Go n'est pas installé : installez-le depuis le Play Store.", "Expo Go is not installed: install it from the Play Store.") });
  const actions = ctx.el(
    "div",
    { class: "bar" },
    ctx.el("button", {
      class: "primary small",
      text: t("Ouvrir l'app dans Expo Go", "Open the app in Expo Go"),
      disabled: hasExpo ? null : "disabled",
      onclick: async () => {
        const r = await ctx.act(ctx.api("/api/phone/open", { serial: d.serial }), t("Application ouverte", "App opened"));
        if (r && r.ok === false) ctx.toast(r.error === "expo_go_missing" ? t("Expo Go manque", "Expo Go missing") : String(r.error), true);
      },
    }),
    ctx.el("button", { class: "secondary small", text: t("Afficher la fenêtre du téléphone", "Show the phone window"), onclick: () => ctx.act(ctx.api("/api/phone/window", { serial: d.serial, show: true }), t("Fenêtre ouverte", "Window opened")) }),
    ctx.el("button", { class: "secondary small", text: t("Fermer la fenêtre du téléphone", "Close the phone window"), onclick: () => ctx.act(ctx.api("/api/phone/window", { serial: d.serial, show: false }), t("Fenêtre fermée", "Window closed")) }),
    ctx.el("button", {
      class: "secondary small",
      text: t("Capture d'écran", "Screenshot"),
      onclick: async () => {
        const r = await ctx.act(ctx.api("/api/phone/screenshot", { serial: d.serial }));
        if (!r || !r.ok) return;
        shot.replaceChildren(
          ctx.el("a", { href: r.data_url, target: "_blank", rel: "noopener", download: r.name }, ctx.el("img", { src: r.data_url, alt: r.name, class: "phone-shot" })),
          ctx.el("div", { class: "hint", text: t("Cliquez l'image pour l'ouvrir en grand.", "Click the image to open it large.") }),
        );
      },
    }),
  );
  return ctx.el("div", { class: "check ok" }, head, ctx.el("div", { class: "body" }, expoLine), actions, shot, dropZone(d.serial));
}

function size(n) {
  return n > 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : `${Math.round(n / 1024)} Ko`;
}

function situationsBlock(ready) {
  const t = ctx.t;
  const run = (serial, what) =>
    ctx.act(ctx.api("/api/phone/situation", { serial, what })).then((r) => {
      if (!r) return;
      if (r.ok) ctx.toast(r.note ? ctx.pick(r.note) : t("Fait", "Done"));
      else ctx.toast(r.error === "emulator_only" ? t("Réservé à l'émulateur", "Emulator only") : String(r.error), true);
    });
  const rows = [
    [t("Réseau lent / normal (émulateur seulement)", "Slow / normal network (emulator only)"), t("Simule une connexion très lente pour voir les écrans d'attente.", "Simulates a very slow connection to see the waiting screens."), [["slow", t("Réseau lent", "Slow network")], ["fast", t("Réseau normal", "Normal network")]]],
    [t("Mode avion", "Airplane mode"), t("Coupe ou rend toute la connexion du téléphone.", "Cuts or restores the phone's whole connection."), [["airplane_on", t("Avion : oui", "Airplane: on")], ["airplane_off", t("Avion : non", "Airplane: off")]]],
    [t("Thème", "Theme"), t("Passe le téléphone en mode sombre ou clair.", "Switches the phone to dark or light mode."), [["dark", t("Sombre", "Dark")], ["light", t("Clair", "Light")]]],
    [t("Langue de l'app", "App language"), t("Change la langue d'Expo Go ; rouvrez l'application pour la voir.", "Changes Expo Go's language; reopen the app to see it."), [["arabic", t("Arabe", "Arabic")], ["french", t("Français", "French")]]],
  ];
  const lines = rows.map(([title, hint, buttons]) =>
    ctx.el(
      "div",
      { class: "check info" },
      ctx.el("div", { class: "body" }, ctx.el("strong", { text: title }), ctx.el("div", { class: "hint", text: hint })),
      ctx.el(
        "div",
        { class: "bar" },
        ...buttons.map(([what, label]) => ctx.el("button", { class: "secondary small", text: label, disabled: ready.length ? null : "disabled", onclick: () => run(selected(ready), what) })),
      ),
    ),
  );
  return ctx.el("div", {}, ctx.el("div", { class: "sub-title", text: t("Situations du téléphone", "Phone situations") }), ...lines);
}

function selected(ready) {
  const s = document.getElementById("phone-target");
  return s && s.value ? s.value : ready[0].serial;
}

function apkBlock(ready, apk) {
  const t = ctx.t;
  const files = apk.files.length
    ? apk.files.map((f) =>
        ctx.el(
          "div",
          { class: "check info" },
          ctx.el("div", { class: "body" }, ctx.el("strong", { text: f.name }), ctx.el("span", { class: "chip mono", text: f.file }), ctx.el("span", { class: "chip", text: size(f.size) }), ctx.el("span", { class: "chip", text: f.time })),
          ctx.el("button", {
            class: "primary small",
            text: t("Installer sur ce téléphone", "Install on this phone"),
            disabled: ready.length ? null : "disabled",
            onclick: async () => {
              const r = await ctx.act(ctx.api("/api/phone/apk/install", { serial: selected(ready), file: f.file }), t("APK installé", "APK installed"));
              if (r && r.ok === false) ctx.toast(`${t("Échec", "Failed")}: ${r.error}`, true);
            },
          }),
        ),
      )
    : [ctx.el("div", { class: "hint", text: t("Aucun fichier .apk trouvé dans mobile/ ni dans var/apk.", "No .apk file found in mobile/ or var/apk.") })];
  const cmds = apk.build.commands.map((c) => ctx.el("div", { class: "hint" }, `${ctx.pick(c.label)} : `, ctx.richText(`\`${c.cmd}\``)));
  return ctx.el(
    "div",
    {},
    ctx.el("div", { class: "sub-title", text: "APK" }),
    ...files,
    ctx.el("div", { class: "sub-title", text: t("Construire l'APK (vous-même)", "Build the APK (yourself)") }),
    ...cmds,
    ctx.el("div", { class: "hint", text: ctx.pick(apk.build.note) }),
  );
}

function render() {
  const t = ctx.t;
  const emu = state.emulator && state.emulator.state;
  const expo = state.expo && state.expo.state;
  const top = ctx.el(
    "div",
    { class: "bar" },
    ctx.el("span", { class: "chip", text: `${t("Émulateur", "Emulator")}: ${emu || "?"}` }),
    ctx.el("span", { class: "chip", text: `Expo: ${expo || "?"}` }),
    ctx.el("button", { class: "primary small", text: t("Démarrer l'émulateur", "Start the emulator"), onclick: () => ctx.act(ctx.api("/api/phone/emulator", { action: "start" }), t("Démarrage demandé", "Start requested")).then(load) }),
    ctx.el("button", { class: "secondary small", text: t("Arrêter l'émulateur", "Stop the emulator"), onclick: () => ctx.act(ctx.api("/api/phone/emulator", { action: "stop" }), t("Arrêt demandé", "Stop requested")).then(load) }),
    ctx.el("button", { class: "secondary small", text: "adb reverse", onclick: () => ctx.act(ctx.api("/api/phone/reverse", {}), t("Ports reliés", "Ports linked")) }),
    ctx.el("button", { class: "ghost small", text: t("Actualiser", "Refresh"), onclick: load }),
  );
  const list = state.devices.length
    ? state.devices.map(deviceCard)
    : [ctx.el("div", { class: "hint", text: t("Aucun téléphone ni émulateur détecté.", "No phone or emulator detected.") })];
  const hints = ctx.el(
    "div",
    { class: "hint" },
    t(
      "Sur le téléphone, activez le débogage USB. Un vrai téléphone en USB utilise aussi adb reverse pour joindre l'application sur cet ordinateur.",
      "On the phone, turn on USB debugging. A real phone on USB also uses adb reverse to reach the app on this computer.",
    ),
  );
  const ready = state.devices.filter((d) => d.state === "device");
  const target = ctx.el(
    "select",
    { id: "phone-target" },
    ...ready.map((d) => ctx.el("option", { value: d.serial, text: `${d.model || d.serial} (${d.serial})` })),
  );
  const picker = ready.length > 1 ? ctx.el("div", { class: "bar" }, ctx.el("span", { class: "label", text: t("Téléphone visé", "Target phone") }), target) : ctx.el("span", {});
  box.replaceChildren(top, ...list, hints, picker, situationsBlock(ready), apkBlock(ready, state.apk));
}

async function load() {
  try {
    state = await ctx.api("/api/phone");
    state.apk = await ctx.api("/api/phone/apk");
    render();
  } catch (e) {
    box.replaceChildren(ctx.el("div", { class: "hint", text: String(e.message || e) }));
  }
}

function loadCss(ctx) {
  if (!document.getElementById("phone-css")) document.head.append(ctx.el("link", { id: "phone-css", rel: "stylesheet", href: "/screens/phone.css" }));
}

export async function mount(r, c) {
  ctx = c;
  root = r;
  loadCss(ctx);
  box = ctx.el("div", {});
  root.append(box);
  await load();
}

export async function refresh() {
  await load();
}
