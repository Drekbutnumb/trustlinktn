"""The account block of the left menu: a bordered button that opens a small menu (Paramètres, Contacter un modérateur,
Se déconnecter). TEMPLATE_OLD / TEMPLATE_NEW patch the rail markup; vals(ticket_js) gives the values for renderVals."""

TEMPLATE_OLD = """<button type="button" class="hm-nav" aria-label="Menu du compte {{nickname}}" style="margin-top: 12px; height: 62px; padding: 0 10px; border: 0; border-radius: 14px; background: transparent; color: var(--text); display: flex; align-items: center; gap: 12px; text-align: left">"""
TEMPLATE_NEW = """<div style="position: relative; margin-top: 12px">
        <sc-if value="{{acctOpen}}" hint-placeholder-val="{{false}}"><div onClick="{{toggleAcct}}" aria-hidden="true" style="position: fixed; inset: 0; z-index: 48"></div>
          <div class="tl-up hm-acctm" role="menu" aria-label="Votre compte" style="position: absolute; left: 0; bottom: 62px; z-index: 49; width: 100%; box-sizing: border-box; padding: 6px 6px 4px; border: 1px solid var(--line-hi); border-bottom: 0; border-radius: 16px 16px 0 0; background: var(--bg)"><sc-for list="{{acctItems}}" as="ai" hint-placeholder-count="3"><button type="button" role="menuitem" onClick="{{ai.run}}" class="hm-accti" style="{{ai.style}}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{ai.icon}}"></path></svg><span style="flex: 1; text-align: left">{{ai.label}}</span><span style="font-family: 'JetBrains Mono', monospace; font-size: 10.5px; color: var(--faint)">{{ai.hint}}</span></button></sc-for></div></sc-if>
      <button type="button" class="hm-nav" aria-haspopup="menu" aria-expanded="{{acctOpen}}" onClick="{{toggleAcct}}" aria-label="Menu du compte {{nickname}}" style="{{acctStyle}}">"""

OVERLAY = """() => { if (document.querySelector("iframe[data-tk]")) return; const f = document.createElement("iframe"); f.setAttribute("data-tk", "1"); f.title = "Contacter un modérateur"; f.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;border:0;z-index:70;background:transparent;opacity:0;transition:opacity .25s ease"; let seen = false, n = 0;
        f.addEventListener("load", () => { let d; try { d = f.contentDocument; } catch (e) { f.remove(); return; } const c = d.createElement("style"); c.textContent = "html,body{background:transparent!important}body *{visibility:hidden!important}.tk-veil,.tk-veil *{visibility:visible!important}"; d.head.appendChild(c);
          const t = setInterval(() => { n++; if (d.querySelector(".tk-veil")) { if (!seen) { seen = true; f.style.opacity = "1"; } } else if (seen || n > 60) { clearInterval(t); f.remove(); } }, 150); });
        f.src = "settings-desktop-ticket" + (st ? "-store" : "") + (dark ? "" : "-light") + ".html"; document.body.appendChild(f); }"""


def vals(ticket_js=OVERLAY):
    return (
        """ acctOpen: !!this.state.acct, toggleAcct: () => this.setState({ acct: !this.state.acct }),
      acctStyle: { width: "100%", height: "62px", padding: "0 10px", border: "1px solid var(--line-hi)", borderTop: this.state.acct ? "0" : "1px solid var(--line-hi)", borderRadius: this.state.acct ? "0 0 16px 16px" : "16px", background: this.state.acct ? "var(--bg)" : "transparent", color: "var(--text)", display: "flex", alignItems: "center", gap: "12px", textAlign: "left", cursor: "pointer", fontFamily: "inherit", boxShadow: "none" },
      // the account menu: settings, a ticket to the moderators (the same window on every page), sign out
      acctItems: ((st) => [["Paramètres", "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4", "", () => { window.location.href = "settings-desktop" + (st ? "-store" : "") + ".html"; }],
        ["Contacter un modérateur", "M12 3l8 3v6c0 5-3.4 8.3-8 9.5C7.4 20.3 4 17 4 12V6l8-3z", "", """
        + ticket_js
        + """],
        ["Se déconnecter", "M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h10", "", () => { window.location.href = "signin-desktop.html"; }]].map((x, i) => ({ label: x[0], icon: x[1], hint: x[2], run: () => { this.setState({ acct: false }); x[3](); },
        style: { display: "flex", alignItems: "center", gap: "11px", width: "100%", height: "42px", marginTop: i === 2 ? "4px" : 0, padding: "0 11px", border: 0, borderTop: i === 2 ? "1px solid var(--line2)" : "0", borderRadius: i === 2 ? "0 0 11px 11px" : "11px", background: "transparent", color: i === 2 ? "var(--muted)" : "var(--text)", fontFamily: "inherit", fontSize: "14px", fontWeight: 600, cursor: "pointer" } })))(this.props.role === "store"),"""
    )
