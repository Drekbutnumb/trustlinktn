"""Messages page (a buyer's and a store's): styles and template. Conversations exist only around a product (a
question) or an order. Three columns: the list, the conversation, the context. Reuses the store page's classes."""

import sync_snips
from st_tpl import ELL, LOCK, MONO, SG, each, ico, iff, svg

FLAG = "M5 21V4h11l-1.5 4L16 12H5"
CHAT = "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"

CSS = (
    sync_snips.UPCSS
    + """.ms-wrap{position:relative;z-index:1;display:grid;grid-template-columns:252px minmax(0,1fr) 272px;margin-top:16px;height:calc(100vh - 118px);min-height:620px;border:1px solid var(--line-hi);border-radius:24px;background:var(--card);overflow:hidden;box-shadow:0 40px 80px -60px #000}
.ms-list{display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--line2)}
.ms-rows{flex:1;min-height:0;overflow-y:auto}
.ms-row{position:relative;display:grid;grid-template-columns:42px minmax(0,1fr) auto;gap:10px;align-items:center;width:100%;padding:12px 12px 12px 16px;border:0;border-top:1px solid var(--line2);background:transparent;color:var(--text);font-family:inherit;text-align:left;cursor:pointer;transition:background .2s ease}
.ms-row::before{content:"";position:absolute;left:0;top:12px;bottom:12px;width:3px;border-radius:0 3px 3px 0;background:var(--kc);opacity:.5;transition:top .2s ease,bottom .2s ease,opacity .2s ease}
.ms-row:hover{background:color-mix(in srgb,var(--panel2) 55%,transparent)}
.ms-row[aria-current="true"]{background:var(--panel2)}
.ms-row[aria-current="true"]::before{top:0;bottom:0;opacity:1}
.ms-thumb{position:relative;display:flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:13px;flex-shrink:0;color:#fff}
.ms-thumb>i{position:absolute;right:-5px;bottom:-5px;display:flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;border:2px solid var(--card-solid);font-family:'Space Grotesk',sans-serif;font-size:9px;font-weight:700;font-style:normal;color:#fff}
.ms-kind{display:block;font-family:'JetBrains Mono',monospace;font-size:10.5px;font-weight:600;letter-spacing:.08em;color:var(--kc);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ms-steps{display:flex;gap:3px}
.ms-steps>i{width:15px;height:3px;border-radius:2px}
.ms-dot{display:flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:#E70013;color:#fff;font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:700}
.ms-todo{flex-shrink:0;padding:1px 6px;border:1px solid currentColor;border-radius:6px;font-family:'JetBrains Mono',monospace;font-size:9.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--warn-text)}
.ms-conv{display:flex;flex-direction:column;min-width:0;min-height:0}
.ms-head{position:relative;display:flex;flex-direction:column;gap:13px;padding:14px 20px 14px;background:var(--input);border-bottom:1.5px dashed var(--line-hi)}
.ms-head::before,.ms-head::after{content:"";position:absolute;bottom:-9px;width:16px;height:16px;border-radius:50%;background:var(--card-solid);border:1px solid var(--line-hi);z-index:2}
.ms-head::before{left:-9px}.ms-head::after{right:-9px}
.ms-rail{display:grid;grid-template-columns:repeat(5,minmax(0,1fr))}
.ms-st{position:relative;display:flex;flex-direction:column;align-items:center;gap:6px}
.ms-st::before{content:"";position:absolute;top:5px;right:50%;width:100%;border-top:2px solid var(--lc,var(--line-hi))}
.ms-st:first-child::before{display:none}
.ms-st>i{position:relative;z-index:1;width:12px;height:12px;border-radius:50%;box-sizing:border-box}
.ms-flow{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:9px;padding:20px 22px 16px;background:radial-gradient(color-mix(in srgb,var(--text) 5%,transparent) 1px,transparent 1px) 0 0/18px 18px}
.ms-flow>:first-child{margin-top:auto}
.ms-sys{display:flex;align-items:center;gap:12px;margin:6px 0}
.ms-sys::before,.ms-sys::after{content:"";flex:1;border-top:1px dashed var(--line-hi)}
.ms-evt{display:inline-flex;align-items:center;gap:7px;font-family:'JetBrains Mono',monospace;font-size:11px;letter-spacing:.04em;color:var(--muted)}
.ms-daychip{padding:3px 10px;border:1px solid var(--line);border-radius:999px;background:var(--card-solid);font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:600;letter-spacing:.14em;color:var(--faint)}
.ms-m{display:flex;flex-direction:column;gap:4px;max-width:74%}
.ms-r{align-self:flex-end;align-items:flex-end}
.ms-l{align-self:flex-start;align-items:flex-start}
.ms-b{display:flex;flex-direction:column;gap:7px;padding:10px 14px;border-radius:18px;font-size:14.5px;line-height:1.5;overflow-wrap:anywhere}
.ms-me{background:var(--text);color:var(--bg);border-bottom-right-radius:6px}
.ms-them{background:var(--card-solid);border:1px solid var(--line-hi);border-bottom-left-radius:6px;box-shadow:inset 3px 0 0 var(--kc)}
.ms-ph{display:flex;align-items:center;justify-content:center;width:220px;max-width:100%;height:132px;border-radius:12px;color:#fff}
.ms-tr{display:flex;flex-direction:column;gap:2px;padding-top:7px;border-top:1px dashed var(--line-hi);font-size:13.5px;color:var(--muted)}
.ms-meta{display:flex;align-items:center;gap:10px;font-family:'JetBrains Mono',monospace;font-size:10.5px;color:var(--faint)}
.ms-act{padding:0;border:0;background:transparent;color:var(--muted);font-family:'IBM Plex Sans',sans-serif;font-size:12px;font-weight:700;cursor:pointer}
.ms-act:hover{color:var(--text);text-decoration:underline}
.ms-warn{display:flex;gap:10px;margin-top:3px;padding:11px 13px;border:1.5px dashed var(--warn-text);border-radius:14px;background:var(--card-solid);font-size:13px;line-height:1.5}
.ms-comp{padding:12px 16px 12px;border-top:1px solid var(--line2);background:var(--card)}
.ms-ready{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-bottom:10px}
.ms-rchip{background:transparent;font-family:inherit;color:var(--text);cursor:pointer}
.ms-guard{display:flex;align-items:center;gap:8px;margin-bottom:8px;font-size:12.5px;font-weight:600;line-height:1.4}
.ms-file{display:flex;align-items:center;gap:10px;margin-bottom:9px;padding:7px 9px;border:1px solid var(--green);border-radius:12px;background:color-mix(in srgb,var(--green) 9%,transparent);font-size:13px}
.ms-in{display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:9px;align-items:end}
.ms-clip{display:flex;align-items:center;justify-content:center;width:44px;height:44px;border:1px solid var(--line-hi);border-radius:13px;color:var(--muted)}
.ms-clip:hover{color:var(--text);border-color:var(--text)}
.ms-ta{field-sizing:content;min-height:44px;max-height:132px;resize:none;border-radius:13px}
.ms-closed{display:flex;align-items:center;gap:12px;padding:14px 18px;border-top:1.5px dashed var(--line-hi);background:var(--input);font-size:13px;line-height:1.5;color:var(--muted)}
.ms-ctx{display:flex;flex-direction:column;gap:14px;min-height:0;overflow-y:auto;padding:16px;border-left:1px solid var(--line2);background:var(--input)}
.ms-slip{position:relative;padding:15px 16px 16px;border:1px solid var(--line-hi);border-radius:18px;background:var(--card-solid)}
.ms-kv{display:flex;align-items:baseline;gap:10px;padding:6px 0;border-top:1px solid var(--line2);font-size:13px}
.ms-kv>span{flex:0 0 auto;color:var(--muted)}
.ms-kv>strong{flex:1;min-width:0;text-align:right;font-weight:700}
.ms-perf{position:relative;height:1px;margin:12px -16px;border-top:1.5px dashed var(--line-hi)}
.ms-perf::before,.ms-perf::after{content:"";position:absolute;top:-9px;width:16px;height:16px;border-radius:50%;background:var(--input);border:1px solid var(--line-hi)}
.ms-perf::before{left:-9px}.ms-perf::after{right:-9px}
.ms-step{display:flex;align-items:center;gap:10px;padding:4px 0;font-size:13px}
.ms-step>i{width:10px;height:10px;border-radius:50%;flex-shrink:0;box-sizing:border-box}
.ms-card{background:var(--card-solid)}
.ms-wm{margin-top:9px;padding:6px 9px;border:1px dashed var(--line-hi);border-radius:9px;font-family:'JetBrains Mono',monospace;font-size:10px;letter-spacing:.06em;color:var(--faint)}
.ms-lock{display:flex;gap:9px;margin-top:10px;padding:10px 11px;border:1.5px dashed var(--line-hi);border-radius:12px;font-size:12.5px;line-height:1.45;color:var(--muted)}
.ms-none{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:30px;text-align:center}
@media (max-width:1240px){.ms-wrap{grid-template-columns:252px minmax(0,1fr)}.ms-ctx{display:none}}
@media (max-width:860px){.ms-wrap{grid-template-columns:minmax(0,1fr);height:auto}.ms-list{border-right:0;border-bottom:1px solid var(--line2);max-height:320px}}
"""
)

