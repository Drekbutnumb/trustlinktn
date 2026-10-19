"""Buyer profile: styles and template. It reuses the store page's classes (sp-*) and adds a few of its own (pf-*)."""

from st_tpl import ELL, GHOST, LOCK, MONO, SG, X, each, ico, iff, svg

EYE = "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"
STAR = "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L2.8 9.5l6.1-.9z"
THUMB = "M7 11v9H4v-9zM7 11l4-8a2 2 0 0 1 2 2v4h5a2 2 0 0 1 2 2.3l-1 6A2 2 0 0 1 17 19H7"
CHAT = "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"

CSS = """.pf-band{position:relative;height:118px;border-radius:22px;overflow:hidden;border:1px solid var(--line-hi);box-shadow:0 40px 70px -60px var(--st)}
.pf-id{position:relative;display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:12px 20px;align-items:start;padding:0 22px;margin-top:-46px}
.pf-av{position:relative;width:108px;height:108px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-family:'Space Grotesk',sans-serif;font-size:40px;font-weight:700;color:#fff;box-shadow:0 0 0 5px var(--bg),0 0 0 6px var(--line-hi),0 24px 40px -24px var(--st)}
.pf-who{min-width:0;padding-top:54px}
.pf-acts{display:flex;flex-direction:column;align-items:flex-end;gap:12px;padding-top:56px;grid-row:1 / span 2;grid-column:3}
.pf-eyeb{position:absolute;right:14px;top:12px;display:inline-flex;align-items:center;gap:7px;height:28px;padding:0 11px;border-radius:999px;background:rgba(10,12,16,.5);color:#fff;font-size:12px;font-weight:700;backdrop-filter:blur(6px)}
.pf-note{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:18px;padding:10px 14px;border:1.5px dashed var(--st);border-radius:14px;font-size:13px;color:var(--text)}
.pf-strip{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:20px;padding:12px 16px;border:1px solid var(--line-hi);border-radius:16px;background:var(--card)}
.pf-wm{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:1}
.pf-wm span{position:absolute;left:-10%;width:120%;transform:rotate(-9deg);font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:600;letter-spacing:.34em;white-space:nowrap;color:var(--text);opacity:.07}
.pf-mx{display:grid;grid-template-columns:minmax(0,1fr) 38px 38px 38px;align-items:center;gap:0 2px}
.pf-mx>span{padding:7px 0;border-top:1px solid var(--line2);font-size:12.5px;line-height:1.35}
.pf-mh{border-top:0!important;padding:0 0 6px!important;font-family:'JetBrains Mono',monospace;font-size:9px!important;letter-spacing:.08em;color:var(--faint);text-align:center}
.pf-d{display:flex;justify-content:center}
.pf-d i{width:9px;height:9px;border-radius:50%;box-sizing:border-box}
.pf-short{display:grid;grid-template-columns:34px minmax(0,1fr) auto;gap:10px;align-items:center;padding:9px 10px;margin:0 -10px;border-radius:12px;color:var(--text);text-decoration:none}
.pf-short:hover{background:var(--panel2)}
.pf-comm{display:grid;grid-template-columns:52px minmax(0,1fr) auto;gap:14px;align-items:center;margin-top:12px;padding:14px 16px;border:1px solid var(--line);border-radius:18px;background:var(--card);color:var(--text);text-decoration:none;transition:border-color .2s ease,transform .2s ease}
.pf-comm:hover{border-color:var(--line-hi);transform:translateY(-1px)}
@media (max-width:820px){.pf-id{grid-template-columns:minmax(0,1fr);margin-top:-40px}.pf-who,.pf-acts{padding-top:6px}.pf-acts{align-items:flex-start;grid-row:auto;grid-column:1}.pf-id .sp-more{grid-column:1!important}}
"""

STARS5 = each(
    "STARS",
    "sx",
    '<span style="display: flex; opacity: {{sx.o}}"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="'
    + STAR
    + '"></path></svg></span>',
    5,
)
PMINI = iff(
    "po.hasProd",
    """<a class="sp-pmini" href="{{po.href}}"><span style="{{po.shot}}">"""
    + ico("po.picon", 26, "1.3")
    + """</span><span style="min-width: 0"><span style="display: block; font-size: 14px; font-weight: 700; """
    + ELL
    + """">{{po.pname}}</span><span style="display: block; font-size: 12px; color: var(--muted); """
    + ELL
    + """">{{po.pshop}}</span></span><span class="sp-stamp" style="color: var(--green)">achat vérifié</span></a>""",
)

