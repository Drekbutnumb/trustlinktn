"""Builds docs/design/settings-desktop.dc.html: the settings page and the ticket window ("Contacter un modérateur"),
on the shell of the home drawing. Parts: se_tpl, se_logic, acct_snip; it reuses the store page's styles."""

import pathlib
import re
import subprocess

import acct_snip
import se_logic as lg
import se_tpl as tp
import st_tpl
import st_tpl2

ROOT = pathlib.Path(__file__).resolve().parents[3]
home = (ROOT / "docs/design/home-desktop.dc.html").read_text(encoding="utf-8")


def between(a, b, inc_b=False):
    i = home.index(a)
    j = home.index(b, i + len(a))
    return home[i : (j + len(b)) if inc_b else j]


HEAD = home[: home.index('<main class="hm-main" id="main"')].replace(
    "<title>TrustLinkTN — accueil</title>", "<title>TrustLinkTN — paramètres</title>"
)
assert "paramètres</title>" in HEAD and "{{acctStyle}}" in HEAD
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
PROPS = '{"mode":{"editor":"enum","default":"dark","options":["dark","light"]},"role":{"editor":"enum","default":"buyer","options":["buyer","store"]},"account":{"editor":"enum","default":"active","options":["active","new"]},"sec":{"editor":"enum","default":"","options":["","account","shop","privacy","notif","delivery","selling","security","tickets","help"]},"ticket":{"editor":"enum","default":"off","options":["off","on"]},"$preview":{"width":1440,"height":2600}}'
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
    const nav = navAll.map((n) => Object.assign({}, n, { current: null, style: navStyle(false), stroke: 2, iconStyle: {}, go: (e) => { if (HREF[n.label]) { e.preventDefault(); window.location.href = HREF[n.label]; } } }));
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
    + acct_snip.vals("openTicket")
    + """ ctaLabel: ctaLabel, ctaAria: ctaAria,
      claimHref: isStore ? "claim-desktop-store.html" : "claim-desktop.html", claimHasDraft: false, tabbar: tabbar,
      asideStyle: { gridColumn: "3", gridRow: "1", position: "relative", zIndex: 12, height: "66px", minHeight: 0, maxHeight: "none" }, sideScrollStyle: { display: "none" },
      toggleTheme: () => this.setState({ theme: dark ? "light" : "dark" }), themeIcon: dark ? I.sun : I.moon,
      toggleBell: () => this.setState({ bell: !s.bell }), bellOpen: s.bell,
      bellStyle: { position: "relative", width: "40px", height: "40px", border: "1px solid var(--line)", borderRadius: "10px", background: s.bell ? "var(--panel2)" : "var(--panel)", color: "var(--text)", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: s.bell ? "0 0 0 2px rgba(231,0,19,.5)" : "none" },
      notifGroups: [{ label: "AUJOURD'HUI", items: notifs.filter((n) => !/hier/.test(n.when)) }, { label: "HIER", items: notifs.filter((n) => /hier/.test(n.when)) }].filter((g) => g.items.length),
      bellAria: unreadCount ? "Notifications, " + unreadCount + " non lues" : "Notifications", hasUnread: unreadCount > 0, unread: String(unreadCount), markAll: () => this.setState({ readAll: true }),
    }, settings);
  }
}
</script>
</body>
</html>
"""
)

out = HEAD + MAIN + TAIL + LOGIC
(ROOT / "docs/design/settings-desktop.dc.html").write_text(out, encoding="utf-8")
js = re.search(r'<script type="text/x-dc"[^>]*>(.*?)</script>', out, re.S).group(1)
chk = pathlib.Path(__file__).with_name("settings_logic_check.js")
chk.write_text("class DCLogic {}\n" + js, encoding="utf-8")
r = subprocess.run(["node", "--check", str(chk)], capture_output=True, text=True)
print("node exit", r.returncode, r.stderr[:900])

Q = ROOT / "docs/design/preview/serve.py"
t = Q.read_text(encoding="utf-8")
line = (
    '    "settings-desktop": {"privacy": {"sec": "privacy"}, "notif": {"sec": "notif"}, "delivery": {"sec": "delivery"}, "security": {"sec": "security"}, "tickets": {"sec": "tickets"}, "help": {"sec": "help"}, "light": {"mode": "light"}, "notif-light": {"sec": "notif", "mode": "light"},\n'
    '                         "store": {"role": "store"}, "store-shop": {"role": "store", "sec": "shop"}, "store-privacy": {"role": "store", "sec": "privacy"}, "store-notif": {"role": "store", "sec": "notif"}, "store-selling": {"role": "store", "sec": "selling"}, "store-security": {"role": "store", "sec": "security"}, "tickets-store": {"role": "store", "sec": "tickets"}, "store-light": {"role": "store", "sec": "shop", "mode": "light"},\n'
    '                         "ticket": {"ticket": "on"}, "ticket-light": {"ticket": "on", "mode": "light"}, "ticket-store": {"ticket": "on", "role": "store"}, "ticket-store-light": {"ticket": "on", "role": "store", "mode": "light"}},\n'
)
if '"settings-desktop"' in t:
    t = re.sub(r'    "settings-desktop": \{.*?\}\},\n', lambda m: line, t, count=1, flags=re.S)
else:
    a = '    "post-desktop": {'
    assert t.count(a) == 1
    t = t.replace(a, line + a)
Q.write_text(t, encoding="utf-8")
print("ok", len(out))
