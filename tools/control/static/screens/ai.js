let root = null;
let ctx = null;

const PROBLEMS = {
  user_empty: ["Remplissez AI_READONLY_DB_USER dans .env (par exemple ai_reader).", "Fill AI_READONLY_DB_USER in .env (for example ai_reader)."],
  user_invalid: ["AI_READONLY_DB_USER : lettres minuscules, chiffres et _ seulement (3 à 41 caractères).", "AI_READONLY_DB_USER: lowercase letters, digits and _ only (3 to 41 characters)."],
  url_empty: ["Remplissez AI_READONLY_DATABASE_URL dans .env (modèle ci-dessous).", "Fill AI_READONLY_DATABASE_URL in .env (template below)."],
  url_user_mismatch: ["L'utilisateur dans AI_READONLY_DATABASE_URL doit être le même que AI_READONLY_DB_USER.", "The user in AI_READONLY_DATABASE_URL must be the same as AI_READONLY_DB_USER."],
  password_short: ["Le mot de passe dans AI_READONLY_DATABASE_URL doit avoir au moins 12 caractères.", "The password in AI_READONLY_DATABASE_URL needs at least 12 characters."],
  db_mismatch: ["La base dans AI_READONLY_DATABASE_URL n'est pas la base de démo.", "The database in AI_READONLY_DATABASE_URL is not the demo database."],
};

function code(text) {
  return ctx.el("pre", { class: "mono copy-block", title: ctx.t("Cliquer pour copier", "Click to copy"), text, onclick: () => ctx.copyText(text) });
}

async function render() {
  const t = ctx.t;
  const el = ctx.el;
  const data = await ctx.api("/api/ai");
  const role = data.role || {};
  const ready = !data.problems.length;
  const steps = el(
    "ol",
    { class: "ai-steps" },
    el(
      "li",
      {},
      el("strong", { text: t("Mettez deux lignes dans .env (vous seul tapez le mot de passe) :", "Put two lines in .env (only you type the password):") }),
      code(data.snippets.env_lines),
      ready
        ? el("p", { class: "verdict good", text: t("Les deux lignes sont prêtes.", "Both lines are ready.") })
        : el("ul", {}, data.problems.map((p) => el("li", { class: "bad", text: t(...(PROBLEMS[p] || [p, p])) }))),
    ),
    el(
      "li",
      {},
      el("strong", { text: t("Créez l'utilisateur en lecture seule :", "Create the read-only user:") }),
      el("p", { class: "hint", text: t("Il peut lire toutes les tables (schéma et données de démo) et rien d'autre : pas d'écriture, pas de création, pas d'administration.", "It can read every table (schema and demo data) and nothing else: no writing, no creating, no admin.") }),
      el("button", {
        class: "primary",
        type: "button",
        disabled: ready ? undefined : true,
        text: role.exists ? t("Mettre à jour l'utilisateur", "Update the user") : t("Créer l'utilisateur", "Create the user"),
        onclick: async () => {
          if (await ctx.typedConfirm(t(`Créer ou mettre à jour l'utilisateur ${data.user} en lecture seule dans la base ${data.db} ?`, `Create or update the read-only user ${data.user} in the database ${data.db}?`), "CREER")) {
            await ctx.act(ctx.api("/api/ai/create", { confirm: "CREER" }), t("Fait.", "Done."));
            render();
          }
        },
      }),
    ),
    el(
      "li",
      {},
      el("strong", { text: t("Vérifiez qu'il ne peut pas écrire :", "Check it cannot write:") }),
      el("button", { type: "button", disabled: role.exists ? undefined : true, text: t("Lancer la vérification", "Run the check"), onclick: runCheck }),
      el("div", { id: "ai-check" }),
    ),
    el(
      "li",
      {},
      el("strong", { text: t("Allumer ou éteindre l'accès :", "Turn the access on or off:") }),
      el(
        "label",
        { class: "switch" },
        (() => {
          const box = el("input", { type: "checkbox", checked: role.login ? true : undefined, disabled: role.exists ? undefined : true });
          box.addEventListener("change", async () => {
            await ctx.act(ctx.api("/api/ai/toggle", { on: box.checked }), box.checked ? t("Accès allumé.", "Access on.") : t("Accès éteint.", "Access off."));
            render();
          });
          return box;
        })(),
        el("span", { text: role.exists ? (role.login ? t("Allumé : l'IA peut se connecter.", "On: the AI can connect.") : t("Éteint : plus aucune connexion possible.", "Off: no connection possible.")) : t("L'utilisateur n'existe pas encore.", "The user does not exist yet.") }),
      ),
    ),
    el(
      "li",
      {},
      el("strong", { text: t("Branchez votre IA (à coller dans votre terminal ; la valeur vient de .env, jamais écrite ici) :", "Plug in your AI (paste in your terminal; the value comes from .env, never written here):") }),
      el("p", { class: "hint", text: t("Chargez d'abord .env dans le terminal :", "First load .env in the terminal:") }),
      code(data.snippets.export),
      el("p", { class: "hint", text: "Claude Code :" }),
      code(data.snippets.claude),
      el("p", { class: "hint", text: t("Codex (~/.codex/config.toml) :", "Codex (~/.codex/config.toml):") }),
      code(data.snippets.codex),
      el("p", { class: "hint", text: t("Ou directement, pour une IA qui lance des commandes :", "Or directly, for an AI that runs commands:") }),
      code(data.snippets.psql),
      el("p", { class: "hint", text: t("Note : `npx` télécharge le petit serveur MCP Postgres la première fois (il faut internet). L'atlas (docs/atlas/map-database.md) décrit déjà chaque table sans connexion.", "Note: `npx` downloads the small Postgres MCP server the first time (internet needed). The atlas (docs/atlas/map-database.md) already describes every table without connecting.") }),
    ),
  );
  const openIn = (command) => () => {
    try {
      sessionStorage.setItem("console.open", command);
    } catch {
      return;
    }
    document.querySelector('.tabs [data-view="console"]')?.click();
  };
  root.replaceChildren(
    el(
      "div",
      { class: "bar" },
      el("button", { class: "primary", type: "button", text: "Codex", title: t("Ouvre Codex dans la console du panneau, dans le dossier du projet", "Opens Codex in the panel console, in the project folder"), onclick: openIn("codex") }),
      el("button", { type: "button", text: "Claude", title: t("Ouvre Claude Code dans la console du panneau", "Opens Claude Code in the panel console"), onclick: openIn("claude") }),
    ),
    el("p", { class: "hint", text: t("Pour qu'une IA (Codex, Claude…) lise le schéma et les données de démo sans pouvoir rien changer.", "So an AI (Codex, Claude…) can read the schema and the demo data without being able to change anything.") }),
    steps,
  );
}

