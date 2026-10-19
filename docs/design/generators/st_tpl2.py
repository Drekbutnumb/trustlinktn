"""Store page, second pass: the facts record, the tabs bar with the search, the products (grid, timeline, list,
lookbook) and the side cards. make_store.py puts these in place of the @@...@@ marks of st_tpl.MAIN."""

from st_tpl import (
    ADD_TILE,
    CHECK13,
    ELL,
    LOCK,
    LOCKCHIP,
    MONO,
    OWN_TOOLS,
    SG,
    X,
    each,
    ico,
    iff,
    pcard,
    svg,
)

STAR = "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L2.8 9.5l6.1-.9z"
STARS = "".join(
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style="flex-shrink: 0"><path d="%s"></path></svg>'
    % STAR
    for _ in range(5)
)
PIN = (
    "M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"
)

CSS2 = """.sp-rec{position:relative;z-index:1;margin-top:22px;border:1px solid var(--line-hi);border-radius:20px;background:var(--card);overflow:hidden;box-shadow:0 44px 70px -62px var(--st)}
.sp-rechead{display:flex;align-items:center;gap:10px;height:42px;box-sizing:border-box;padding:0 18px;border-bottom:1.5px dashed var(--line-hi);background:var(--input)}
.sp-notch{position:absolute;top:34px;width:16px;height:16px;border-radius:50%;background:var(--bg);border:1px solid var(--line-hi);z-index:2}
.sp-nl{left:-9px}.sp-nr{right:-9px}
.sp-recgrid{display:grid;grid-template-columns:272px repeat(4,minmax(0,1fr))}
.sp-seal{position:relative;display:flex;align-items:center;gap:13px;padding:14px 12px 14px 16px;overflow:hidden}
.sp-seal::before{content:"";position:absolute;inset:0;background:repeating-radial-gradient(circle at 68px 50%,color-mix(in srgb,var(--stc) 20%,transparent) 0 1px,transparent 1px 8px);-webkit-mask-image:linear-gradient(90deg,#000 20%,transparent 92%);mask-image:linear-gradient(90deg,#000 20%,transparent 92%);pointer-events:none}
.sp-seal svg{position:relative;flex-shrink:0;color:var(--stc)}
.sp-sealspin{transform-origin:60px 60px;animation:sp-spin 70s linear infinite}
@keyframes sp-spin{to{transform:rotate(360deg)}}
.sp-rc{position:relative;display:flex;flex-direction:column;padding:15px 16px 14px;border-left:1px dashed var(--line-hi);min-width:0;transition:background .25s ease}
.sp-rc:hover{background:var(--input)}
.sp-rv{margin-top:7px;font-family:'Space Grotesk',sans-serif;font-size:27px;font-weight:700;letter-spacing:-0.02em;line-height:1;white-space:nowrap}
.sp-rv small{margin-left:5px;font-size:13px;font-weight:600;letter-spacing:0;color:var(--muted)}
.sp-rviz{display:flex;align-items:flex-end;gap:3px;height:34px;margin-top:11px}
.sp-rsub{margin-top:9px;font-size:12px;line-height:1.4;color:var(--muted)}
.sp-tabs{align-items:flex-end;transition:box-shadow .25s ease}
.sp-stuck{box-shadow:0 18px 30px -26px rgba(0,0,0,.7)}
.sp-stuck .sp-n{display:none}
.sp-mini{display:inline-flex;align-items:center;gap:8px;height:40px;margin:0 6px 3px 0;padding:0 10px 0 2px;border:0;border-radius:12px;background:transparent;color:var(--text);font-family:'Space Grotesk',sans-serif;font-size:14.5px;font-weight:700;cursor:pointer;animation:tl-up .3s ease both}
.sp-mini:hover{background:var(--panel2)}
.sp-tfind{flex:0 1 250px;height:36px;margin:0 0 6px 8px;border-radius:11px}
.sp-kbd{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 4px;border:1px solid var(--line-hi);border-radius:5px;font-family:'JetBrains Mono',monospace;font-size:10.5px;color:var(--faint)}
.sp-qres{display:inline-flex;align-items:center;gap:7px;height:32px;padding:0 4px 0 11px;border:1px solid var(--st);border-radius:999px;font-size:12.5px;font-weight:700;color:var(--text)}
.sp-tl{position:relative;padding-left:34px}
.sp-tl::before{content:"";position:absolute;left:10px;top:8px;bottom:24px;width:2px;background:repeating-linear-gradient(180deg,var(--line-hi) 0 5px,transparent 5px 10px)}
.sp-tlg{position:relative;display:flex;align-items:center;gap:10px;margin:24px 0 2px}
.sp-tlg::before{content:"";position:absolute;left:-30px;top:50%;width:14px;height:14px;margin-top:-7px;border-radius:5px;box-sizing:border-box;background:var(--bg);border:2px solid var(--st)}
.sp-tli{position:relative;margin-top:14px}
.sp-tldot{position:absolute;left:-28px;top:4px;width:10px;height:10px;border-radius:50%;box-shadow:0 0 0 4px var(--bg)}
.sp-tlev{display:flex;align-items:baseline;gap:8px;margin-bottom:7px;font-size:12.5px;color:var(--muted)}
.sp-tlc{flex-direction:row}
.sp-tlc .sp-shot{width:136px;aspect-ratio:auto;flex-shrink:0;min-height:124px}
.sp-two{grid-template-columns:minmax(0,1fr) 312px}
.sp-tk{position:relative;display:grid;grid-template-columns:minmax(0,1fr) 98px;border:1px solid var(--line-hi);border-radius:18px;background:var(--card);overflow:hidden;box-shadow:0 30px 50px -46px var(--st)}
.sp-tkmain{min-width:0;padding:14px 13px 13px 16px}
.sp-tkstub{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:11px;padding:12px 8px;border-left:1.5px dashed var(--line-hi);background:var(--input)}
.sp-tkstub::before,.sp-tkstub::after{content:"";position:absolute;left:-9px;width:16px;height:16px;border-radius:50%;background:var(--bg);border:1px solid var(--line-hi)}
.sp-tkstub::before{top:-9px}.sp-tkstub::after{bottom:-9px}
.sp-leaf{width:66px;border:1px solid var(--line-hi);border-radius:10px;background:var(--card-solid);overflow:hidden;text-align:center}
.sp-leaf b{display:block;padding:2px 0;background:var(--text);color:var(--bg);font-family:'JetBrains Mono',monospace;font-size:9px;font-weight:700;letter-spacing:.12em}
.sp-route{display:flex;align-items:center;gap:6px;margin-top:5px}
.sp-rdot{width:9px;height:9px;border-radius:50%;border:2px solid var(--text);box-sizing:border-box;flex-shrink:0}
.sp-rend{background:var(--text)}
.sp-rline{position:relative;flex:1;height:2px;background:repeating-linear-gradient(90deg,var(--line-hi) 0 5px,transparent 5px 9px)}
.sp-truck{position:absolute;top:-9px;left:calc(100% - 24px);display:flex;padding:0 3px;background:var(--card);color:var(--text);animation:sp-drive 1.8s cubic-bezier(.3,.7,.2,1) both}
@keyframes sp-drive{from{left:0}to{left:calc(100% - 24px)}}
.sp-noway .sp-truck{display:none}
.sp-noway .sp-rline{opacity:.45}
.sp-noway .sp-rend{background:transparent;border-style:dashed}
button.sp-gov{background:transparent;font-family:inherit;cursor:pointer}
button.sp-gov:hover{border-color:var(--text);color:var(--text)}
.sp-mapt{position:relative;height:92px;margin-top:10px;border:1px solid var(--line);border-radius:14px;overflow:hidden;background:linear-gradient(var(--line2) 1px,transparent 1px) 0 0/100% 23px,linear-gradient(90deg,var(--line2) 1px,transparent 1px) 0 0/31px 100%,var(--input)}
.sp-mapt::before{content:"";position:absolute;left:-10%;right:-10%;top:56%;height:9px;background:var(--line-hi);transform:rotate(-8deg);opacity:.7}
.sp-mapt::after{content:"";position:absolute;top:-20%;bottom:-20%;left:64%;width:7px;background:var(--line-hi);transform:rotate(14deg);opacity:.55}
.sp-pin{position:absolute;left:calc(50% - 18px);top:18px;z-index:1;display:flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:50% 50% 50% 4px;transform:rotate(-45deg);background:var(--st);color:#fff;box-shadow:0 10px 22px -10px var(--st)}
.sp-pin svg{transform:rotate(45deg)}
.sp-pulse{position:relative;width:8px;height:8px;border-radius:50%;background:var(--green);flex-shrink:0}
.sp-pulse::after{content:"";position:absolute;inset:-4px;border-radius:50%;border:1.5px solid var(--green);animation:sp-ping 1.8s ease-out infinite}
@keyframes sp-ping{from{transform:scale(.5);opacity:.9}to{transform:scale(1.5);opacity:0}}
.sp-rstamp{display:inline-block;transform:rotate(5deg);padding:6px 10px 5px;border:2px solid var(--green);border-radius:8px;color:var(--green);font-family:'JetBrains Mono',monospace;font-size:11.5px;font-weight:700;letter-spacing:.1em;text-align:center;line-height:1.25;text-transform:uppercase}
.sp-rstamp small{display:block;font-size:9px;letter-spacing:.16em}
.sp-htag{position:relative;display:inline-flex;align-items:baseline;gap:5px;height:30px;padding:0 11px 0 20px;border:0;background:var(--panel2);color:var(--text);font-family:'JetBrains Mono',monospace;font-weight:600;line-height:30px;cursor:pointer;clip-path:polygon(11px 0,100% 0,100% 100%,11px 100%,0 50%);transition:background .2s ease,transform .2s ease}
.sp-htag::before{content:"";position:absolute;left:9px;top:50%;width:5px;height:5px;margin-top:-2.5px;border-radius:50%;background:var(--bg)}
.sp-htag:hover{background:var(--line-hi);transform:translateX(2px)}
.sp-htag[aria-pressed="true"]{background:var(--text);color:var(--bg)}
@media (max-width:1180px){.sp-recgrid{grid-template-columns:repeat(2,minmax(0,1fr))}.sp-seal{grid-column:1 / -1}.sp-rc{border-top:1px dashed var(--line-hi)}.sp-two{grid-template-columns:minmax(0,1fr)}}
"""

