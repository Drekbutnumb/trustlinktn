"""Store page (public profile of a store + the owner's own view): styles and template."""

import sync_snips

MONO = "font-family: 'JetBrains Mono', monospace"
SG = "font-family: 'Space Grotesk', sans-serif"
ELL = "white-space: nowrap; overflow: hidden; text-overflow: ellipsis"


def svg(d, w=15, sw="2.2", extra=""):
    return (
        '<svg width="%d" height="%d" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="%s" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"%s><path d="%s"></path></svg>'
        % (w, w, sw, extra, d)
    )


def ico(expr, w=15, sw="2.1", extra=""):
    return svg("{{%s}}" % expr, w, sw, extra)


def iff(cond, body, ph="false"):
    return '<sc-if value="{{%s}}" hint-placeholder-val="{{%s}}">%s</sc-if>' % (cond, ph, body)


def each(lst, name, body, n=3):
    return '<sc-for list="{{%s}}" as="%s" hint-placeholder-count="%d">%s</sc-for>' % (
        lst,
        name,
        n,
        body,
    )


def head(title, right="", mt="26px"):
    return (
        '<div style="display: flex; align-items: center; gap: 10px; margin-top: %s"><span aria-hidden="true" class="sp-dot"></span><h2 class="dp-k" style="margin: 0">%s</h2><span class="dp-rule"></span>%s</div>'
        % (mt, title, right)
    )


X = "M6 6l12 12M18 6L6 18"
LOCK = "M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3"
CHECK13 = ico("icons.check", 13, "3")
GHOST = "border: 1px solid var(--line-hi); background: transparent; color: var(--text); font-family: inherit; font-weight: 700"
LOCKCHIP = '<span class="sp-lock">' + svg(LOCK, 11, "2.4") + "tenu par TrustLinkTN</span>"

