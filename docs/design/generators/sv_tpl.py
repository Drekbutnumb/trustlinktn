"""Saved page ("Enregistrés"): styles and template. Reuses the store page's classes (sp-*)."""

from st_tpl import ELL, GHOST, LOCK, MONO, SG, X, each, ico, iff, svg

BELL = "M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7zM10 20a2 2 0 0 0 4 0"
CSS = """.sv-wrap{display:grid;grid-template-columns:214px minmax(0,1fr);gap:24px;align-items:start;margin-top:18px}
.sv-rail{position:sticky;top:70px;display:flex;flex-direction:column;gap:4px}
.sv-list{display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:10px;align-items:center;padding:8px 10px;border:0;border-radius:14px;background:transparent;color:var(--muted);font-family:inherit;font-size:14px;font-weight:600;text-align:left;cursor:pointer;transition:color .2s ease,box-shadow .2s ease}
.sv-list:hover{color:var(--text)}
.sv-list[aria-pressed="true"]{color:var(--text);font-weight:700;box-shadow:inset 0 0 0 1px var(--line-hi)}
.sv-stack{position:relative;width:44px;height:32px}
.sv-stack i{position:absolute;top:0;width:24px;height:32px;border-radius:7px;box-shadow:0 0 0 2px var(--bg)}
.sv-tape{position:relative;display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:16px;padding:12px 16px;border:1px solid var(--line-hi);border-radius:16px;background:var(--card);overflow:hidden}
.sv-tape::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:repeating-linear-gradient(180deg,var(--st) 0 9px,transparent 9px 14px)}
.sv-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;align-items:start}
.sv-card{position:relative;display:flex;flex-direction:column;border:1px solid var(--line);border-radius:18px;background:var(--card);overflow:hidden;transition:border-color .25s ease,transform .25s cubic-bezier(.2,.8,.2,1),box-shadow .25s ease;animation:tl-up .4s ease both}
.sv-card:hover{border-color:var(--line-hi);transform:translateY(-2px);box-shadow:0 30px 50px -40px var(--kc)}
.sv-rib{position:absolute;top:-1px;right:14px;z-index:2;width:26px;height:36px;padding:0;border:0;background:var(--kc);cursor:pointer;clip-path:polygon(0 0,100% 0,100% 100%,50% 74%,0 100%);transition:height .2s ease,filter .2s ease}
.sv-rib:hover{height:28px;filter:brightness(1.15)}
.sv-shot{aspect-ratio:16/11}
.sv-body{display:flex;flex-direction:column;gap:5px;padding:13px 14px 12px}
.sv-title{font-family:'Space Grotesk',sans-serif;font-size:16px;font-weight:700;letter-spacing:-0.01em;line-height:1.25;color:var(--text);text-decoration:none}
.sv-bars{display:flex;align-items:flex-end;gap:3px;height:22px}
.sv-note{display:flex;align-items:center;gap:7px;width:100%;margin-top:3px;padding:7px 9px;border:1px dashed var(--line-hi);border-radius:10px;background:transparent;color:var(--muted);font-family:inherit;font-size:12.5px;line-height:1.4;text-align:left;cursor:text}
.sv-note:hover{color:var(--text);border-color:var(--text)}
.sv-q{display:flex;align-items:center;gap:9px;padding:11px 12px;border-radius:12px;background:var(--input);font-family:'JetBrains Mono',monospace;font-size:13px;font-weight:600}
.sv-foot{display:flex;align-items:center;gap:8px;margin-top:6px;padding-top:9px;border-top:1px dashed var(--line-hi)}
.sp-tab{white-space:nowrap}
.sv-gone{opacity:.62}
.sv-gone .sp-shot{filter:grayscale(.9) brightness(.75)}
.sv-watch{display:grid;grid-template-columns:56px minmax(0,1.3fr) auto 96px minmax(0,1fr) auto;gap:14px;align-items:center;padding:13px 16px;border-top:1px solid var(--line2)}
@media (max-width:1180px){.sv-wrap{grid-template-columns:minmax(0,1fr)}.sv-rail{position:static;flex-direction:row;flex-wrap:wrap}.sv-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
"""