KV = lambda p: (
    '<div class="ms-kv"><span>{{%s.k}}</span><strong style="{{%s.style}}">{{%s.v}}</strong></div>'
    % (p, p, p)
)

ROW = (
    """<button type="button" class="ms-row" aria-current="{{c.cur}}" onClick="{{c.open}}" style="{{c.kc}}"><span class="ms-thumb" aria-hidden="true" style="{{c.thumb}}">"""
    + ico("c.icon", 20, "1.5")
    + """<i style="{{c.av}}">{{c.ini}}</i></span>
              <span style="min-width: 0"><span style="display: flex; align-items: center; gap: 7px"><span style="font-size: 14.5px; font-weight: 700; """
    + ELL
    + """">{{c.name}}</span></span>
                <span class="ms-kind">{{c.kind}}</span>
                <span style="display: block; font-size: 13px; color: {{c.lastC}}; font-weight: {{c.lastW}}; """
    + ELL
    + """">{{c.last}}</span>"""
    + iff(
        "c.hasFoot",
        '<span style="display: flex; align-items: center; gap: 8px; margin-top: 6px">'
        + iff(
            "c.isOrder",
            '<span class="ms-steps" title="{{c.stepTitle}}">'
            + each("c.steps", "sx", '<i style="{{sx.style}}"></i>', 5)
            + "</span>",
        )
        + iff("c.todo", '<span class="ms-todo">à répondre</span>')
        + "</span>",
        "true",
    )
    + '''</span>
              <span style="display: flex; flex-direction: column; align-items: flex-end; gap: 7px"><span style="'''
    + MONO
    + """; font-size: 11px; color: var(--faint)">{{c.when}}</span>"""
    + iff("c.hasUnread", '<span class="ms-dot" aria-label="non lus">{{c.unread}}</span>')
    + """</span></button>"""
)