CSS = """.sp-glow{position:absolute;left:-18px;right:-18px;top:0;height:560px;background:radial-gradient(58% 70% at 28% 0,color-mix(in srgb,var(--st) 17%,transparent),transparent 72%);pointer-events:none;z-index:0}
.sp-dot{width:7px;height:7px;border-radius:2px;background:var(--st);flex-shrink:0}
.sp-top{display:flex;align-items:center;gap:10px;min-height:48px;padding-right:352px}
.sp-row{display:flex;align-items:center;flex-wrap:wrap}
.sp-stamp{display:inline-flex;align-items:center;height:22px;padding:0 8px;border:1.5px solid currentColor;border-radius:6px;font-family:'JetBrains Mono',monospace;font-size:9.5px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;white-space:nowrap;flex-shrink:0}
.sp-seg{display:inline-flex;gap:2px;padding:3px;border:1px solid var(--line);border-radius:12px;background:var(--input)}
.sp-seg button{height:30px;padding:0 11px;border:0;border-radius:9px;background:transparent;color:var(--muted);font-family:inherit;font-size:12.5px;font-weight:700;white-space:nowrap;cursor:pointer;display:inline-flex;align-items:center;gap:6px;transition:color .2s ease,background .2s ease}
.sp-seg button:hover{color:var(--text)}
.sp-seg button[aria-pressed="true"]{background:var(--card-solid);color:var(--text);box-shadow:inset 0 0 0 1px var(--line),inset 0 -2px 0 var(--st)}
.sp-sw{position:relative;width:38px;height:22px;padding:0;border-radius:11px;border:1px solid var(--line-hi);background:var(--input);cursor:pointer;flex-shrink:0;transition:background .2s ease,border-color .2s ease}
.sp-sw::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--muted);transition:transform .2s ease,background .2s ease}
.sp-sw[aria-checked="true"]{background:var(--text);border-color:var(--text)}
.sp-sw[aria-checked="true"]::after{transform:translateX(16px);background:var(--bg)}
.sp-hero{position:relative;z-index:3;margin-top:14px}
.sp-cover{position:relative;height:250px;border-radius:26px;overflow:hidden;border:1px solid var(--line-hi);box-shadow:0 44px 80px -62px var(--st);transition:height .45s cubic-bezier(.2,.8,.2,1)}
.sp-dots{position:absolute;inset:0;background-image:radial-gradient(rgba(255,255,255,.26) 1px,transparent 1.5px);background-size:15px 15px;-webkit-mask-image:linear-gradient(115deg,#000,transparent 55%);mask-image:linear-gradient(115deg,#000,transparent 55%);pointer-events:none}
.sp-shade{position:absolute;inset:0;background:linear-gradient(180deg,transparent 40%,rgba(8,10,14,.5));pointer-events:none}
.sp-art{position:absolute;inset:0;display:flex;align-items:center;justify-content:flex-end;gap:26px;padding-right:9%;color:rgba(255,255,255,.8);pointer-events:none}
.sp-play{position:absolute;left:50%;top:50%;width:68px;height:68px;margin:-34px 0 0 -34px;border:2px solid #fff;border-radius:50%;background:rgba(10,12,16,.4);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;backdrop-filter:blur(4px);transition:transform .2s ease}
.sp-play:hover{transform:scale(1.06)}
.sp-slides{position:absolute;inset:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}
.sp-slide{position:relative;display:flex;align-items:center;justify-content:center;color:rgba(255,255,255,.85);text-decoration:none;border-left:1px solid rgba(255,255,255,.22);transition:filter .25s ease}
.sp-slide:first-child{border-left:0}
.sp-slide:hover{filter:brightness(1.08)}
.sp-slide svg{transition:transform .5s cubic-bezier(.2,.8,.2,1)}
.sp-slide:hover svg{transform:scale(1.08)}
.sp-ticket{position:absolute;right:16px;top:14px;z-index:2;display:inline-flex;align-items:center;gap:7px;height:28px;padding:0 11px;border-radius:999px;background:rgba(10,12,16,.5);color:#fff;font-size:12px;font-weight:700;backdrop-filter:blur(6px)}
.sp-ctools{position:absolute;left:16px;top:14px;z-index:2;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sp-ctools .sp-seg{background:rgba(10,12,16,.55);border-color:rgba(255,255,255,.3);backdrop-filter:blur(6px)}
.sp-ctools .sp-seg button{color:rgba(255,255,255,.75)}
.sp-ctools .sp-seg button[aria-pressed="true"]{background:#fff;color:#111;box-shadow:none}
.sp-cbtn{height:36px;padding:0 13px;border:1px solid rgba(255,255,255,.4);border-radius:11px;background:rgba(10,12,16,.55);color:#fff;font-family:inherit;font-size:12.5px;font-weight:700;display:inline-flex;align-items:center;gap:7px;cursor:pointer;backdrop-filter:blur(6px)}
.sp-cbtn:hover{background:rgba(10,12,16,.75)}
.sp-id{position:relative;display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:12px 20px;align-items:start;padding:0 22px;margin-top:-48px}
.sp-more{grid-column:2;min-width:0}
.sp-acts{grid-row:1 / span 2;grid-column:3}
.sp-bioedit{position:relative;width:100%;max-width:680px}
.sp-bioedit textarea{display:block;field-sizing:content;min-height:48px;padding-bottom:24px;overflow:hidden;resize:none;font-size:15px;line-height:1.55}
.sp-cnt{position:absolute;right:11px;bottom:7px;font-family:'JetBrains Mono',monospace;font-size:10.5px;color:var(--faint);pointer-events:none}
.sp-logo{position:relative;width:112px;height:112px;border-radius:30px;display:flex;align-items:center;justify-content:center;font-family:'Space Grotesk',sans-serif;font-size:34px;font-weight:700;color:#fff;box-shadow:0 0 0 5px var(--bg),0 0 0 6px var(--line-hi),0 26px 40px -24px var(--st);transition:border-radius .4s ease,width .4s ease,height .4s ease}
.sp-chg{position:absolute;left:50%;bottom:-10px;transform:translateX(-50%);height:24px;padding:0 9px;border:1px solid var(--line-hi);border-radius:8px;background:var(--card-solid);color:var(--text);font-family:inherit;font-size:11px;font-weight:700;white-space:nowrap;cursor:pointer}
.sp-who{min-width:0;padding-top:58px}
.sp-acts{display:flex;flex-direction:column;align-items:flex-end;gap:12px;padding-top:60px}
.sp-name{margin:0;font-family:'Space Grotesk',sans-serif;font-size:36px;font-weight:700;letter-spacing:-0.025em;line-height:1.05}
.sp-handle{gap:7px;margin-top:6px;font-family:'JetBrains Mono',monospace;font-size:12px;color:var(--faint)}
.sp-bio{margin:0;max-width:680px;font-size:15px;line-height:1.55;color:var(--muted);overflow-wrap:anywhere}
.sp-meta{gap:6px;margin-top:12px}
.sp-stags{gap:12px;margin-top:8px}
.sp-stag{font-family:'JetBrains Mono',monospace;font-size:13px;font-weight:600;color:var(--stx);text-decoration:none}
.sp-stag:hover{text-decoration:underline}
.sp-counts{display:flex;gap:22px}
.sp-counts strong{display:block;font-family:'Space Grotesk',sans-serif;font-size:22px;font-weight:700;letter-spacing:-0.01em;text-align:right}
.sp-counts>div>span{display:block;font-size:12px;color:var(--muted);text-align:right}
.sp-journal .sp-cover{height:170px}
.sp-journal .sp-id{grid-template-columns:minmax(0,1fr);justify-items:center;text-align:center;gap:6px;margin-top:-58px}
.sp-journal .sp-logo{border-radius:50%}
.sp-journal .sp-who{padding-top:8px}
.sp-journal .sp-acts{padding-top:10px;align-items:center}
.sp-journal .sp-row{justify-content:center}
.sp-journal .sp-more{grid-column:1;width:100%;display:flex;flex-direction:column;align-items:center}
.sp-journal .sp-bioedit textarea{text-align:center}
.sp-journal .sp-acts{order:3;grid-row:auto;grid-column:1}
.sp-journal .sp-counts strong,.sp-journal .sp-counts>div>span{text-align:center}
.sp-catalogue .sp-cover{height:96px;border-radius:20px}
.sp-catalogue .sp-art,.sp-catalogue .sp-play{transform:scale(.5)}
.sp-catalogue .sp-id{margin-top:-30px;gap:16px}
.sp-catalogue .sp-logo{width:76px;height:76px;border-radius:22px;font-size:23px}
.sp-catalogue .sp-who{padding-top:38px}
.sp-catalogue .sp-acts{padding-top:40px;flex-direction:row;align-items:center;gap:18px}
.sp-catalogue .sp-name{font-size:26px}
.sp-catalogue .sp-more{grid-column:1 / -1}
.sp-catalogue .sp-acts{grid-row:auto}
.sp-catalogue .sp-bio{font-size:14px;max-width:none}
.sp-catalogue .sp-bioedit{max-width:none}
.sp-tag{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px 0 8px;border-radius:999px;font-family:inherit;font-size:12.5px;font-weight:700;color:var(--text);white-space:nowrap;cursor:pointer;transition:background .2s ease,border-color .2s ease}
.sp-tag-s{border:1px solid var(--line-hi);background:var(--panel2)}
.sp-tag-n{border:1.5px dashed var(--line-hi);background:transparent}
.sp-tag:hover{border-color:var(--text)}
.sp-pop{position:absolute;left:0;top:36px;z-index:40;width:350px;padding:15px 16px;border:1px solid var(--line-hi);border-radius:16px;background:var(--card-solid);box-shadow:0 30px 70px -30px rgba(0,0,0,.6);text-align:left}
.sp-menu{position:absolute;right:0;top:46px;z-index:40;width:250px;padding:6px;border:1px solid var(--line-hi);border-radius:14px;background:var(--card-solid);box-shadow:0 30px 70px -30px rgba(0,0,0,.6)}
.sp-menu a{display:flex;align-items:center;gap:9px;height:38px;padding:0 10px;border-radius:9px;color:var(--text);font-size:13.5px;font-weight:600;text-decoration:none}
.sp-menu a:hover{background:var(--panel2)}
.sp-facts{position:relative;z-index:1;margin-top:22px;border:1px solid var(--line-hi);border-radius:18px;background:var(--card);overflow:hidden}
.sp-facts::before{content:"";position:absolute;left:0;right:0;top:0;height:3px;background:repeating-linear-gradient(90deg,var(--st) 0 12px,transparent 12px 18px);opacity:.85}
.sp-fgrid{display:grid;grid-template-columns:1.2fr 1.05fr 1.25fr .8fr 1.1fr}
.sp-fcell{padding:16px 16px 13px;border-left:1px dashed var(--line-hi);min-width:0}
.sp-fcell:first-child{border-left:0}
.sp-lock{display:inline-flex;align-items:center;gap:5px;height:20px;padding:0 7px;border:1px solid var(--line);border-radius:6px;font-family:'JetBrains Mono',monospace;font-size:9.5px;font-weight:600;letter-spacing:.06em;color:var(--faint);white-space:nowrap}
.sp-tabs{position:sticky;top:0;z-index:11;display:flex;align-items:flex-end;gap:2px;margin-top:18px;padding-top:8px;background:var(--bg);border-bottom:1px solid var(--line)}
.sp-tab{position:relative;height:46px;padding:0 13px;border:0;background:transparent;color:var(--muted);font-family:'Space Grotesk',sans-serif;font-size:15.5px;font-weight:700;display:inline-flex;align-items:center;gap:7px;cursor:pointer;transition:color .2s ease}
.sp-tab:hover{color:var(--text)}
.sp-tab[aria-selected="true"]{color:var(--text)}
.sp-tab[aria-selected="true"]::after{content:"";position:absolute;left:10px;right:10px;bottom:-1px;height:3px;border-radius:3px 3px 0 0;background:var(--st)}
.sp-n{display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:9px;background:var(--panel2);color:var(--muted);font-family:'JetBrains Mono',monospace;font-size:10.5px;font-weight:600}
.sp-two{display:grid;grid-template-columns:minmax(0,1fr) 296px;gap:26px;align-items:start}
.sp-side{position:sticky;top:70px;display:flex;flex-direction:column;gap:14px;margin-top:26px}
.sp-box{position:relative;padding:15px 17px;border:1px solid var(--line);border-radius:18px;background:var(--card)}
.sp-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
.sp-g3{grid-template-columns:repeat(3,minmax(0,1fr))}
.sp-g2{grid-template-columns:repeat(2,minmax(0,1fr))}
.sp-pc{position:relative;display:flex;flex-direction:column;border:1px solid var(--line);border-radius:18px;background:var(--card);overflow:hidden;color:var(--text);transition:border-color .25s ease,transform .25s cubic-bezier(.2,.8,.2,1),box-shadow .25s ease}
.sp-pc:hover{border-color:var(--line-hi);transform:translateY(-2px);box-shadow:0 30px 50px -40px var(--glow,transparent)}
.sp-shot{position:relative;display:flex;align-items:center;justify-content:center;aspect-ratio:4/5;color:rgba(255,255,255,.85);text-decoration:none;overflow:hidden}
.sp-shot svg{transition:transform .5s cubic-bezier(.2,.8,.2,1)}
.sp-pc:hover .sp-shot svg{transform:scale(1.07)}
.sp-look .sp-shot{aspect-ratio:16/10}
.sp-big .sp-shot{aspect-ratio:auto;flex:1;min-height:300px}
.sp-ptag{position:absolute;left:0;bottom:12px}
.sp-pstamps{position:absolute;left:10px;top:10px;display:flex;gap:6px;flex-wrap:wrap}
.sp-tool{height:30px;padding:0 9px;border:1px solid var(--line);border-radius:9px;background:transparent;color:var(--muted);font-family:inherit;font-size:12px;font-weight:700;display:inline-flex;align-items:center;gap:5px;text-decoration:none;cursor:pointer;white-space:nowrap}
.sp-tool:hover{color:var(--text);border-color:var(--line-hi);background:var(--panel2)}
.sp-tool[aria-pressed="true"]{color:var(--text);border-color:var(--st);box-shadow:inset 0 -2px 0 var(--st)}
.sp-tool[aria-disabled="true"]{opacity:.45;cursor:not-allowed}
.sp-add{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;min-height:230px;border:1.5px dashed var(--line-hi);border-radius:18px;color:var(--text);font-size:14px;font-weight:700;text-align:center;text-decoration:none;transition:border-color .2s ease,background .2s ease}
.sp-add:hover{border-color:var(--st);background:var(--panel2)}
.sp-lrow{display:grid;grid-template-columns:64px minmax(0,1.5fr) minmax(0,1fr) 110px 96px auto;gap:14px;align-items:center;padding:11px 14px;border-top:1px solid var(--line2);color:var(--text);text-decoration:none}
.sp-lrow:first-child{border-top:0}
.sp-lrow:hover{background:var(--panel2)}
.sp-chipb{height:32px;padding:0 12px;border:1px solid var(--line);border-radius:999px;background:transparent;color:var(--muted);font-family:inherit;font-size:12.5px;font-weight:700;display:inline-flex;align-items:center;gap:6px;cursor:pointer;white-space:nowrap;transition:color .2s ease,border-color .2s ease,background .2s ease}
.sp-chipb:hover{color:var(--text);border-color:var(--line-hi)}
.sp-chipb[aria-pressed="true"]{background:var(--text);border-color:var(--text);color:var(--bg)}
.sp-find{display:flex;align-items:center;gap:9px;height:40px;box-sizing:border-box;padding:0 12px;border:1px solid var(--line);border-radius:12px;background:var(--input);color:var(--muted)}
.sp-find input{flex:1;min-width:0;border:0;outline:none;background:transparent;color:var(--text);font-family:inherit;font-size:14px}
.sp-find:focus-within{border-color:var(--line-hi);box-shadow:0 0 0 3px color-mix(in srgb,var(--st) 22%,transparent)}
.sp-in{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid var(--line-hi);border-radius:12px;outline:none;background:var(--input);color:var(--text);font-family:inherit;font-size:14px;line-height:1.5;resize:vertical}
.sp-in:focus{box-shadow:0 0 0 3px color-mix(in srgb,var(--st) 22%,transparent)}
.sp-post{position:relative;margin-top:14px;padding:16px 18px;border:1px solid var(--line);border-radius:20px;background:var(--card)}
.sp-media{position:relative;display:flex;align-items:center;justify-content:center;height:230px;margin-top:12px;border-radius:14px;overflow:hidden;color:rgba(255,255,255,.85)}
.sp-pmini{display:grid;grid-template-columns:64px minmax(0,1fr) auto;gap:12px;align-items:center;margin-top:12px;padding:8px 12px 8px 8px;border:1px solid var(--line-hi);border-radius:14px;background:var(--input);color:var(--text);text-decoration:none;transition:transform .2s ease,border-color .2s ease}
.sp-pmini:hover{transform:translateY(-1px);border-color:var(--text)}
.sp-pbig{display:block;position:relative;margin-top:12px;border:1px solid var(--line-hi);border-radius:18px;overflow:hidden;background:var(--card);color:var(--text);text-decoration:none;box-shadow:0 30px 60px -48px var(--glow,transparent)}
.sp-bar{height:7px;border-radius:4px;background:var(--line2);overflow:hidden}
.sp-bar i{display:block;height:100%;border-radius:4px;background:var(--text)}
.sp-wire{position:relative;height:78px;border-radius:10px;border:1px solid var(--line);background:var(--input);overflow:hidden}
.sp-wire i{position:absolute;border-radius:3px;background:var(--line-hi)}
.sp-opt{display:block;width:100%;padding:9px;border:1px solid var(--line);border-radius:14px;background:transparent;color:var(--text);font-family:inherit;text-align:left;cursor:pointer;transition:border-color .2s ease,background .2s ease}
.sp-opt:hover{border-color:var(--line-hi)}
.sp-opt[aria-pressed="true"]{border-color:var(--text);background:var(--panel2);box-shadow:inset 0 -3px 0 var(--st)}
.sp-sws{width:100%;aspect-ratio:1;border-radius:14px;border:2px solid transparent;cursor:pointer;transition:transform .2s ease}
.sp-sws:hover{transform:scale(1.05)}
.sp-sws[aria-pressed="true"]{border-color:var(--text);box-shadow:0 0 0 3px var(--bg) inset}
.sp-gov{display:inline-flex;align-items:center;height:22px;padding:0 7px;border-radius:6px;font-size:11px;font-weight:600;border:1px solid var(--line);color:var(--muted)}
.sp-gov.sp-off{text-decoration:line-through;color:var(--faint);border-style:dashed}
.sp-gov.sp-me{border-color:var(--text);color:var(--text);font-weight:700}
.sp-float{position:fixed;left:50%;bottom:22px;z-index:42;transform:translateX(-50%);display:flex;align-items:center;gap:12px;height:46px;padding:0 8px 0 16px;border:1px solid var(--line-hi);border-radius:999px;background:var(--card-solid);box-shadow:0 20px 50px -20px rgba(0,0,0,.6);font-size:13px;font-weight:700}
@media (max-width:1180px){.sp-top{padding-right:0}.sp-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.sp-two{grid-template-columns:minmax(0,1fr)}.sp-side{position:static}.sp-fgrid{grid-template-columns:repeat(2,minmax(0,1fr))}.sp-fcell{border-left:0;border-top:1px dashed var(--line-hi)}}
@media (max-width:820px){.sp-id{grid-template-columns:minmax(0,1fr);margin-top:-40px}.sp-more{grid-column:1}.sp-acts{grid-row:auto;grid-column:1}.sp-who,.sp-acts{padding-top:6px}.sp-acts{align-items:flex-start}.sp-grid,.sp-g3{grid-template-columns:repeat(2,minmax(0,1fr))}.sp-cover{height:170px}.sp-lrow{grid-template-columns:56px minmax(0,1fr) auto}.sp-lrow .sp-hide{display:none}.sp-tabs{overflow-x:auto}}
"""

