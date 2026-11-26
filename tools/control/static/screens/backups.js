let root = null;
let ctx = null;
let dest = "";

const fmtSize = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

const errors = {
  dest_missing: ["Indiquez un dossier.", "Enter a folder."],
  dest_not_absolute: ["Le chemin doit être complet (il commence par /).", "The path must be complete (it starts with /)."],
  dest_not_found: ["Ce dossier n'existe pas.", "This folder does not exist."],
  dest_not_folder: ["Ce chemin n'est pas un dossier.", "This path is not a folder."],
  dest_not_writable: ["Impossible d'écrire dans ce dossier.", "Cannot write in this folder."],
  dest_inside_project: ["Choisissez un dossier hors du projet.", "Choose a folder outside the project."],
  fresh_dump_failed: ["La copie fraîche de la base a échoué : les services tournent-ils ?", "The fresh database copy failed: are the services running?"],
};

function say(res) {
  const t = ctx.t;
  if (res && res.ok === false && errors[res.error]) ctx.toast(t(...errors[res.error]), true);
  return res;
}

async function render() {
  const t = ctx.t;
  const el = ctx.el;
  const data = await ctx.api("/api/backups");
  if (!dest) dest = data.destinations[0] || data.removable[0] || "";
  const kindLabel = { demo: t("Démo", "Demo"), snapshot: t("Copie de sécurité", "Safety copy"), scene: t("Scène", "Scene"), env: t("Secrets (.env)", "Secrets (.env)") };
  const when = (s) => new Date(s * 1000).toLocaleString(ctx.lang() === "fr" ? "fr-FR" : "en-GB");

  const list = data.local.length
    ? el(
        "table",
        { class: "journal" },
        el("thead", {}, el("tr", {}, el("th", { text: t("Type", "Type") }), el("th", { text: t("Fichier", "File") }), el("th", { text: t("Taille", "Size") }), el("th", { text: t("Date", "Date") }))),
        el("tbody", {}, data.local.map((f) => el("tr", {}, el("td", { text: kindLabel[f.kind] || f.kind }), el("td", { class: "mono", text: f.name }), el("td", { text: fmtSize(f.size) }), el("td", { text: f.kind === "env" ? "" : when(f.at) })))),
      )
    : el("p", { class: "hint", text: t("Aucun fichier à copier pour l'instant.", "Nothing to copy yet.") });

  const input = el("input", { type: "text", value: dest, size: "50", placeholder: "/media/…/", oninput: (e) => (dest = e.target.value) });
  const withEnv = el("input", { type: "checkbox" });
  const quick = [...data.removable, ...data.destinations.filter((d) => !data.removable.includes(d))];
  const quickBar = quick.length
    ? el(
        "div",
        { class: "bar" },
        data.removable.length ? el("span", { class: "label", text: t("Disques amovibles", "Removable drives") }) : null,
        quick.map((d) =>
          el("button", {
            class: "small",
            type: "button",
            text: d,
            onclick: () => {
              dest = d;
              input.value = d;
            },
          }),
        ),
      )
    : el("p", { class: "hint", text: t("Aucun disque amovible trouvé. Saisissez un dossier.", "No removable drive found. Enter a folder.") });

  const copy = el(
    "div",
    {},
    quickBar,
    el("div", { class: "bar" }, el("span", { class: "label", text: t("Dossier de destination", "Destination folder") }), input),
    el("label", { class: "switch" }, withEnv, el("span", { text: t("inclure .env (secrets : à garder en lieu sûr)", "include .env (secrets: keep in a safe place)") })),
    el("div", { class: "bar" }, el("button", {
      class: "primary",
      type: "button",
      text: t("Copier maintenant", "Copy now"),
      onclick: async () => {
        const res = say(await ctx.act(ctx.api("/api/backups/copy", { dest: input.value, with_env: withEnv.checked })));
        if (res && res.ok) ctx.toast(t(`Copie faite : ${res.files} fichiers (${fmtSize(res.bytes)}).`, `Copy done: ${res.files} files (${fmtSize(res.bytes)}).`));
        render();
      },
    })),
    el("p", { class: "hint", text: t("Une copie fraîche de la base est faite d'abord. Rien n'est modifié dans le projet.", "A fresh database copy is made first. Nothing in the project is changed.") }),
    el("p", { class: "hint", text: t("Une copie automatique de la démo est faite chaque jour où le panneau est ouvert.", "An automatic copy of the demo is made every day the panel is open.") }),
  );

  const keep = el("input", { type: "number", min: "1", max: "30", value: String(data.keep) });
  const keepBar = el(
    "div",
    { class: "bar" },
    el("span", { class: "label", text: t("Garder les dernières sauvegardes", "Keep the last backups") }),
    keep,
    el("button", {
      class: "small",
      type: "button",
      text: t("Enregistrer", "Save"),
      onclick: async () => {
        say(await ctx.act(ctx.api("/api/backups/keep", { keep: Number(keep.value) }), t("Enregistré.", "Saved.")));
        render();
      },
    }),
    el("span", { class: "hint", text: t("Les plus anciennes TrustLinkTN-backup-* du dossier sont supprimées.", "Older TrustLinkTN-backup-* folders there are deleted.") }),
  );

  const found = el("div", { id: "bk-found" });
  const restoreFrom = el("input", { type: "text", value: dest, size: "50", placeholder: "/media/…/" });
  const search = async () => {
    const res = await ctx.api(`/api/backups/found?dest=${encodeURIComponent(restoreFrom.value)}`);
    if (!res.ok) {
      say(res);
      found.replaceChildren();
      return;
    }
    if (!res.folders.length) {
      found.replaceChildren(el("p", { class: "hint", text: t("Aucune sauvegarde TrustLinkTN dans ce dossier.", "No TrustLinkTN backup in this folder.") }));
      return;
    }
    found.replaceChildren(
      ...res.folders.map((fo) =>
        el(
          "details",
          { class: "recipe" },
          el("summary", { class: "mono", text: fo.name }),
          fo.files.length
            ? el(
                "table",
                { class: "journal" },
                el(
                  "tbody",
                  {},
                  fo.files.map((f) =>
                    el(
                      "tr",
                      {},
                      el("td", { class: "mono", text: f.name }),
                      el("td", { text: fmtSize(f.size) }),
                      el("td", {}, el("button", {
                        class: "small ghost",
                        type: "button",
                        text: t("Restaurer", "Restore"),
                        onclick: async () => {
                          const text = t(
                            `Remplacer toute la base actuelle par ${f.name} (sauvegarde ${fo.name}). Les données actuelles seront perdues. Le panneau fait d'abord une copie de sécurité de la base.`,
                            `Replace the whole current database with ${f.name} (backup ${fo.name}). Current data will be lost. The panel first makes a safety copy of the database.`,
                          );
                          if (!(await ctx.typedConfirm(text, "RESTAURER"))) return;
                          const r = await ctx.act(ctx.api("/api/backups/restore", { folder: fo.folder, file: f.name, confirm: "RESTAURER" }), t("Restauré.", "Restored."));
                          if (r && r.saved_before) ctx.toast(t(`Copie de sécurité : ${r.saved_before}`, `Safety copy: ${r.saved_before}`));
                          render();
                        },
                      })),
                    ),
                  ),
                ),
              )
            : el("p", { class: "hint", text: t("Aucun fichier .dump.", "No .dump file.") }),
        ),
      ),
    );
  };
  const restore = el(
    "div",
    {},
    el("div", { class: "bar" }, el("span", { class: "label", text: t("Dossier à examiner", "Folder to look in") }), restoreFrom, el("button", { class: "small", type: "button", text: t("Chercher", "Look"), onclick: search })),
    found,
    el("p", { class: "hint", text: t("Le fichier .env n'est jamais restauré d'ici : copiez-le à la main depuis la sauvegarde.", "The .env file is never restored from here: copy it back by hand from the backup.") }),
  );

  const section = (title, ...kids) => el("section", { class: "db-block" }, el("h3", { class: "sub-title", text: title }), ...kids);
  root.replaceChildren(
    section(t("Fichiers qui peuvent être copiés", "Files that can be copied"), list),
    section(t("Copier vers un disque ou un dossier", "Copy to a drive or folder"), copy, keepBar),
    section(t("Restaurer depuis une sauvegarde", "Restore from a backup"), restore),
  );
}

export async function mount(r, c) {
  root = r;
  ctx = c;
  await render();
}

export async function refresh() {
  await render();
}