WARN = (
    """<div class="ms-warn" role="note"><span style="display: flex; margin-top: 2px; color: var(--warn-text)">"""
    + ico("icons.shield", 16)
    + """</span><span><strong>Cette boutique demande un paiement avant la livraison.</strong><br><span style="color: var(--muted)">Sur TrustLinkTN, on paie au livreur, quand le colis est là. Ne payez rien à l'avance. Ce message n'est pas bloqué : vous décidez.</span></span></div>"""
)

MSG = (
    iff("m.isDay", '<div class="ms-sys"><span class="ms-daychip">{{m.t}}</span></div>')
    + iff(
        "m.isSys",
        '<div class="ms-sys"><span class="ms-evt"><span style="display: flex; color: var(--kc)">'
        + ico("m.icon", 12, "2.4")
        + '</span>{{m.t}}<span style="color: var(--faint)">{{m.time}}</span></span></div>',
    )
    + iff(
        "m.isMsg",
        """<div class="ms-m {{m.side}}"><div class="ms-b {{m.cls}}">"""
        + iff(
            "m.hasPhoto",
            '<span class="ms-ph" style="{{m.photo}}">' + ico("icons.image", 24, "1.4") + "</span>",
        )
        + """<span>{{m.t}}</span>"""
        + iff(
            "m.trOpen",
            '<span class="ms-tr"><span class="dp-k" style="font-size: 9.5px">TRADUCTION</span>{{m.tr}}</span>',
        )
        + """</div>
              <div class="ms-meta"><span>{{m.time}}{{m.seen}}</span>"""
        + iff(
            "m.canTr",
            '<button type="button" class="ms-act" onClick="{{m.flipTr}}">{{m.trLabel}}</button>',
        )
        + iff(
            "m.canReport",
            '<button type="button" class="ms-act" onClick="{{m.report}}">Signaler</button>',
        )
        + """</div>"""
        + iff("m.hasWarn", WARN)
        + """</div>""",
        "true",
    )
)

