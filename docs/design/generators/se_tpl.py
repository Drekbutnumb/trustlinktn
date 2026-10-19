"""Settings page v2 + the ticket window: styles and template. One section at a time; a buyer and a store do not get the
same sections. Reuses the store page's classes (sp-*)."""

import math

from st_tpl import ELL, GHOST, LOCK, MONO, SG, X, each, ico, iff, svg

import sync_snips

CHECK = "M5 12.5l4.5 4.5L19 7.5"
TICKS = "".join(
    '<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="currentColor" stroke-width="%s" opacity="%s"></line>'
    % (
        100 + (86 if h % 6 else 82) * math.sin(h * math.pi / 12),
        100 - (86 if h % 6 else 82) * math.cos(h * math.pi / 12),
        100 + 92 * math.sin(h * math.pi / 12),
        100 - 92 * math.cos(h * math.pi / 12),
        "1.6" if h % 6 == 0 else "1",
        ".8" if h % 6 == 0 else ".4",
    )
    for h in range(24)
)

CSS = """.se-idc{position:relative;display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:20px;align-items:center;margin-top:18px;padding:18px 22px 0;border:1px solid var(--line-hi);border-radius:22px;background:var(--card);overflow:hidden}
.se-idc::before{content:"";position:absolute;inset:0;background:repeating-radial-gradient(circle at 92% 40%,color-mix(in srgb,var(--green) 16%,transparent) 0 1px,transparent 1px 9px);-webkit-mask-image:linear-gradient(270deg,#000,transparent 52%);mask-image:linear-gradient(270deg,#000,transparent 52%);pointer-events:none}
.se-mrz{grid-column:1 / -1;position:relative;margin:16px -22px 0;padding:9px 22px;border-top:1.5px dashed var(--line-hi);background:var(--input);font-family:'JetBrains Mono',monospace;font-size:11.5px;letter-spacing:.24em;color:var(--faint);white-space:nowrap;overflow:hidden}
.se-wrap{display:grid;grid-template-columns:250px minmax(0,1fr);gap:26px;align-items:start;margin-top:18px}
.se-nav{position:sticky;top:18px;display:flex;flex-direction:column;gap:3px}
.se-navb{display:flex;align-items:center;gap:10px;height:46px;padding:0 12px 0 10px;border:0;border-radius:13px;background:transparent;color:var(--muted);font-family:inherit;font-size:14px;font-weight:600;text-align:left;cursor:pointer;transition:color .2s ease,background .2s ease,box-shadow .2s ease}
.se-navb:hover{color:var(--text)}
.se-navb[aria-current="true"]{color:var(--text);font-weight:700;box-shadow:inset 0 0 0 1px var(--line-hi),inset 4px 0 0 var(--sc)}
.se-nn{font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:600;color:var(--faint);width:18px}
.se-navb[aria-current="true"] .se-nn{color:var(--sc)}
.se-panel{position:relative;border:1px solid var(--line);border-radius:22px;background:var(--card);overflow:hidden;box-shadow:inset 4px 0 0 var(--sc);animation:tl-up .35s ease both}
.se-ph{display:flex;align-items:center;gap:16px;padding:20px 24px 16px 26px;border-bottom:1.5px dashed var(--line-hi)}
.se-num{font-family:'JetBrains Mono',monospace;font-size:46px;font-weight:700;line-height:1;letter-spacing:-.04em;color:color-mix(in srgb,var(--sc) 62%,transparent)}
.se-ico{display:flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:12px;flex-shrink:0;background:color-mix(in srgb,var(--sc) 16%,transparent);color:var(--sc)}
.se-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 18px;align-items:center;padding:14px 24px 14px 26px;border-top:1px solid var(--line2)}
.se-k{display:block;font-size:14px;font-weight:700}
.se-s{display:block;margin-top:1px;font-size:12.5px;line-height:1.45;color:var(--muted)}
.se-rc{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.se-exp{grid-column:1 / -1;display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:12px;border:1px dashed var(--line-hi);border-radius:14px;background:var(--input)}
.se-blk{padding:16px 24px 18px 26px;border-top:1px solid var(--line2)}
.se-bh{display:flex;align-items:center;gap:10px;margin-bottom:12px}
.se-stp{display:inline-flex;align-items:center;height:20px;padding:0 7px;border:1.5px solid var(--green);border-radius:5px;color:var(--green);font-family:'JetBrains Mono',monospace;font-size:9.5px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;transform:rotate(-3deg);animation:se-stamp .35s cubic-bezier(.2,1.4,.4,1) both}
@keyframes se-stamp{from{transform:scale(1.7) rotate(-12deg);opacity:0}to{transform:scale(1) rotate(-3deg);opacity:1}}
.se-saved{display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 6px 0 11px;border:1px solid var(--line);border-radius:999px;font-size:12.5px;font-weight:700;color:var(--green);animation:tl-up .3s ease both}
.se-lt{display:block;padding:13px 14px;border:1px solid var(--line);border-radius:16px;background:transparent;color:var(--text);font-family:inherit;text-align:start;cursor:pointer;transition:border-color .2s ease,background .2s ease}
.se-lt:hover{border-color:var(--line-hi)}
.se-lt[aria-pressed="true"]{border-color:var(--text);background:var(--panel2);box-shadow:inset 0 -3px 0 var(--sc)}
.se-scr{position:relative;display:block;height:112px;border-radius:11px;overflow:hidden;border:1px solid rgba(128,128,128,.28)}
.se-scr i{position:absolute;border-radius:3px}
.se-eye{position:relative;padding:14px 14px 12px;border:1px solid var(--line);border-radius:16px;background:var(--input)}
.se-nb{width:30px;height:30px;padding:0;border-radius:9px;border:1px solid var(--line);background:transparent;color:transparent;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background .2s ease,border-color .2s ease}
.se-nb:hover{border-color:var(--line-hi)}
.se-nb[aria-pressed="true"]{background:var(--text);border-color:var(--text);color:var(--bg)}
.se-nb[aria-disabled="true"]{cursor:not-allowed;opacity:.7}
.se-desk{display:grid;grid-template-columns:minmax(0,1fr) repeat(3,92px);gap:0 8px;align-items:stretch}
.se-strip{display:flex;align-items:center;justify-content:center;background:var(--input);border-left:1px solid var(--line2);border-right:1px solid var(--line2)}
.se-lbl{position:relative;display:grid;grid-template-columns:minmax(0,1fr) 92px;border:1px solid var(--line-hi);border-radius:16px;background:var(--input);overflow:hidden;transition:border-color .2s ease,box-shadow .2s ease}
.se-bars{height:22px;width:92px;background:repeating-linear-gradient(90deg,var(--text) 0 2px,transparent 2px 4px,var(--text) 4px 5px,transparent 5px 9px,var(--text) 9px 12px,transparent 12px 14px);opacity:.75}
.se-map{position:relative;border-left:1.5px dashed var(--line-hi);background:var(--card)}
.se-map i{position:absolute;width:5px;height:5px;margin:-2.5px 0 0 -2.5px;border-radius:50%;background:var(--line-hi)}
.se-tl{position:relative;padding-left:26px}
.se-tl::before{content:"";position:absolute;left:8px;top:14px;bottom:14px;width:2px;background:repeating-linear-gradient(180deg,var(--line-hi) 0 5px,transparent 5px 10px)}
.se-dev{position:relative;display:grid;grid-template-columns:58px minmax(0,1fr) auto;gap:14px;align-items:center;padding:10px 0}
.se-dev::before{content:"";position:absolute;left:-22px;top:50%;width:10px;height:10px;margin-top:-5px;border-radius:50%;background:var(--dc,var(--line-hi));box-shadow:0 0 0 4px var(--card)}
.se-pt{position:relative;display:grid;grid-template-columns:92px minmax(0,1fr);width:100%;padding:0;border:1px solid var(--line-hi);border-radius:16px;background:var(--input);color:var(--text);font-family:inherit;text-align:left;cursor:pointer;overflow:hidden;transition:border-color .2s ease,transform .2s ease}
.se-pt:hover{border-color:var(--text);transform:translateY(-1px)}
.se-stub{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;padding:12px 6px;border-right:1.5px dashed var(--line-hi);background:var(--card)}
.se-stub::before,.se-stub::after{content:"";position:absolute;right:-9px;width:16px;height:16px;border-radius:50%;background:var(--card);border:1px solid var(--line-hi)}
.se-stub::before{top:-9px}.se-stub::after{bottom:-9px}
.se-danger{margin:0 24px 22px 26px;padding:16px 18px;border:2px solid transparent;border-radius:16px;background:linear-gradient(var(--card-solid),var(--card-solid)) padding-box,repeating-linear-gradient(135deg,var(--warn-text) 0 10px,transparent 10px 20px) border-box}
.se-hit{background:color-mix(in srgb,#FFB547 42%,transparent);border-radius:3px;padding:0 1px}
.se-sell{display:grid;grid-template-columns:38px minmax(0,1fr) auto;gap:12px;align-items:center;padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:var(--input);color:var(--text);text-decoration:none;transition:border-color .2s ease}
.se-sell:hover{border-color:var(--line-hi)}
.tk-veil{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(6,8,12,.62);backdrop-filter:blur(6px)}
.tk-box{position:relative;display:grid;grid-template-columns:296px minmax(0,1fr);width:min(960px,100%);height:min(700px,100%);border:1px solid var(--line-hi);border-radius:24px;background:var(--card-solid);overflow:hidden;box-shadow:0 60px 120px -40px rgba(0,0,0,.8);animation:tl-up .35s ease both}
.tk-left{display:flex;flex-direction:column;min-height:0;overflow-y:auto;padding:20px 16px 16px;background:var(--input);border-right:1.5px dashed var(--line-hi)}
.tk-right{display:flex;flex-direction:column;min-height:0;min-width:0}
.tk-body{flex:1;min-height:0;overflow-y:auto;padding:22px 24px}
.tk-step{display:flex;gap:11px;align-items:flex-start;width:100%;padding:9px 8px;border:0;border-radius:12px;background:transparent;color:var(--muted);font-family:inherit;text-align:left;cursor:pointer}
.tk-step[aria-current="step"]{background:var(--card);color:var(--text)}
.tk-step[aria-disabled="true"]{cursor:default}
.tk-tile{display:flex;flex-direction:column;gap:9px;align-items:flex-start;padding:13px;border:1px solid var(--line);border-radius:16px;background:transparent;color:var(--text);font-family:inherit;text-align:left;cursor:pointer;transition:border-color .2s ease,transform .2s ease,background .2s ease}
.tk-tile:hover{border-color:var(--line-hi);transform:translateY(-1px)}
.tk-tile[aria-pressed="true"]{border-color:var(--text);background:var(--panel2);box-shadow:inset 0 -3px 0 var(--sc)}
.tk-pick{display:grid;grid-template-columns:40px minmax(0,1fr) auto;gap:12px;align-items:center;width:100%;margin-top:8px;padding:10px 12px;border:1px solid var(--line);border-radius:14px;background:transparent;color:var(--text);font-family:inherit;text-align:left;cursor:pointer}
.tk-pick:hover{border-color:var(--line-hi)}
.tk-pick[aria-pressed="true"]{border-color:var(--text);background:var(--panel2)}
.tk-slip{margin-top:auto;padding:12px 12px 10px;border:1px solid var(--line-hi);border-radius:14px;background:var(--card)}
.tk-proof{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;height:84px;border:1.5px dashed var(--line-hi);border-radius:14px;background:transparent;color:var(--muted);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer}
.tk-proof[aria-pressed="true"]{border-style:solid;border-color:var(--green);color:var(--text);background:color-mix(in srgb,var(--green) 10%,transparent)}
@media (max-width:1180px){.se-wrap{grid-template-columns:minmax(0,1fr)}.se-nav{position:static;flex-direction:row;flex-wrap:wrap}.se-idc{grid-template-columns:auto minmax(0,1fr)}}
@media (max-width:760px){.tk-box{grid-template-columns:minmax(0,1fr)}.tk-left{display:none}.se-row{grid-template-columns:minmax(0,1fr)}.se-rc{justify-content:flex-start}.se-desk{grid-template-columns:minmax(0,1fr) repeat(3,54px)}}
"""