# ---------- one product card (grid, lookbook, big) ----------
OWN_TOOLS = iff(
    "p.own",
    """<div style="display: flex; gap: 6px; padding: 0 12px 12px; flex-wrap: wrap"><button type="button" class="sp-tool" aria-pressed="{{p.pinned}}" aria-disabled="{{p.pinOff}}" title="{{p.pinTitle}}" onClick="{{p.pin}}">"""
    + svg("M12 17v5M8 3h8l-1 6 3 4H6l3-4-1-6z", 12)
    + """{{p.pinLabel}}</button><a class="sp-tool" href="dashboard-desktop-product.html">"""
    + svg("M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4", 12)
    + """Modifier</a><button type="button" class="sp-tool" onClick="{{p.share}}">"""
    + ico("icons.share", 12)
    + """Publier</button></div>""",
)

ALERT = iff(
    "p.canAlert",
    '<button type="button" class="sp-tool" aria-pressed="{{p.alerted}}" onClick="{{p.alert}}" style="align-self: flex-start; margin-top: 8px">'
    + ico("icons.bell", 12)
    + "{{p.alertLabel}}</button>",
)


def pcard(cls="", icon_w=58):
    return (
        """<article class="sp-pc """
        + cls
        + """" style="{{p.card}}">
            <a href="{{p.href}}" class="sp-shot" style="{{p.shot}}" aria-label="{{p.aria}}">"""
        + ico("p.icon", icon_w, "1.1")
        + """
              <span class="sp-pstamps">"""
        + iff("p.isPinned", '<span class="pc-stamp">à la une</span>')
        + iff("p.isNew", '<span class="pc-stamp" style="transform: rotate(2deg)">nouveau</span>')
        + iff(
            "p.sold",
            '<span class="pc-stamp" style="transform: none; background: rgba(10,12,16,.7)">épuisé</span>',
        )
        + iff("p.low", '<span class="pc-stamp" style="transform: none">{{p.stock}}</span>')
        + """</span>
              <span class="mk-tag sp-ptag" style="clip-path: polygon(0 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 0 100%); padding: 0 22px 0 12px; background: var(--card-solid); color: var(--text)"><span style="font-size: 17px">{{p.price}}</span><span style="font-size: 11px">DT</span>"""
        + iff(
            "p.hasOld",
            '<span style="margin-left: 4px; font-size: 11px; font-weight: 500; text-decoration: line-through; color: var(--faint)">{{p.old}}</span>',
        )
        + '''</span>
            </a>
            <div style="padding: 12px 13px 12px; display: flex; flex-direction: column; gap: 4px; flex: 1">
              <a href="{{p.href}}" style="'''
        + SG
        + """; font-size: 15.5px; font-weight: 700; letter-spacing: -0.01em; line-height: 1.25; color: var(--text); text-decoration: none">{{p.name}}</a>
              <div style="display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--muted)"><span style="white-space: nowrap; flex-shrink: 0">{{p.cat}}</span>"""
        + each("p.dots", "pd", '<span aria-hidden="true" style="{{pd.style}}"></span>', 2)
        + '''<span style="'''
        + ELL
        + """">{{p.opts}}</span></div>
              <div style="display: flex; align-items: center; gap: 8px; margin-top: auto; padding-top: 8px; font-size: 12px; color: var(--muted)"><span title="{{p.okText}}" style="display: inline-flex; align-items: center; gap: 5px; white-space: nowrap">"""
        + ico("icons.image", 12)
        + """<span aria-hidden="true" style="display: inline-flex; gap: 2px">"""
        + each("p.segs", "sg", '<span style="{{sg.style}}"></span>', 10)
        + '''</span>{{p.okShort}}</span><span style="flex: 1"></span><span style="'''
        + MONO
        + """; font-size: 11px; white-space: nowrap">{{p.orders}}</span></div>"""
        + ALERT
        + """
            </div>"""
        + OWN_TOOLS
        + """
          </article>"""
    )


ADD_TILE = iff(
    "ownTools",
    """<button type="button" class="sp-add" onClick="{{newProduct}}" style="width: 100%; background: transparent; font-family: inherit; cursor: pointer"><span style="display: flex; align-items: center; justify-content: center; width: 46px; height: 46px; border-radius: 14px; background: var(--panel2)">"""
    + ico("icons.plus", 20, "2.4")
    + """</span>Ajouter un produit<span style="font-size: 12px; font-weight: 500; color: var(--muted); max-width: 170px">la fiche complète s'ouvre par-dessus cette page</span></button>""",
)