COMP = iff(
    "comp.open",
    """<div class="ms-comp">"""
    + iff(
        "comp.hasReady",
        '<div class="ms-ready"><span class="dp-k">RÉPONSES PRÊTES</span>'
        + each(
            "comp.ready",
            "rr",
            '<button type="button" class="hm-chip hm-ghost ms-rchip" onClick="{{rr.use}}">{{rr.t}}</button>',
            3,
        )
        + '<a class="tl-link tl-plain" href="dashboard-desktop-settings-replies.html" style="font-size: 12px">Gérer</a></div>',
    )
    + each(
        "comp.guards",
        "gd",
        '<div class="ms-guard" role="status" style="color: {{gd.c}}"><span style="display: flex">'
        + svg(FLAG, 13, "2.4")
        + "</span>{{gd.t}}</div>",
        1,
    )
    + iff(
        "comp.hasFile",
        '<div class="ms-file tl-up"><span aria-hidden="true" style="{{comp.fileThumb}}"></span><span style="flex: 1; min-width: 0; '
        + ELL
        + '">{{comp.fileName}}</span><button type="button" class="sp-tool" onClick="{{comp.dropFile}}">Retirer</button></div>',
    )
    + """<div class="ms-in"><label class="ms-clip ob-up" title="Importer une photo">"""
    + ico("icons.image", 18)
    + """<input type="file" accept="image/png,image/jpeg,image/webp" onChange="{{comp.onFile}}" aria-label="Importer une photo"></label><textarea class="sp-in ms-ta" id="ms-ta" rows="1" value="{{comp.text}}" onChange="{{comp.on}}" onKeyDown="{{comp.key}}" placeholder="{{comp.ph}}" aria-label="Votre message"></textarea><button type="button" onClick="{{comp.send}}" aria-disabled="{{comp.off}}" class="hm-go" style="height: 44px; padding: 0 20px; border-radius: 13px; """
    + SG
    + '''; font-size: 14.5px; font-weight: 700; cursor: {{comp.cursor}}">Envoyer</button></div>
            <div style="display: flex; gap: 10px; margin-top: 8px; font-size: 11.5px; color: var(--faint)"><span style="flex: 1">{{comp.note}}</span><span style="'''
    + MONO
    + """">Ctrl ↵</span></div></div>""",
    "true",
) + iff(
    "comp.closed",
    """<div class="ms-closed"><span style="display: flex">"""
    + svg(LOCK, 16, "2.2")
    + """</span><span style="flex: 1"><strong style="color: var(--text)">{{comp.closedK}}</strong><br>{{comp.closedV}}</span><a class="sp-tool" href="{{ctx.claimHref}}" style="height: 34px">Ouvrir un litige</a></div>""",
)

SLIP = iff(
    "ctx.isOrder",
    '''<section class="ms-slip" style="{{conv.kc}}"><div style="display: flex; align-items: center; gap: 8px"><div class="dp-k" style="flex: 1">LA COMMANDE</div><span class="sp-rstamp" style="transform: rotate(3deg); font-size: 10.5px; border-color: var(--kc); color: var(--kc)">{{ctx.state}}</span></div>
            <div style="'''
    + MONO
    + """; font-size: 18px; font-weight: 600; margin: 6px 0 8px">{{ctx.ref}}</div>"""
    + each("ctx.rows", "cr", KV("cr"), 5)
    + iff(
        "ctx.hasContact",
        """<div class="ms-perf" aria-hidden="true"></div><div class="dp-k">POUR LIVRER · DONNÉ PAR L'ACHETEUR</div>"""
        + each("ctx.contact", "cc", KV("cc"), 2)
        + """<div style="display: flex; align-items: center; gap: 8px; margin-top: 8px"><button type="button" class="sp-tool" onClick="{{ctx.flipShown}}" style="height: 30px">{{ctx.shownLabel}}</button><span style="flex: 1; font-size: 11px; line-height: 1.35; color: var(--faint)">{{ctx.shownNote}}</span></div>""",
    )
    + """
            <div class="ms-perf" aria-hidden="true"></div>"""
    + each(
        "ctx.steps",
        "cs",
        '<div class="ms-step"><i style="{{cs.node}}"></i><span style="flex: 1; color: {{cs.c}}; font-weight: {{cs.w}}">{{cs.k}}</span><span style="'
        + MONO
        + '; font-size: 11px; color: var(--faint)">{{cs.date}}</span></div>',
        5,
    )
    + """
            <div style="display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; margin-top: 12px"><a class="sp-tool" href="{{ctx.orderHref}}" style="height: 36px; justify-content: center; color: var(--text)">{{ctx.orderLabel}}</a><a class="sp-tool" href="{{ctx.claimHref}}" style="height: 36px; justify-content: center">Ouvrir un litige</a></div></section>""",
    "true",
)