PARTS = lambda p: each(p, "hp", '<span class="{{hp.c}}">{{hp.t}}</span>', 1)
SAVED = iff(
    "r.just",
    '<span class="se-stp">enregistré</span><button type="button" onClick="{{undo}}" class="tl-link tl-plain" style="background: transparent; font-family: inherit">Annuler</button>',
)
# one settings line: a label, what it is now, one control; a stamp when it has just been saved
ROW = (
    """<div class="se-row"><div>"""
    + iff(
        "r.hasTag",
        '<button type="button" onClick="{{r.goSec}}" class="hm-chip hm-ghost" style="margin-bottom: 5px; background: transparent; font-family: inherit; cursor: pointer">{{r.tag}} ›</button>',
    )
    + """<span class="se-k">"""
    + PARTS("r.kp")
    + """</span><span class="se-s">"""
    + PARTS("r.sp")
    + """</span></div>
              <div class="se-rc">"""
    + SAVED
    + iff("r.hasVal", '<span style="' + MONO + '; font-size: 13px">{{r.val}}</span>')
    + iff("r.hasChip", '<span class="hm-chip" style="color: {{r.chipColor}}">{{r.chip}}</span>')
    + iff(
        "r.isSeg",
        '<div class="sp-seg" role="group">'
        + each(
            "r.opts",
            "o",
            '<button type="button" aria-pressed="{{o.on}}" onClick="{{o.pick}}">{{o.label}}</button>',
        )
        + "</div>",
    )
    + iff(
        "r.isSwitch",
        '<button type="button" role="switch" class="sp-sw" aria-checked="{{r.on}}" aria-label="{{r.k}}" onClick="{{r.flip}}"></button>',
    )
    + iff(
        "r.hasBtn",
        '<button type="button" class="sp-tool" aria-pressed="{{r.open}}" onClick="{{r.run}}" style="height: 34px">{{r.btn}}</button>',
    )
    + iff("r.hasLink", '<a class="tl-link" href="{{r.href}}">{{r.link}}</a>')
    + iff("r.locked", '<span class="sp-lock">' + svg(LOCK, 11, "2.4") + "{{r.lockText}}</span>")
    + """</div>
              """
    + iff(
        "r.open",
        '<div class="se-exp tl-up"><input class="sp-in" type="{{r.itype}}" value="{{r.draft}}" onChange="{{r.onDraft}}" placeholder="{{r.ph}}" aria-label="{{r.ph}}" style="flex: 1 1 220px; width: auto">'
        + iff(
            "r.hasMeter",
            '<span aria-hidden="true" style="display: inline-flex; gap: 3px">'
            + each("r.meter", "mt", '<span style="{{mt.style}}"></span>', 4)
            + "</span>",
        )
        + '<button type="button" onClick="{{r.go}}" aria-disabled="{{r.goOff}}" class="hm-go" style="height: 40px; padding: 0 16px; border-radius: 11px; font-family: inherit; font-size: 13.5px; font-weight: 700; cursor: pointer">{{r.goLabel}}</button><span style="flex: 1 1 100%; font-size: 12.5px; line-height: 1.45; color: {{r.msgColor}}">{{r.msg}}</span></div>',
    )
    + """
            </div>"""
)
BH = lambda k, right="": (
    '<div class="se-bh"><span class="dp-k" style="flex: 1; color: var(--text)">%s</span>%s</div>'
    % (k, right)
)