# ---------- the facts, as a record kept by TrustLinkTN ----------
FACTS = (
    '''<!-- ============ the facts: a record kept by TrustLinkTN, never by the store ============ -->
      <section class="sp-rec" aria-label="Fiche de faits" style="{{rec.style}}">
        <span aria-hidden="true" class="sp-notch sp-nl"></span><span aria-hidden="true" class="sp-notch sp-nr"></span>
        <div class="sp-rechead"><span class="dp-k" style="color: var(--stx)">FICHE DE FAITS</span><span class="dp-rule"></span><span style="'''
    + MONO
    + """; font-size: 11px; color: var(--faint)">{{rec.serial}}</span>"""
    + LOCKCHIP
    + """</div>
        <div class="sp-recgrid">
          <div class="sp-seal">
            <svg viewBox="0 0 120 120" width="106" height="106" aria-hidden="true">
              <defs><path id="sp-arc" d="M60 60m-49 0a49 49 0 1 1 98 0a49 49 0 1 1-98 0"></path></defs>
              <circle cx="60" cy="60" r="58" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="1.5 4.2" opacity=".75"></circle>
              <g class="sp-sealspin"><text font-family="'JetBrains Mono', monospace" font-size="7.4" font-weight="600" letter-spacing="2.3" fill="currentColor"><textPath href="#sp-arc">TENU PAR TRUSTLINKTN · PAS PAR LA BOUTIQUE ·</textPath></text></g>
              <circle cx="60" cy="60" r="38" fill="currentColor" opacity=".14"></circle>
              <circle cx="60" cy="60" r="38" fill="none" stroke="currentColor" stroke-width="1.6"></circle>
              <path d="{{rec.mark}}" transform="translate(42 42) scale(1.5)" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path>
            </svg>
            <div style="position: relative; min-width: 0"><div class="dp-k">ÉTAT DES PREUVES</div><div style="margin-top: 6px; """
    + SG
    + """; font-size: 20px; font-weight: 700; letter-spacing: -0.01em; line-height: 1.15">{{rec.state}}</div><div class="sp-rsub" style="margin-top: 6px">{{rec.stateSub}}</div></div>
          </div>
          <div class="sp-rc" title="Comptées quand l'acheteur a dit « reçu », sur TrustLinkTN."><div class="dp-k">COMMANDES</div><div class="sp-rv">{{rec.orders}}<small>terminées</small></div><div class="sp-rviz" aria-hidden="true">"""
    + each("rec.months", "mo", '<span style="{{mo.style}}"></span>', 8)
    + """</div><div class="sp-rsub">{{rec.ordersSub}}</div></div>
          <div class="sp-rc" title="Une seule question, posée à l'acheteur après la réception."><div class="dp-k">COMME SUR LA PHOTO</div><div class="sp-rv">{{rec.ok}}<small>sur {{rec.okOf}}</small></div><div class="sp-rviz" aria-hidden="true" style="gap: 4px">"""
    + each("rec.frames", "fr", '<span style="{{fr.style}}"></span>', 10)
    + """</div><div class="sp-rsub">{{rec.okSub}}</div></div>
          <div class="sp-rc" title="Le temps moyen entre une question et sa réponse."><div class="dp-k">RÉPOND EN</div><div class="sp-rv">{{rec.reply}}</div><div class="sp-rviz" aria-hidden="true"><svg width="74" height="40" viewBox="0 0 84 46" fill="none" stroke-linecap="round"><path d="M8 42A34 34 0 0 1 76 42" stroke="var(--line-hi)" stroke-width="6"></path><path d="M8 42A34 34 0 0 1 76 42" stroke="var(--green)" stroke-width="6" stroke-dasharray="{{rec.dial}}"></path></svg><span style="margin: 0 0 3px 9px; """
    + MONO
    + """; font-size: 10px; color: var(--faint)">{{rec.speed}}</span></div><div class="sp-rsub">{{rec.replySub}}</div></div>
          <div class="sp-rc" title="Seul un acheteur dont la commande est terminée peut noter."><div class="dp-k">NOTE DES ACHETEURS</div><div class="sp-rv">{{rec.stars}}<small>sur 5</small></div><div class="sp-rviz" aria-hidden="true" style="flex-direction: column; align-items: stretch; justify-content: flex-end; gap: 7px"><span style="position: relative; display: inline-flex; align-self: flex-start; color: var(--line-hi)">"""
    + STARS
    + """<span style="position: absolute; left: 0; top: 0; display: flex; overflow: hidden; color: var(--text); width: {{rec.starW}}">"""
    + STARS
    + """</span></span><span style="display: flex; gap: 2px; height: 6px; border-radius: 3px; overflow: hidden">"""
    + each("rec.dist", "ds", '<span style="{{ds.style}}"></span>', 5)
    + """</span></div><div class="sp-rsub">{{rec.starsSub}}</div></div>
        </div>
        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 9px 18px; border-top: 1px solid var(--line2); background: var(--input)"><span style="font-size: 12.5px; color: var(--muted)">{{factsNote}}</span><span style="flex: 1"></span><button type="button" onClick="{{toggleWhy}}" aria-expanded="{{whyOpen}}" class="tl-link tl-plain" style="background: transparent; font-family: inherit">D'où viennent ces chiffres ?</button></div>
        """
    + iff(
        "whyOpen",
        '<div class="tl-up" style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; padding: 14px 18px 16px; border-top: 1px dashed var(--line-hi)">'
        + each(
            "whys",
            "wy",
            '<div style="font-size: 12.5px; line-height: 1.5; color: var(--muted)"><strong style="display: block; font-size: 13px; color: var(--text)">{{wy.k}}</strong>{{wy.v}}</div>',
        )
        + "</div>",
    )
    + """
      </section>

      """
)

