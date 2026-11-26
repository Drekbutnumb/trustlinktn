let root = null;
let ctx = null;

function row(title, text, ...controls) {
  return ctx.el("div", { class: "check info" }, ctx.el("span", { class: "st", text: "" }), ctx.el("div", { class: "body" }, ctx.el("strong", { text: title }), ctx.el("p", { text })), ctx.el("div", { class: "acts" }, ...controls));
}

function pinInput(placeholder) {
  return ctx.el("input", { type: "password", inputmode: "numeric", autocomplete: "off", maxlength: 12, class: "mono pin", placeholder });
}

async function render() {
  const t = ctx.t;
  const el = ctx.el;
  const s = await ctx.api("/api/security");
  const freeze = el("button", {
    class: s.freeze ? "primary small" : "small",
    type: "button",
    text: s.freeze ? t("Lever le gel", "Lift the freeze") : t("Geler pour le jour de démo", "Freeze for demo day"),
    onclick: async () => {
      await ctx.act(ctx.api("/api/safety/freeze", { on: !s.freeze }));
      render();
    },
  });
  const newPin = pinInput(t("nouveau PIN (4 à 12 chiffres)", "new PIN (4 to 12 digits)"));
  const oldPin = pinInput(t("PIN actuel", "current PIN"));
  const pinControls = s.pin
    ? [
        oldPin,
        el("button", { class: "small", type: "button", text: t("Verrouiller maintenant", "Lock now"), onclick: async () => { await ctx.api("/api/safety/lock", {}); try { sessionStorage.removeItem("panel.token"); } catch { } location.reload(); } }),
        el("button", { class: "small ghost", type: "button", text: t("Retirer le PIN", "Remove the PIN"), onclick: async () => { await ctx.act(ctx.api("/api/safety/pin/clear", { pin: oldPin.value }), t("PIN retiré.", "PIN removed.")); render(); } }),
      ]
    : [
        newPin,
        el("button", {
          class: "small",
          type: "button",
          text: t("Poser un PIN", "Set a PIN"),
          onclick: async () => {
            const res = await ctx.act(ctx.api("/api/safety/pin", { pin: newPin.value }), t("PIN posé.", "PIN set."));
            if (res && res.token) try { sessionStorage.setItem("panel.token", res.token); } catch { }
            render();
          },
        }),
      ];
  const alerts = el("input", { type: "checkbox", checked: s.alerts ? true : undefined });
  alerts.addEventListener("change", () => ctx.api("/api/settings", { alerts: alerts.checked }));
  const offline = s.offline && s.offline.on;
  root.replaceChildren(
    el(
      "div",
      { class: "checks" },
      row(
        t("Gel du jour de démo", "Demo-day freeze"),
        s.freeze
          ? t(`Actif depuis ${new Date(s.freeze_since * 1000).toLocaleString("fr-FR")} : pas de changement de branche, d'installation, de migration, de seed, de commit ni de fichier du projet modifié. Restaurer et revenir à une scène restent possibles.`, `On since ${new Date(s.freeze_since * 1000).toLocaleString("en-GB")}: no branch switch, install, migration, seed, commit or project file change. Restore and scene jumps stay possible.`)
          : t("Bloque tout ce qui peut casser la démo (branche, mises à jour, migrations, seed, commit). À poser le matin de la démo.", "Blocks everything that can break the demo (branch, updates, migrations, seed, commit). Set it on the morning of the demo."),
        freeze,
      ),
      row(
        t("Code PIN du panneau", "Panel PIN"),
        s.pin
          ? t("Un PIN protège les actions : sans lui, on peut regarder mais pas cliquer (la scène sur le projecteur continue de marcher).", "A PIN protects the actions: without it one can look but not click (the stage on the projector keeps working).")
          : t("Sans PIN, quiconque devant l'écran peut tout lancer. Posez-en un avant de laisser le portable.", "Without a PIN, anyone at the screen can run everything. Set one before you leave the laptop."),
        ...pinControls,
      ),
      row(t("Alertes sur le bureau", "Desktop alerts"), t("Une notification avec un son quand une pièce s'arrête toute seule, et quand la mémoire est presque pleine (le panneau arrête alors l'émulateur puis Expo pour garder la démo en vie).", "A notification with a sound when a piece stops by itself, and when memory is almost full (the panel then stops the emulator, then Expo, to keep the demo alive)."), el("label", { class: "switch" }, alerts, el("span", { text: t("Activées", "On") }))),
      row(
        t("Salle sans Wi-Fi", "Room without Wi-Fi"),
        offline
          ? t("Actif : IA externe coupée (les modèles internes répondent), codes SMS dans la boîte de démo, Expo en --offline. Redémarrez l'API, le worker et Expo si ce n'est pas fait.", "On: external AI off (internal models answer), SMS codes in the demo inbox, Expo --offline. Restart the API, the worker and Expo if not done.")
          : t("Pour une salle sans internet : coupe l'IA externe (réglage ai_external_enabled), met les codes dans la boîte de démo (SMS_PROVIDER=console, copie de .env gardée) et lance Expo hors ligne. Le retour remet les valeurs d'avant.", "For a room without internet: turns the external AI off (setting ai_external_enabled), puts codes in the demo inbox (SMS_PROVIDER=console, a .env copy is kept) and starts Expo offline. Switching back restores the previous values."),
        el("button", {
          class: offline ? "primary small" : "small",
          type: "button",
          text: offline ? t("Revenir en ligne", "Back online") : t("Passer hors ligne", "Go offline"),
          onclick: async () => {
            const res = await ctx.act(ctx.api("/api/offline", { on: !offline }), t("Fait.", "Done."));
            if (res && res.ok && res.restart && (await ctx.confirmBox(t(`Redémarrer maintenant : ${res.restart.join(", ")} ?`, `Restart now: ${res.restart.join(", ")}?`)))) {
              for (const key of res.restart) await ctx.runAction({ type: "restart", arg: key });
            }
            render();
          },
        }),
      ),
      row(
        t("Tout éteindre", "Turn everything off"),
        t("Arrête le site, Expo, l'émulateur, le worker, l'API, la scène, la fenêtre du téléphone, puis les services Docker. Les données restent.", "Stops the website, Expo, the emulator, the worker, the API, the stage, the phone window, then the Docker services. The data stays."),
        el("button", { class: "small", type: "button", text: t("Tout éteindre", "Turn everything off"), onclick: async () => { if (await ctx.confirmBox(t("Tout éteindre ?", "Turn everything off?"))) await ctx.act(ctx.api("/api/everything-off", {}), t("Arrêt en cours.", "Stopping.")); } }),
      ),
    ),
  );
}

export async function mount(el, c) {
  root = el;
  ctx = c;
  await render();
}

export async function refresh() {
  await render();
}