# ---------- the blocks that are more than a line ----------
LANG = iff(
    "b.lang",
    """<div class="se-blk">"""
    + BH("LANGUE", iff("b.langJust", '<span class="se-stp">enregistré</span>'))
    + """<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px">"""
    + each(
        "langs",
        "lg",
        '<button type="button" class="se-lt" aria-pressed="{{lg.on}}" onClick="{{lg.pick}}" dir="{{lg.dir}}"><span style="display: block; '
        + SG
        + '; font-size: 17px; font-weight: 700">{{lg.name}}</span><span style="display: block; margin-top: 6px; font-size: 13px; line-height: 1.5; color: var(--muted)">{{lg.sample}}</span><span style="display: block; margin-top: 8px; '
        + MONO
        + '; font-size: 10.5px; color: var(--faint)">{{lg.note}}</span></button>',
    )
    + """</div></div>""",
)
SCREEN = lambda bgc, rail, card, ink, soft: (
    '<span class="se-scr" style="background: %s"><i style="left: 0; top: 0; bottom: 0; width: 22%%; border-radius: 0; background: %s"></i><i style="left: 5%%; top: 12%%; width: 12%%; height: 7%%; background: %s"></i><i style="left: 5%%; top: 28%%; width: 10%%; height: 5%%; background: %s"></i><i style="left: 5%%; top: 40%%; width: 12%%; height: 5%%; background: %s"></i><i style="left: 5%%; bottom: 10%%; width: 12%%; height: 13%%; border: 1px solid %s; background: transparent"></i><i style="left: 28%%; top: 12%%; width: 34%%; height: 9%%; background: %s"></i><i style="left: 28%%; top: 30%%; width: 66%%; height: 26%%; border-radius: 6px; background: %s"></i><i style="left: 28%%; top: 62%%; width: 66%%; height: 26%%; border-radius: 6px; background: %s"></i><i style="left: 32%%; top: 37%%; width: 30%%; height: 5%%; background: %s"></i><i style="left: 32%%; top: 46%%; width: 22%%; height: 4%%; background: %s"></i><i style="right: 9%%; top: 38%%; width: 14%%; height: 10%%; border-radius: 4px; background: #E70013"></i></span>'
    % (bgc, rail, ink, soft, soft, soft, ink, card, card, ink, soft)
)
LOOK = iff(
    "b.look",
    """<div class="se-blk">"""
    + BH("APPARENCE", iff("b.lookJust", '<span class="se-stp">enregistré</span>'))
    + """<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px"><button type="button" class="se-lt" style="padding: 8px 8px 10px" aria-pressed="{{look.dark}}" onClick="{{look.setDark}}">"""
    + SCREEN("#0A0C10", "#10141B", "#171C25", "#E9ECF2", "#4A5464")
    + """<span style="display: block; margin: 9px 6px 0; font-size: 14px; font-weight: 700">Sombre</span><span style="display: block; margin: 1px 6px 0; font-size: 12px; color: var(--muted)">repose les yeux, le soir</span></button><button type="button" class="se-lt" style="padding: 8px 8px 10px" aria-pressed="{{look.light}}" onClick="{{look.setLight}}">"""
    + SCREEN("#F4F5F8", "#E9ECF2", "#FFFFFF", "#1A1F29", "#B8C0CC")
    + """<span style="display: block; margin: 9px 6px 0; font-size: 14px; font-weight: 700">Clair</span><span style="display: block; margin: 1px 6px 0; font-size: 12px; color: var(--muted)">plus lisible en plein jour</span></button></div></div>""",
)
EYES = iff(
    "b.eyes",
    """<div class="se-blk" style="border-top: 0">"""
    + BH("QUI VOIT QUOI", '<a class="tl-link" href="{{eyesHref}}">Voir ma page comme le public</a>')
    + """<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px">"""
    + each(
        "eyes",
        "ey",
        """<div class="se-eye"><div style="display: flex; align-items: center; gap: 8px"><span style="display: flex; color: var(--sc)">"""
        + ico("ey.icon", 15)
        + '''</span><span style="'''
        + SG
        + """; font-size: 15px; font-weight: 700">{{ey.who}}</span></div><div style="margin-top: 2px; font-size: 11.5px; color: var(--muted)">{{ey.when}}</div><div style="display: flex; align-items: center; gap: 8px; margin: 10px 0 4px; padding-bottom: 9px; border-bottom: 1px dashed var(--line-hi)"><span aria-hidden="true" style="{{avXs}}">{{initial}}</span><span style="flex: 1; height: 7px; border-radius: 4px; background: var(--line-hi)"></span></div>"""
        + each(
            "ey.items",
            "ei",
            '<div style="display: flex; align-items: center; gap: 7px; padding: 4px 0; font-size: 12px; color: {{ei.c}}"><span style="display: flex; color: {{ei.ic}}">'
            + ico("ei.icon", 11, "2.8")
            + "</span>{{ei.t}}</div>",
            5,
        )
        + """</div>""",
    )
    + """</div></div>""",
    "true",
)
VERIFY = iff(
    "b.verify",
    """<div class="se-blk" style="border-top: 0">"""
    + BH(
        "VÉRIFICATION DE LA BOUTIQUE",
        '<span class="sp-lock">' + svg(LOCK, 11, "2.4") + "tenu par TrustLinkTN</span>",
    )
    + """<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px">"""
    + each(
        "accounts",
        "ac",
        '<div class="se-sell" style="cursor: default"><span class="se-ico">'
        + ico("ac.icon", 16)
        + '</span><span style="min-width: 0"><span style="display: block; font-size: 14px; font-weight: 700; '
        + ELL
        + '">{{ac.name}}</span><span style="display: block; font-size: 12px; color: var(--muted)">{{ac.sub}}</span></span><span class="hm-chip" style="color: {{ac.c}}">{{ac.state}}</span></div>',
        3,
    )
    + """<button type="button" class="tk-proof" style="height: auto; min-height: 62px; flex-direction: row" aria-pressed="{{linkOpen}}" onClick="{{flipLink}}">"""
    + ico("icons.plus", 16, "2.4")
    + """Ajouter un compte</button></div>"""
    + iff(
        "linkOpen",
        '<div class="se-exp tl-up" style="margin-top: 10px"><input class="sp-in" type="text" value="{{linkDraft}}" onChange="{{onLink}}" placeholder="Le lien de votre page : facebook.com/…, instagram.com/…, tiktok.com/@…, tayara.tn/…" aria-label="Le lien de votre page" style="flex: 1 1 260px; width: auto"><button type="button" onClick="{{linkGo}}" aria-disabled="{{linkOff}}" class="hm-go" style="height: 40px; padding: 0 16px; border-radius: 11px; font-family: inherit; font-size: 13.5px; font-weight: 700; cursor: pointer">Prouver que c\'est à moi</button><span style="flex: 1 1 100%; font-size: 12.5px; line-height: 1.45; color: var(--muted)">Vous recevrez un code à publier sur cette page pendant dix minutes. C\'est la seule preuve acceptée.</span></div>',
    )
    + """</div>""",
)
LOG = iff(
    "b.log",
    """<div class="se-blk">"""
    + BH(
        "QUI A REGARDÉ VOS INFORMATIONS",
        '<span class="sp-lock">' + svg(LOCK, 11, "2.4") + "tout est enregistré</span>",
    )
    + each(
        "looks",
        "lk",
        '<div style="display: grid; grid-template-columns: 30px minmax(0, 1fr) auto; gap: 11px; align-items: center; padding: 7px 0; border-top: {{lk.border}}"><span style="{{lk.logo}}">{{lk.ini}}</span><span style="font-size: 13px"><strong>{{lk.shop}}</strong> {{lk.what}}</span><span style="'
        + MONO
        + '; font-size: 10.5px; color: var(--faint)">{{lk.when}}</span></div>',
        3,
    )
    + """</div>""",
)
HIDDEN = iff(
    "b.hidden",
    """<div class="se-blk">"""
    + BH(
        "COMPTES QUE VOUS NE VOULEZ PLUS VOIR",
        '<span style="font-size: 12px; color: var(--muted)">{{hiddenNote}}</span>',
    )
    + """<div style="display: flex; gap: 6px; flex-wrap: wrap">"""
    + each(
        "hidden",
        "hd",
        '<span class="hm-chip" style="height: 30px; padding-right: 4px; font-size: 12.5px; color: var(--text)">{{hd.name}}<button type="button" onClick="{{hd.drop}}" aria-label="Voir de nouveau {{hd.name}}" class="hm-ghost" style="display: flex; padding: 4px; border: 0; border-radius: 6px; background: transparent; color: var(--muted); cursor: pointer">'
        + svg(X, 10, "3")
        + "</button></span>",
        2,
    )
    + """</div></div>""",
)
DESK = iff(
    "b.desk",
    """<div class="se-blk" style="border-top: 0">"""
    + BH("CE QUI VOUS PRÉVIENT, ET OÙ", iff("b.deskJust", '<span class="se-stp">enregistré</span>'))
    + """<div class="se-desk"><span></span>"""
    + each(
        "chans",
        "ch",
        '<div class="se-strip" style="flex-direction: column; gap: 6px; padding: 12px 0 10px; border-top: 1px solid var(--line2); border-radius: 14px 14px 0 0"><span class="se-ico" style="{{ch.ico}}">'
        + ico("ch.icon", 16)
        + '</span><span class="dp-k" style="color: var(--text)">{{ch.label}}</span><button type="button" role="switch" class="sp-sw" aria-checked="{{ch.on}}" aria-label="Tout {{ch.label}}" title="Tout allumer ou tout éteindre" onClick="{{ch.flip}}"></button></div>',
    )
    + each(
        "events",
        "ev",
        '<span style="min-width: 0; padding: 9px 0; border-top: 1px solid var(--line2)"><span class="se-k">{{ev.k}}</span><span class="se-s">{{ev.sub}}</span></span>'
        + each(
            "ev.cells",
            "ce",
            '<div class="se-strip" style="{{ce.strip}}"><button type="button" class="se-nb" aria-pressed="{{ce.on}}" aria-disabled="{{ce.locked}}" aria-label="{{ce.aria}}" title="{{ce.title}}" onClick="{{ce.flip}}">'
            + svg(CHECK, 14, "3")
            + "</button></div>",
        ),
        6,
    )
    + """</div></div>""",
    "true",
)
CLOCK = iff(
    "b.clock",
    """<div class="se-blk">"""
    + BH(
        "HEURES CALMES",
        iff("b.clockJust", '<span class="se-stp">enregistré</span>')
        + '<button type="button" role="switch" class="sp-sw" aria-checked="{{clock.on}}" aria-label="Heures calmes" onClick="{{clock.flip}}"></button>',
    )
    + """<div style="display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 26px; align-items: center">
              <svg viewBox="0 0 200 200" width="200" height="200" aria-hidden="true" style="color: var(--muted); opacity: {{clock.op}}"><path d="M8 100a92 92 0 0 1 184 0z" fill="color-mix(in srgb, var(--text) 9%, transparent)"></path><circle cx="100" cy="100" r="92" fill="none" stroke="var(--line-hi)" stroke-width="1"></circle>"""
    + TICKS
    + '''<circle cx="100" cy="100" r="74" fill="none" stroke="var(--line2)" stroke-width="12"></circle><circle cx="100" cy="100" r="74" fill="none" stroke="var(--text)" stroke-width="12" stroke-linecap="round" stroke-dasharray="{{clock.dash}}" transform="{{clock.rot}}"></circle><circle cx="{{clock.sx}}" cy="{{clock.sy}}" r="7" fill="var(--card-solid)" stroke="var(--text)" stroke-width="2.5"></circle><circle cx="{{clock.ex}}" cy="{{clock.ey}}" r="7" fill="var(--green)" stroke="var(--card-solid)" stroke-width="2"></circle><path d="M95 26a8 8 0 1 0 9 9 6.500 6.500 0 0 1-9-9z" fill="currentColor"></path><circle cx="100" cy="170" r="5" fill="none" stroke="currentColor" stroke-width="2"></circle><path d="M100 160v-3M100 183v-3M110 170h3M87 170h3M107 163l2-2M91 179l2-2M107 177l2 2M91 161l2 2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"></path></svg>
              <div><div style="'''
    + SG
    + """; font-size: 26px; font-weight: 700; letter-spacing: -0.02em">{{clock.title}}</div><div style="margin-top: 3px; font-size: 13px; line-height: 1.5; color: var(--muted)">{{clock.sub}}</div>
                <div style="display: flex; gap: 10px; flex-wrap: wrap; margin-top: 14px">"""
    + each(
        "clock.ends",
        "ce2",
        '<div style="display: inline-flex; align-items: center; gap: 4px; padding: 3px; border: 1px solid var(--line); border-radius: 12px"><span class="dp-k" style="padding: 0 6px 0 8px">{{ce2.k}}</span><button type="button" class="sp-tool" style="width: 30px; padding: 0; justify-content: center; border: 0" aria-label="{{ce2.k}} : une heure plus tôt" onClick="{{ce2.minus}}">−</button><strong style="min-width: 44px; text-align: center; '
        + MONO
        + '; font-size: 14px">{{ce2.v}}</strong><button type="button" class="sp-tool" style="width: 30px; padding: 0; justify-content: center; border: 0" aria-label="{{ce2.k}} : une heure plus tard" onClick="{{ce2.plus}}">+</button></div>',
        2,
    )
    + """</div>
                <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-top: 10px">"""
    + each(
        "clock.presets",
        "cp",
        '<button type="button" class="sp-chipb" style="height: 30px" aria-pressed="{{cp.on}}" onClick="{{cp.pick}}">{{cp.label}}</button>',
    )
    + """</div></div></div></div>""",
)
LABELS = iff(
    "b.labels",
    """<div class="se-blk" style="border-top: 0">"""
    + BH("{{labelsTitle}}", iff("b.labelsJust", '<span class="se-stp">enregistré</span>'))
    + """<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px">"""
    + each(
        "addrs",
        "ad",
        """<div class="se-lbl" style="{{ad.box}}"><div style="min-width: 0; padding: 12px 14px 12px"><div style="display: flex; align-items: center; gap: 8px"><span class="dp-k" style="flex: 1">{{ad.kind}}</span>"""
        + iff(
            "ad.isDef",
            '<span class="sp-stamp" style="color: var(--green); transform: rotate(-3deg)">par défaut</span>',
        )
        + """</div><div style="margin-top: 7px; """
        + SG
        + """; font-size: 18px; font-weight: 700">{{ad.name}}</div><div style="margin-top: 5px; font-size: 12.5px; line-height: 1.5; color: var(--muted)"><strong style="color: var(--text)">{{ad.who}}</strong><br>{{ad.line}}</div><div style="display: flex; align-items: center; gap: 10px; margin-top: 10px"><span aria-hidden="true" class="se-bars"></span><span style="flex: 1"></span>"""
        + iff(
            "ad.canDef",
            '<button type="button" class="sp-tool" onClick="{{ad.setDef}}">Par défaut</button>',
        )
        + iff(
            "ad.canDrop",
            '<button type="button" class="sp-tool" onClick="{{ad.drop}}">Retirer</button>',
        )
        + iff("ad.hasLink", '<a class="sp-tool" href="{{ad.href}}">Modifier</a>')
        + """</div></div><div class="se-map" aria-hidden="true">"""
        + each("ad.dots", "dt", '<i style="{{dt.style}}"></i>', 24)
        + """<span style="position: absolute; left: 0; right: 0; bottom: 7px; text-align: center; """
        + MONO
        + """; font-size: 10px; font-weight: 700; letter-spacing: .08em">{{ad.govUp}}</span></div></div>""",
        2,
    )
    + iff(
        "canAdd",
        """<button type="button" onClick="{{flipAdd}}" aria-pressed="{{addOpen}}" class="tk-proof" style="height: auto; min-height: 132px">"""
        + ico("icons.plus", 20, "2.4")
        + """Ajouter une adresse</button>""",
    )
    + """</div>"""
    + iff(
        "addOpen",
        '<div class="se-exp tl-up" style="margin-top: 12px"><input class="sp-in" type="text" value="{{addName}}" onChange="{{onAddName}}" placeholder="Un nom : Maison, Travail…" aria-label="Nom de l\'adresse" style="flex: 1 1 150px; width: auto"><input class="sp-in" type="text" value="{{addLine}}" onChange="{{onAddLine}}" placeholder="Rue, numéro, étage, un repère" aria-label="Adresse" style="flex: 2 1 240px; width: auto"><div style="flex: 1 1 100%; display: flex; gap: 4px; flex-wrap: wrap">'
        + each(
            "govs",
            "gv",
            '<button type="button" class="{{gv.cls}}" onClick="{{gv.pick}}">{{gv.label}}</button>',
            8,
        )
        + '</div><button type="button" onClick="{{addGo}}" aria-disabled="{{addOff}}" class="hm-go" style="height: 40px; padding: 0 16px; border-radius: 11px; font-family: inherit; font-size: 13.5px; font-weight: 700; cursor: pointer">Ajouter</button><span style="font-size: 12.5px; color: var(--muted)">{{addHint}}</span></div>',
    )
    + """</div>""",
    "true",
)
SELL = iff(
    "b.sell",
    """<div class="se-blk">"""
    + BH(
        "RÉGLÉ DANS « MA BOUTIQUE »",
        '<a class="tl-link" href="dashboard-desktop-delivery.html">Ouvrir Livraison</a>',
    )
    + """<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px">"""
    + each(
        "sells",
        "sl",
        '<a class="se-sell" href="{{sl.href}}"><span class="se-ico">'
        + ico("sl.icon", 16)
        + '</span><span style="min-width: 0"><span style="display: block; font-size: 14px; font-weight: 700">{{sl.k}}</span><span style="display: block; font-size: 12px; color: var(--muted); '
        + ELL
        + '">{{sl.v}}</span></span><span style="color: var(--muted)">›</span></a>',
        4,
    )
    + """</div></div>""",
)
DEVICES = iff(
    "b.devices",
    """<div class="se-blk" style="border-top: 0">"""
    + BH(
        "APPAREILS CONNECTÉS",
        iff("b.devJust", '<span class="se-stp">enregistré</span>')
        + '<button type="button" class="sp-tool" onClick="{{outAll}}" aria-disabled="{{outAllOff}}" style="height: 32px">Déconnecter partout ailleurs</button>',
    )
    + """<div class="se-tl">"""
    + each(
        "devices",
        "dv",
        """<div class="se-dev" style="{{dv.row}}"><span style="{{dv.tile}}"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{dv.icon}}"></path></svg></span><span style="min-width: 0"><span style="display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 700">{{dv.name}}"""
        + iff("dv.here", '<span class="sp-pulse" aria-hidden="true"></span>')
        + """</span><span style="display: block; font-size: 12.5px; color: var(--muted)">{{dv.where}}</span><span style="display: block; """
        + MONO
        + """; font-size: 10.5px; color: var(--faint)">{{dv.when}}</span></span>"""
        + iff("dv.here", '<span class="hm-chip" style="color: var(--green)">cet appareil</span>')
        + iff(
            "dv.other",
            '<button type="button" class="sp-tool" onClick="{{dv.out}}">Déconnecter</button>',
        )
        + """</div>""",
        3,
    )
    + """</div><div style="margin-top: 8px; font-size: 12.5px; line-height: 1.5; color: var(--muted)">{{devNote}}</div></div>""",
    "true",
)
TICKETS = iff(
    "b.tickets",
    """<div class="se-blk" style="border-top: 0"><div style="display: flex; gap: 6px; flex-wrap: wrap">"""
    + each(
        "tfilters",
        "tf",
        '<button type="button" class="sp-chipb" aria-pressed="{{tf.on}}" onClick="{{tf.pick}}">{{tf.label}}<span style="'
        + MONO
        + '; font-size: 10.5px; opacity: .7">{{tf.n}}</span></button>',
    )
    + """</div>
            <div style="display: flex; flex-direction: column; gap: 12px; margin-top: 14px">"""
    + each(
        "tickets",
        "ti",
        """<div><button type="button" class="se-pt" aria-expanded="{{ti.open}}" onClick="{{ti.flip}}" style="{{ti.box}}"><span class="se-stub"><span class="se-ico" style="{{ti.ico}}">"""
        + ico("ti.icon", 15)
        + '''</span><span style="'''
        + MONO
        + """; font-size: 11px; font-weight: 700">#{{ti.id}}</span></span><span style="display: flex; align-items: center; gap: 12px; min-width: 0; padding: 13px 16px 13px 20px"><span style="flex: 1; min-width: 0"><span class="dp-k" style="display: block">{{ti.kind}}</span><span style="display: block; margin-top: 3px; font-size: 14.5px; font-weight: 700; """
        + ELL
        + """">{{ti.title}}</span><span style="display: flex; align-items: center; gap: 6px; margin-top: 6px"><span aria-hidden="true" style="display: flex; gap: 4px">"""
        + each("ti.dots", "td", '<span style="{{td.style}}"></span>')
        + """</span><span style="font-size: 12px; color: var(--muted)">{{ti.when}}</span></span></span><span class="sp-stamp" style="height: 26px; font-size: 10.5px; transform: rotate(-4deg); color: {{ti.sc}}">{{ti.state}}</span></span></button>"""
        + iff(
            "ti.open",
            '<div class="tl-up" style="margin: 0 8px; padding: 12px 16px 14px; border: 1px solid var(--line-hi); border-top: 0; border-radius: 0 0 14px 14px">'
            + each(
                "ti.msgs",
                "tm",
                '<div style="{{tm.box}}"><span class="dp-k" style="color: {{tm.c}}">{{tm.who}}</span><p style="margin: 4px 0 0; font-size: 13.5px; line-height: 1.55">{{tm.text}}</p></div>',
                2,
            )
            + iff(
                "ti.canReply",
                '<div style="display: flex; gap: 8px; margin-top: 10px"><input class="sp-in" type="text" value="{{tdraft}}" onChange="{{onTdraft}}" placeholder="Ajouter une précision pour le modérateur" aria-label="Votre réponse"><button type="button" onClick="{{ti.send}}" aria-disabled="{{tsendOff}}" class="hm-go" style="height: 42px; padding: 0 16px; border-radius: 11px; font-family: inherit; font-size: 13.5px; font-weight: 700">Envoyer</button></div>',
            )
            + "</div>",
        )
        + """</div>""",
        3,
    )
    + """</div>"""
    + iff(
        "ticketsEmpty",
        '<div style="margin-top: 12px; padding: 26px 18px; border: 1px dashed var(--line-hi); border-radius: 16px; text-align: center; font-size: 13.5px; color: var(--muted)">Aucun ticket dans cette liste.</div>',
    )
    + """</div>""",
    "true",
)
HELP = iff(
    "b.help",
    """<div class="se-blk" style="border-top: 0"><div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px">"""
    + each(
        "helps",
        "hp2",
        '<a href="{{hp2.href}}" class="se-sell"><span class="se-ico">'
        + ico("hp2.icon", 16)
        + '</span><span><span style="display: block; font-size: 14px; font-weight: 700">{{hp2.k}}</span><span style="display: block; font-size: 12px; color: var(--muted)">{{hp2.sub}}</span></span><span style="color: var(--muted)">›</span></a>',
        4,
    )
    + """</div><div style="display: flex; align-items: center; gap: 10px; margin-top: 14px"><button type="button" onClick="{{openTicket}}" class="hm-ghost" style="height: 40px; padding: 0 14px; border-radius: 12px; font-size: 13.5px; display: inline-flex; align-items: center; gap: 8px; """
    + GHOST
    + """">"""
    + ico("icons.shield", 15)
    + """Contacter un modérateur</button><span style="flex: 1; """
    + MONO
    + """; font-size: 11px; color: var(--faint); text-align: right">TrustLinkTN · projet de fin d'études · version de démonstration</span></div></div>""",
)
DANGER = iff(
    "b.danger",
    """<div class="se-danger"><div style="display: flex; align-items: center; gap: 12px"><div style="flex: 1; min-width: 0"><span class="dp-k" style="color: var(--warn-text)">ZONE SENSIBLE</span><span class="se-k" style="margin-top: 4px">{{danger.k}}</span><span class="se-s">{{danger.sub}}</span></div><button type="button" class="sp-tool" aria-pressed="{{delOpen}}" onClick="{{flipDel}}" style="height: 34px; color: var(--warn-text); border-color: var(--warn-text)">{{danger.btn}}</button></div>"""
    + iff(
        "delOpen",
        '<div class="se-exp tl-up" style="margin-top: 12px"><input class="sp-in" type="text" value="{{delDraft}}" onChange="{{onDel}}" placeholder="{{danger.ph}}" aria-label="{{danger.ph}}" style="flex: 1 1 220px; width: auto"><button type="button" aria-disabled="{{delOff}}" class="hm-go" style="height: 40px; padding: 0 16px; border-radius: 11px; font-family: inherit; font-size: 13.5px; font-weight: 700">{{danger.go}}</button><span style="flex: 1 1 100%; font-size: 12.5px; color: var(--muted)">{{danger.note}}</span></div>',
    )
    + """</div>""",
)