async function runCheck() {
  const t = ctx.t;
  const el = ctx.el;
  const box = root.querySelector("#ai-check");
  box.textContent = t("Vérification…", "Checking…");
  const r = await ctx.api("/api/ai/check", {});
  if (r.error) {
    box.replaceChildren(el("p", { class: "verdict bad", text: r.error }));
    return;
  }
  const line = (ok, fr, en, detail) => el("div", { class: `check ${ok ? "ok" : "fail"}` }, el("span", { class: "st", text: ok ? "OK" : "!" }), el("div", { class: "body" }, el("strong", { text: t(fr, en) }), el("p", { class: "hint mono", text: detail })));
  box.replaceChildren(
    el("p", { class: `verdict ${r.ok ? "good" : "bad"}`, text: r.ok ? t("Lecture seule confirmée.", "Read-only confirmed.") : t("Problème : voir ci-dessous.", "Problem: see below.") }),
    el(
      "div",
      { class: "checks" },
      line(r.can_read, "Il peut lire (SELECT sur claims).", "It can read (SELECT on claims).", r.read_detail),
      line(r.write_refused, "Créer une table est refusé.", "Creating a table is refused.", r.write_detail),
      line(r.update_refused, "Modifier une ligne est refusé.", "Changing a row is refused.", r.update_detail),
    ),
  );
}

export async function mount(el, c) {
  root = el;
  ctx = c;
  if (!document.getElementById("ai-css")) document.head.append(ctx.el("link", { id: "ai-css", rel: "stylesheet", href: "/screens/ai.css" }));
  await render();
}

export async function refresh() {
  await render();
}