# ---------- tabs, with the search inside the store ----------
TABS = (
    """<!-- ============ tabs, and the search inside the store ============ -->
      <div class="{{tabsCls}}">"""
    + iff(
        "stuck",
        '<button type="button" class="sp-mini" onClick="{{toTop}}" title="Remonter en haut de la page"><span aria-hidden="true" style="{{logoXs}}">{{shop.ini}}</span><span style="max-width: 120px; '
        + ELL
        + '">{{shop.name}}</span></button>',
    )
    + """<div role="tablist" aria-label="Sections de la boutique" style="display: flex; align-items: flex-end; gap: 2px; min-width: 0">"""
    + each(
        "tabs",
        "tb",
        '<button type="button" role="tab" class="sp-tab" aria-selected="{{tb.on}}" onClick="{{tb.pick}}">{{tb.label}}'
        + iff("tb.hasN", '<span class="sp-n">{{tb.n}}</span>')
        + iff(
            "tb.locked",
            '<span style="display: flex; color: var(--faint)">' + svg(LOCK, 11, "2.4") + "</span>",
        )
        + "</button>",
        6,
    )
    + """</div><span style="flex: 1"></span><label class="sp-find sp-tfind">"""
    + ico("icons.search", 14)
    + """<input id="sp-q" type="text" value="{{q}}" onChange="{{onQ}}" placeholder="{{qPh}}" aria-label="{{qPh}}">"""
    + iff(
        "hasQ",
        '<button type="button" onClick="{{clearQ}}" aria-label="Effacer la recherche" style="display: flex; padding: 3px; border: 0; border-radius: 6px; background: transparent; color: var(--muted); cursor: pointer">'
        + svg(X, 12, "2.8")
        + "</button>",
    )
    + iff("noQ", '<span class="sp-kbd" aria-hidden="true">/</span>', "true")
    + """</label>"""
    + iff(
        "stuckFollow",
        '<button type="button" onClick="{{follow.flip}}" aria-pressed="{{follow.on}}" class="{{follow.cls}}" style="{{follow.mini}}">{{follow.label}}</button>',
    )
    + """</div>

      """
)

