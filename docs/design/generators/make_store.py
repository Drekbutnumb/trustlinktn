"""Builds docs/design/store-desktop.dc.html: the page of a store (public profile + the owner's own view) on the shell of
the home drawing. Parts: st_tpl (styles, template), st_logic (data and values). Re-run after editing a part."""

import pathlib

import acct_snip
import re
import subprocess

import st_logic as lg
import st_tpl as tp
import st_tpl2 as t2

ROOT = pathlib.Path(__file__).resolve().parents[3]
home = (ROOT / "docs/design/home-desktop.dc.html").read_text(encoding="utf-8")


def between(a, b, inc_b=False):
    i = home.index(a)
    j = home.index(b, i + len(a))
    return home[i : (j + len(b)) if inc_b else j]


HEAD = home[: home.index('<main class="hm-main" id="main"')].replace(
    "<title>TrustLinkTN — accueil</title>", "<title>TrustLinkTN — boutique</title>"
)
assert "boutique</title>" in HEAD
anchor = "@media (prefers-reduced-motion:reduce){*{animation:none!important"
assert HEAD.count(anchor) == 1
HEAD = HEAD.replace(anchor, tp.CSS + t2.CSS2 + anchor)
ra = home.index('<aside class="hm-right"')
rb = home.index(">", home.index('<div class="hm-right-scroll"', ra)) + 1
RIGHT = home[ra:rb]
TAIL = between("</aside>", '<script type="text/x-dc"')
GUARD = between("  guard(text) {", "\n  }\n", inc_b=True)
IC = between("  ic() {", "\n  }\n", inc_b=True)
THEME = between(
    '    const theme = s.theme || this.props.mode || "dark";',
    "    // ---------- left menu ----------",
)
NAVBASE = between(
    "    const navStyle = (on, h) => ({", '    // "Communautés" in the rail is a shortcut'
)
NICK = between("    const nickname = isNew", "    const ctaAria")
NOTIF = between("    const notifDefs = isNew", "    // ---------- community feed ----------")
TABBAR = between("    const tabbar = ", "    return {\n      themeStyle: themeStyle, icons: I,")

MAIN = (
    tp.MAIN.replace("@@FACTS@@", t2.FACTS)
    .replace("@@TABS@@", t2.TABS)
    .replace("@@PRODUCTS@@", t2.PRODUCTS)
    .replace("@@SIDE@@", t2.SIDE)
    + RIGHT
    + "\n      </div>\n    "
)
assert "@@" not in MAIN
PROPS = '{"mode":{"editor":"enum","default":"dark","options":["dark","light"]},"role":{"editor":"enum","default":"buyer","options":["buyer","store"]},"account":{"editor":"enum","default":"active","options":["active","new"]},"store":{"editor":"enum","default":"chic","options":["chic","jasmin"]},"layout":{"editor":"enum","default":"","options":["","vitrine","journal","catalogue"]},"tint":{"editor":"enum","default":"","options":["","sable","terracotta","olive","ocean","prune","ardoise"]},"tab":{"editor":"enum","default":"","options":["","vitrine","products","posts","buyers","disputes","infos"]},"view":{"editor":"enum","default":"","options":["","edit","buyer","display","tag"]},"products":{"editor":"enum","default":"grid","options":["grid","time","list","look"]},"cover":{"editor":"enum","default":"photo","options":["photo","video","slide"]},"$preview":{"width":1440,"height":2200}}'
LOGIC = (
    """<script type="text/x-dc" data-dc-script data-props=\'"""
    + PROPS
    + """\'>
class Component extends DCLogic {
"""
    + lg.CONSTRUCTOR
    + GUARD
    + IC
    + """
  renderVals() {
    const s = this.state;
    const I = this.ic();
"""
    + THEME
    + """    // ---------- left menu ----------
"""
    + NAVBASE
    + """    const HREF = isStore ? { "Accueil": "home-desktop-store.html", "Vérifier": "verify-desktop-store.html", "Mes litiges": "disputes-desktop-store.html", "Ma boutique": "dashboard-desktop.html", "Messages": "messages-desktop-store.html", "Communautés": "home-desktop-community-store.html", "Profil": "store-desktop-owner.html", "Enregistrés": "saved-desktop-store.html" }
      : { "Accueil": "home-desktop.html", "Vérifier": "verify-desktop.html", "Mes litiges": "disputes-desktop.html", "Communautés": "home-desktop-community.html", "Mes commandes": "orders-desktop-list.html", "Messages": "messages-desktop.html" };
    // a store's "Profil" is this page; a buyer gets "Mes commandes" in the menu
    const navAll = isStore ? navBase : navBase.slice(0, 3).concat([Object.assign({ label: "Mes commandes", icon: I.orders }, badge(1, "colis à confirmer"))]).concat(navBase.slice(3));
    const navHere = isStore && this.props.store !== "jasmin" ? "Profil" : "";
    const nav = navAll.map((n) => { const on = n.label === navHere; return Object.assign({}, n, {
      current: on ? "page" : null, style: navStyle(on), stroke: on ? 2.4 : 2, iconStyle: on ? { color: "#E70013" } : {},
      go: (e) => { if (HREF[n.label]) { e.preventDefault(); window.location.href = HREF[n.label]; } },
    }); });
"""
    + NICK
    + """    const ctaAria = isStore ? "Signaler un acheteur ou une société de livraison" : "Déposer une réclamation";
"""
    + NOTIF
    + TABBAR
    + lg.LOGIC
    + """
    return Object.assign({
      themeStyle: themeStyle, icons: I, nav: nav, nickname: nickname, initial: initial, roleLabel: roleLabel,"""
    + acct_snip.vals()
    + """ ctaLabel: ctaLabel, ctaAria: ctaAria,
      claimHref: isStore ? "claim-desktop-store.html" : "claim-desktop.html", claimHasDraft: false, tabbar: tabbar,
      asideStyle: { gridColumn: "3", gridRow: "1", position: "relative", zIndex: 12, height: "66px", minHeight: 0, maxHeight: "none" }, sideScrollStyle: { display: "none" },
      toggleTheme: () => this.setState({ theme: dark ? "light" : "dark" }), themeIcon: dark ? I.sun : I.moon,
      toggleBell: () => this.setState({ bell: !s.bell }), bellOpen: s.bell,
      bellStyle: { position: "relative", width: "40px", height: "40px", border: "1px solid var(--line)", borderRadius: "10px", background: s.bell ? "var(--panel2)" : "var(--panel)", color: "var(--text)", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: s.bell ? "0 0 0 2px rgba(231,0,19,.5)" : "none" },
      notifGroups: [{ label: "AUJOURD'HUI", items: notifs.filter((n) => !/hier/.test(n.when)) }, { label: "HIER", items: notifs.filter((n) => /hier/.test(n.when)) }].filter((g) => g.items.length),
      bellAria: unreadCount ? "Notifications, " + unreadCount + " non lues" : "Notifications", hasUnread: unreadCount > 0, unread: String(unreadCount), markAll: () => this.setState({ readAll: true }),
    }, store);
  }
}
</script>
</body>
</html>
"""
)