CARD = (
    """<article class="{{it.cls}}" style="{{it.card}}">
              <button type="button" class="sv-rib" onClick="{{it.unsave}}" title="Retirer des enregistrés" aria-label="{{it.unAria}}"></button>
              """
    + iff(
        "it.isProd",
        """<a href="{{it.href}}" class="sp-shot sv-shot" style="{{it.shot}}" aria-label="{{it.title}}">"""
        + ico("it.icon", 46, "1.2")
        + """<span class="sp-pstamps">"""
        + iff(
            "it.hasStamp",
            '<span class="pc-stamp" style="transform: rotate(-3deg)">{{it.stamp}}</span>',
        )
        + """</span><span class="mk-tag sp-ptag" style="clip-path: polygon(0 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 0 100%); padding: 0 22px 0 12px; background: var(--card-solid); color: var(--text)"><span style="font-size: 17px">{{it.price}}</span><span style="font-size: 11px">DT</span></span></a>""",
    )
    + """
              <div class="sv-body">
                <div style="display: flex; align-items: center; gap: 7px; padding-right: 30px"><span style="display: flex; color: var(--kc)">"""
    + ico("it.kicon", 12, "2.4")
    + """</span><span class="dp-k" style="color: var(--kc)">{{it.kind}}</span></div>
                """
    + iff(
        "it.isSearch",
        '<div class="sv-q">'
        + ico("icons.search", 14)
        + '<span style="'
        + ELL
        + '">{{it.title}}</span></div>',
    )
    + iff("it.notSearch", '<a href="{{it.href}}" class="sv-title">{{it.title}}</a>', "true")
    + """
                <div style="font-size: 12.5px; line-height: 1.45; color: var(--muted)">{{it.sub}}</div>
                """
    + iff(
        "it.hasBars",
        '<div style="display: flex; align-items: center; gap: 10px; margin-top: 3px"><span class="sv-bars" aria-hidden="true">'
        + each("it.bars", "ba", '<span style="{{ba.style}}"></span>', 5)
        + '</span><span class="hm-chip" style="color: {{it.dc}}">{{it.delta}}</span><span style="font-size: 11.5px; color: var(--faint); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">depuis que vous avez enregistré</span></div>',
    )
    + """
                """
    + iff(
        "it.hasNews",
        '<span class="hm-chip" style="align-self: flex-start; margin-top: 2px; color: {{it.nc}}"><span aria-hidden="true" style="width: 6px; height: 6px; border-radius: 50%; background: currentColor"></span>{{it.news}}</span>',
    )
    + """
                """
    + iff(
        "it.hasAlerts",
        '<div style="display: flex; gap: 6px; flex-wrap: wrap; margin-top: 3px">'
        + each(
            "it.alerts",
            "al",
            '<button type="button" class="sp-tool" aria-pressed="{{al.on}}" onClick="{{al.flip}}" title="{{al.title}}">'
            + svg(BELL, 11, "2.2")
            + "{{al.label}}</button>",
            2,
        )
        + "</div>",
    )
    + """
                """
    + iff(
        "it.noteShow",
        '<button type="button" class="sv-note" onClick="{{it.editNote}}">'
        + svg("M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4", 12)
        + '<span style="flex: 1; min-width: 0">{{it.note}}</span></button>',
    )
    + iff(
        "it.noteOpen",
        '<div style="display: flex; gap: 6px; margin-top: 3px"><input class="sp-in" type="text" value="{{noteDraft}}" onChange="{{onNote}}" onKeyDown="{{it.noteKey}}" maxlength="80" placeholder="Une note pour vous seul" aria-label="Votre note" style="padding: 7px 9px; font-size: 13px"><button type="button" class="sp-tool" onClick="{{it.saveNote}}" style="height: auto">OK</button></div>',
    )
    + """
                <div class="sv-foot"><span style="display: flex; gap: 5px; flex-wrap: wrap; flex: 1; min-width: 0">"""
    + each(
        "it.lists",
        "li",
        '<span class="hm-chip" style="height: 22px; font-size: 11px">{{li.t}}</span>',
        1,
    )
    + """<button type="button" class="hm-chip hm-ghost" aria-pressed="{{it.listOpen}}" onClick="{{it.flipList}}" title="Ranger dans une liste" style="height: 22px; font-size: 11px; background: transparent; font-family: inherit; cursor: pointer">+ liste</button>"""
    + iff(
        "it.canNote",
        '<button type="button" class="hm-chip hm-ghost" onClick="{{it.editNote}}" title="Une note, pour vous seul" style="height: 22px; font-size: 11px; background: transparent; font-family: inherit; cursor: pointer">+ note</button>',
    )
    + '''</span><span style="'''
    + MONO
    + """; font-size: 10.5px; color: var(--faint); white-space: nowrap">{{it.when}}</span></div>
                """
    + iff(
        "it.listOpen",
        '<div class="tl-up" style="display: flex; gap: 5px; flex-wrap: wrap">'
        + each(
            "it.picks",
            "pk",
            '<button type="button" class="sp-chipb" style="height: 28px; padding: 0 10px; font-size: 12px" aria-pressed="{{pk.on}}" onClick="{{pk.flip}}">{{pk.t}}</button>',
            3,
        )
        + "</div>",
    )
    + """
              </div>
            </article>"""
)