# ---------- products: grid, timeline, list, lookbook ----------
ALERT = iff(
    "p.canAlert",
    '<button type="button" class="sp-tool" aria-pressed="{{p.alerted}}" onClick="{{p.alert}}" style="align-self: flex-start; margin-top: 8px">'
    + ico("icons.bell", 12)
    + "{{p.alertLabel}}</button>",
)
TOOLS_INLINE = iff(
    "p.own",
    """<span style="display: inline-flex; gap: 6px; flex-wrap: wrap"><button type="button" class="sp-tool" aria-pressed="{{p.pinned}}" aria-disabled="{{p.pinOff}}" title="{{p.pinTitle}}" onClick="{{p.pin}}">"""
    + svg("M12 17v5M8 3h8l-1 6 3 4H6l3-4-1-6z", 12)
    + """{{p.pinLabel}}</button><a class="sp-tool" href="dashboard-desktop-product.html">"""
    + svg("M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4", 12)
    + """Modifier</a><button type="button" class="sp-tool" onClick="{{p.share}}">"""
    + ico("icons.share", 12)
    + """Publier</button></span>""",
)
TIMELINE = (
    """<div class="sp-tl">"""
    + each(
        "tgroups",
        "tg",
        '''<div class="sp-tlg"><span class="dp-k" style="color: var(--text)">{{tg.label}}</span><span class="dp-rule"></span><span style="'''
        + MONO
        + """; font-size: 11px; color: var(--faint)">{{tg.n}}</span></div>"""
        + each(
            "tg.items",
            "p",
            """<div class="sp-tli"><span aria-hidden="true" class="sp-tldot" style="{{p.evDot}}"></span>
              <div class="sp-tlev"><span class="dp-k" style="color: {{p.evColor}}">{{p.evKind}}</span><span>{{p.evText}}</span></div>
              <article class="sp-pc sp-tlc" style="{{p.card}}">
                <a href="{{p.href}}" class="sp-shot" style="{{p.shotRow}}" aria-label="{{p.aria}}">"""
            + ico("p.icon", 40, "1.2")
            + """<span class="sp-pstamps">"""
            + iff(
                "p.sold",
                '<span class="pc-stamp" style="transform: none; background: rgba(10,12,16,.7)">épuisé</span>',
            )
            + iff("p.isPinned", '<span class="pc-stamp">à la une</span>')
            + """</span></a>
                <div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; padding: 12px 14px">
                  <div style="display: flex; align-items: flex-start; gap: 10px"><a href="{{p.href}}" style="flex: 1; min-width: 0; """
            + SG
            + """; font-size: 17px; font-weight: 700; letter-spacing: -0.01em; line-height: 1.25; color: var(--text); text-decoration: none">{{p.name}}</a><span class="mk-tag" style="background: var(--text); color: var(--bg)"><span style="font-size: 16px">{{p.price}}</span><span style="font-size: 11px">DT</span></span></div>
                  <div style="display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--muted)"><span style="white-space: nowrap">{{p.cat}}</span>"""
            + each("p.dots", "pd", '<span aria-hidden="true" style="{{pd.style}}"></span>', 2)
            + '''<span style="'''
            + ELL
            + """">{{p.opts}}</span></div>
                  <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: auto; padding-top: 8px; font-size: 12px; color: var(--muted)"><span title="{{p.okText}}" style="display: inline-flex; align-items: center; gap: 5px; white-space: nowrap">"""
            + ico("icons.image", 12)
            + """<span aria-hidden="true" style="display: inline-flex; gap: 2px">"""
            + each("p.segs", "sg", '<span style="{{sg.style}}"></span>', 10)
            + '''</span>{{p.okShort}}</span><span style="'''
            + MONO
            + """; font-size: 11px">{{p.orders}}</span><span style="color: {{p.stockColor}}">{{p.stock}}</span><span style="flex: 1"></span>"""
            + iff(
                "p.canAlert",
                '<button type="button" class="sp-tool" aria-pressed="{{p.alerted}}" onClick="{{p.alert}}">'
                + ico("icons.bell", 12)
                + "{{p.alertLabel}}</button>",
            )
            + TOOLS_INLINE
            + """</div>
                </div>
              </article>
            </div>""",
            3,
        ),
        2,
    )
    + """</div>"""
)