out = HEAD + MAIN + TAIL + LOGIC
(ROOT / "docs/design/store-desktop.dc.html").write_text(out, encoding="utf-8")
js = re.search(r'<script type="text/x-dc"[^>]*>(.*?)</script>', out, re.S).group(1)
chk = pathlib.Path(__file__).with_name("store_logic_check.js")
chk.write_text("class DCLogic {}\n" + js, encoding="utf-8")
r = subprocess.run(["node", "--check", str(chk)], capture_output=True, text=True)
print("node exit", r.returncode, r.stderr[:900])

Q = ROOT / "docs/design/preview/serve.py"
t = Q.read_text(encoding="utf-8")
line = (
    '    "store-desktop": {"products": {"tab": "products"}, "products-time": {"tab": "products", "products": "time"}, "products-list": {"tab": "products", "products": "list"}, "products-look": {"tab": "products", "products": "look"}, "posts": {"tab": "posts"}, "buyers": {"tab": "buyers"}, "disputes": {"tab": "disputes"}, "infos": {"tab": "infos"},\n'
    '                      "journal": {"layout": "journal"}, "catalogue": {"layout": "catalogue"}, "video": {"cover": "video"}, "slide": {"cover": "slide"}, "tag": {"view": "tag"}, "light": {"mode": "light"},\n'
    '                      "native": {"store": "jasmin"}, "native-tag": {"store": "jasmin", "view": "tag"}, "native-disputes": {"store": "jasmin", "tab": "disputes"}, "native-infos": {"store": "jasmin", "tab": "infos"}, "native-light": {"store": "jasmin", "mode": "light"},\n'
    '                      "owner": {"role": "store"}, "owner-edit": {"role": "store", "view": "edit"}, "owner-display": {"role": "store", "view": "display"}, "owner-buyer": {"role": "store", "view": "buyer"}, "owner-posts": {"role": "store", "tab": "posts"},\n'
    '                      "owner-products": {"role": "store", "tab": "products"}, "owner-buyers": {"role": "store", "tab": "buyers"}, "owner-infos-edit": {"role": "store", "tab": "infos", "view": "edit"}, "owner-light": {"role": "store", "mode": "light", "view": "edit"}},\n'
)
if '"store-desktop"' in t:
    t = re.sub(r'    "store-desktop": \{.*?\}\},\n', lambda m: line, t, count=1, flags=re.S)
else:
    a = '    "post-desktop": {'
    assert t.count(a) == 1
    t = t.replace(a, line + a)
Q.write_text(t, encoding="utf-8")
print("ok", len(out), "holes", len(set(re.findall(r"\{\{([a-zA-Z0-9_.]+)\}\}", MAIN))))