ASK = iff(
    "ctx.isAsk",
    """<section class="sp-box ms-card" style="{{conv.kc}}"><div class="dp-k">LE PRODUIT</div>
            <div style="display: grid; grid-template-columns: 68px minmax(0, 1fr); gap: 12px; align-items: center; margin-top: 10px"><span aria-hidden="true" style="{{ctx.shot}}">"""
    + ico("icons.tag", 24, "1.4")
    + """</span><span style="min-width: 0"><span style="display: block; font-size: 15px; font-weight: 700; line-height: 1.3">{{ctx.prod}}</span><span class="mk-tag" style="height: 28px; margin-top: 7px; padding: 0 10px 0 18px; background: var(--text); color: var(--bg)"><span style="font-size: 14px">{{ctx.price}}</span><span style="font-size: 10px">DT</span></span></span></div>
            <div style="margin-top: 10px; font-size: 12.5px; line-height: 1.5; color: var(--muted)">{{ctx.prodNote}}</div>
            <div style="display: flex; gap: 8px; margin-top: 12px">"""
    + iff(
        "ctx.canOrder",
        '<a class="hm-go" href="order-desktop.html" style="flex: 1; display: flex; align-items: center; justify-content: center; height: 40px; border-radius: 12px; '
        + SG
        + '; font-size: 14px; font-weight: 700; text-decoration: none">Commander</a>',
    )
    + """<a class="sp-tool" href="{{ctx.seeHref}}" style="flex: 1; height: 40px; justify-content: center; color: var(--text)">{{ctx.seeLabel}}</a></div></section>""",
)

PARTY = (
    """<section class="sp-box ms-card"><div class="dp-k">{{party.k}}</div>
            <div style="display: flex; align-items: center; gap: 11px; margin-top: 10px"><span aria-hidden="true" style="{{party.logo}}">{{party.ini}}</span><span style="min-width: 0"><span style="display: block; font-size: 15px; font-weight: 700">{{party.name}}</span><span style="display: block; font-size: 12px; color: var(--muted)">{{party.sub}}</span></span></div>
            """
    + iff(
        "party.hasTag",
        '<span class="{{party.tagCls}}" style="cursor: default; height: 24px; margin-top: 9px; font-size: 11.5px">{{party.tag}}</span>',
    )
    + iff(
        "party.open",
        '<div style="margin-top: 9px">'
        + each("party.rows", "pr", KV("pr"), 3)
        + "</div>"
        + iff("party.hasMark", '<div class="ms-wm">{{party.mark}}</div>'),
        "true",
    )
    + iff(
        "party.locked",
        '<div class="ms-lock"><span style="display: flex; margin-top: 1px">'
        + svg(LOCK, 14, "2.2")
        + "</span><span>{{party.lockText}}</span></div>",
    )
    + iff(
        "party.hasHref",
        '<a class="tl-link" href="{{party.href}}" style="margin: 8px 0 0 -10px">Voir sa page</a>',
        "true",
    )
    + """</section>"""
)

RULES = (
    """<section style="padding: 2px 4px 6px"><div class="dp-k">QUI VOIT QUOI</div>"""
    + each(
        "rules",
        "ru",
        '<div style="display: flex; gap: 9px; margin-top: 9px; font-size: 12.5px; line-height: 1.45; color: var(--muted)"><span style="display: flex; margin-top: 2px">'
        + ico("ru.icon", 13)
        + "</span><span>{{ru.t}}</span></div>",
        3,
    )
    + """</section>"""
)