TICKET = iff(
    "tk.open",
    """<div class="tk-veil" onClick="{{tk.veil}}" data-tkveil="1">
        <div class="tk-box" role="dialog" aria-modal="true" aria-label="Contacter un modérateur" style="{{tk.style}}">
          <div class="tk-left">
            <div class="dp-k" style="color: var(--sc)">CONTACTER UN MODÉRATEUR</div>
            <div style="margin-top: 5px; """
    + SG
    + """; font-size: 20px; font-weight: 700; line-height: 1.2">Un ticket, quatre questions</div>
            <div style="margin-top: 14px">"""
    + each(
        "tk.steps",
        "ts",
        '<button type="button" class="tk-step" aria-current="{{ts.cur}}" aria-disabled="{{ts.off}}" onClick="{{ts.go}}"><span aria-hidden="true" style="{{ts.node}}">{{ts.mark}}</span><span style="min-width: 0"><span style="display: block; font-size: 13.5px; font-weight: 700; color: {{ts.c}}">{{ts.label}}</span><span style="display: block; font-size: 12px; line-height: 1.35; color: var(--muted); '
        + ELL
        + '">{{ts.val}}</span></span></button>',
        4,
    )
    + '''</div>
            <div class="tk-slip"><div style="display: flex; align-items: center; gap: 8px"><span class="dp-k" style="flex: 1">VOTRE TICKET</span><span style="'''
    + MONO
    + """; font-size: 10.5px; color: var(--faint)">{{tk.no}}</span></div><div style="display: flex; gap: 3px; margin-top: 9px">"""
    + each("tk.meter", "tm", '<span style="{{tm.style}}"></span>', 4)
    + """</div><div style="margin-top: 8px; font-size: 12px; line-height: 1.45; color: var(--muted)">{{tk.slip}}</div></div>
          </div>
          <div class="tk-right">
            <div style="display: flex; align-items: center; gap: 10px; padding: 16px 18px 14px 24px; border-bottom: 1px solid var(--line2)"><div style="flex: 1; min-width: 0"><div class="dp-k">{{tk.kicker}}</div><div style="margin-top: 3px; """
    + SG
    + """; font-size: 21px; font-weight: 700; letter-spacing: -0.01em">{{tk.title}}</div></div><button type="button" onClick="{{tk.close}}" aria-label="Fermer" title="Fermer (Échap)" class="hm-ghost" style="width: 36px; height: 36px; border: 1px solid var(--line); border-radius: 10px; background: transparent; color: var(--text); display: flex; align-items: center; justify-content: center">"""
    + svg(X, 13, "2.6")
    + """</button></div>
            <div class="tk-body">
              """
    + iff(
        "tk.s1",
        """<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px">"""
        + each(
            "tk.subjects",
            "sj",
            '<button type="button" class="tk-tile" aria-pressed="{{sj.on}}" onClick="{{sj.pick}}"><span class="se-ico" style="{{sj.ico}}">'
            + ico("sj.icon", 17)
            + '</span><span><span style="display: block; font-size: 14px; font-weight: 700">{{sj.label}}</span><span style="display: block; margin-top: 2px; font-size: 12px; line-height: 1.35; color: var(--muted)">{{sj.sub}}</span></span></button>',
            9,
        )
        + """</div>
              <a href="{{tk.claimHref}}" target="_top" style="display: flex; align-items: center; gap: 12px; margin-top: 14px; padding: 12px 14px; border: 1.5px dashed var(--warn-text); border-radius: 14px; color: var(--text); text-decoration: none"><span style="display: flex; color: var(--warn-text)">"""
        + ico("icons.claims", 18)
        + """</span><span style="flex: 1; font-size: 13px; line-height: 1.45"><strong>{{tk.guardK}}</strong> <span style="color: var(--muted)">Ce n'est pas un ticket : c'est un litige, avec la commande et les preuves.</span></span><span style="font-size: 13px; font-weight: 700; white-space: nowrap">Ouvrir un litige ›</span></a>""",
        "true",
    )
    + """
              """
    + iff(
        "tk.s2",
        """<div class="dp-k">VUS RÉCEMMENT</div>"""
        + each(
            "tk.targets",
            "tg",
            '<button type="button" class="tk-pick" aria-pressed="{{tg.on}}" onClick="{{tg.pick}}"><span style="{{tg.thumb}}">'
            + ico("tg.icon", 18, "1.6")
            + '</span><span style="min-width: 0"><span style="display: block; font-size: 14px; font-weight: 700; '
            + ELL
            + '">{{tg.name}}</span><span style="display: block; font-size: 12px; color: var(--muted); '
            + ELL
            + '">{{tg.sub}}</span></span><span style="'
            + MONO
            + '; font-size: 11px; color: var(--faint)">{{tg.when}}</span></button>',
            3,
        )
        + """<div class="dp-k" style="margin-top: 16px">OU COLLEZ SON LIEN</div><input class="sp-in" type="text" value="{{tk.link}}" onChange="{{tk.onLink}}" placeholder="trustlinktn.tn/…" aria-label="Le lien de ce que vous signalez" style="margin-top: 8px">""",
    )
    + """
              """
    + iff(
        "tk.s3",
        """<div style="display: flex; flex-direction: column; gap: 8px">"""
        + each(
            "tk.reasons",
            "rs",
            '<button type="button" class="tk-pick" style="grid-template-columns: 22px minmax(0, 1fr); margin-top: 0" aria-pressed="{{rs.on}}" onClick="{{rs.pick}}"><span aria-hidden="true" style="{{rs.radio}}"></span><span style="font-size: 14px; font-weight: 600">{{rs.label}}</span></button>',
            5,
        )
        + """</div>""",
    )
    + """
              """
    + iff(
        "tk.s4",
        """<textarea class="sp-in" rows="5" value="{{tk.text}}" onChange="{{tk.onText}}" placeholder="Ce qui s'est passé : quoi, où, quand. Des faits, pas d'étiquette." aria-label="Votre message au modérateur" style="min-height: 130px"></textarea>
              """
        + iff(
            "tk.textBad",
            '<div role="alert" style="margin-top: 6px; font-size: 12.5px; color: var(--warn-text)">Retirez le mot signalé : décrivez ce qui s\'est passé, sans étiquette sur la personne.</div>',
        )
        + """
              <div style="display: flex; align-items: center; gap: 8px; margin-top: 16px"><div class="dp-k" style="flex: 1">{{tk.proofK}}</div><span style="font-size: 12px; color: {{tk.proofColor}}">{{tk.proofNote}}</span></div>
              <div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-top: 8px">"""
        + each(
            "tk.proofs",
            "pf",
            '<button type="button" class="tk-proof" aria-pressed="{{pf.on}}" onClick="{{pf.flip}}">'
            + ico("pf.icon", 18)
            + "{{pf.label}}</button>",
            3,
        )
        + """</div>
              <div style="display: flex; gap: 10px; margin-top: 14px; padding: 11px 13px; border: 1px solid var(--line2); border-radius: 13px; font-size: 12.5px; line-height: 1.5; color: var(--muted)"><span style="display: flex; margin-top: 2px; color: var(--green)">"""
        + ico("icons.eyeOff", 14)
        + """</span><span>{{tk.privacy}}</span></div>""",
    )
    + """
              """
    + iff(
        "tk.sent",
        """<div class="tl-up" style="display: flex; flex-direction: column; align-items: flex-start; gap: 6px"><span class="sp-stamp" style="height: 28px; font-size: 11px; color: var(--green); transform: rotate(-3deg)">ticket reçu</span><div style="margin-top: 8px; """
        + SG
        + """; font-size: 28px; font-weight: 700; letter-spacing: -0.02em">{{tk.no}}</div><p style="margin: 0; max-width: 480px; font-size: 14.5px; line-height: 1.6; color: var(--muted)">Un modérateur le lit. Vous recevez sa réponse dans vos notifications et dans Paramètres, « Mes tickets ». Délai habituel : moins de 48 heures.</p>
              <div style="display: flex; gap: 8px; margin-top: 14px">"""
        + each(
            "tk.track",
            "tr",
            '<div style="{{tr.box}}"><span style="display: block; '
            + MONO
            + '; font-size: 10px; letter-spacing: .1em; color: {{tr.c}}">{{tr.k}}</span><span style="display: block; margin-top: 3px; font-size: 12.5px; color: var(--muted)">{{tr.v}}</span></div>',
        )
        + """</div></div>""",
    )
    + """
            </div>
            <div style="display: flex; align-items: center; gap: 8px; padding: 12px 18px 14px 24px; border-top: 1px solid var(--line2)"><span style="flex: 1; min-width: 0; font-size: 12.5px; color: {{tk.hintColor}}">{{tk.hint}}</span>"""
    + iff(
        "tk.canBack",
        '<button type="button" onClick="{{tk.back}}" class="hm-ghost" style="height: 42px; padding: 0 15px; border-radius: 12px; font-size: 14px; '
        + GHOST
        + '">Retour</button>',
    )
    + """<button type="button" onClick="{{tk.next}}" aria-disabled="{{tk.nextOff}}" class="hm-go" style="height: 42px; padding: 0 20px; border-radius: 12px; """
    + SG
    + """; font-size: 14.5px; font-weight: 700; cursor: {{tk.nextCursor}}">{{tk.nextLabel}}</button></div>
          </div>
        </div>
      </div>""",
)

