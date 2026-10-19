"""Builds docs/design/messages-desktop.dc.html: the Messages page (a buyer's and a store's) on the shell of the home
drawing. Parts: ms_tpl (styles, template), ms_logic + ms_logic_body.js (data and values); it reuses the store page's
styles."""

import pathlib

import acct_snip
import re
import subprocess

import ms_logic as lg
import ms_tpl as tp
import st_tpl
import st_tpl2

ROOT = pathlib.Path(__file__).resolve().parents[3]
home = (ROOT / "docs/design/home-desktop.dc.html").read_text(encoding="utf-8")


def between(a, b, inc_b=False):
    i = home.index(a)
    j = home.index(b, i + len(a))
    return home[i : (j + len(b)) if inc_b else j]


HEAD = home[: home.index('<main class="hm-main" id="main"')].replace(
    "<title>TrustLinkTN — accueil</title>", "<title>TrustLinkTN — messages</title>"
)
assert "messages</title>" in HEAD
anchor = "@media (prefers-reduced-motion:reduce){*{animation:none!important"
assert HEAD.count(anchor) == 1
HEAD = HEAD.replace(anchor, st_tpl.CSS + st_tpl2.CSS2 + tp.CSS + anchor)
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

MAIN = tp.MAIN + RIGHT + "\n      </div>\n    "
PROPS = '{"mode":{"editor":"enum","default":"dark","options":["dark","light"]},"role":{"editor":"enum","default":"buyer","options":["buyer","store"]},"account":{"editor":"enum","default":"active","options":["active","new"]},"conv":{"editor":"enum","default":"","options":["","c1","c2","c3","c4","s1","s2","s3","s4"]},"filter":{"editor":"enum","default":"all","options":["all","orders","questions","unread","todo"]},"$preview":{"width":1440,"height":900}}'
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
      : { "Accueil": "home-desktop.html", "Vérifier": "verify-desktop.html", "Mes litiges": "disputes-desktop.html", "Communautés": "home-desktop-community.html", "Mes commandes": "orders-desktop-list.html", "Messages": "messages-desktop.html", "Profil": "profile-desktop.html", "Enregistrés": "saved-desktop.html" };
    const navAll = isStore ? navBase : navBase.slice(0, 3).concat([Object.assign({ label: "Mes commandes", icon: I.orders }, badge(1, "colis à confirmer"))]).concat(navBase.slice(3));
    const navHere = "Messages";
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
    }, messages);
  }
}
</script>
</body>
</html>
"""
)

out = HEAD + MAIN + TAIL + LOGIC
(ROOT / "docs/design/messages-desktop.dc.html").write_text(out, encoding="utf-8")
js = re.search(r'<script type="text/x-dc"[^>]*>(.*?)</script>', out, re.S).group(1)
chk = pathlib.Path(__file__).with_name("messages_logic_check.js")
chk.write_text("class DCLogic {}\n" + js, encoding="utf-8")
r = subprocess.run(["node", "--check", str(chk)], capture_output=True, text=True)
print("node exit", r.returncode, r.stderr[:900])

Q = ROOT / "docs/design/preview/serve.py"
t = Q.read_text(encoding="utf-8")
line = '    "messages-desktop": {"question": {"conv": "c2"}, "translate": {"conv": "c3"}, "closed": {"conv": "c4"}, "unread": {"filter": "unread"}, "empty": {"account": "new"}, "light": {"mode": "light"}, "question-light": {"conv": "c2", "mode": "light"}, "store": {"role": "store"}, "store-confirmed": {"role": "store", "conv": "s2"}, "store-question": {"role": "store", "conv": "s3"}, "store-todo": {"role": "store", "filter": "todo"}, "store-light": {"role": "store", "mode": "light"}},\n'
if '"messages-desktop"' in t:
    t = re.sub(r'    "messages-desktop": \{.*?\}\},\n', lambda m: line, t, count=1, flags=re.S)
else:
    a = '    "post-desktop": {'
    assert t.count(a) == 1
    t = t.replace(a, line + a)
Q.write_text(t, encoding="utf-8")
print("ok", len(out))
