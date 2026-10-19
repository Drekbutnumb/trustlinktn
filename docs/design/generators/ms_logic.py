"""Messages page: logic after the shared shell (the values live in ms_logic_body.js)."""

import pathlib

import acct_snip

CONSTRUCTOR = r"""  constructor(props) {
    super(props);
    const store = props.role === "store";
    this.state = { theme: null, bell: false, readAll: false, acct: false, sel: props.conv || (store ? "s1" : "c1"), filter: props.filter || "all", q: "", drafts: {}, sent: {}, tr: {}, read: {}, file: null, shown: false };
  }
  componentDidMount() {
    this.onDocDown = (e) => { if (this.state.bell && !(e.target.closest && e.target.closest("[data-pop]"))) this.setState({ bell: false }); };
    this.onDocKey = (e) => { const st = this.state; if (e.key === "Escape") { if (st.acct) this.setState({ acct: false }); else if (st.bell) this.setState({ bell: false }); else if (st.q) this.setState({ q: "" }); }
      else if (e.key === "/" && !/input|textarea/i.test(e.target.tagName || "")) { e.preventDefault(); const q = document.getElementById("ms-q"); if (q) q.focus(); } };
    document.addEventListener("mousedown", this.onDocDown);
    document.addEventListener("keydown", this.onDocKey);
    setTimeout(() => this.toEnd(), 60);
  }
  componentDidUpdate() { this.toEnd(); }
  componentWillUnmount() {
    document.removeEventListener("mousedown", this.onDocDown);
    document.removeEventListener("keydown", this.onDocKey);
  }
  // the newest message stays in view when a conversation opens or a message is sent
  toEnd() {
    const st = this.state; const k = st.sel + ":" + ((st.sent[st.sel] || []).length);
    if (k === this._k) return; this._k = k;
    const f = document.getElementById("ms-flow"); if (f) f.scrollTop = f.scrollHeight;
  }
"""

LOGIC = (
    pathlib.Path(__file__)
    .with_name("ms_logic_body.js")
    .read_text(encoding="utf-8")
    .replace("@@TICKET@@", acct_snip.OVERLAY)
)