# ---------- a post (ad or community post of the store) ----------
POST = (
    """<article class="sp-post" style="{{po.box}}">
            <div style="display: flex; align-items: center; gap: 10px"><span aria-hidden="true" style="{{logoSm}}">{{shop.ini}}</span><div style="flex: 1; min-width: 0"><div style="display: flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 700">{{shop.name}}<span style="display: flex; color: {{tag.color}}">"""
    + ico("tag.icon", 13, "2.4")
    + """</span></div><div style="font-size: 12px; color: var(--muted)">{{po.when}} · dans <strong style="color: var(--text)">{{po.comm}}</strong></div></div>"""
    + iff("po.pinned", '<span class="sp-stamp" style="color: var(--st)">épinglée</span>')
    + """<span class="dp-k">PUBLICATION DE BOUTIQUE</span></div>
            <p style="margin: 12px 0 0; font-size: 15px; line-height: 1.6">{{po.text}}</p>
            """
    + iff(
        "po.hasMedia",
        """<div class="sp-media" style="{{po.media}}">"""
        + iff("po.isPhoto", ico("po.icon", 74, "1"), "true")
        + iff(
            "po.isVideo",
            """<span style="position: absolute; left: 50%; top: 50%; width: 56px; height: 56px; margin: -28px 0 0 -28px; border: 2px solid #fff; border-radius: 50%; background: rgba(10,12,16,.4); color: #fff; display: flex; align-items: center; justify-content: center">"""
            + svg("M8 5v14l11-7z", 20, "2")
            + """</span><span class="pc-stamp" style="position: absolute; left: 12px; bottom: 12px; transform: none">vidéo · 0:24</span>""",
        )
        + """</div>""",
    )
    + """
            """
    + iff(
        "po.big",
        """<a class="sp-pbig" href="{{po.href}}" style="{{po.glow}}"><div style="display: grid; grid-template-columns: 150px minmax(0, 1fr); align-items: stretch"><span style="{{po.shot}}">"""
        + ico("po.picon", 44, "1.2")
        + """</span><div style="padding: 14px 16px"><div class="dp-k">{{po.pcat}}</div><div style="margin-top: 4px; """
        + SG
        + """; font-size: 19px; font-weight: 700; letter-spacing: -0.01em">{{po.pname}}</div><div style="margin-top: 4px; font-size: 12.5px; color: var(--muted)">{{po.pfact}}</div><div style="display: flex; align-items: center; gap: 10px; margin-top: 12px"><span class="mk-tag" style="background: var(--text); color: var(--bg)"><span style="font-size: 17px">{{po.pprice}}</span><span style="font-size: 11px">DT</span></span><span class="hm-go" style="display: inline-flex; align-items: center; height: 34px; padding: 0 14px; border-radius: 10px; font-size: 13px; font-weight: 700">Voir le produit</span></div></div></div></a>""",
    )
    + """
            """
    + iff(
        "po.mini",
        """<a class="sp-pmini" href="{{po.href}}"><span style="{{po.shotMini}}">"""
        + ico("po.picon", 26, "1.3")
        + """</span><span style="min-width: 0"><span style="display: block; font-size: 14px; font-weight: 700; """
        + ELL
        + """">{{po.pname}}</span><span style="display: block; font-size: 12px; color: var(--muted); """
        + ELL
        + """">{{po.pfact}}</span></span><span class="mk-tag" style="background: var(--text); color: var(--bg)"><span style="font-size: 15px">{{po.pprice}}</span><span style="font-size: 10.5px">DT</span></span></a>""",
    )
    + """
            <div style="display: flex; align-items: center; gap: 6px; margin-top: 12px; flex-wrap: wrap"><button type="button" class="sp-tool" aria-pressed="{{po.liked}}" onClick="{{po.like}}">"""
    + svg("M7 11v9H4v-9zM7 11l4-8a2 2 0 0 1 2 2v4h5a2 2 0 0 1 2 2.3l-1 6A2 2 0 0 1 17 19H7", 12)
    + """Utile · {{po.useful}}</button><a class="sp-tool" href="post-desktop.html">"""
    + svg("M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z", 12)
    + """{{po.com}} commentaires</a><span style="flex: 1"></span>"""
    + each(
        "po.tags",
        "tg",
        '<span style="' + MONO + '; font-size: 11.5px; color: var(--muted)">{{tg.t}}</span>',
        2,
    )
    + """</div>
            """
    + iff(
        "po.showReach",
        """<div style="display: flex; align-items: center; gap: 14px; margin-top: 12px; padding-top: 11px; border-top: 1px dashed var(--line-hi); font-size: 12.5px; color: var(--muted)"><span class="dp-k">VOUS SEUL</span>"""
        + each(
            "po.reach",
            "rc",
            '<span><strong style="'
            + MONO
            + '; color: var(--text)">{{rc.v}}</strong> {{rc.k}}</span>',
            3,
        )
        + """<span style="flex: 1"></span><a class="tl-link" href="dashboard-desktop-analysis-reach.html">Audience</a></div>""",
    )
    + """
          </article>"""
)

SIDE = "@@SIDE@@"