MAIN = (
    """<main class="hm-main" id="main" style="{{mainStyle}}">
      <span aria-hidden="true" class="sp-glow"></span>
      <header class="hm-bar" style="position: relative; z-index: 2">
        <div class="sp-top">
          <a href="{{backHref}}" class="hm-ghost" aria-label="Retour" title="Retour" style="width: 40px; height: 40px; flex-shrink: 0; border: 1px solid var(--line); border-radius: 12px; display: flex; align-items: center; justify-content: center; color: var(--text)">"""
    + svg("M19 12H5M11 6l-6 6 6 6", 17, "2.4")
    + """</a>
          """
    + iff(
        "notMe",
        '''<span style="'''
        + MONO
        + """; font-size: 12.5px; color: var(--muted)">trustlinktn.tn/<strong style="color: var(--text)">{{u.nick}}</strong></span>""",
    )
    + """
          """
    + iff(
        "isMe",
        """<div class="sp-seg" role="group" aria-label="Votre profil, vu par qui">"""
        + each(
            "eyes",
            "ey",
            '<button type="button" aria-pressed="{{ey.on}}" onClick="{{ey.pick}}">'
            + ico("ey.icon", 13)
            + "{{ey.label}}</button>",
        )
        + """</div><button type="button" onClick="{{toggleEdit}}" aria-pressed="{{editing}}" class="hm-ghost" style="height: 38px; padding: 0 13px; border-radius: 12px; font-size: 13px; display: inline-flex; align-items: center; gap: 7px; """
        + GHOST
        + """">"""
        + svg("M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4", 14)
        + """{{editLabel}}</button>""",
        "true",
    )
    + """
        </div>
      </header>

      <!-- ============ who it is ============ -->
      <section class="sp-hero" aria-label="{{u.nick}}">
        <div class="pf-band" style="{{bandStyle}}"><span aria-hidden="true" class="sp-dots"></span><span class="pf-eyeb">"""
    + ico("eyeIcon", 13)
    + """{{eyeLabel}}</span></div>
        <div class="pf-id">
          <div class="pf-av" style="{{avStyle}}">{{u.ini}}</div>
          <div class="pf-who">
            <div class="sp-row" style="gap: 10px"><h1 class="sp-name" style="font-size: 32px">{{u.nick}}</h1><span class="sp-tag sp-tag-s" style="cursor: default"><span style="display: flex; color: var(--green)">"""
    + ico("icons.check", 13, "3")
    + """</span>Numéro confirmé</span></div>
            <div class="sp-row sp-handle"><span>{{u.kind}}</span><span>·</span><span>{{u.since}}</span>"""
    + iff("showGov", "<span>·</span><span>{{u.gov}}</span>")
    + """</div>
          </div>
          <div class="pf-acts">
            <div class="sp-counts">"""
    + each("counts", "ct", "<div><strong>{{ct.v}}</strong><span>{{ct.k}}</span></div>")
    + """</div>
            <div style="display: flex; align-items: center; gap: 8px; position: relative" data-sp-pop="1">
              <button type="button" onClick="{{copyLink}}" class="hm-ghost" style="height: 42px; padding: 0 14px; border-radius: 12px; font-size: 13.5px; display: inline-flex; align-items: center; gap: 7px; """
    + GHOST
    + """">"""
    + ico("icons.share", 15)
    + """{{copyLabel}}</button>
              """
    + iff(
        "notMe",
        """<button type="button" onClick="{{toggleMenu}}" aria-expanded="{{menuOpen}}" aria-label="Plus" class="hm-ghost" style="width: 42px; height: 42px; border-radius: 12px; display: flex; align-items: center; justify-content: center; """
        + GHOST
        + """">"""
        + ico("icons.more", 16)
        + """</button>"""
        + iff(
            "menuOpen",
            '<div class="sp-menu tl-up"><a href="{{claimHref2}}">'
            + ico("icons.claims", 15)
            + '{{menuReport}}</a><a href="#">'
            + ico("icons.eyeOff", 15)
            + "Ne plus voir ses publications</a></div>",
        ),
    )
    + """
            </div>
          </div>
          <div class="sp-more" style="grid-column: 2">
            """
    + iff("notEditing", '<p class="sp-bio">{{bio}}</p>', "true")
    + """
            """
    + iff(
        "editing",
        """<div style="display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 10px; max-width: 680px"><label style="display: block"><span class="dp-k">PSEUDO</span><input class="sp-in" type="text" value="{{nickDraft}}" onChange="{{onNick}}" maxlength="20" aria-label="Votre pseudo" style="margin-top: 5px"></label><label style="display: block"><span class="dp-k">UNE LIGNE SUR VOUS</span><div class="sp-bioedit" style="margin-top: 5px"><textarea class="sp-in" rows="1" value="{{bio}}" onChange="{{onBio}}" maxlength="120" aria-label="Une ligne sur vous"></textarea><span class="sp-cnt">{{bioCount}}</span></div></label></div><div style="margin-top: 6px; font-size: 12px; color: {{nickColor}}">{{nickNote}}</div>"""
        + iff(
            "bioBad",
            '<div role="alert" style="margin-top: 4px; font-size: 12.5px; color: var(--warn-text)">Retirez le numéro ou le mot signalé : un profil ne montre jamais de numéro.</div>',
        )
        + """<div style="display: flex; align-items: center; gap: 8px; margin-top: 10px"><span class="dp-k">COULEUR</span>"""
        + each(
            "tints",
            "tn",
            '<button type="button" aria-pressed="{{tn.on}}" onClick="{{tn.pick}}" title="{{tn.label}}" aria-label="{{tn.label}}" style="{{tn.style}}"></button>',
            6,
        )
        + """</div>""",
    )
    + """
            <div class="sp-row sp-meta">"""
    + each(
        "chips",
        "ch",
        '<span class="hm-chip" style="height: 28px; font-size: 12.5px; color: {{ch.color}}">'
        + ico("ch.icon", 12)
        + "{{ch.label}}</span>",
        3,
    )
    + """</div>
          </div>
        </div>
      </section>

      """
    + iff(
        "eyeNote",
        '<div class="pf-note tl-up"><span style="display: flex; color: var(--stx)">'
        + svg(EYE, 15)
        + '</span><span style="flex: 1; min-width: 220px">{{eyeNoteText}}</span><button type="button" onClick="{{backToMe}}" class="sp-tool">Revenir à mon profil</button></div>',
    )
    + """

      <!-- ============ the record: seen by the buyer, and by a store inside a confirmed order. Never public. ============ -->
      """
    + iff(
        "showRecord",
        """<section class="sp-rec" aria-label="Fiche de fiabilité" style="{{rec.style}}">
        <span aria-hidden="true" class="sp-notch sp-nl"></span><span aria-hidden="true" class="sp-notch sp-nr"></span>
        """
        + iff(
            "wmOn",
            '<div class="pf-wm" aria-hidden="true">'
            + each("wm", "wl", '<span style="{{wl.style}}">{{wl.t}}</span>', 4)
            + "</div>",
        )
        + '''
        <div class="sp-rechead"><span class="dp-k" style="color: var(--stx)">FICHE DE FIABILITÉ</span><span class="dp-rule"></span><span style="'''
        + MONO
        + """; font-size: 11px; color: var(--faint)">{{rec.serial}}</span><span class="sp-lock">"""
        + svg(LOCK, 11, "2.4")
        + """tenu par TrustLinkTN</span></div>
        <div class="sp-recgrid">
          <div class="sp-seal">
            <svg viewBox="0 0 120 120" width="106" height="106" aria-hidden="true">
              <defs><path id="pf-arc" d="M60 60m-49 0a49 49 0 1 1 98 0a49 49 0 1 1-98 0"></path></defs>
              <circle cx="60" cy="60" r="58" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="1.5 4.2" opacity=".75"></circle>
              <g class="sp-sealspin"><text font-family="'JetBrains Mono', monospace" font-size="7.4" font-weight="600" letter-spacing="2.3" fill="currentColor"><textPath href="#pf-arc">TENU PAR TRUSTLINKTN · DES FAITS, PAS UNE NOTE ·</textPath></text></g>
              <circle cx="60" cy="60" r="38" fill="currentColor" opacity=".14"></circle>
              <circle cx="60" cy="60" r="38" fill="none" stroke="currentColor" stroke-width="1.6"></circle>
              <path d="{{icons.check}}" transform="translate(42 42) scale(1.5)" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path>
            </svg>
            <div style="position: relative; min-width: 0"><div class="dp-k">ÉTAT DU COMPTE</div><div style="margin-top: 6px; """
        + SG
        + """; font-size: 20px; font-weight: 700; letter-spacing: -0.01em; line-height: 1.15">{{rec.state}}</div><div class="sp-rsub" style="margin-top: 6px">{{rec.stateSub}}</div></div>
          </div>
          <div class="sp-rc" title="Une commande est confirmée quand la boutique l'accepte."><div class="dp-k">COMMANDES</div><div class="sp-rv">{{rec.conf}}<small>confirmées</small></div><div class="sp-rviz" aria-hidden="true">"""
        + each("rec.months", "mo", '<span style="{{mo.style}}"></span>', 7)
        + """</div><div class="sp-rsub">{{rec.confSub}}</div></div>
          <div class="sp-rc" title="Terminée : l'acheteur a dit « reçu », et la boutique a dit comment ça s'est passé."><div class="dp-k">TERMINÉES</div><div class="sp-rv">{{rec.done}}<small>{{rec.doneOf}}</small></div><div class="sp-rviz" aria-hidden="true" style="gap: 4px">"""
        + each("rec.parcels", "pc", '<span style="{{pc.style}}"></span>', 6)
        + """</div><div class="sp-rsub">{{rec.doneSub}}</div></div>
          <div class="sp-rc" title="Le temps entre « livré » et la réponse « reçu » de l'acheteur."><div class="dp-k">DIT « REÇU » EN</div><div class="sp-rv">{{rec.ack}}</div><div class="sp-rviz" aria-hidden="true"><svg width="74" height="40" viewBox="0 0 84 46" fill="none" stroke-linecap="round"><path d="M8 42A34 34 0 0 1 76 42" stroke="var(--line-hi)" stroke-width="6"></path><path d="M8 42A34 34 0 0 1 76 42" stroke="var(--green)" stroke-width="6" stroke-dasharray="{{rec.dial}}"></path></svg><span style="margin: 0 0 3px 9px; """
        + MONO
        + """; font-size: 10px; color: var(--faint)">rapide</span></div><div class="sp-rsub">{{rec.ackSub}}</div></div>
          <div class="sp-rc" title="Seuls les signalements revus par un modérateur comptent."><div class="dp-k">SIGNALEMENTS</div><div class="sp-rv">{{rec.rep}}</div><div class="sp-rviz" style="flex-direction: column; align-items: flex-start; justify-content: flex-end; gap: 4px">"""
        + each(
            "rec.repRows",
            "rr",
            '<span style="display: flex; align-items: center; gap: 6px; font-size: 11.5px; white-space: nowrap; color: var(--muted)"><i style="{{rr.dot}}"></i>{{rr.t}}</span>',
            2,
        )
        + """</div><div class="sp-rsub">{{rec.repSub}}</div></div>
        </div>
        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 9px 18px; border-top: 1px solid var(--line2); background: var(--input)"><span style="display: flex; color: var(--muted)">"""
        + svg(EYE, 14)
        + """</span><span style="font-size: 12.5px; color: var(--muted)">{{rec.note}}</span><span style="flex: 1"></span><button type="button" onClick="{{toggleWhy}}" aria-expanded="{{whyOpen}}" class="tl-link tl-plain" style="background: transparent; font-family: inherit">D'où viennent ces chiffres ?</button></div>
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
      </section>""",
        "true",
    )
    + """
      """
    + iff(
        "showStrip",
        """<section class="pf-strip" aria-label="Ce que tout le monde voit">"""
        + each(
            "strip",
            "sr",
            '<span class="hm-chip" style="height: 30px; font-size: 12.5px; color: var(--text)"><span style="display: flex; color: {{sr.color}}">'
            + ico("sr.icon", 13, "2.4")
            + "</span>{{sr.label}}</span>",
            4,
        )
        + """<span style="flex: 1"></span><span class="sp-lock">"""
        + svg(LOCK, 11, "2.4")
        + """commandes, colis et litiges : jamais publics</span></section>""",
    )
    + """
      """
    + iff(
        "storeLocked",
        """<section class="pf-strip" style="border-style: dashed"><span style="display: flex; color: var(--muted)">"""
        + svg(LOCK, 16, "2.2")
        + """</span><span style="flex: 1; min-width: 240px; font-size: 13.5px; line-height: 1.5"><strong>La fiche de fiabilité de cet acheteur n'est pas visible.</strong> <span style="color: var(--muted)">Elle s'affiche quand une commande est confirmée des deux côtés, pour cette commande seulement.</span></span><a class="tl-link" href="verify-desktop-store.html">Vérifier un numéro</a></section>""",
    )
    + """

      <!-- ============ tabs ============ -->
      <div class="sp-tabs"><div role="tablist" aria-label="Sections du profil" style="display: flex; align-items: flex-end; gap: 2px">"""
    + each(
        "tabs",
        "tb",
        '<button type="button" role="tab" class="sp-tab" aria-selected="{{tb.on}}" onClick="{{tb.pick}}">{{tb.label}}<span class="sp-n">{{tb.n}}</span></button>',
    )
    + """</div></div>

      <div class="sp-two"><div style="min-width: 0">
        """
    + iff(
        "showPosts",
        each(
            "posts",
            "po",
            """<article class="sp-post">
          <div style="display: flex; align-items: center; gap: 10px"><span aria-hidden="true" style="{{avSm}}">{{u.ini}}</span><div style="flex: 1; min-width: 0"><div style="font-size: 14px; font-weight: 700">{{u.nick}}</div><div style="font-size: 12px; color: var(--muted)">{{po.when}} · dans <strong style="color: var(--text)">{{po.comm}}</strong></div></div>"""
            + iff("po.isQ", '<span class="sp-stamp" style="color: var(--blue)">question</span>')
            + """</div>
          <p style="margin: 12px 0 0; font-size: 15px; line-height: 1.6">{{po.text}}</p>
          """
            + iff(
                "po.hasPhoto",
                '<div class="sp-media" style="{{po.media}}">'
                + ico("po.picon", 70, "1")
                + '<span class="pc-stamp" style="position: absolute; left: 12px; bottom: 12px; transform: none">photo du colis reçu</span></div>',
            )
            + """
          """
            + PMINI
            + """
          <div style="display: flex; align-items: center; gap: 6px; margin-top: 12px"><button type="button" class="sp-tool" aria-pressed="{{po.liked}}" onClick="{{po.like}}">"""
            + svg(THUMB, 12)
            + """Utile · {{po.useful}}</button><a class="sp-tool" href="post-desktop.html">"""
            + svg(CHAT, 12)
            + """{{po.com}} commentaires</a></div>
        </article>""",
            3,
        ),
        "true",
    )
    + """
        """
    + iff(
        "showReviews",
        """<div class="sp-box" style="display: flex; align-items: center; gap: 10px; margin-top: 16px; padding: 11px 14px; background: var(--input)"><span class="sp-stamp" style="color: var(--green)">achats vérifiés</span><span style="font-size: 13px; color: var(--muted)">Un avis ne s'écrit qu'après une commande terminée. Il ne peut pas être supprimé par la boutique.</span></div>"""
        + each(
            "reviews",
            "rv",
            """<article class="sp-post">
          <div style="display: flex; align-items: center; gap: 10px"><span aria-hidden="true" style="{{rv.logo}}">{{rv.ini}}</span><div style="flex: 1; min-width: 0"><a href="{{rv.shopHref}}" style="font-size: 14px; font-weight: 700; color: var(--text); text-decoration: none">{{rv.shop}}</a><div style="font-size: 12px; color: var(--muted)">{{rv.fact}}</div></div><span class="sp-stamp" style="color: var(--green)">achat vérifié</span></div>
          <div style="display: flex; align-items: center; gap: 10px; margin-top: 10px; flex-wrap: wrap"><span aria-hidden="true" style="display: flex; gap: 2px">"""
            + each(
                "rv.stars",
                "sx",
                '<span style="display: flex; opacity: {{sx.o}}"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="'
                + STAR
                + '"></path></svg></span>',
                5,
            )
            + """</span><span class="hm-chip" style="color: {{rv.okColor}}">{{rv.okLabel}}</span><span class="hm-chip">{{rv.prod}}</span></div>
          <p style="margin: 10px 0 0; font-size: 14.5px; line-height: 1.6">{{rv.text}}</p>
          """
            + iff(
                "rv.hasReply",
                '<div style="margin-top: 12px; padding: 10px 13px; border-left: 3px solid var(--st); border-radius: 0 12px 12px 0; background: var(--input); font-size: 13.5px; line-height: 1.55"><strong>{{rv.shop}}</strong> <span style="color: var(--muted)">a répondu :</span> {{rv.reply}}</div>',
            )
            + """
          <div style="margin-top: 10px; """
            + MONO
            + """; font-size: 11.5px; color: var(--faint)">{{rv.useful}}</div>
        </article>""",
            3,
        ),
    )
    + """
        """
    + iff(
        "showComms",
        each(
            "comms",
            "cm",
            """<a class="pf-comm" href="home-desktop-community.html"><span style="{{cm.logo}}">"""
            + ico("cm.icon", 22, "1.6")
            + """</span><span style="min-width: 0"><span style="display: block; """
            + SG
            + """; font-size: 17px; font-weight: 700">{{cm.name}}</span><span style="display: block; font-size: 12.5px; color: var(--muted)">{{cm.sub}}</span></span><span style="text-align: right"><span style="display: block; """
            + MONO
            + """; font-size: 13px; font-weight: 700">{{cm.n}}</span><span style="display: block; font-size: 11.5px; color: var(--muted)">{{cm.nk}}</span></span></a>""",
            3,
        ),
    )
    + """
      </div>
      <aside class="sp-side" aria-label="À côté">
        """
    + iff(
        "sideMe",
        """<section class="sp-box"><div style="display: flex; align-items: center; gap: 8px"><div class="dp-k" style="flex: 1; color: var(--stx)">QUI VOIT QUOI</div><span style="font-size: 11px; color: var(--faint)">c'est vous qui décidez</span></div>
          <div class="pf-mx" style="margin-top: 10px"><span class="pf-mh" style="text-align: left"></span><span class="pf-mh">PUBLIC</span><span class="pf-mh">BOUT.*</span><span class="pf-mh">VOUS</span>"""
        + each(
            "matrix",
            "mx",
            '<span>{{mx.k}}</span><span class="pf-d"><i style="{{mx.a}}"></i></span><span class="pf-d"><i style="{{mx.b}}"></i></span><span class="pf-d"><i style="{{mx.c}}"></i></span>',
            6,
        )
        + """</div>
          <div style="margin-top: 8px; font-size: 11.5px; line-height: 1.45; color: var(--faint)">* une boutique, seulement pendant une commande confirmée des deux côtés. Votre nom complet et votre e-mail : personne.</div>
          """
        + each(
            "switches",
            "sw",
            '<div style="display: flex; align-items: center; gap: 10px; margin-top: 10px; padding-top: 10px; border-top: 1px dashed var(--line-hi)"><div style="flex: 1; min-width: 0"><div style="font-size: 13px; font-weight: 700">{{sw.k}}</div><div style="font-size: 12px; line-height: 1.4; color: var(--muted)">{{sw.sub}}</div></div><button type="button" role="switch" class="sp-sw" aria-checked="{{sw.on}}" aria-label="{{sw.k}}" onClick="{{sw.flip}}"></button></div>',
            2,
        )
        + """</section>
        <section class="sp-box"><div style="display: flex; align-items: center; gap: 8px"><div class="dp-k" style="flex: 1">QUI A REGARDÉ</div><span class="sp-lock">"""
        + svg(LOCK, 11, "2.4")
        + """tout est enregistré</span></div>"""
        + each(
            "looks",
            "lk",
            '<div style="display: grid; grid-template-columns: 30px minmax(0, 1fr); gap: 10px; align-items: center; margin-top: 10px"><span style="{{lk.logo}}">{{lk.ini}}</span><span style="min-width: 0"><span style="display: block; font-size: 13px; line-height: 1.35"><strong>{{lk.shop}}</strong> {{lk.what}}</span><span style="display: block; '
            + MONO
            + '; font-size: 10.5px; color: var(--faint)">{{lk.when}}</span></span></div>',
            3,
        )
        + """<div style="margin-top: 10px; font-size: 12px; line-height: 1.45; color: var(--muted)">L'accès d'une boutique se ferme 14 jours après la livraison.</div></section>
        <section class="sp-box" style="padding: 12px 17px"><div class="dp-k" style="margin-bottom: 4px">VOS RACCOURCIS</div>"""
        + each(
            "shorts",
            "sh",
            '<a class="pf-short" href="{{sh.href}}"><span style="display: flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 10px; background: var(--panel2); color: var(--text)">'
            + ico("sh.icon", 16)
            + '</span><span style="font-size: 13.5px; font-weight: 700">{{sh.k}}</span><span style="font-size: 12px; color: {{sh.color}}">{{sh.v}}</span></a>',
            4,
        )
        + """</section>""",
        "true",
    )
    + """
        """
    + iff(
        "sideStore",
        """<section class="sp-box" style="border-color: var(--line-hi); box-shadow: inset 3px 0 0 var(--st)"><div class="dp-k" style="color: var(--stx)">VOTRE COMMANDE AVEC CET ACHETEUR</div><a href="orders-desktop-store-confirmed.html" style="display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; gap: 11px; align-items: center; margin-top: 10px; color: var(--text); text-decoration: none"><span style="{{ord.thumb}}">"""
        + ico("ord.icon", 20, "1.4")
        + """</span><span style="min-width: 0"><span style="display: block; font-size: 13.5px; font-weight: 700; """
        + ELL
        + """">{{ord.name}}</span><span style="display: block; """
        + MONO
        + """; font-size: 11px; color: var(--faint)">{{ord.id}}</span></span><span class="hm-chip" style="color: var(--blue)">{{ord.state}}</span></a><p style="margin: 10px 0 0; padding-top: 10px; border-top: 1px dashed var(--line-hi); font-size: 12.5px; line-height: 1.5; color: var(--muted)">Vous voyez cette fiche pour cette commande seulement. Chaque consultation est enregistrée et l'acheteur la voit. Vous ne pouvez pas réutiliser ces informations.</p></section>
        <section class="sp-box"><div class="dp-k">UN PROBLÈME AVEC CETTE COMMANDE ?</div><p style="margin: 8px 0 0; font-size: 12.5px; line-height: 1.5; color: var(--muted)">Écrivez d'abord dans la commande. Si ça ne se règle pas, signalez avec vos preuves : un modérateur vérifie, et l'acheteur peut répondre.</p><a class="tl-link" href="claim-desktop-store.html" style="margin: 6px 0 0 -10px">Signaler avec preuve</a></section>""",
    )
    + """
        """
    + iff(
        "sidePublic",
        """<section class="sp-box"><div class="dp-k">SES COMMUNAUTÉS</div><div style="display: flex; gap: 6px; flex-wrap: wrap; margin-top: 9px">"""
        + each(
            "comms",
            "cm",
            '<span class="hm-chip" style="height: 28px; font-size: 12.5px; color: var(--text)">{{cm.name}}</span>',
            3,
        )
        + """</div></section>
        <section class="sp-box"><div style="display: flex; align-items: center; gap: 8px"><div class="dp-k" style="flex: 1">ACHAT VÉRIFIÉ</div><span class="sp-stamp" style="color: var(--green)">achat vérifié</span></div><p style="margin: 8px 0 0; font-size: 12.5px; line-height: 1.5; color: var(--muted)">Ce tampon veut dire : cette personne a vraiment commandé ce produit ici, et l'a reçu. Rien d'autre sur ses commandes n'est public.</p></section>""",
    )
    + """
      </aside></div>
    </main>

    """
)