MAIN = (
    """<main class="hm-main" id="main" style="{{mainStyle}}">
      <span aria-hidden="true" class="sp-glow"></span>
      <header class="hm-bar" style="position: relative; z-index: 2">
        <div class="sp-top" style="gap: 12px"><h1 style="margin: 0; """
    + SG
    + """; font-size: 26px; font-weight: 700; letter-spacing: -0.02em">Enregistrés</h1><span class="sp-lock">"""
    + svg(LOCK, 11, "2.4")
    + """vous seul les voyez</span>
          <label class="sp-find" style="flex: 0 1 280px">"""
    + ico("icons.search", 14)
    + """<input id="sv-q" type="text" value="{{q}}" onChange="{{onQ}}" placeholder="Chercher dans vos enregistrés" aria-label="Chercher dans vos enregistrés">"""
    + iff(
        "hasQ",
        '<button type="button" onClick="{{clearQ}}" aria-label="Effacer" style="display: flex; padding: 3px; border: 0; background: transparent; color: var(--muted); cursor: pointer">'
        + svg(X, 12, "2.8")
        + "</button>",
    )
    + """</label></div>
      </header>

      """
    + iff(
        "isStore",
        '''<a href="dashboard-desktop-analysis-reach.html" class="sv-tape" style="text-decoration: none; color: var(--text)"><span class="dp-k" style="color: var(--stx)">CHEZ VOUS</span><span style="'''
        + SG
        + """; font-size: 18px; font-weight: 700">34 enregistrements de vos produits cette semaine</span><span class="hm-chip" style="color: var(--green)">+9</span><span style="flex: 1"></span><span style="font-size: 12.5px; color: var(--muted)">le nombre seulement, jamais qui</span><span style="font-size: 13px; font-weight: 700">Voir dans Ma boutique ›</span></a>""",
    )
    + """

      <!-- what changed since the last visit -->
      <section class="sv-tape" aria-label="Depuis votre dernière visite"><span class="dp-k" style="color: var(--stx)">DEPUIS VOTRE DERNIÈRE VISITE</span>"""
    + each(
        "changes",
        "cg",
        '<button type="button" class="sp-chipb" aria-pressed="{{cg.on}}" onClick="{{cg.pick}}"><span aria-hidden="true" style="{{cg.dot}}"></span>{{cg.label}}</button>',
        4,
    )
    + """<span style="flex: 1"></span>"""
    + iff(
        "hasGone",
        '<button type="button" class="sp-tool" onClick="{{cleanGone}}" style="height: 32px">Retirer ce qui n\'est plus en vente</button>',
    )
    + """</section>

      <div class="sp-tabs" style="margin-top: 14px"><div role="tablist" aria-label="Ce que vous avez enregistré" style="display: flex; align-items: flex-end; gap: 2px; min-width: 0">"""
    + each(
        "tabs",
        "tb",
        '<button type="button" role="tab" class="sp-tab" aria-selected="{{tb.on}}" onClick="{{tb.pick}}">{{tb.label}}<span class="sp-n">{{tb.n}}</span></button>',
        6,
    )
    + """</div><span style="flex: 1"></span><div class="sp-seg" role="group" aria-label="Affichage" style="margin-bottom: 7px">"""
    + each(
        "views",
        "vw",
        '<button type="button" aria-pressed="{{vw.on}}" onClick="{{vw.pick}}" title="{{vw.label}}" aria-label="{{vw.label}}">'
        + ico("vw.icon", 14)
        + iff("vw.on", "{{vw.label}}")
        + "</button>",
        2,
    )
    + """</div></div>

      """
    + iff(
        "showMain",
        """<div class="sv-wrap">
        <aside class="sv-rail" aria-label="Vos listes"><div class="dp-k" style="margin: 0 10px 6px">VOS LISTES</div>"""
        + each(
            "lists",
            "ls",
            '<button type="button" class="sv-list" aria-pressed="{{ls.on}}" onClick="{{ls.pick}}"><span class="sv-stack" aria-hidden="true">'
            + each("ls.sw", "sx", '<i style="{{sx.style}}"></i>', 3)
            + '</span><span style="'
            + ELL
            + '">{{ls.name}}</span><span style="'
            + MONO
            + '; font-size: 11px; color: var(--faint)">{{ls.n}}</span></button>',
            4,
        )
        + """
          """
        + iff(
            "newOpen",
            '<div style="display: flex; gap: 6px; margin: 4px 6px 0"><input class="sp-in" type="text" value="{{newDraft}}" onChange="{{onNew}}" onKeyDown="{{newKey}}" maxlength="24" placeholder="Nom de la liste" aria-label="Nom de la liste" style="padding: 8px 10px; font-size: 13px"><button type="button" class="sp-tool" onClick="{{newGo}}" style="height: auto">OK</button></div>',
        )
        + iff(
            "newClosed",
            '<button type="button" onClick="{{flipNew}}" class="tl-link tl-plain" style="margin: 4px 0 0 2px; background: transparent; font-family: inherit">+ Nouvelle liste</button>',
            "true",
        )
        + """
          <div style="margin: 12px 8px 0; padding-top: 12px; border-top: 1px dashed var(--line-hi); font-size: 12px; line-height: 1.5; color: var(--faint)">Une boutique voit seulement combien de personnes ont enregistré son produit. Jamais qui.</div>
        </aside>
        <div style="min-width: 0">"""
        + each(
            "groups",
            "gr",
            iff(
                "gr.hasHead",
                '<div style="display: flex; align-items: center; gap: 10px; margin: 18px 0 12px"><span class="dp-k" style="color: var(--text)">{{gr.label}}</span><span class="dp-rule"></span><span style="'
                + MONO
                + '; font-size: 11px; color: var(--faint)">{{gr.n}}</span></div>',
            )
            + '<div class="sv-grid">'
            + each("gr.items", "it", CARD, 3)
            + "</div>",
            1,
        )
        + """
          """
        + iff(
            "empty",
            '<div style="padding: 44px 20px; border: 1px dashed var(--line-hi); border-radius: 20px; text-align: center"><div style="'
            + SG
            + '; font-size: 18px; font-weight: 700">{{emptyK}}</div><div style="margin-top: 5px; font-size: 13.5px; line-height: 1.5; color: var(--muted)">{{emptyV}}</div><button type="button" onClick="{{reset}}" class="sp-tool" style="margin-top: 12px; height: 34px">Tout afficher</button></div>',
        )
        + """
        </div>
      </div>""",
        "true",
    )
    + """

      """
    + iff(
        "showWatch",
        """<section class="sp-box" style="margin-top: 18px; padding: 0; overflow: hidden"><div style="display: flex; align-items: center; gap: 10px; padding: 14px 16px"><div style="flex: 1; min-width: 0"><div class="dp-k" style="color: var(--stx)">PRIX À SUIVRE</div><div style="margin-top: 3px; font-size: 13px; color: var(--muted)">Les produits d'autres boutiques que vous avez enregistrés. Seulement ce que tout acheteur voit.</div></div><a class="tl-link" href="dashboard-desktop-market-watch.html">Veille, dans Ma boutique</a></div>
        """
        + each(
            "watch",
            "wt",
            """<div class="sv-watch"><a href="{{wt.href}}" style="{{wt.thumb}}" aria-label="{{wt.name}}">"""
            + ico("wt.icon", 22, "1.4")
            + """</a><div style="min-width: 0"><a href="{{wt.href}}" style="display: block; font-size: 14.5px; font-weight: 700; color: var(--text); text-decoration: none; """
            + ELL
            + """">{{wt.name}}</a><span style="display: block; font-size: 12.5px; color: var(--muted)">{{wt.shop}}</span></div><span class="mk-tag" style="background: var(--text); color: var(--bg)"><span style="font-size: 16px">{{wt.price}}</span><span style="font-size: 11px">DT</span></span><span style="display: flex; align-items: center; gap: 8px"><span class="sv-bars" aria-hidden="true">"""
            + each("wt.bars", "ba", '<span style="{{ba.style}}"></span>', 5)
            + """</span></span><div style="min-width: 0"><span class="hm-chip" style="color: {{wt.dc}}">{{wt.delta}}</span><span style="display: block; margin-top: 4px; font-size: 12px; color: var(--muted); """
            + ELL
            + """">{{wt.mine}}</span></div><button type="button" class="sp-tool" aria-pressed="{{wt.on}}" onClick="{{wt.flip}}">"""
            + svg(BELL, 11, "2.2")
            + """{{wt.alert}}</button></div>""",
            3,
        )
        + """
      </section>""",
    )
    + """

      """
    + iff(
        "toast",
        '<div class="sp-float tl-up" role="status">{{toastText}}<button type="button" onClick="{{undo}}" class="hm-go" style="height: 32px; padding: 0 14px; border-radius: 999px; font-family: inherit; font-size: 12.5px; font-weight: 700">Annuler</button></div>',
    )
    + """
    </main>

    """
)