MAIN = (
    """<main class="hm-main" id="main" style="{{mainStyle}}">
      <span aria-hidden="true" class="sp-glow"></span>
      <header class="hm-bar" style="position: relative; z-index: 2">
        <div class="sp-top">
          <a href="home-desktop-market.html" class="hm-ghost" aria-label="Retour au Marché" title="Retour au Marché" style="width: 40px; height: 40px; flex-shrink: 0; border: 1px solid var(--line); border-radius: 12px; display: flex; align-items: center; justify-content: center; color: var(--text)">"""
    + svg("M19 12H5M11 6l-6 6 6 6", 17, "2.4")
    + """</a>
          """
    + iff(
        "notOwner",
        '''<span style="'''
        + MONO
        + """; font-size: 12.5px; color: var(--muted)">trustlinktn.tn/<strong style="color: var(--text)">{{shop.slug}}</strong></span><button type="button" onClick="{{copyLink}}" class="tl-link tl-plain" style="background: transparent; font-family: inherit">{{copyLabel}}</button>""",
        "true",
    )
    + """
          """
    + iff(
        "isOwner",
        """<div class="sp-seg" role="group" aria-label="Votre page : comment vous la voyez">"""
        + each(
            "omodes",
            "om",
            '<button type="button" aria-pressed="{{om.on}}" onClick="{{om.pick}}">'
            + ico("om.icon", 13)
            + "{{om.label}}</button>",
        )
        + """</div><button type="button" onClick="{{togglePanel}}" aria-expanded="{{panelOpen}}" class="hm-ghost" style="height: 38px; padding: 0 13px; border-radius: 12px; font-size: 13px; display: inline-flex; align-items: center; gap: 7px; """
        + GHOST
        + """">"""
        + svg("M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4", 14)
        + """Affichage</button><a href="dashboard-desktop.html" class="tl-link" style="white-space: nowrap">Tableau de bord</a>""",
    )
    + """
        </div>
      </header>

      <!-- ============ the hero: cover, logo, name, the verified tag, what it is ============ -->
      <section class="sp-hero {{heroCls}}" aria-label="{{shop.name}}">
        <div class="sp-cover" style="{{cover.style}}">
          <span aria-hidden="true" class="sp-dots"></span>
          """
    + iff(
        "cover.isPhoto",
        '<span aria-hidden="true" class="sp-art">'
        + each(
            "cover.art",
            "ca",
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" style="{{ca.style}}"><path d="{{ca.icon}}"></path></svg>',
        )
        + "</span>",
        "true",
    )
    + """
          """
    + iff(
        "cover.isSlide",
        '<div class="sp-slides">'
        + each(
            "cover.slides",
            "sl",
            '<a href="{{sl.href}}" class="sp-slide" style="{{sl.style}}" aria-label="{{sl.name}}">'
            + ico("sl.icon", 64, "1.1")
            + '<span style="position: absolute; left: 14px; bottom: 12px; display: flex; align-items: center; gap: 8px"><span style="font-size: 13px; font-weight: 700; color: #fff; text-shadow: 0 1px 8px rgba(0,0,0,.5)">{{sl.name}}</span><span class="pc-stamp" style="transform: none">{{sl.price}} DT</span></span></a>',
        )
        + "</div>",
    )
    + """
          <span aria-hidden="true" class="sp-shade"></span>
          """
    + iff(
        "cover.isVideo",
        '<button type="button" class="sp-play" aria-label="Lire la vidéo de présentation" onClick="{{cover.play}}">'
        + ico("cover.playIcon", 26, "2")
        + '</button><span class="pc-stamp" style="position: absolute; right: 16px; bottom: 14px; transform: none">{{cover.videoLabel}}</span>',
    )
    + """
          """
    + iff(
        "notEditing",
        '<span class="sp-ticket"><span aria-hidden="true" style="width: 7px; height: 7px; border-radius: 50%; background: #3DDC97"></span>{{cover.ticket}}</span>',
        "true",
    )
    + """
          """
    + iff(
        "editing",
        """<div class="sp-ctools"><div class="sp-seg" role="group" aria-label="Type de couverture">"""
        + each(
            "coverKinds",
            "ck",
            '<button type="button" aria-pressed="{{ck.on}}" onClick="{{ck.pick}}">{{ck.label}}</button>',
        )
        + """</div><button type="button" class="sp-cbtn" onClick="{{nextCover}}">"""
        + ico("icons.image", 14)
        + """Changer l'image</button><span style="font-size: 11.5px; font-weight: 600; color: rgba(255,255,255,.85); text-shadow: 0 1px 8px rgba(0,0,0,.5)">1600 × 500 px · vérifiée comme vos photos de produit</span></div>""",
    )
    + """
        </div>
        <div class="sp-id">
          <div class="sp-logo" style="{{logoStyle}}">{{shop.ini}}"""
    + iff("editing", '<button type="button" class="sp-chg" onClick="{{nextLogo}}">Changer</button>')
    + """</div>
          <div class="sp-who">
            <div class="sp-row" style="gap: 10px"><h1 class="sp-name">{{shop.name}}</h1>
              <span style="position: relative" data-sp-pop="1"><button type="button" class="sp-tag {{tag.cls}}" onClick="{{tag.toggle}}" aria-expanded="{{tag.open}}"><span style="display: flex; color: {{tag.color}}">"""
    + ico("tag.icon", 14, "2.4")
    + '''</span>{{tag.label}}<span style="'''
    + MONO
    + """; font-size: 10.5px; font-weight: 600; color: var(--muted)">{{tag.mini}}</span></button>
                """
    + iff(
        "tag.open",
        """<div class="sp-pop tl-up" role="dialog" aria-label="Ce qui a été vérifié"><div class="dp-k" style="color: {{tag.color}}">CE QUI A ÉTÉ VÉRIFIÉ</div><div style="margin-top: 5px; """
        + SG
        + """; font-size: 17px; font-weight: 700; line-height: 1.25">{{tag.title}}</div>"""
        + each(
            "tag.checks",
            "tc",
            """<div style="display: flex; gap: 9px; margin-top: 10px; font-size: 13px; line-height: 1.4"><span style="display: flex; margin-top: 2px; color: {{tc.color}}">"""
            + ico("tc.icon", 13, "2.8")
            + """</span><span><strong>{{tc.k}}</strong><br><span style="color: var(--muted)">{{tc.v}}</span></span></div>""",
            4,
        )
        + """<p style="margin: 12px 0 0; padding-top: 10px; border-top: 1px dashed var(--line-hi); font-size: 12.5px; line-height: 1.5; color: var(--muted)">{{tag.note}}</p></div>""",
    )
    + """</span>
            </div>
            <div class="sp-row sp-handle"><span>@{{shop.slug}}</span><span>·</span><span>{{shop.gov}}</span><span>·</span><span>{{shop.since}}</span></div>
          </div>
          <div class="sp-acts">
            <div class="sp-counts">"""
    + each("counts", "ct", "<div><strong>{{ct.v}}</strong><span>{{ct.k}}</span></div>")
    + """</div>
            <div style="display: flex; align-items: center; gap: 8px; position: relative" data-sp-pop="1">
              """
    + iff(
        "isPublic",
        """<button type="button" onClick="{{follow.flip}}" aria-pressed="{{follow.on}}" class="{{follow.cls}}" style="{{follow.style}}">{{follow.label}}</button>"""
        + iff(
            "follow.on",
            """<button type="button" onClick="{{follow.flipBell}}" aria-pressed="{{follow.bell}}" title="{{follow.bellTitle}}" aria-label="{{follow.bellTitle}}" class="hm-ghost" style="{{follow.bellStyle}}">"""
            + ico("icons.bell", 16)
            + """</button>""",
        ),
        "true",
    )
    + """
              """
    + iff(
        "ownTools",
        """<button type="button" onClick="{{newProduct}}" class="hm-go" style="display: inline-flex; align-items: center; gap: 7px; height: 42px; padding: 0 16px; border-radius: 12px; """
        + SG
        + """; font-size: 14.5px; font-weight: 700; cursor: pointer">"""
        + ico("icons.plus", 15, "2.6")
        + """{{newLabel}}</button><button type="button" onClick="{{goCompose}}" class="hm-ghost" style="height: 42px; padding: 0 14px; border-radius: 12px; font-size: 14px; display: inline-flex; align-items: center; gap: 7px; """
        + GHOST
        + """">"""
        + svg("M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4", 14)
        + """Publier</button>""",
    )
    + """
              <button type="button" onClick="{{copyLink}}" title="Copier le lien de la boutique" aria-label="Partager" class="hm-ghost" style="width: 42px; height: 42px; border-radius: 12px; display: flex; align-items: center; justify-content: center; """
    + GHOST
    + """">"""
    + ico("icons.share", 16)
    + """</button>
              <button type="button" onClick="{{toggleMenu}}" aria-expanded="{{menuOpen}}" aria-label="Plus" class="hm-ghost" style="width: 42px; height: 42px; border-radius: 12px; display: flex; align-items: center; justify-content: center; """
    + GHOST
    + """">"""
    + ico("icons.more", 16)
    + """</button>
              """
    + iff(
        "menuOpen",
        """<div class="sp-menu tl-up"><a href="verify-desktop.html">"""
        + ico("icons.verify", 15)
        + """Vérifier cette boutique</a><a href="claim-desktop.html">"""
        + ico("icons.claims", 15)
        + """Signaler avec preuve</a><a href="home-desktop-market.html">"""
        + ico("icons.tag", 15)
        + """Ses produits au Marché</a></div>""",
    )
    + """
            </div>
          </div>
          <div class="sp-more">
            """
    + iff("notEditing", '<p class="sp-bio">{{bio}}</p>', "true")
    + """
            """
    + iff(
        "editing",
        """<div class="sp-bioedit"><textarea class="sp-in" rows="2" value="{{bio}}" onChange="{{onBio}}" maxlength="160" aria-label="Votre bio, en une phrase" placeholder="Votre boutique en une phrase"></textarea><span class="sp-cnt">{{bioCount}}</span></div>"""
        + iff(
            "bioBad",
            '<div role="alert" style="margin-top: 6px; font-size: 12.5px; line-height: 1.45; color: var(--warn-text)">{{bioWarn}}</div>',
        ),
    )
    + """
            <div class="sp-row sp-stags">"""
    + each(
        "shopTags",
        "sg",
        '<a class="sp-stag" href="{{sg.href}}" title="Chercher ce mot dans le Marché">{{sg.t}}</a>',
        3,
    )
    + iff(
        "editing",
        '<a class="sp-tool" href="settings-desktop-store-shop.html" style="height: 26px">5 au plus · modifier</a>',
    )
    + """</div>
            <div class="sp-row sp-meta">"""
    + each(
        "chips",
        "ch",
        '<span class="hm-chip" style="height: 28px; font-size: 12.5px; color: {{ch.color}}; border-style: {{ch.border}}">'
        + ico("ch.icon", 12)
        + "{{ch.label}}</span>",
        4,
    )
    + """<button type="button" onClick="{{flipNum}}" class="hm-chip hm-ghost" style="height: 28px; font-size: 12.5px; background: transparent; font-family: inherit; cursor: pointer; color: var(--text)">"""
    + svg(
        "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z",
        12,
    )
    + """{{numLabel}}</button></div>
          </div>
        </div>
      </section>

      @@FACTS@@@@TABS@@      <!-- ============ Vitrine: what the store puts forward ============ -->
      """
    + iff(
        "showVitrine",
        """<div class="sp-two"><div style="min-width: 0">
        """
        + each(
            "vblocks",
            "vb",
            iff(
                "vb.isFeat",
                head(
                    "À LA UNE",
                    iff(
                        "ownTools",
                        '<span style="font-size: 12px; color: var(--muted)">{{pinNote}}</span>',
                    ),
                )
                + """
          <div style="display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 14px; margin-top: 14px; align-items: stretch">
            """
                + each("featBig", "p", pcard("sp-big", 86), 1)
                + """
            <div style="display: flex; flex-direction: column; gap: 14px; min-width: 0">"""
                + each(
                    "featSmall",
                    "p",
                    """<article class="sp-pc" style="{{p.card}}"><div style="display: grid; grid-template-columns: 116px minmax(0, 1fr); align-items: stretch; flex: 1"><a href="{{p.href}}" class="sp-shot" style="{{p.shotRow}}" aria-label="{{p.aria}}">"""
                    + ico("p.icon", 36, "1.2")
                    + """</a><div style="padding: 12px 13px; display: flex; flex-direction: column; gap: 3px; min-width: 0"><span class="pc-stamp" style="align-self: flex-start; transform: none; border-color: var(--line-hi); background: transparent; color: var(--muted)">à la une</span><a href="{{p.href}}" style="margin-top: 3px; """
                    + SG
                    + """; font-size: 16px; font-weight: 700; line-height: 1.25; color: var(--text); text-decoration: none">{{p.name}}</a><span style="font-size: 12.5px; color: var(--muted)">{{p.cat}} · {{p.orders}}</span><span style="display: flex; margin-top: auto; padding-top: 8px"><span class="mk-tag" style="background: var(--text); color: var(--bg)"><span style="font-size: 16px">{{p.price}}</span><span style="font-size: 11px">DT</span></span></span><span style="display: flex; align-items: center; gap: 7px; margin-top: 7px"><span aria-hidden="true" style="display: inline-flex; gap: 2px">"""
                    + each("p.segs", "sg", '<span style="{{sg.style}}"></span>', 10)
                    + """</span><span style="font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{p.okShort}}, comme sur la photo</span></span></div></div>"""
                    + OWN_TOOLS
                    + """</article>""",
                    2,
                )
                + """</div>
          </div>""",
                "true",
            )
            + iff(
                "vb.isNew",
                head(
                    "NOUVEAUTÉS",
                    '<button type="button" onClick="{{goProducts}}" class="tl-link" style="background: transparent; font-family: inherit">Tous les produits</button>',
                )
                + '<div class="sp-grid sp-g3" style="margin-top: 14px">'
                + each("newest", "p", pcard(), 3)
                + "</div>",
            )
            + iff(
                "vb.isTop",
                head("LES PLUS COMMANDÉS")
                + """<div class="sp-box" style="margin-top: 14px; padding: 4px 0">"""
                + each(
                    "tops",
                    "tp",
                    '''<a href="{{tp.href}}" style="display: grid; grid-template-columns: 44px 52px minmax(0, 1fr) auto auto; gap: 14px; align-items: center; padding: 10px 17px; border-top: {{tp.border}}; color: var(--text); text-decoration: none"><span style="'''
                    + MONO
                    + """; font-size: 22px; font-weight: 700; color: var(--faint)">{{tp.rank}}</span><span style="{{tp.thumb}}">"""
                    + ico("tp.icon", 22, "1.4")
                    + """</span><span style="min-width: 0"><span style="display: block; font-size: 14.5px; font-weight: 700; """
                    + ELL
                    + """">{{tp.name}}</span><span style="display: block; font-size: 12.5px; color: var(--muted)">{{tp.cat}}</span></span><span style="width: 150px"><span class="sp-bar" style="display: block"><i style="{{tp.bar}}"></i></span><span style="display: block; margin-top: 4px; """
                    + MONO
                    + """; font-size: 11px; color: var(--muted)">{{tp.orders}}</span></span><span class="mk-tag" style="background: var(--text); color: var(--bg)"><span style="font-size: 15px">{{tp.price}}</span><span style="font-size: 10.5px">DT</span></span></a>""",
                )
                + """</div>""",
            )
            + iff(
                "vb.isPosts",
                head(
                    "DERNIÈRES PUBLICATIONS",
                    '<button type="button" onClick="{{goPosts}}" class="tl-link" style="background: transparent; font-family: inherit">Toutes les publications</button>',
                )
                + each("lastPosts", "po", POST, 1),
            ),
            4,
        )
        + """
      </div>"""
        + SIDE
        + """</div>""",
        "true",
    )
    + """

      @@PRODUCTS@@      <!-- ============ Publications: the store's ads and community posts ============ -->
      """
    + iff(
        "showPosts",
        """<div class="sp-two"><div style="min-width: 0">
        """
        + iff(
            "ownTools",
            """<section class="sp-box" id="sp-compose" style="margin-top: 18px; border-color: var(--line-hi); box-shadow: inset 3px 0 0 var(--st)">
          <div style="display: flex; align-items: center; gap: 10px"><span aria-hidden="true" style="{{logoSm}}">{{shop.ini}}</span><div style="flex: 1; min-width: 0"><div class="dp-k">PUBLIER DEPUIS VOTRE PAGE</div><div style="margin-top: 2px; font-size: 12px; color: var(--muted)">visible ici et dans la communauté choisie</div></div><button type="button" onClick="{{publish}}" aria-disabled="{{pubOff}}" class="hm-go" style="height: 38px; padding: 0 18px; border-radius: 11px; """
            + SG
            + """; font-size: 14px; font-weight: 700; cursor: {{pubCursor}}">Publier</button></div>
          <textarea id="sp-draft" class="sp-in" rows="2" value="{{draft}}" onChange="{{onDraft}}" placeholder="Une nouveauté, un retour en stock, les coulisses de l'atelier…" aria-label="Votre publication" style="margin-top: 10px; min-height: 64px"></textarea>
          """
            + iff(
                "draftBad",
                '<div role="alert" style="margin-top: 6px; font-size: 12.5px; line-height: 1.45; color: var(--warn-text)">{{draftWarn}}</div>',
            )
            + """
          """
            + iff(
                "dp.has",
                """<div class="sp-pmini" style="margin-top: 10px; cursor: default"><span style="{{dp.shot}}">"""
                + ico("dp.icon", 26, "1.3")
                + """</span><span style="min-width: 0"><span style="display: block; font-size: 14px; font-weight: 700; """
                + ELL
                + """">{{dp.name}}</span><span style="display: block; font-size: 12px; color: var(--muted)">{{dp.kindText}}</span></span><span style="display: flex; align-items: center; gap: 6px"><div class="sp-seg" role="group" aria-label="Taille de la carte">"""
                + each(
                    "dkinds",
                    "dk",
                    '<button type="button" aria-pressed="{{dk.on}}" onClick="{{dk.pick}}">{{dk.label}}</button>',
                    2,
                )
                + """</div><button type="button" onClick="{{dp.clear}}" aria-label="Retirer le produit" class="sp-tool" style="width: 30px; padding: 0; justify-content: center">"""
                + svg(X, 11, "2.8")
                + """</button></span></div>""",
            )
            + """
          """
            + iff(
                "pickOpen",
                '<div class="tl-up" style="display: flex; gap: 6px; flex-wrap: wrap; margin-top: 10px; padding: 10px; border: 1px dashed var(--line-hi); border-radius: 14px"><button type="button" class="sp-tool" onClick="{{newProductPost}}" style="height: 34px; border-style: dashed; border-color: var(--st); color: var(--text)">'
                + ico("icons.plus", 12, "2.6")
                + 'Nouveau produit<span style="font-weight: 500; color: var(--muted)">la fiche complète</span></button><span style="align-self: center; font-size: 12px; color: var(--faint)">ou un produit déjà en ligne :</span>'
                + each(
                    "pickList",
                    "pk",
                    '<button type="button" class="sp-tool" onClick="{{pk.pick}}" style="height: 34px"><span aria-hidden="true" style="{{pk.dot}}"></span>{{pk.name}}</button>',
                    5,
                )
                + "</div>",
            )
            + """
          <div style="display: flex; align-items: center; gap: 6px; margin-top: 10px; flex-wrap: wrap"><button type="button" class="sp-tool" aria-pressed="{{pickOpen}}" onClick="{{togglePick}}">"""
            + ico("icons.tag", 12)
            + """Produit</button><button type="button" class="sp-tool" aria-pressed="{{dPhoto}}" onClick="{{flipPhoto}}">"""
            + ico("icons.image", 12)
            + """Photo</button><button type="button" class="sp-tool" aria-pressed="{{dVideo}}" onClick="{{flipVideo}}">"""
            + svg("M3 6h13v12H3zM16 10l5-3v10l-5-3", 12)
            + """Vidéo</button><span style="flex: 1"></span><span style="font-size: 12px; color: var(--muted)">dans</span>"""
            + each(
                "dcomms",
                "dc",
                '<button type="button" class="sp-chipb" style="height: 30px; padding: 0 10px" aria-pressed="{{dc.on}}" onClick="{{dc.pick}}">{{dc.label}}</button>',
            )
            + """</div>
          """
            + iff(
                "hasPwNote",
                '<div role="status" class="tl-up" style="display: flex; align-items: center; gap: 8px; margin-top: 10px; font-size: 13px; color: var(--green)">'
                + CHECK13
                + '<span style="color: var(--text)">{{pwNote}}</span></div>',
            )
            + """
          <div style="margin-top: 8px; font-size: 12px; color: var(--faint)">Une boutique publie seulement dans les communautés de ses catégories. Pas de numéro, pas de paiement avant la livraison.</div>
        </section>""",
        )
        + """
        <div style="display: flex; align-items: center; gap: 6px; margin-top: 18px; flex-wrap: wrap">"""
        + each(
            "pfilters",
            "pf",
            '<button type="button" class="sp-chipb" aria-pressed="{{pf.on}}" onClick="{{pf.pick}}">{{pf.label}}<span style="'
            + MONO
            + '; font-size: 10.5px; opacity: .7">{{pf.n}}</span></button>',
        )
        + """</div>
        """
        + each("posts", "po", POST, 3)
        + """
      </div>"""
        + SIDE
        + """</div>""",
    )
    + """

      <!-- ============ Acheteurs: what verified buyers said ============ -->
      """
    + iff(
        "showBuyers",
        """<div style="display: grid; grid-template-columns: 330px minmax(0, 1fr); gap: 26px; align-items: start; margin-top: 20px">
        <aside style="position: sticky; top: 70px; display: flex; flex-direction: column; gap: 14px">
          <section class="sp-box"><div style="display: flex; align-items: center; gap: 8px"><div class="dp-k" style="flex: 1">REÇU COMME SUR LA PHOTO</div>"""
        + LOCKCHIP
        + '''</div><div style="display: flex; align-items: baseline; gap: 8px; margin-top: 8px"><span style="'''
        + SG
        + """; font-size: 34px; font-weight: 700; letter-spacing: -0.02em">{{bs.ok}}</span><span style="font-size: 13px; color: var(--muted)">{{bs.okSub}}</span></div><div aria-hidden="true" style="display: flex; gap: 4px; margin-top: 10px">"""
        + each("bs.segs", "sg", '<span style="{{sg.style}}"></span>', 10)
        + """</div>"""
        + each(
            "bs.parts",
            "bp",
            '<div style="display: grid; grid-template-columns: 86px minmax(0, 1fr) 40px; gap: 10px; align-items: center; margin-top: 10px; font-size: 12.5px"><span style="color: var(--muted)">{{bp.k}}</span><span class="sp-bar"><i style="{{bp.bar}}"></i></span><span style="'
            + MONO
            + '; font-size: 11.5px; text-align: right">{{bp.v}}</span></div>',
        )
        + '''</section>
          <section class="sp-box"><div class="dp-k">NOTE DES ACHETEURS</div><div style="display: flex; align-items: center; gap: 10px; margin-top: 8px"><span style="'''
        + SG
        + """; font-size: 34px; font-weight: 700; letter-spacing: -0.02em">{{bs.stars}}</span><span><span aria-hidden="true" style="display: flex; gap: 2px; color: var(--text)">"""
        + each(
            "bs.starIcons",
            "si",
            '<span style="display: flex; opacity: {{si.o}}">'
            + ico("icons.star", 14, "2")
            + "</span>",
            5,
        )
        + """</span><span style="display: block; margin-top: 3px; font-size: 12px; color: var(--muted)">{{bs.starSub}}</span></span></div>"""
        + each(
            "bs.dist",
            "ds",
            '<div style="display: grid; grid-template-columns: 14px minmax(0, 1fr) 30px; gap: 10px; align-items: center; margin-top: 7px; font-size: 12px"><span style="'
            + MONO
            + '; color: var(--muted)">{{ds.k}}</span><span class="sp-bar"><i style="{{ds.bar}}"></i></span><span style="'
            + MONO
            + '; font-size: 11px; text-align: right; color: var(--muted)">{{ds.n}}</span></div>',
            5,
        )
        + """<p style="margin: 12px 0 0; padding-top: 10px; border-top: 1px dashed var(--line-hi); font-size: 12px; line-height: 1.5; color: var(--faint)">Seul un acheteur dont la commande est terminée peut noter. La note ne change jamais l'état des preuves.</p></section>
          <section class="sp-box"><div class="dp-k">COMMENT ÇA S'EST PASSÉ</div>"""
        + each(
            "bs.went",
            "wn",
            '<div style="display: flex; justify-content: space-between; gap: 10px; padding: 7px 0; border-bottom: 1px solid var(--line2); font-size: 13px"><span style="color: var(--muted)">{{wn.k}}</span><strong>{{wn.v}}</strong></div>',
        )
        + """</section>
        </aside>
        <div style="min-width: 0">
          """
        + iff(
            "ownTools",
            '<div class="sp-box" style="display: flex; align-items: center; gap: 10px; margin-bottom: 14px; padding: 11px 14px; background: var(--input)">'
            + LOCKCHIP
            + '<span style="font-size: 13px; color: var(--muted)">Vous ne pouvez ni supprimer ni modifier un avis. Vous pouvez y répondre, une fois.</span></div>',
        )
        + """
          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap">"""
        + each(
            "rfilters",
            "rf",
            '<button type="button" class="sp-chipb" aria-pressed="{{rf.on}}" onClick="{{rf.pick}}">{{rf.label}}<span style="'
            + MONO
            + '; font-size: 10.5px; opacity: .7">{{rf.n}}</span></button>',
        )
        + """<span style="flex: 1"></span><div class="sp-seg" role="group" aria-label="Ordre des avis">"""
        + each(
            "rsorts",
            "rs",
            '<button type="button" aria-pressed="{{rs.on}}" onClick="{{rs.pick}}">{{rs.label}}</button>',
            2,
        )
        + """</div></div>
          """
        + each(
            "reviews",
            "rv",
            """<article class="sp-post">
            <div style="display: flex; align-items: center; gap: 10px"><span aria-hidden="true" style="{{rv.av}}">{{rv.ini}}</span><div style="flex: 1; min-width: 0"><div style="font-size: 14px; font-weight: 700">{{rv.who}}</div><div style="font-size: 12px; color: var(--muted)">{{rv.fact}}</div></div><span class="sp-stamp" style="color: var(--green)">achat vérifié</span></div>
            <div style="display: flex; align-items: center; gap: 10px; margin-top: 10px; flex-wrap: wrap"><span aria-hidden="true" style="display: flex; gap: 2px">"""
            + each(
                "rv.stars",
                "rs2",
                '<span style="display: flex; opacity: {{rs2.o}}">'
                + ico("icons.star", 13, "2")
                + "</span>",
                5,
            )
            + """</span><span class="hm-chip" style="color: {{rv.okColor}}">{{rv.okLabel}}</span><a href="{{rv.href}}" class="hm-chip" style="text-decoration: none">{{rv.prod}}</a></div>
            <p style="margin: 10px 0 0; font-size: 14.5px; line-height: 1.6">{{rv.text}}</p>
            """
            + iff(
                "rv.hasPhotos",
                '<div style="display: flex; gap: 8px; margin-top: 10px">'
                + each(
                    "rv.photos",
                    "ph",
                    '<span style="{{ph.style}}">' + ico("ph.icon", 22, "1.3") + "</span>",
                    2,
                )
                + '<span style="align-self: flex-end; font-size: 11.5px; color: var(--faint)">photos de l\'acheteur</span></div>',
            )
            + """
            """
            + iff(
                "rv.hasReply",
                '<div style="margin-top: 12px; padding: 10px 13px; border-left: 3px solid var(--st); border-radius: 0 12px 12px 0; background: var(--input); font-size: 13.5px; line-height: 1.55"><strong>{{shop.name}}</strong> <span style="color: var(--muted)">a répondu :</span> {{rv.reply}}</div>',
            )
            + """
            """
            + iff(
                "rv.replying",
                '<div style="display: flex; gap: 8px; margin-top: 12px"><input class="sp-in" type="text" value="{{rdraft}}" onChange="{{onRdraft}}" placeholder="Votre réponse. Des faits, pas d\'étiquette." aria-label="Votre réponse"><button type="button" onClick="{{rv.send}}" aria-disabled="{{rsendOff}}" class="hm-go" style="height: 42px; padding: 0 16px; border-radius: 11px; font-family: inherit; font-size: 13.5px; font-weight: 700">Répondre</button></div>',
            )
            + """
            <div style="display: flex; align-items: center; gap: 6px; margin-top: 12px"><button type="button" class="sp-tool" aria-pressed="{{rv.liked}}" onClick="{{rv.like}}">"""
            + svg(
                "M7 11v9H4v-9zM7 11l4-8a2 2 0 0 1 2 2v4h5a2 2 0 0 1 2 2.3l-1 6A2 2 0 0 1 17 19H7",
                12,
            )
            + """Utile · {{rv.useful}}</button>"""
            + iff(
                "rv.canReply",
                '<button type="button" class="sp-tool" onClick="{{rv.openReply}}">'
                + ico("icons.reply", 12)
                + "Répondre</button>",
            )
            + """</div>
          </article>""",
            3,
        )
        + """
          """
        + iff(
            "reviewsEmpty",
            '<div style="margin-top: 14px; padding: 34px 20px; border: 1px dashed var(--line-hi); border-radius: 20px; text-align: center; color: var(--muted); font-size: 14.5px">Aucun avis ne correspond à ce filtre.</div>',
        )
        + """
        </div>
      </div>""",
    )
    + """

      <!-- ============ Litiges: public threads about this store ============ -->
      """
    + iff(
        "showDisputes",
        """<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; margin-top: 20px">"""
        + each(
            "dstats",
            "dt",
            '<div class="sp-box"><div style="display: flex; align-items: center; gap: 7px"><span aria-hidden="true" style="{{dt.dot}}"></span><span class="dp-k">{{dt.k}}</span></div><div style="margin-top: 6px; '
            + SG
            + '; font-size: 30px; font-weight: 700; letter-spacing: -0.02em">{{dt.v}}</div><div style="font-size: 12.5px; line-height: 1.45; color: var(--muted)">{{dt.sub}}</div></div>',
        )
        + """</div>
        <div class="sp-box" style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 14px; padding: 11px 14px; background: var(--input)">"""
        + LOCKCHIP
        + """<span style="flex: 1; min-width: 240px; font-size: 13px; line-height: 1.5; color: var(--muted)">{{dispNote}}</span><a class="tl-link" href="claim-desktop.html">Déposer un litige avec preuve</a></div>
        """
        + each(
            "disputes",
            "dq",
            '''<a class="sp-post hm-feed" href="dispute-desktop.html" style="{{dq.box}}">
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap"><span class="hm-chip" style="color: var(--text)"><span aria-hidden="true" style="{{dq.dot}}"></span>{{dq.state}}</span><span class="hm-chip">{{dq.type}}</span><span style="flex: 1"></span><span style="'''
            + MONO
            + """; font-size: 11.5px; color: var(--faint)">{{dq.when}}</span></div>
          <div style="margin-top: 10px; """
            + SG
            + """; font-size: 18px; font-weight: 700; letter-spacing: -0.01em">{{dq.title}}</div>
          <div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 12px">"""
            + each(
                "dq.rows",
                "dw",
                '<div style="font-size: 12.5px; line-height: 1.45; color: var(--muted)"><span class="dp-k" style="display: block; margin-bottom: 3px">{{dw.k}}</span><span style="color: var(--text)">{{dw.v}}</span></div>',
            )
            + """</div>
          <div style="display: flex; align-items: center; gap: 8px; margin-top: 12px; padding-top: 10px; border-top: 1px dashed var(--line-hi); font-size: 12.5px; color: var(--muted)"><span style="flex: 1">{{dq.foot}}</span><span style="font-weight: 700; color: var(--text)">Lire le fil ›</span></div>
        </a>""",
            2,
        )
        + """
        """
        + iff(
            "disputesEmpty",
            '<div style="margin-top: 14px; padding: 38px 20px; border: 1px dashed var(--line-hi); border-radius: 20px; text-align: center"><div style="'
            + SG
            + '; font-size: 18px; font-weight: 700">Aucun litige contre cette boutique.</div><div style="margin-top: 5px; font-size: 13.5px; line-height: 1.5; color: var(--muted)">{{dispEmptyText}}</div></div>',
        )
        + """
      """,
    )
    + """

      <!-- ============ Infos ============ -->
      """
    + iff(
        "showInfos",
        """<div style="display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 16px; margin-top: 20px; align-items: start">
        <div style="display: flex; flex-direction: column; gap: 16px; min-width: 0">
          <section class="sp-box"><div class="dp-k">À PROPOS</div>"""
        + iff(
            "notEditing",
            '<p style="margin: 8px 0 0; font-size: 14.5px; line-height: 1.65">{{about}}</p>',
            "true",
        )
        + iff(
            "editing",
            '<textarea class="sp-in" rows="4" value="{{about}}" onChange="{{onAbout}}" aria-label="Description de la boutique" style="margin-top: 8px; min-height: 110px"></textarea>'
            + iff(
                "aboutBad",
                '<div role="alert" style="margin-top: 6px; font-size: 12.5px; color: var(--warn-text)">{{bioWarn}}</div>',
            ),
        )
        + """</section>
          """
        + sync_snips.INFOS_PLACE
        + """
          <section class="sp-box"><div style="display: flex; align-items: center; gap: 8px"><div class="dp-k" style="flex: 1">LIVRAISON · DEPUIS {{shop.govUp}}</div><span style="font-size: 12px; color: var(--muted)">{{shipHow}}</span></div>
            <div style="margin-top: 10px">"""
        + each(
            "zones",
            "zn",
            """<div style="display: grid; grid-template-columns: 110px minmax(0, 1fr) 54px 96px; gap: 12px; align-items: center; padding: 8px 0; border-top: 1px solid var(--line2)"><strong style="font-size: 13.5px">{{zn.name}}</strong><span style="display: flex; gap: 4px; flex-wrap: wrap">"""
            + each("zn.govs", "gv", '<span class="sp-gov {{gv.cls}}">{{gv.label}}</span>', 3)
            + '''</span><span style="'''
            + MONO
            + """; font-size: 12.5px; font-weight: 700; text-align: right">{{zn.fee}}</span><span style="font-size: 12.5px; color: var(--muted); text-align: right">{{zn.days}}</span></div>""",
            7,
        )
        + """</div>
            <p style="margin: 10px 0 0; font-size: 12.5px; line-height: 1.5; color: var(--muted)">{{shipNote}}</p></section>
          <section class="sp-box"><div class="dp-k">RÉPONSES PRÊTES</div>"""
        + each(
            "faqs",
            "fq",
            '<div style="border-top: {{fq.border}}"><button type="button" onClick="{{fq.flip}}" aria-expanded="{{fq.open}}" style="display: flex; align-items: center; gap: 10px; width: 100%; padding: 11px 0; border: 0; background: transparent; color: var(--text); font-family: inherit; font-size: 14px; font-weight: 700; text-align: left; cursor: pointer"><span style="flex: 1">{{fq.q}}</span><span style="'
            + MONO
            + '; color: var(--muted)">{{fq.mark}}</span></button>'
            + iff(
                "fq.open",
                '<p class="tl-up" style="margin: 0 0 12px; font-size: 13.5px; line-height: 1.6; color: var(--muted)">{{fq.a}}</p>',
            )
            + "</div>",
        )
        + """</section>
        </div>
        <div style="display: flex; flex-direction: column; gap: 16px; min-width: 0">
          <section class="sp-box" style="border-color: var(--line-hi)"><div style="display: flex; align-items: center; gap: 8px"><div class="dp-k" style="flex: 1; color: {{tag.color}}">VÉRIFICATION</div>"""
        + LOCKCHIP
        + """</div><div style="margin-top: 6px; """
        + SG
        + """; font-size: 17px; font-weight: 700">{{tag.title}}</div>"""
        + each(
            "tag.checks",
            "tc",
            """<div style="display: flex; gap: 9px; margin-top: 10px; font-size: 13px; line-height: 1.4"><span style="display: flex; margin-top: 2px; color: {{tc.color}}">"""
            + ico("tc.icon", 13, "2.8")
            + """</span><span><strong>{{tc.k}}</strong><br><span style="color: var(--muted)">{{tc.v}}</span></span></div>""",
            4,
        )
        + """<p style="margin: 12px 0 0; padding-top: 10px; border-top: 1px dashed var(--line-hi); font-size: 12.5px; line-height: 1.5; color: var(--muted)">{{tag.note}}</p></section>
          <section class="sp-box"><div class="dp-k">RETOURS ET ÉCHANGES</div>"""
        + iff(
            "notEditing",
            '<p style="margin: 8px 0 0; font-size: 14px; line-height: 1.6">{{policy}}</p>',
            "true",
        )
        + iff(
            "editing",
            '<textarea class="sp-in" rows="3" value="{{policy}}" onChange="{{onPolicy}}" aria-label="Retours et échanges" style="margin-top: 8px; min-height: 90px"></textarea>',
        )
        + """</section>
          <section class="sp-box"><div style="display: flex; align-items: center; gap: 8px"><div class="dp-k" style="flex: 1">QUAND ELLE RÉPOND</div><span style="font-size: 12px; color: var(--muted)">{{hoursNote}}</span></div><div style="display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 8px; align-items: end; height: 92px; margin-top: 12px">"""
        + each(
            "hours",
            "hr",
            '<div style="display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 5px; height: 100%"><span style="{{hr.bar}}"></span><span style="'
            + MONO
            + '; font-size: 10.5px; color: var(--muted)">{{hr.d}}</span></div>',
            7,
        )
        + """</div><p style="margin: 10px 0 0; font-size: 12.5px; line-height: 1.5; color: var(--muted)">Une barre haute = une réponse rapide. Les messages passent toujours par une commande ou par les commentaires d'un produit.</p></section>
          <section class="sp-box"><div class="dp-k">CONTACT</div><div style="display: flex; align-items: center; gap: 10px; margin-top: 9px; font-size: 13.5px"><span style="display: flex; color: var(--muted)">"""
        + svg(
            "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z",
            15,
        )
        + """</span><span style="flex: 1; """
        + MONO
        + """; font-size: 13px">{{numFull}}</span><span class="hm-chip" style="color: var(--green)">confirmé par SMS</span></div><div style="display: flex; align-items: center; gap: 10px; margin-top: 9px; font-size: 13.5px"><span style="display: flex; color: var(--muted)">"""
        + svg(
            "M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11zM12 12.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z",
            15,
        )
        + """</span><span style="flex: 1">{{shop.pick}}</span><span class="hm-chip">retrait possible</span></div></section>
        </div>
      </div>""",
    )
    + """

      """
    + iff(
        "isPreview",
        '<div class="sp-float tl-up"><span style="display: flex; color: var(--muted)">'
        + svg("M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", 15)
        + '</span>Vous voyez votre page comme un acheteur<button type="button" onClick="{{backToMine}}" class="hm-go" style="height: 32px; padding: 0 14px; border-radius: 999px; font-family: inherit; font-size: 12.5px; font-weight: 700">Revenir à ma vue</button></div>',
    )
    + """

      <!-- ============ the owner's display panel ============ -->
      """
    + iff(
        "panelOpen",
        """<aside class="bk-drawer" role="dialog" aria-label="Affichage de la page" data-sp-panel="1" style="width: 404px">
        <div style="display: flex; align-items: center; gap: 12px; padding: 18px 16px 14px 20px; border-bottom: 1px solid var(--line2)"><div style="flex: 1; min-width: 0"><div class="dp-k" style="color: var(--st)">AFFICHAGE DE LA PAGE</div><div style="margin-top: 4px; """
        + SG
        + """; font-size: 20px; font-weight: 700">Comme vous voulez qu'on vous voie</div></div><button type="button" onClick="{{togglePanel}}" aria-label="Fermer" title="Fermer (Échap)" class="hm-ghost" style="width: 36px; height: 36px; border: 1px solid var(--line); border-radius: 10px; background: transparent; color: var(--text); display: flex; align-items: center; justify-content: center">"""
        + svg(X, 12, "2.7")
        + """</button></div>
        <div style="flex: 1; min-height: 0; overflow-y: auto; padding: 16px 20px 10px">
          <div class="dp-k">MISE EN PAGE</div>
          <div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 8px">"""
        + each(
            "layouts",
            "ly",
            '<button type="button" class="sp-opt" aria-pressed="{{ly.on}}" onClick="{{ly.pick}}"><span class="sp-wire" style="display: block">'
            + each("ly.bars", "lb", '<i style="{{lb.style}}"></i>', 5)
            + '</span><strong style="display: block; margin-top: 8px; font-size: 13.5px">{{ly.label}}</strong><span style="display: block; margin-top: 2px; font-size: 11.5px; line-height: 1.35; color: var(--muted)">{{ly.sub}}</span></button>',
        )
        + """</div>
          <div class="dp-k" style="margin-top: 18px">TEINTE · {{tintName}}</div>
          <div style="display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; margin-top: 8px">"""
        + each(
            "tints",
            "tn",
            '<button type="button" class="sp-sws" aria-pressed="{{tn.on}}" onClick="{{tn.pick}}" title="{{tn.label}}" aria-label="{{tn.label}}" style="{{tn.style}}"></button>',
            6,
        )
        + """</div>
          <div style="margin-top: 6px; font-size: 12px; line-height: 1.45; color: var(--faint)">Six teintes prêtes, lisibles en mode sombre et en mode clair. Le rouge reste réservé aux boutons d'action.</div>
          <div class="dp-k" style="margin-top: 18px">LES PRODUITS</div>
          <div class="sp-seg" role="group" style="margin-top: 8px">"""
        + each(
            "pdisps",
            "dz",
            '<button type="button" aria-pressed="{{dz.on}}" onClick="{{dz.pick}}">'
            + ico("dz.icon", 13)
            + "{{dz.label}}</button>",
        )
        + """</div>
          <div class="dp-k" style="margin-top: 18px">LA COUVERTURE</div>
          <div class="sp-seg" role="group" style="margin-top: 8px">"""
        + each(
            "coverKinds",
            "ck",
            '<button type="button" aria-pressed="{{ck.on}}" onClick="{{ck.pick}}">{{ck.label}}</button>',
        )
        + """</div>
          <div class="dp-k" style="margin-top: 18px">LES BLOCS DE LA VITRINE</div>
          <div style="margin-top: 6px">"""
        + each(
            "blockRows",
            "br",
            '''<div style="display: flex; align-items: center; gap: 8px; padding: 8px 0; border-top: {{br.border}}"><span style="'''
            + MONO
            + """; font-size: 11px; color: var(--faint); width: 16px">{{br.i}}</span><span style="flex: 1; font-size: 13.5px; font-weight: 700; color: {{br.color}}">{{br.label}}</span><button type="button" class="sp-tool" style="width: 30px; padding: 0; justify-content: center" aria-disabled="{{br.upOff}}" aria-label="Monter" onClick="{{br.up}}">"""
            + svg("M12 19V5M6 11l6-6 6 6", 12)
            + """</button><button type="button" class="sp-tool" style="width: 30px; padding: 0; justify-content: center" aria-disabled="{{br.downOff}}" aria-label="Descendre" onClick="{{br.down}}">"""
            + svg("M12 5v14M6 13l6 6 6-6", 12)
            + """</button><button type="button" role="switch" class="sp-sw" aria-checked="{{br.on}}" aria-label="Afficher {{br.label}}" onClick="{{br.flip}}"></button></div>""",
            4,
        )
        + """</div>
          <div style="display: flex; align-items: center; gap: 8px; margin-top: 14px; padding: 10px 12px; border: 1px dashed var(--line-hi); border-radius: 12px">"""
        + LOCKCHIP
        + """<span style="font-size: 12.5px; line-height: 1.45; color: var(--muted)">La fiche de faits, les avis et les litiges restent toujours affichés.</span></div>
        </div>
        <div style="display: flex; align-items: center; gap: 10px; padding: 12px 20px 14px; border-top: 1px solid var(--line2)"><span style="display: flex; color: var(--green)">"""
        + CHECK13
        + """</span><span style="flex: 1; font-size: 12.5px; color: var(--muted)">Enregistré. Les acheteurs voient déjà ce réglage.</span><button type="button" onClick="{{previewFromPanel}}" class="sp-tool">Voir comme un acheteur</button></div>
      </aside>""",
    )
    + """
    </main>

    """
)