MAIN = (
    """<main class="hm-main" id="main" style="{{mainStyle}}">
      <span aria-hidden="true" class="sp-glow"></span>
      <header class="hm-bar" style="position: relative; z-index: 2">
        <div class="sp-top" style="gap: 12px"><span aria-hidden="true" style="display: flex; color: var(--muted)">"""
    + svg(CHAT, 22, "2")
    + """</span><h1 style="margin: 0; """
    + SG
    + """; font-size: 26px; font-weight: 700; letter-spacing: -0.02em">Messages</h1>"""
    + each(
        "heads",
        "hd",
        '<span class="hm-chip" style="height: 26px; color: {{hd.c}}">{{hd.t}}</span>',
        1,
    )
    + """<span style="font-size: 13px; color: var(--muted)">Seulement autour d'un produit ou d'une commande.</span></div>
      </header>

      <div class="ms-wrap">
        <!-- the list: one row per conversation, its kind as a coloured edge -->
        <section class="ms-list" aria-label="Conversations">
          <div style="padding: 14px 14px 12px"><div style="position: relative"><span aria-hidden="true" style="position: absolute; left: 12px; top: 50%; display: flex; transform: translateY(-50%); color: var(--muted)">"""
    + ico("icons.search", 15)
    + """</span><input class="sp-in" id="ms-q" type="search" value="{{q}}" onChange="{{onQ}}" placeholder="{{qPh}}" aria-label="Chercher dans les conversations" style="padding-left: 36px"></div>
            <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-top: 10px">"""
    + each(
        "filters",
        "fl",
        '<button type="button" class="sp-chipb" style="height: 30px" aria-pressed="{{fl.on}}" onClick="{{fl.pick}}">{{fl.label}}<span style="'
        + MONO
        + '; font-size: 10.5px; opacity: .7">{{fl.n}}</span></button>',
        4,
    )
    + """</div></div>
          <div class="ms-rows">"""
    + each("rows", "c", ROW, 4)
    + iff(
        "noRows",
        '<div style="padding: 26px 18px; font-size: 13.5px; line-height: 1.5; color: var(--muted)">{{noRowsText}}</div>',
    )
    + """</div>
        </section>

        <!-- the conversation: its head is the ticket of the order or of the product -->
        <section class="ms-conv" aria-label="Conversation">
          """
    + iff(
        "conv.has",
        """<div class="ms-head" style="{{conv.kc}}"><div style="display: flex; align-items: center; gap: 14px"><span class="ms-thumb" aria-hidden="true" style="{{conv.thumb}}">"""
        + ico("conv.icon", 20, "1.5")
        + '''</span>
            <div style="flex: 1; min-width: 0"><span class="ms-kind" style="font-size: 11px">{{conv.kind}}</span><div style="'''
        + SG
        + """; font-size: 19px; font-weight: 700; letter-spacing: -0.01em; """
        + ELL
        + """">{{conv.title}}</div><div style="display: flex; align-items: center; gap: 8px; margin-top: 3px; font-size: 13px; color: var(--muted)"><span>{{conv.with}}</span>"""
        + iff(
            "conv.hasTag",
            '<span class="{{conv.tagCls}}" style="cursor: default; height: 22px; font-size: 11px">{{conv.tag}}</span>',
        )
        + """</div></div>"""
        + iff(
            "conv.isAsk",
            '<span class="mk-tag" style="background: var(--text); color: var(--bg)"><span style="font-size: 17px">{{conv.price}}</span><span style="font-size: 11px">DT</span></span>',
        )
        + """</div>
            """
        + iff(
            "conv.isOrder",
            '<div class="ms-rail" aria-label="{{conv.railAria}}">'
            + each(
                "conv.rail",
                "rl",
                '<span class="ms-st" style="{{rl.wrap}}"><i style="{{rl.node}}"></i><span style="{{rl.lab}}">{{rl.k}}</span></span>',
                5,
            )
            + "</div>",
            "true",
        )
        + """</div>
          <div class="ms-flow" id="ms-flow" style="{{conv.kc}}">"""
        + each("msgs", "m", MSG, 6)
        + """</div>
          """
        + COMP,
        "true",
    )
    + iff(
        "conv.none",
        """<div class="ms-none"><span aria-hidden="true" style="display: flex; color: var(--faint)">"""
        + svg(CHAT, 46, "1.2")
        + '''</span><div style="'''
        + SG
        + """; font-size: 22px; font-weight: 700">{{none.k}}</div><p style="margin: 0; max-width: 420px; font-size: 14.5px; line-height: 1.6; color: var(--muted)">{{none.v}}</p><a href="{{none.href}}" class="hm-go" style="display: inline-flex; align-items: center; height: 44px; margin-top: 6px; padding: 0 20px; border-radius: 12px; """
        + SG
        + """; font-size: 14.5px; font-weight: 700; text-decoration: none">{{none.go}}</a></div>""",
    )
    + """
        </section>

        <!-- the context: the order or the product, the other side's facts, who sees what -->
        <aside class="ms-ctx" aria-label="Contexte">
          """
    + iff("conv.has", SLIP + ASK + PARTY, "true")
    + RULES
    + """
        </aside>
      </div>
    </main>

    """
)
