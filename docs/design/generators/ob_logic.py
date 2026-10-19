"""A new store's first page: logic after the shared shell (the body lives in ob_logic_body.js)."""

import pathlib

CONSTRUCTOR = r"""  constructor(props) {
    super(props);
    const st = props.stage || "locked"; const native = props.kind === "here"; const ready = st === "ready" || st === "open";
    this.state = { theme: null, bell: false, readAll: false, acct: false, verified: st === "setup" || ready, review: st === "review", refused: st === "refused", shopOpen: st === "open",
      win: st === "window" || st === "notfound", wstep: st === "notfound" ? "notfound" : native ? "mail" : "code", wplace: 0, copied: false, shot: false, shotName: "", shotInfo: "", shotUrl: "", logoUrl: "", code: "",
      step: ready ? 0 : 1, name: native ? "Dar Jasmin" : "Chic Store", bio: ready ? (native ? "Parfums et soins faits à Nabeul." : "Vêtements en lin, coupés et cousus à Tunis.") : "", cats: ready ? [native ? "Beauté et soins" : "Fashion"] : [], tint: native ? "prune" : "sable", filled: false,
      from: native ? "Nabeul" : "Tunis", carrier: ready, own: false, pickup: ready, fee: ready ? "a" : "", pol: ready ? "p1" : "", polText: "", prod: ready ? (native ? "Eau de parfum Jasmin" : "Robe lin beige") : "",
      type: ready ? "make" : "", tags: ready ? (native ? ["#parfum", "#nabeul", "#faitmain"] : ["#lin", "#faitmain", "#tunis"]) : [], tagDraft: "", shopPlace: ready ? (native ? "no" : "yes") : "", addr: ready && !native ? "12 rue des Jasmins, La Marsa" : "", pgov: native ? "Nabeul" : "Tunis", pgovOpen: false, hours: ready && !native ? "a" : "", maps: ready && !native ? "https://maps.app.goo.gl/demoChicStore" : "" };
  }
  componentDidMount() {
    this.onDocDown = (e) => { if (this.state.bell && !(e.target.closest && e.target.closest("[data-pop]"))) this.setState({ bell: false }); };
    this.onDocKey = (e) => { const st = this.state; if (e.key === "Escape") { if (st.win) this.setState({ win: false }); else if (st.acct) this.setState({ acct: false }); else if (st.bell) this.setState({ bell: false }); } };
    document.addEventListener("mousedown", this.onDocDown);
    document.addEventListener("keydown", this.onDocKey);
  }
  componentWillUnmount() {
    document.removeEventListener("mousedown", this.onDocDown);
    document.removeEventListener("keydown", this.onDocKey);
    clearTimeout(this._chk); clearInterval(this._pwT);
  }
  // the first product is made in the dashboard's own product window, opened over this page
  openProductWindow(dark) {
    if (this._pw) return;
    const f = document.createElement("iframe"); this._pw = f; f.title = "Premier produit"; f.setAttribute("allowtransparency", "true");
    f.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;border:0;z-index:60;background:transparent;opacity:0;transition:opacity .25s ease";
    const last = { name: "", mode: "" }; let seen = false;
    const done = () => { clearInterval(this._pwT); if (f.parentNode) f.parentNode.removeChild(f); this._pw = null; if (last.mode === "now" || last.mode === "date") this.setState({ prod: last.name.trim() || "Votre premier produit", step: 0 }); };
    f.addEventListener("load", () => { let d; try { d = f.contentDocument; } catch (e) { done(); return; }
      const css = d.createElement("style"); css.textContent = "html,body{background:transparent!important}body *{visibility:hidden!important}.db-veil,.db-veil *{visibility:visible!important}"; d.head.appendChild(css);
      d.addEventListener("click", (e) => { const b = e.target.closest && e.target.closest("button"); const x = b && b.getAttribute("aria-disabled") !== "true" && !b.hasAttribute("aria-pressed") ? (b.innerText || "").trim() : ""; last.mode = /^Publier$/.test(x) ? "now" : /^Programmer : /.test(x) ? "date" : ""; }, true);
      let ticks = 0;
      this._pwT = setInterval(() => { ticks++; const v = d.querySelector(".db-veil");
        if (v) { if (!seen) { seen = true; if (!dark) { const tb = d.querySelector('button[aria-label="Changer de mode clair / sombre"]'); if (tb) tb.click(); } f.style.opacity = "1"; } const n = d.querySelector('input[aria-label="Nom du produit"]'); if (n) last.name = n.value; }
        else if (seen || ticks > 60) done(); }, 150); });
    f.src = "dashboard-desktop-product.html"; document.body.appendChild(f);
  }
"""

LOGIC = (pathlib.Path(__file__).with_name("ob_logic_body.js")).read_text(encoding="utf-8")