MAIN = (
    """<main class="hm-main" id="main" style="{{mainStyle}}">
      <header class="hm-bar" style="position: relative; z-index: 2">
        <div class="sp-top" style="gap: 12px">
          <h1 style="margin: 0; """
    + SG
    + """; font-size: 26px; font-weight: 700; letter-spacing: -0.02em">Paramètres</h1>
          <span class="hm-chip" style="height: 26px; color: var(--text)">{{roleChip}}</span>
          <label class="sp-find" style="flex: 0 1 280px">"""
    + ico("icons.search", 14)
    + """<input id="se-q" type="text" value="{{q}}" onChange="{{onQ}}" placeholder="Chercher un réglage" aria-label="Chercher un réglage">"""
    + iff(
        "hasQ",
        '<button type="button" onClick="{{clearQ}}" aria-label="Effacer" style="display: flex; padding: 3px; border: 0; background: transparent; color: var(--muted); cursor: pointer">'
        + svg(X, 12, "2.8")
        + "</button>",
    )
    + iff("noQ", '<span class="sp-kbd" aria-hidden="true">/</span>', "true")
    + """</label>
          """
    + iff(
        "saved",
        '<span class="se-saved" role="status">'
        + svg(CHECK, 13, "3")
        + 'Enregistré<button type="button" onClick="{{undo}}" class="sp-tool" style="height: 24px; border-radius: 999px">Annuler</button></span>',
    )
    + '''
        </div>
      </header>

      <!-- the account as an identity card, and a lock that closes step by step -->
      <section class="se-idc" aria-label="Votre compte"><span aria-hidden="true" style="{{avStyle}}">{{initial}}</span>
        <div style="position: relative; min-width: 0"><div class="dp-k">{{idKicker}}</div><div style="display: flex; align-items: center; gap: 9px; flex-wrap: wrap; margin-top: 3px"><span style="'''
    + SG
    + """; font-size: 26px; font-weight: 700; letter-spacing: -0.02em">{{idName}}</span><span class="hm-chip" style="color: var(--text)">{{roleLabel}}</span></div><div style="margin-top: 3px; font-size: 13px; color: var(--muted)">{{passSub}}</div><div style="display: flex; gap: 6px; flex-wrap: wrap; margin-top: 10px">"""
    + each(
        "checks",
        "ck",
        '<button type="button" onClick="{{ck.go}}" class="hm-chip hm-ghost" style="height: 26px; background: transparent; font-family: inherit; cursor: pointer; color: {{ck.color}}"><span style="display: flex">'
        + ico("ck.icon", 11, "3")
        + "</span>{{ck.label}}</button>",
        4,
    )
    + """</div></div>
        <div style="position: relative; display: flex; align-items: center; gap: 14px"><svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true"><g fill="none" stroke-width="6" stroke-linecap="round">"""
    + "".join(
        '<circle cx="42" cy="42" r="34" stroke="{{lock.c%d}}" stroke-dasharray="44 170" transform="rotate(%d 42 42)"></circle>'
        % (i, -84 + i * 90)
        for i in range(4)
    )
    + '''</g><g fill="none" stroke="var(--text)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><rect x="31" y="40" width="22" height="17" rx="4" fill="var(--card-solid)"></rect><path d="{{lock.sh}}"></path><path d="M42 46.500v4"></path></g></svg><div><div style="'''
    + SG
    + """; font-size: 22px; font-weight: 700">{{ringLabel}}</div><div style="font-size: 12px; color: var(--muted)">{{lockNote}}</div></div></div>
        <div class="se-mrz" aria-hidden="true">{{mrz}}</div>
      </section>

      <div class="se-wrap">
        <nav class="se-nav" aria-label="Sections des paramètres">"""
    + each(
        "navs",
        "nv",
        '<button type="button" class="se-navb" aria-current="{{nv.on}}" onClick="{{nv.go}}" style="{{nv.style}}"><span class="se-nn">{{nv.n}}</span><span style="display: flex">'
        + ico("nv.icon", 16)
        + '</span><span style="flex: 1">{{nv.label}}</span><span style="font-size: 11.5px; font-weight: 600; color: {{nv.hc}}">{{nv.hint}}</span></button>',
        7,
    )
    + """
          <div style="margin: 12px 4px 0; padding-top: 12px; border-top: 1px dashed var(--line-hi); font-size: 12px; line-height: 1.5; color: var(--faint)">{{navNote}}</div>
        </nav>
        <div style="min-width: 0">
          """
    + iff(
        "searching",
        """<section class="se-panel" style="{{resStyle}}" aria-label="Résultats"><div class="se-ph"><span class="se-ico">"""
        + ico("icons.search", 18)
        + """</span><div style="flex: 1; min-width: 0"><h2 style="margin: 0; """
        + SG
        + """; font-size: 21px; font-weight: 700">{{resTitle}}</h2><div style="font-size: 13px; color: var(--muted)">dans toutes les sections · le mot cherché est surligné</div></div><button type="button" onClick="{{clearQ}}" class="sp-tool" style="height: 34px">Tout afficher</button></div>"""
        + each("results", "r", ROW, 3)
        + iff(
            "nothing",
            '<div style="padding: 34px 24px; text-align: center; font-size: 14px; color: var(--muted)">Aucun réglage ne correspond.</div>',
        )
        + """</section>""",
    )
    + """
          """
    + iff(
        "notSearching",
        """<section class="se-panel" id="se-panel" style="{{cur.style}}" aria-label="{{cur.title}}">
            <div class="se-ph"><span class="se-num" aria-hidden="true">{{cur.n}}</span><span class="se-ico">"""
        + ico("cur.icon", 18)
        + """</span><div style="flex: 1; min-width: 0"><h2 style="margin: 0; """
        + SG
        + """; font-size: 22px; font-weight: 700; letter-spacing: -0.01em">{{cur.title}}</h2><div style="font-size: 13px; color: var(--muted)">{{cur.desc}}</div></div>"""
        + iff(
            "b.tickets",
            '<button type="button" onClick="{{openTicket}}" class="hm-go" style="height: 40px; padding: 0 16px; border-radius: 12px; font-family: inherit; font-size: 13.5px; font-weight: 700; cursor: pointer">Nouveau ticket</button>',
        )
        + """</div>
            """
        + EYES
        + VERIFY
        + sync_snips.ENSEIGNE
        + DESK
        + LABELS
        + DEVICES
        + TICKETS
        + HELP
        + """
            """
        + each("rows", "r", ROW, 4)
        + """
            """
        + LANG
        + LOOK
        + LOG
        + HIDDEN
        + CLOCK
        + SELL
        + """
            """
        + each("rows2", "r", ROW, 1)
        + """
            """
        + DANGER
        + """
          </section>
          <div style="display: flex; align-items: center; gap: 8px; margin-top: 14px">"""
        + iff(
            "hasPrev",
            '<button type="button" onClick="{{goPrev}}" class="sp-tool" style="height: 36px">‹ {{prevLabel}}</button>',
        )
        + """<span style="flex: 1"></span>"""
        + iff(
            "hasNext",
            '<button type="button" onClick="{{goNext}}" class="sp-tool" style="height: 36px">{{nextLabel}} ›</button>',
        )
        + """</div>""",
        "true",
    )
    + """
        </div>
      </div>
      """
    + TICKET
    + """
    </main>

    """
)