PRODUCTS = (
    """<!-- ============ Produits ============ -->
      """
    + iff(
        "showProducts",
        """<div style="display: flex; align-items: center; gap: 8px; margin-top: 18px; flex-wrap: wrap">
          """
        + iff(
            "hasQ",
            '<span class="sp-qres">'
            + ico("icons.search", 12)
            + '« {{q}} »<button type="button" onClick="{{clearQ}}" aria-label="Effacer la recherche" class="sp-tool" style="width: 24px; height: 24px; padding: 0; border: 0; border-radius: 50%; justify-content: center">'
            + svg(X, 10, "3")
            + "</button></span>",
        )
        + """
          """
        + iff(
            "noRail",
            each(
                "pcats",
                "pc",
                '<button type="button" class="sp-chipb" aria-pressed="{{pc.on}}" onClick="{{pc.pick}}">{{pc.label}}<span style="'
                + MONO
                + '; font-size: 10.5px; opacity: .7">{{pc.n}}</span></button>',
                4,
            ),
            "true",
        )
        + """
          <span style="flex: 1"></span>
          <button type="button" class="sp-chipb" aria-pressed="{{stockOnly}}" onClick="{{flipStock}}">En stock</button>
          """
        + iff(
            "showSort",
            '<div class="sp-seg" role="group" aria-label="Ordre">'
            + each(
                "psorts",
                "so",
                '<button type="button" aria-pressed="{{so.on}}" onClick="{{so.pick}}">{{so.label}}</button>',
            )
            + "</div>",
            "true",
        )
        + """
          <div class="sp-seg" role="group" aria-label="Affichage des produits">"""
        + each(
            "pdisps",
            "dz",
            '<button type="button" aria-pressed="{{dz.on}}" onClick="{{dz.pick}}" title="{{dz.label}}" aria-label="{{dz.label}}">'
            + ico("dz.icon", 14)
            + iff("dz.on", "{{dz.label}}")
            + "</button>",
            4,
        )
        + """</div>
        </div>
        <div style="{{prodWrap}}">
          """
        + iff(
            "hasRail",
            """<aside class="sp-box" style="position: sticky; top: 70px; align-self: start; padding: 14px 14px 10px"><div class="dp-k">CATÉGORIES</div>"""
            + each(
                "pcats",
                "pc",
                '<button type="button" onClick="{{pc.pick}}" aria-pressed="{{pc.on}}" style="{{pc.rail}}"><span style="flex: 1; text-align: left">{{pc.label}}</span><span style="'
                + MONO
                + '; font-size: 11px; opacity: .7">{{pc.n}}</span></button>',
                4,
            )
            + """<div class="dp-k" style="margin-top: 14px">PRIX</div><div style="display: flex; flex-direction: column; gap: 2px; margin-top: 4px">"""
            + each(
                "prices",
                "pr",
                '<button type="button" onClick="{{pr.pick}}" aria-pressed="{{pr.on}}" style="{{pr.rail}}"><span style="flex: 1; text-align: left">{{pr.label}}</span><span style="'
                + MONO
                + '; font-size: 11px; opacity: .7">{{pr.n}}</span></button>',
            )
            + """</div><div class="dp-k" style="margin-top: 14px">LIVRAISON</div><p style="margin: 6px 0 4px; font-size: 12.5px; line-height: 1.5; color: var(--muted)">{{you.line}}</p></aside>""",
        )
        + """
          <div style="min-width: 0">
            <div style="margin-bottom: 12px; font-size: 13px; color: var(--muted)">{{prodCount}}</div>
            """
        + iff(
            "pGrid",
            '<div class="{{gridCls}}">' + ADD_TILE + each("prods", "p", pcard(), 4) + "</div>",
            "true",
        )
        + """
            """
        + iff("pTime", TIMELINE)
        + """
            """
        + iff(
            "pLook",
            '<div class="sp-grid sp-g2 sp-look">'
            + each("prods", "p", pcard("", 72), 2)
            + ADD_TILE
            + "</div>",
        )
        + """
            """
        + iff(
            "pList",
            """<div class="sp-box" style="padding: 0; overflow: hidden">"""
            + each(
                "prods",
                "p",
                """<div class="sp-lrow"><a href="{{p.href}}" style="{{p.thumb}}" aria-label="{{p.aria}}">"""
                + ico("p.icon", 24, "1.3")
                + """</a><a href="{{p.href}}" style="min-width: 0; color: var(--text); text-decoration: none"><span style="display: block; font-size: 14.5px; font-weight: 700; """
                + ELL
                + """">{{p.name}}</span><span style="display: block; font-size: 12.5px; color: var(--muted); """
                + ELL
                + """">{{p.cat}} · {{p.opts}}</span></a><span class="sp-hide" style="display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--muted)"><span aria-hidden="true" style="display: inline-flex; gap: 2px">"""
                + each("p.segs", "sg", '<span style="{{sg.style}}"></span>', 10)
                + '''</span>{{p.okShort}}</span><span class="sp-hide" style="font-size: 12.5px; color: {{p.stockColor}}">{{p.stock}}</span><span class="sp-hide" style="'''
                + MONO
                + """; font-size: 11.5px; color: var(--muted)">{{p.orders}}</span><span style="display: flex; align-items: center; gap: 8px; justify-content: flex-end"><span class="mk-tag" style="background: var(--text); color: var(--bg)"><span style="font-size: 15px">{{p.price}}</span><span style="font-size: 10.5px">DT</span></span>"""
                + iff(
                    "p.own",
                    '<button type="button" class="sp-tool" aria-pressed="{{p.pinned}}" aria-disabled="{{p.pinOff}}" title="{{p.pinTitle}}" onClick="{{p.pin}}" aria-label="{{p.pinLabel}}">'
                    + svg("M12 17v5M8 3h8l-1 6 3 4H6l3-4-1-6z", 12)
                    + "</button>",
                )
                + """</span></div>""",
                5,
            )
            + """</div>"""
            + iff(
                "ownTools",
                '<button type="button" class="tl-link" onClick="{{newProduct}}" style="margin-top: 10px; background: transparent; font-family: inherit; cursor: pointer">+ Ajouter un produit</button>',
            ),
        )
        + """
            """
        + iff(
            "prodsEmpty",
            '<div style="padding: 38px 20px; border: 1px dashed var(--line-hi); border-radius: 20px; text-align: center; color: var(--muted); font-size: 14.5px">{{emptyText}} <button type="button" onClick="{{resetProds}}" style="border: 0; background: transparent; color: var(--text); font-family: inherit; font-size: 14.5px; font-weight: 700; text-decoration: underline; text-underline-offset: 3px; cursor: pointer">Tout afficher</button></div>',
        )
        + """
          </div>
        </div>""",
    )
    + """

      """
)

