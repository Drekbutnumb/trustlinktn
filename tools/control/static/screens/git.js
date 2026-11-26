export async function mount(root, ctx) {
  const { el, t } = ctx;
  const state = { data: null, switched: false };
  const view = el("div", {});
  root.appendChild(view);

  async function load() {
    state.data = await ctx.api("/api/git");
    draw();
  }

  async function doSwitch(name) {
    const r = await ctx.act(ctx.api("/api/git/switch", { branch: name }));
    if (r && r.ok) {
      state.switched = true;
      await load();
    } else if (r && r.error === "dirty") {
      ctx.toast(t(`${r.count} fichier(s) non validé(s) : mettez-les de côté d'abord.`, `${r.count} uncommitted file(s): set them aside first.`), true);
    } else if (r && r.error === "no_branch") {
      ctx.toast(t("Cette branche n'existe pas.", "This branch does not exist."), true);
    }
  }

  async function doStash() {
    const d = state.data;
    const text = t(
      `Mettre de côté ${d.dirty_count} fichier(s) non validé(s) avec git stash ? Ils reviennent avec « git stash pop ».`,
      `Set ${d.dirty_count} uncommitted file(s) aside with git stash? They come back with "git stash pop".`,
    );
    if (!(await ctx.confirmBox(text))) return;
    const r = await ctx.act(ctx.api("/api/git/stash", { files: [] }));
    if (r && r.ok) await load();
    else if (r) ctx.toast(t("Rien n'a été mis de côté.", "Nothing was set aside."), true);
  }

  async function doCreate(input) {
    const name = input.value.trim();
    if (!name) return;
    const r = await ctx.act(ctx.api("/api/git/create", { name }));
    if (r && r.ok) {
      input.value = "";
      state.switched = true;
      await load();
    } else if (r && r.error === "bad_name") {
      ctx.toast(t("Nom refusé : lettres, chiffres, . _ - / seulement.", "Name refused: letters, digits, . _ - / only."), true);
    } else if (r && r.error === "exists") {
      ctx.toast(t("Cette branche existe déjà.", "This branch already exists."), true);
    }
  }

  function draw() {
    const d = state.data;
    const kids = [];
    kids.push(
      el("h2", { class: "sub-title", text: t("Branche", "Branch") }),
      el(
        "p",
        {},
        el("span", { class: "chip mono", text: d.branch }),
        " ",
        d.head ? el("span", { class: "mono", text: `${d.head.hash} · ${d.head.date} · ${d.head.subject}` }) : null,
      ),
    );
    if (d.upstream) {
      kids.push(
        el("p", { class: "hint" }, t("Suit ", "Tracks "), el("span", { class: "mono", text: d.upstream }), ` : ${d.ahead ?? 0} ${t("en avance", "ahead")}, ${d.behind ?? 0} ${t("en retard", "behind")}`),
      );
    } else {
      kids.push(el("p", { class: "hint", text: t("Pas de branche distante suivie.", "No upstream branch tracked.") }));
    }

    kids.push(el("h2", { class: "sub-title", text: t("Fichiers non validés", "Uncommitted files") }));
    if (d.dirty_count === 0) {
      kids.push(el("p", { class: "hint", text: t("Aucun : le dossier est propre.", "None: the folder is clean.") }));
    } else {
      kids.push(
        el(
          "details",
          { class: "recipe" },
          el("summary", { text: `${d.dirty_count} ${t("fichier(s)", "file(s)")}` }),
          el("ul", {}, ...d.dirty.map((p) => el("li", { class: "mono", text: p }))),
        ),
        el("div", { class: "bar" }, el("button", { class: "secondary small", type: "button", text: t("Mettre de côté (git stash)", "Set aside (git stash)"), onclick: doStash })),
      );
    }

    kids.push(
      el("h2", { class: "sub-title", text: t("Derniers commits", "Last commits") }),
      el(
        "table",
        { class: "journal" },
        el("tr", {}, ...[t("Commit", "Commit"), t("Date", "Date"), t("Message", "Message"), t("Auteur", "Author")].map((h) => el("th", { text: h }))),
        ...d.commits.map((c) =>
          el("tr", {}, el("td", { class: "mono", text: c.hash }), el("td", { text: c.date }), el("td", { text: c.subject }), el("td", { text: c.author })),
        ),
      ),
    );

    kids.push(el("h2", { class: "sub-title", text: t("Branches", "Branches") }));
    if (d.dirty_count > 0) {
      kids.push(el("p", { class: "hint", text: t("Des fichiers sont non validés : mettez-les de côté avant de changer de branche.", "Some files are uncommitted: set them aside before switching branch.") }));
    }
    kids.push(
      el(
        "table",
        { class: "journal" },
        ...d.branches.map((b) =>
          el(
            "tr",
            {},
            el("td", { class: "mono", text: b.name }),
            el("td", { text: b.date }),
            el("td", { text: b.subject }),
            el(
              "td",
              {},
              el("button", {
                class: "small",
                type: "button",
                text: t("Passer sur cette branche", "Switch to this branch"),
                disabled: b.current ? "disabled" : null,
                onclick: () => doSwitch(b.name),
              }),
            ),
          ),
        ),
      ),
    );

    const input = el("input", { type: "text", placeholder: t("nouvelle-branche", "new-branch"), maxlength: "80" });
    kids.push(
      el("h2", { class: "sub-title", text: t("Créer une branche", "Create a branch") }),
      el("div", { class: "bar" }, input, el("button", { class: "secondary small", type: "button", text: t("Créer et passer dessus", "Create and switch"), onclick: () => doCreate(input) })),
    );

    if (state.switched) {
      const steps = [
        ["install_backend", t("Installer le backend", "Install backend")],
        ["install_frontend", t("Installer le site", "Install website")],
        ["install_mobile", t("Installer l'app", "Install app")],
        ["migrate", t("Mettre à jour la base", "Upgrade database")],
        ["restart:api", t("Redémarrer l'API", "Restart API")],
        ["restart:worker", t("Redémarrer le worker", "Restart worker")],
        ["restart:website", t("Redémarrer le site", "Restart website")],
      ];
      kids.push(
        el("h2", { class: "sub-title", text: t("Après le changement de branche", "After the branch change") }),
        el(
          "div",
          { class: "bar" },
          ...steps.map(([k, label]) => {
            const [type, arg] = k.split(":");
            return el("button", { class: "small", type: "button", text: label, onclick: () => ctx.runAction(arg ? { type, arg } : { type }) });
          }),
        ),
      );
    }

    kids.push(
      el("h2", { class: "sub-title", text: t("À lancer vous-même", "Run these yourself") }),
      el("p", { class: "hint", text: t("Le panneau ne pousse, ne tire et ne supprime rien.", "The panel never pushes, pulls or deletes anything.") }),
      el("ul", {}, ...d.commands.map((c) => el("li", {}, ...ctx.richText(`\`${c}\``)))),
    );

    view.replaceChildren(...kids.filter(Boolean));
  }

  state.load = load;
  mount.state = state;
  await load();
}

export async function refresh() {
  if (mount.state) await mount.state.load();
}