# ---------- the side cards: each one is an object that does something ----------
SIDE = (
    """<aside class="sp-side" aria-label="En bref">
          """
    + iff(
        "mine.has",
        """<section class="sp-box" style="border-style: dashed; border-color: var(--line-hi)"><div style="display: flex; align-items: center; gap: 7px"><div class="dp-k" style="flex: 1">VOUS ET CETTE BOUTIQUE</div><span style="display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: var(--faint)">"""
        + ico("icons.eyeOff", 12)
        + """vous seul</span></div><div style="margin-top: 7px; """
        + SG
        + """; font-size: 17px; font-weight: 700">{{mine.title}}</div>"""
        + each(
            "mine.rows",
            "mr",
            """<a href="{{mr.href}}" style="display: grid; grid-template-columns: 38px minmax(0, 1fr) auto; gap: 10px; align-items: center; margin-top: 9px; color: var(--text); text-decoration: none"><span style="{{mr.thumb}}">"""
            + ico("mr.icon", 17, "1.5")
            + """</span><span style="min-width: 0"><span style="display: block; font-size: 13.5px; font-weight: 700; """
            + ELL
            + """">{{mr.name}}</span><span style="display: block; """
            + MONO
            + """; font-size: 11px; color: var(--faint)">{{mr.id}}</span></span><span class="hm-chip" style="color: {{mr.color}}">{{mr.state}}</span></a>""",
            2,
        )
        + """<a class="tl-link" href="orders-desktop-list.html" style="margin: 8px 0 0 -10px">Toutes mes commandes</a></section>""",
    )
    + """
          <section class="sp-tk" aria-label="Livraison chez vous">
            <div class="sp-tkmain">
              <div style="display: flex; align-items: center; gap: 6px"><div class="dp-k" style="flex: 1; color: var(--green)">LIVRAISON CHEZ VOUS</div></div>
              <button type="button" onClick="{{you.flip}}" aria-expanded="{{you.open}}" class="hm-ghost" style="display: inline-flex; align-items: center; gap: 6px; height: 32px; margin: 8px 0 0 -6px; padding: 0 9px 0 7px; border: 1px solid transparent; border-radius: 10px; background: transparent; color: var(--text); font-family: 'Space Grotesk', sans-serif; font-size: 18px; font-weight: 700; cursor: pointer">"""
    + svg(PIN, 15)
    + """{{you.name}}<span style="display: flex; color: var(--muted)">"""
    + svg("M6 9l6 6 6-6", 13, "2.6")
    + """</span></button>
              <div class="{{you.cls}}"><span aria-hidden="true" class="sp-rdot"></span><span aria-hidden="true" class="sp-rline"><span class="sp-truck">"""
    + ico("icons.truck", 16)
    + """</span></span><span aria-hidden="true" class="sp-rdot sp-rend"></span></div>
              <div style="display: flex; justify-content: space-between; margin-top: 4px; """
    + MONO
    + """; font-size: 10.5px; color: var(--faint)"><span>{{shop.gov}}</span><span>{{you.name}}</span></div>
              <div style="margin-top: 8px; font-size: 12.5px; line-height: 1.45; color: var(--muted)">{{you.text}}</div>
            </div>
            <div class="sp-tkstub"><span class="mk-tag" style="height: 32px; padding: 0 10px 0 18px; background: var(--text); color: var(--bg)"><span style="font-size: 17px">{{you.fee}}</span><span style="font-size: 10.5px">{{you.feeUnit}}</span></span><span class="sp-leaf"><b>DÉLAI</b><span style="display: block; padding: 4px 0 0; """
    + SG
    + """; font-size: 19px; font-weight: 700; line-height: 1">{{you.days}}</span><span style="display: block; padding: 1px 0 5px; font-size: 10.5px; color: var(--muted)">{{you.daysUnit}}</span></span></div>
            """
    + iff(
        "you.open",
        '<div class="tl-up" style="grid-column: 1 / -1; padding: 10px 14px 12px; border-top: 1.5px dashed var(--line-hi)">'
        + each(
            "you.regs",
            "yg",
            '<div style="display: flex; gap: 4px; flex-wrap: wrap; align-items: center; margin-top: 5px"><span class="dp-k" style="width: 100%; margin-top: 3px">{{yg.name}}</span>'
            + each(
                "yg.govs",
                "gg",
                '<button type="button" class="{{gg.cls}}" onClick="{{gg.pick}}">{{gg.label}}</button>',
                3,
            )
            + "</div>",
            7,
        )
        + "</div>",
    )
    + """
          </section>
          """
    + iff(
        "place.has",
        """<section class="sp-box"><div style="display: flex; align-items: center; gap: 8px"><div class="dp-k" style="flex: 1">LE MAGASIN</div><span style="display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 700; color: var(--green)"><span aria-hidden="true" class="sp-pulse"></span>{{place.today}}</span></div>
            <div class="sp-mapt" aria-hidden="true"><span class="sp-pin">"""
        + svg(
            "M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
            17,
            "2.2",
        )
        + """</span></div>
            <div style="margin-top: 10px; font-size: 14.5px; font-weight: 700">{{place.addr}}</div><div style="font-size: 12.5px; color: var(--muted)">{{place.gov}} · {{place.hours}}</div>
            <div style="display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; margin-top: 10px">"""
        + each("place.days", "pd", '<span style="{{pd.style}}">{{pd.d}}</span>', 7)
        + """</div>
            <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-top: 12px"><button type="button" class="sp-tool" onClick="{{place.copy}}" style="height: 36px; justify-content: center; color: var(--text)">{{place.copyLabel}}</button><button type="button" class="sp-tool" onClick="{{place.go}}" style="height: 36px; justify-content: center; color: var(--text)">{{place.goLabel}}</button></div>
            <div style="display: flex; align-items: center; gap: 8px; margin-top: 9px"><span style="flex: 1; font-size: 11.5px; color: var(--faint)">Adresse déclarée par la boutique.</span>"""
        + iff(
            "place.mine",
            '<a class="tl-link tl-plain" href="settings-desktop-store-shop.html" style="font-size: 12px">Modifier</a>',
        )
        + """</div></section>""",
        "true",
    )
    + '''
          <section class="sp-box"><div style="display: flex; align-items: center; gap: 8px"><span aria-hidden="true" class="sp-pulse"></span><div class="dp-k" style="flex: 1; color: var(--green)">{{live.k}}</div><span style="'''
    + MONO
    + """; font-size: 10.5px; color: var(--faint)">{{live.ago}}</span></div>
            <div style="margin-top: 7px; """
    + SG
    + """; font-size: 17px; font-weight: 700">{{live.title}}</div>
            <div aria-hidden="true" style="display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 5px; align-items: end; height: 52px; margin-top: 10px">"""
    + each(
        "live.days",
        "ld",
        '<div style="display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 4px; height: 100%"><span style="{{ld.bar}}"></span><span style="'
        + MONO
        + '; font-size: 9.5px; color: {{ld.c}}; font-weight: {{ld.w}}">{{ld.d}}</span></div>',
        7,
    )
    + """</div>
            <div class="dp-k" style="margin-top: 13px">CE QU'ON LUI DEMANDE LE PLUS</div>"""
    + each(
        "sfaqs",
        "sq",
        '<div style="border-top: {{sq.border}}; margin-top: {{sq.mt}}"><button type="button" onClick="{{sq.flip}}" aria-expanded="{{sq.open}}" style="display: flex; align-items: center; gap: 8px; width: 100%; padding: 9px 0; border: 0; background: transparent; color: var(--text); font-family: inherit; font-size: 13px; font-weight: 700; text-align: left; cursor: pointer"><span style="flex: 1">{{sq.q}}</span><span style="'
        + MONO
        + '; color: var(--muted)">{{sq.mark}}</span></button>'
        + iff(
            "sq.open",
            '<p class="tl-up" style="margin: 0 0 9px; font-size: 12.5px; line-height: 1.55; color: var(--muted)">{{sq.a}}</p>',
        )
        + "</div>",
        2,
    )
    + """
            <button type="button" onClick="{{goInfos}}" class="tl-link" style="margin: 4px 0 0 -10px; background: transparent; font-family: inherit">Toutes les infos</button></section>
          <section class="sp-box"><div style="display: flex; align-items: center; gap: 10px"><div class="dp-k" style="flex: 1">RETOURS ET ÉCHANGES</div><span class="sp-rstamp">{{ret.a}}<small>{{ret.b}}</small></span></div>"""
    + each(
        "ret.rows",
        "rr",
        '<div style="display: flex; gap: 9px; margin-top: 9px; font-size: 12.5px; line-height: 1.45"><span style="display: flex; margin-top: 2px; color: {{rr.color}}">'
        + ico("rr.icon", 13, "2.8")
        + '</span><span style="color: {{rr.tc}}">{{rr.t}}</span></div>',
        2,
    )
    + """</section>
          <section class="sp-box"><div style="display: flex; align-items: center; gap: 8px"><div class="dp-k" style="flex: 1">HASHTAGS DE LA BOUTIQUE</div><span style="font-size: 11px; color: var(--faint)">un clic = ses produits avec ce hashtag</span></div><div style="display: flex; gap: 7px; flex-wrap: wrap; align-items: center; margin-top: 10px">"""
    + each(
        "hashtags",
        "ht",
        '<button type="button" class="sp-htag" aria-pressed="{{ht.on}}" onClick="{{ht.pick}}" style="font-size: {{ht.size}}">{{ht.t}}<span style="font-size: 10.5px; opacity: .6">{{ht.n}}</span></button>',
        4,
    )
    + """</div></section>
          """
    + iff(
        "sideProds",
        """<section class="sp-box" style="padding: 13px 0 6px"><div class="dp-k" style="padding: 0 17px">PRODUITS À LA UNE</div>"""
        + each(
            "featured",
            "fp",
            """<a href="{{fp.href}}" style="display: grid; grid-template-columns: 46px minmax(0, 1fr) auto; gap: 11px; align-items: center; padding: 8px 17px; color: var(--text); text-decoration: none"><span style="{{fp.thumb}}">"""
            + ico("fp.icon", 20, "1.4")
            + """</span><span style="min-width: 0"><span style="display: block; font-size: 13.5px; font-weight: 700; """
            + ELL
            + '''">{{fp.name}}</span><span style="display: block; font-size: 12px; color: var(--muted)">{{fp.orders}}</span></span><span style="'''
            + MONO
            + """; font-size: 13px; font-weight: 700">{{fp.price}} DT</span></a>""",
        )
        + """<button type="button" onClick="{{goProducts}}" class="tl-link" style="margin: 2px 0 0 7px; background: transparent; font-family: inherit">Tous les produits</button></section>""",
    )
    + """
        </aside>"""
)
