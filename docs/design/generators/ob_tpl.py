"""A new store's first page, second pass: the line with three stations, the locked state, the verification window (a copy
of the store's page, a scanner, the code as a ticket, the seal) and "Mise en route" (a shop front with its shutter, the
page that builds itself, one object per step). Styles and template; reuses the store page and settings classes."""

import sync_snips
from st_tpl import ELL, GHOST, LOCK, MONO, SG, X, each, ico, iff, svg

CHECK = "M5 12.5l4.5 4.5L19 7.5"
PIN = (
    "M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"
)
STORE = "M4 10V20h16V10M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z"

CSS = (
    """.ob-line{position:relative;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin-top:20px;padding:0 0 4px}
.ob-track{position:absolute;left:16.66%;right:16.66%;top:14px;height:4px;border-radius:2px;background:repeating-linear-gradient(90deg,var(--line-hi) 0 8px,transparent 8px 14px)}
.ob-track i{position:absolute;left:0;top:0;bottom:0;border-radius:2px;background:var(--text);transition:width .9s cubic-bezier(.2,.8,.2,1)}
.ob-train{position:absolute;top:-2px;z-index:2;width:48px;height:36px;margin-left:-24px;border-radius:13px;background:linear-gradient(160deg,#E70013,#C4000F);color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 12px 26px -8px rgba(231,0,19,.6),inset 0 1px 0 rgba(255,255,255,.2);transition:left .9s cubic-bezier(.2,.8,.2,1)}
.ob-stn{display:flex;flex-direction:column;align-items:center;gap:9px;text-align:center}
.ob-tape{position:relative;display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-top:18px;padding:15px 18px 15px 24px;border:1px solid var(--line-hi);border-radius:18px;background:var(--card);overflow:hidden}
.ob-tape::before{content:"";position:absolute;left:0;top:0;bottom:0;width:6px;background:repeating-linear-gradient(180deg,var(--tc) 0 9px,transparent 9px 14px)}
.ob-lock{position:relative;display:flex;flex-direction:column;gap:8px;min-height:112px;padding:15px;border:1.5px dashed var(--line-hi);border-radius:18px;background:repeating-linear-gradient(135deg,transparent 0 9px,color-mix(in srgb,var(--text) 3%,transparent) 9px 10px);color:var(--muted);font-family:inherit;text-align:left;cursor:pointer;transition:border-color .2s ease,color .2s ease,transform .2s ease}
.ob-lock:hover{border-color:var(--warn-text);color:var(--text);transform:translateY(-2px)}
.ob-lock:hover .ob-pad{animation:ob-wig .45s ease}
@keyframes ob-wig{0%,100%{transform:rotate(0)}25%{transform:rotate(-14deg)}75%{transform:rotate(12deg)}}
.ob-unl{display:inline-flex;align-items:center;gap:7px;height:32px;padding:0 12px;border:1px solid var(--line);border-radius:999px;font-size:12.5px;font-weight:700;animation:ob-pop .5s cubic-bezier(.2,1.5,.4,1) both}
@keyframes ob-pop{from{transform:scale(.6);opacity:0}to{transform:scale(1);opacity:1}}
.ob-can{display:grid;grid-template-columns:36px minmax(0,1fr) auto;gap:12px;align-items:center;padding:10px 12px;border-radius:13px;color:var(--text);text-decoration:none}
.ob-can:hover{background:var(--panel2)}
.ob-sh{display:grid;grid-template-columns:44px minmax(0,1fr) auto auto;gap:14px;align-items:center;width:100%;padding:15px 22px;border:0;border-top:1px solid var(--line2);background:transparent;color:var(--text);font-family:inherit;text-align:left;cursor:pointer}
.ob-body{padding:2px 22px 22px 80px}
.ob-lab{display:block;margin:14px 0 7px;font-family:'JetBrains Mono',monospace;font-size:10.5px;font-weight:600;letter-spacing:.12em;color:var(--faint)}
.ob-tkt{position:relative;display:grid;grid-template-columns:58px minmax(0,1fr) auto;align-items:stretch;margin-top:14px;border:1px solid var(--line-hi);border-radius:18px;background:var(--input);overflow:hidden}
.ob-stub{position:relative;display:flex;align-items:center;justify-content:center;border-right:1.5px dashed var(--line-hi);background:var(--card)}
.ob-stub::before,.ob-stub::after{content:"";position:absolute;right:-9px;width:16px;height:16px;border-radius:50%;background:var(--card-solid);border:1px solid var(--line-hi)}
.ob-stub::before{top:-9px}.ob-stub::after{bottom:-9px}
.ob-code{font-family:'JetBrains Mono',monospace;font-size:34px;font-weight:600;letter-spacing:.08em;white-space:nowrap}
.ob-mock{position:relative;display:flex;flex-direction:column;min-height:0;padding:18px 18px 16px;border-left:1.5px dashed var(--line-hi);background:var(--input)}
.ob-ph{position:relative;flex:1;min-height:0;border:1px solid var(--line-hi);border-radius:24px;background:var(--card);overflow:hidden;box-shadow:0 30px 60px -40px var(--st)}
.ob-cc{display:inline-flex;align-items:center;gap:4px;padding:1px 6px;border-radius:6px;font-family:'JetBrains Mono',monospace;font-size:11.5px;font-weight:700;white-space:nowrap;transition:background .3s ease,border-color .3s ease,color .3s ease}
.ob-scanb{position:absolute;left:0;right:0;height:84px;pointer-events:none;background:linear-gradient(180deg,transparent,color-mix(in srgb,var(--text) 16%,transparent) 78%,transparent);border-bottom:2px solid var(--text);animation:ob-scan 1.5s linear infinite}
@keyframes ob-scan{from{top:-84px}to{top:100%}}
.ob-seal{flex-shrink:0;color:var(--green);transform:rotate(-6deg);animation:ob-stampin .6s cubic-bezier(.2,1.5,.4,1) both}
@keyframes ob-stampin{from{transform:scale(1.9) rotate(-18deg);opacity:0}60%{opacity:1}to{transform:scale(1) rotate(-6deg);opacity:1}}
.ob-spin{transform-origin:60px 60px;animation:sp-spin 50s linear infinite}
.ob-env{position:relative;width:118px;height:78px;flex-shrink:0;border:1.5px solid var(--line-hi);border-radius:11px;background:var(--card);overflow:visible}
.ob-env::before{content:"";position:absolute;left:-1.5px;right:-1.5px;top:-1.5px;height:52px;background:color-mix(in srgb,var(--text) 16%,var(--card-solid));clip-path:polygon(0 0,100% 0,50% 100%);transform-origin:50% 0;animation:ob-flap 1s .35s cubic-bezier(.3,.7,.2,1) both;z-index:2}
@keyframes ob-flap{from{transform:rotateX(0)}to{transform:rotateX(180deg)}}
.ob-env::after{content:"";position:absolute;left:-1.5px;right:-1.5px;bottom:-1.5px;height:44px;border:1.5px solid var(--line-hi);border-radius:0 0 11px 11px;background:var(--card-solid);z-index:4}
.ob-letter{position:absolute;left:14px;right:14px;top:10px;z-index:3;height:56px;border:1px solid var(--line-hi);border-radius:6px;background:#FFFFFF;transform:translateY(-26px);animation:ob-rise .7s 1.1s cubic-bezier(.2,.8,.2,1) both}
.ob-letter::before{content:"";position:absolute;left:10px;right:10px;top:10px;height:14px;background:repeating-linear-gradient(180deg,rgba(11,15,23,.4) 0 3px,transparent 3px 7px)}
@keyframes ob-rise{from{transform:translateY(0);opacity:0}to{transform:translateY(-26px);opacity:1}}
.ob-boxes{position:relative;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:9px}
.ob-box{display:flex;align-items:center;justify-content:center;height:58px;border:1px solid var(--line-hi);border-radius:14px;background:var(--input);font-family:'JetBrains Mono',monospace;font-size:24px;font-weight:600;transition:border-color .2s ease,box-shadow .2s ease}
.ob-hid{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:text;font-size:16px}
.ob-front{position:relative;border:1px solid var(--line-hi);border-radius:20px 20px 16px 16px;background:var(--card);overflow:hidden;box-shadow:0 34px 60px -44px var(--st)}
.ob-sign{display:flex;align-items:center;justify-content:center;gap:9px;height:46px;font-family:'Space Grotesk',sans-serif;font-size:19px;font-weight:700;letter-spacing:.02em;transition:color .5s ease,text-shadow .5s ease}
.ob-awn{height:22px;background:repeating-linear-gradient(90deg,var(--st) 0 22px,color-mix(in srgb,var(--st) 30%,var(--card-solid)) 22px 44px);clip-path:polygon(0 0,100% 0,100% 62%,95.800% 100%,91.600% 62%,87.500% 100%,83.300% 62%,79.100% 100%,75% 62%,70.800% 100%,66.600% 62%,62.500% 100%,58.300% 62%,54.100% 100%,50% 62%,45.800% 100%,41.600% 62%,37.500% 100%,33.300% 62%,29.100% 100%,25% 62%,20.800% 100%,16.600% 62%,12.500% 100%,8.300% 62%,4.100% 100%,0 62%)}
.ob-win{position:relative;height:132px;margin:0 16px 14px;border:1px solid var(--line-hi);border-radius:10px;background:var(--input);overflow:hidden}
.ob-shut{position:absolute;left:0;right:0;top:0;z-index:2;background:repeating-linear-gradient(180deg,var(--panel2) 0 9px,var(--line-hi) 9px 10px);border-bottom:4px solid var(--line-hi);transition:height 1s cubic-bezier(.3,.7,.2,1)}
.ob-page{position:relative;margin-top:14px;border:1px solid var(--line-hi);border-radius:20px;background:var(--card);overflow:hidden}
.ob-part{position:relative;padding:11px 14px;border-top:1px dashed var(--line-hi);transition:background .3s ease,box-shadow .3s ease}
.ob-sk{display:block;height:8px;border-radius:4px;background:var(--line2)}
.ob-type{display:flex;flex-direction:column;gap:6px;align-items:flex-start;padding:12px;border:1px solid var(--line);border-radius:14px;background:transparent;color:var(--text);font-family:inherit;text-align:left;cursor:pointer;transition:border-color .2s ease,background .2s ease,transform .2s ease}
.ob-type:hover{border-color:var(--line-hi);transform:translateY(-1px)}
.ob-type[aria-pressed="true"]{border-color:var(--text);background:var(--panel2);box-shadow:inset 0 -3px 0 var(--sc)}
.ob-map{position:relative;width:104px;height:150px;flex-shrink:0;border:1px solid var(--line);border-radius:14px;background:var(--input)}
.ob-map i{position:absolute;width:5px;height:5px;margin:-2.5px 0 0 -2.5px;border-radius:50%;background:var(--line-hi);transition:all .3s ease}
.ob-ghost{display:grid;grid-template-columns:64px minmax(0,1fr);gap:12px;align-items:center;padding:10px;border:1.5px dashed var(--line-hi);border-radius:14px}
.ob-qr{display:grid;grid-template-columns:repeat(21,5px);grid-auto-rows:5px;padding:10px;border-radius:12px;background:#fff}
.ob-open{position:relative;display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:30px;align-items:center;margin-top:20px;padding:30px;border:1px solid var(--line-hi);border-radius:26px;background:var(--card);overflow:hidden}
.ob-open::before{content:"";position:absolute;inset:0;background:repeating-radial-gradient(circle at 78% 50%,color-mix(in srgb,var(--green) 15%,transparent) 0 1px,transparent 1px 11px);-webkit-mask-image:linear-gradient(270deg,#000,transparent 75%);mask-image:linear-gradient(270deg,#000,transparent 75%);pointer-events:none}
.ob-hero{position:relative;display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:34px;align-items:center;margin-top:22px;padding:30px 30px 30px 36px;border:1px solid var(--line-hi);border-radius:26px;background:var(--card);overflow:hidden}
.ob-hero::before{content:"";position:absolute;left:0;top:0;bottom:0;width:6px;background:repeating-linear-gradient(180deg,var(--tc) 0 9px,transparent 9px 14px)}
.ob-hero::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(135deg,transparent 0 13px,color-mix(in srgb,var(--tc) 6%,transparent) 13px 14px);-webkit-mask-image:linear-gradient(90deg,transparent 35%,#000);mask-image:linear-gradient(90deg,transparent 35%,#000);pointer-events:none}
.ob-how{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:20px;max-width:660px}
.ob-howi{display:flex;flex-direction:column;gap:3px;padding:12px 12px 12px 14px;border:1px solid var(--line);border-radius:14px;background:var(--input)}
.ob-hown{font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:700;letter-spacing:.14em;color:var(--tc)}
.ob-padl{position:absolute;left:50%;top:50%;z-index:3;display:flex;align-items:center;justify-content:center;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;border:1.5px solid var(--line-hi);background:var(--card-solid);color:var(--warn-text);box-shadow:0 14px 30px -14px rgba(0,0,0,.7)}
.ob-nexts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:12px}
.ob-next{display:flex;flex-direction:column;gap:6px;padding:16px;border:1px solid var(--line);border-radius:18px;background:var(--card)}
"""
    + sync_snips.UPCSS
    + """@media (prefers-reduced-motion:reduce){.ob-env::before{transform:rotateX(180deg)}.ob-scanb{top:34%}}
@media (max-width:1180px){.ob-hero{grid-template-columns:minmax(0,1fr)}.ob-nexts{grid-template-columns:repeat(2,minmax(0,1fr))}.ob-two{grid-template-columns:minmax(0,1fr)!important}.ob-open{grid-template-columns:minmax(0,1fr)}}
@media (max-width:1100px){.ob-mock{display:none}.ob-wbox{grid-template-columns:296px minmax(0,1fr)!important}}
@media (max-width:760px){.ob-wbox{grid-template-columns:minmax(0,1fr)!important}}
"""
)

SEAL = lambda size, text: (
    """<svg class="ob-seal" viewBox="0 0 120 120" width="%d" height="%d" aria-hidden="true"><defs><path id="ob-arc%d" d="M60 60m-49 0a49 49 0 1 1 98 0a49 49 0 1 1-98 0"></path></defs><circle cx="60" cy="60" r="58" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="1.5 4.2" opacity=".8"></circle><g class="ob-spin"><text font-family="'JetBrains Mono', monospace" font-size="7.4" font-weight="700" letter-spacing="2.3" fill="currentColor"><textPath href="#ob-arc%d">%s</textPath></text></g><circle cx="60" cy="60" r="38" fill="currentColor" opacity=".15"></circle><circle cx="60" cy="60" r="38" fill="none" stroke="currentColor" stroke-width="1.8"></circle><path d="%s" transform="translate(40 40) scale(1.667)" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"></path></svg>"""
    % (size, size, size, size, text, CHECK)
)
CC = lambda cond: iff(cond, '<span class="ob-cc" style="{{w.cc}}">{{w.ccText}}</span>')
ROWSW = lambda p: (
    '<div style="display: flex; align-items: center; gap: 12px; padding: 9px 0; border-top: 1px solid var(--line2)"><div style="flex: 1; min-width: 0"><span class="se-k">{{%s.k}}</span><span class="se-s">{{%s.sub}}</span></div><button type="button" role="switch" class="sp-sw" aria-checked="{{%s.on}}" aria-label="{{%s.k}}" onClick="{{%s.flip}}"></button></div>'
    % ((p,) * 5)
)
SKEL = lambda w: '<span class="ob-sk" style="width: %s"></span>' % w

# the store's own page, in small: where the code goes, and where the scanner finds it
MOCK = (
    """<div class="ob-mock"><div class="dp-k" style="margin-bottom: 10px">{{w.mockK}}</div>
            <div class="ob-ph">
              """
    + iff(
        "w.extMock",
        '''<div style="display: flex; align-items: center; gap: 7px; padding: 11px 14px; border-bottom: 1px solid var(--line2)"><span aria-hidden="true" style="width: 8px; height: 8px; border-radius: 3px; background: var(--sc)"></span><span style="font-size: 12px; font-weight: 700">{{w.plat}}</span><span style="'''
        + MONO
        + """; font-size: 11px; color: var(--muted)">{{w.handle}}</span></div>
              <div style="display: flex; align-items: center; gap: 12px; padding: 14px 14px 8px"><span aria-hidden="true" style="{{avMock}}">{{ini}}</span><span style="flex: 1; display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px">"""
        + SKEL("100%") * 3
        + """</span></div>
              <div style="padding: 0 14px 12px"><div style="font-size: 13px; font-weight: 700">{{shopName}}</div><div style="margin-top: 3px; font-size: 12px; line-height: 1.55; color: var(--muted)">Vêtements en lin · Tunis """
        + CC("w.inBio")
        + """</div></div>
              <div style="margin: 0 14px; border: 1px solid var(--line2); border-radius: 14px; overflow: hidden"><div style="{{w.postImg}}"></div><div style="padding: 8px 10px; font-size: 11.5px; line-height: 1.5; color: var(--muted)">La robe lin beige revient. """
        + CC("w.inPost")
        + """</div></div>
              <div style="margin: 10px 14px 0; padding: 9px 10px; border: 1px dashed var(--line2); border-radius: 12px"><div class="dp-k" style="font-size: 9px">DESCRIPTION</div><div style="margin-top: 4px; font-size: 11.5px; line-height: 1.5; color: var(--muted)">Atelier à La Marsa. """
        + CC("w.inDesc")
        + """</div></div>""",
        "true",
    )
    + """
              """
    + iff(
        "w.natMock",
        """<div style="{{w.cover}}"></div><div style="padding: 0 14px 14px; margin-top: -22px"><span aria-hidden="true" style="{{avMock}}">{{ini}}</span><div style="margin-top: 8px; font-size: 15px; font-weight: 700">{{shopName}}</div><div style="margin-top: 6px; min-height: 28px">"""
        + iff(
            "w.isDone",
            '<span class="sp-tag sp-tag-n tl-up" style="cursor: default; height: 26px; font-size: 11.5px"><span style="display: flex; color: var(--muted)">'
            + ico("w.tagIcon", 12, "2.4")
            + "</span>Vérifiée sur TrustLinkTN</span>",
        )
        + iff(
            "w.notDone",
            '<span class="hm-chip" style="border-style: dashed">badge à venir</span>',
            "true",
        )
        + """</div><div style="display: flex; flex-direction: column; gap: 7px; margin-top: 12px">"""
        + SKEL("92%")
        + SKEL("70%")
        + """</div><div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-top: 14px"><span style="height: 70px; border-radius: 12px; background: var(--line2)"></span><span style="height: 70px; border-radius: 12px; background: var(--line2)"></span></div></div>""",
    )
    + """
              """
    + iff("w.isChecking", '<span class="ob-scanb" aria-hidden="true"></span>')
    + """
              """
    + iff(
        "w.isDone",
        '<span style="position: absolute; right: 12px; bottom: 12px">'
        + SEAL(74, "VÉRIFIÉE · TRUSTLINKTN · VÉRIFIÉE ·")
        + "</span>",
    )
    + """
            </div>
            <div style="margin-top: 10px; font-size: 12px; line-height: 1.45; color: var(--muted)">{{w.mockNote}}</div>
          </div>"""
)

WINDOW = iff(
    "w.open",
    """<div class="tk-veil" onClick="{{w.veil}}" data-obveil="1">
        <div class="tk-box ob-wbox" role="dialog" aria-modal="true" aria-label="Vérifier votre boutique" style="{{w.style}}">
          <div class="tk-left">
            <div class="dp-k" style="color: var(--sc)">VÉRIFIER VOTRE BOUTIQUE</div>
            <div style="margin-top: 5px; """
    + SG
    + """; font-size: 20px; font-weight: 700; line-height: 1.2">{{w.head}}</div>
            <div style="margin-top: 14px">"""
    + each(
        "w.steps",
        "ws",
        '<div class="tk-step" aria-current="{{ws.cur}}" style="cursor: default"><span aria-hidden="true" style="{{ws.node}}">{{ws.mark}}</span><span style="min-width: 0"><span style="display: block; font-size: 13.5px; font-weight: 700; color: {{ws.c}}">{{ws.label}}</span><span style="display: block; font-size: 12px; line-height: 1.35; color: var(--muted)">{{ws.val}}</span></span></div>',
        3,
    )
    + """</div>
            <div class="tk-slip"><div class="dp-k">{{w.slipK}}</div><div style="display: flex; align-items: center; gap: 9px; margin-top: 8px"><span aria-hidden="true" style="{{logoSm}}">{{ini}}</span><span style="min-width: 0"><span style="display: block; font-size: 13.5px; font-weight: 700; """
    + ELL
    + """">{{shopName}}</span><span style="display: block; font-size: 11.5px; color: var(--muted); """
    + ELL
    + """">{{w.slipV}}</span></span></div><div style="margin-top: 9px; font-size: 12px; line-height: 1.45; color: var(--muted)">{{w.slipNote}}</div></div>
          </div>
          <div class="tk-right">
            <div style="display: flex; align-items: center; gap: 10px; padding: 16px 18px 14px 24px; border-bottom: 1px solid var(--line2)"><div style="flex: 1; min-width: 0"><div class="dp-k">{{w.kicker}}</div><div style="margin-top: 3px; """
    + SG
    + """; font-size: 21px; font-weight: 700; letter-spacing: -0.01em">{{w.title}}</div></div><button type="button" onClick="{{w.close}}" aria-label="Fermer" title="Plus tard (Échap)" class="hm-ghost" style="width: 36px; height: 36px; border: 1px solid var(--line); border-radius: 10px; background: transparent; color: var(--text); display: flex; align-items: center; justify-content: center">"""
    + svg(X, 13, "2.6")
    + """</button></div>
            <div class="tk-body">
              """
    + iff(
        "w.isCode",
        """<p style="margin: 0; font-size: 14.5px; line-height: 1.6; color: var(--muted)">Publiez ce code sur <strong style="color: var(--text)">{{w.page}}</strong>, puis lancez la vérification. Nous lisons seulement votre page publique.</p>
              <div class="ob-tkt"><div class="ob-stub"><span class="dp-k" style="writing-mode: vertical-rl; transform: rotate(180deg); letter-spacing: .3em; color: var(--sc)">CODE</span></div><div style="display: flex; align-items: center; gap: 12px; min-width: 0; padding: 16px 12px 16px 20px"><span class="ob-code">TL-7F3K9M</span><span style="flex: 1"></span><button type="button" onClick="{{w.copy}}" class="hm-ghost" style="height: 40px; padding: 0 13px; border-radius: 11px; font-size: 13px; """
        + GHOST
        + """">{{w.copyLabel}}</button></div><div style="display: flex; align-items: center; gap: 9px; padding: 0 16px 0 4px"><svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="21" fill="none" stroke="var(--line-hi)" stroke-width="5"></circle><circle cx="26" cy="26" r="21" fill="none" stroke="var(--sc)" stroke-width="5" stroke-linecap="round" stroke-dasharray="126 132" transform="rotate(-90 26 26)"></circle></svg><span style="font-size: 11.5px; line-height: 1.3; color: var(--muted)"><strong style="display: block; """
        + MONO
        + """; font-size: 14px; color: var(--text)">47 h 58</strong>valable</span></div></div>
              <span class="ob-lab">OÙ LE METTRE</span><div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px">"""
        + each(
            "w.places",
            "pl",
            '<button type="button" class="tk-tile" aria-pressed="{{pl.on}}" onClick="{{pl.pick}}" style="padding: 11px"><span style="font-size: 13.5px; font-weight: 700">{{pl.k}}</span><span style="font-size: 12px; line-height: 1.35; color: var(--muted)">{{pl.v}}</span></button>',
        )
        + """</div>
              <div style="display: flex; gap: 10px; margin-top: 14px; padding: 11px 13px; border: 1px solid var(--line2); border-radius: 13px; font-size: 12.5px; line-height: 1.5; color: var(--muted)"><span style="display: flex; margin-top: 2px">"""
        + ico("icons.clock", 14)
        + """</span><span>Vous pouvez retirer le code de votre page dès que la vérification est faite.</span></div>""",
        "true",
    )
    + """
              """
    + iff(
        "w.isChecking",
        '''<div style="padding: 64px 0 10px"><div style="'''
        + SG
        + """; font-size: 24px; font-weight: 700; letter-spacing: -0.02em">Lecture de votre page publique…</div><p style="margin: 8px 0 0; max-width: 420px; font-size: 14.5px; line-height: 1.6; color: var(--muted)">Le scanner passe sur {{w.page}} et cherche le code TL-7F3K9M. Regardez à droite.</p><div style="display: flex; flex-direction: column; gap: 10px; margin-top: 22px">"""
        + each(
            "w.reads",
            "rd",
            '<div style="display: flex; align-items: center; gap: 10px; font-size: 13.5px; color: {{rd.c}}; animation: tl-up .4s {{rd.delay}} ease both"><span style="display: flex; color: var(--green)">'
            + svg(CHECK, 13, "3")
            + "</span>{{rd.t}}</div>",
        )
        + """</div></div>""",
    )
    + """
              """
    + iff(
        "w.isNotFound",
        """<div style="display: flex; gap: 12px; padding: 14px 16px; border: 1.5px dashed var(--warn-text); border-radius: 14px"><span style="display: flex; margin-top: 2px; color: var(--warn-text)">"""
        + ico("icons.search", 18)
        + """</span><span style="font-size: 14px; line-height: 1.55"><strong>Nous n'avons pas trouvé le code sur votre page.</strong><br><span style="color: var(--muted)">Il faut parfois une minute pour qu'une bio soit à jour. Vérifiez qu'il est bien écrit, puis réessayez.</span></span></div>
              <span class="ob-lab">VOTRE PAGE EST PRIVÉE, OU LE CODE NE PASSE PAS ?</span><p style="margin: 0; font-size: 13.5px; line-height: 1.55; color: var(--muted)">Importez une capture d'écran de votre page où l'on voit le code. Un modérateur la regarde, en moins de 24 heures.</p>
              """
        + iff(
            "w.noShot",
            '<label class="tk-proof ob-up" style="width: 100%; margin-top: 10px">'
            + ico("icons.image", 18)
            + 'Importer une capture de ma page<span style="font-weight: 400; color: var(--faint)">PNG ou JPG · 10 Mo au plus</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange="{{w.onShot}}" aria-label="Importer une capture de ma page"></label>',
            "true",
        )
        + iff(
            "w.shot",
            '<div class="tk-proof tl-up" aria-pressed="true" style="width: 100%; height: auto; margin-top: 10px; padding: 10px; flex-direction: row; justify-content: flex-start; gap: 12px; cursor: default"><span aria-hidden="true" style="{{w.shotThumb}}"></span><span style="flex: 1; min-width: 0; text-align: left"><span style="display: block; font-size: 13.5px; color: var(--text); '
            + ELL
            + '">{{w.shotName}}</span><span style="display: block; font-weight: 400">{{w.shotInfo}}</span></span><button type="button" class="sp-tool" onClick="{{w.dropShot}}">Retirer</button></div>',
        )
        + """""",
    )
    + """
              """
    + iff(
        "w.isMail",
        """<div style="display: flex; align-items: center; gap: 18px; padding-top: 22px"><span class="ob-env" aria-hidden="true"><span class="ob-letter"></span></span><p style="margin: 0; font-size: 14.5px; line-height: 1.6; color: var(--muted)">Votre boutique commence ici : sa vérification, c'est votre e-mail. Ouvrez le lien envoyé à <strong style="color: var(--text)">a••••@exemple.tn</strong>, ou tapez le code du message.</p></div>
              <div class="ob-boxes" style="margin-top: 18px">"""
        + each("w.boxes", "bx", '<span class="ob-box" style="{{bx.style}}">{{bx.d}}</span>', 6)
        + """<input class="ob-hid" type="text" inputmode="numeric" maxlength="6" value="{{w.code}}" onChange="{{w.onCode}}" aria-label="Le code reçu par e-mail"></div>
              <div style="display: flex; align-items: center; gap: 10px; margin-top: 10px"><span style="flex: 1; font-size: 12.5px; color: var(--muted)">Dans cette démonstration : tapez 6 chiffres.</span><button type="button" onClick="{{w.copy}}" class="tl-link tl-plain" style="background: transparent; font-family: inherit">{{w.resend}}</button></div>
              <span class="ob-lab">CE QUI A DÉJÀ ÉTÉ VÉRIFIÉ</span>"""
        + each(
            "w.pre",
            "wp",
            '<div style="display: flex; gap: 9px; margin-top: 9px; font-size: 13px; line-height: 1.4"><span style="display: flex; margin-top: 2px; color: var(--green)">'
            + svg(CHECK, 13, "3")
            + '</span><span><strong>{{wp.k}}</strong><br><span style="color: var(--muted)">{{wp.v}}</span></span></div>',
            2,
        ),
    )
    + """
              """
    + iff(
        "w.isDone",
        """<div style="display: flex; align-items: center; gap: 20px">"""
        + SEAL(128, "VÉRIFIÉE · TRUSTLINKTN · VÉRIFIÉE ·")
        + '''<div style="min-width: 0"><div style="'''
        + SG
        + """; font-size: 25px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.15">{{w.doneTitle}}</div><p style="margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--muted)">{{w.doneText}}</p></div></div>
              <div class="tl-up" style="display: flex; align-items: center; gap: 12px; margin-top: 18px; padding: 13px 15px; border: 1px solid var(--line-hi); border-radius: 16px"><span aria-hidden="true" style="{{logoSm}}">{{ini}}</span><span style="flex: 1; min-width: 0"><span style="display: block; font-size: 14.5px; font-weight: 700">{{shopName}}</span><span class="dp-k">VOTRE BADGE, PARTOUT</span></span><span class="{{w.tagCls}}" style="cursor: default"><span style="display: flex; color: {{w.tagColor}}">"""
        + ico("w.tagIcon", 14, "2.4")
        + """</span>{{w.tagLabel}}</span></div>
              """
        + iff(
            "w.hasLimits",
            '<div style="display: flex; gap: 10px; margin-top: 12px; padding: 11px 13px; border: 1px dashed var(--line-hi); border-radius: 13px; font-size: 12.5px; line-height: 1.5; color: var(--muted)"><span style="display: flex; margin-top: 2px">'
            + ico("icons.shield", 14)
            + "</span><span>Pour commencer : 5 commandes en cours au plus. Après 3 commandes terminées, il n'y a plus de limite.</span></div>",
        )
        + """
              <span class="ob-lab">CE QUI S'OUVRE POUR VOUS</span><div style="display: flex; gap: 7px; flex-wrap: wrap">"""
        + each(
            "unlocks",
            "un",
            '<span class="ob-unl" style="{{un.style}}"><span style="display: flex; color: var(--green)">'
            + svg(CHECK, 12, "3")
            + "</span>{{un.k}}</span>",
            6,
        )
        + """</div>""",
    )
    + """
            </div>
            <div style="display: flex; align-items: center; gap: 8px; padding: 12px 18px 14px 24px; border-top: 1px solid var(--line2)"><span style="flex: 1; min-width: 0; font-size: 12.5px; color: {{w.hintColor}}">{{w.hint}}</span>"""
    + iff(
        "w.canLater",
        '<button type="button" onClick="{{w.close}}" class="hm-ghost" style="height: 42px; padding: 0 15px; border-radius: 12px; font-size: 14px; '
        + GHOST
        + '">Plus tard</button>',
    )
    + """<button type="button" onClick="{{w.next}}" aria-disabled="{{w.nextOff}}" class="hm-go" style="height: 42px; padding: 0 20px; border-radius: 12px; """
    + SG
    + """; font-size: 14.5px; font-weight: 700; cursor: {{w.nextCursor}}">{{w.nextLabel}}</button></div>
          </div>
          """
    + MOCK
    + """
        </div>
      </div>""",
)

# the shop front: a sign, an awning, and a shutter that rises with each step done
FRONT = (
    """<div class="ob-front"><div class="ob-sign" style="{{front.sign}}">"""
    + svg(STORE, 18, "2")
    + """{{shopName}}</div><div class="ob-awn" aria-hidden="true"></div>
            <div class="ob-win" aria-hidden="true" style="{{front.win}}"><div style="position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; gap: 18px; color: var(--muted)">"""
    + each(
        "front.items",
        "fi",
        '<span style="{{fi.style}}">' + ico("fi.icon", 30, "1.3") + "</span>",
        3,
    )
    + """</div><span style="{{front.tag}}">{{front.tagText}}</span><div class="ob-shut" style="{{front.shut}}"></div>"""
    + iff("front.locked", '<span class="ob-padl">' + svg(LOCK, 22, "2.2") + "</span>", "true")
    + '''</div>
            <div style="display: flex; align-items: center; gap: 10px; padding: 0 16px 14px"><span style="flex: 1; font-size: 12.5px; color: var(--muted)">{{front.note}}</span><span style="'''
    + MONO
    + """; font-size: 12px; font-weight: 700">{{front.pct}}</span></div></div>"""
)

PAGE = (
    '''<div class="ob-page"><div style="display: flex; align-items: center; gap: 8px; padding: 10px 14px"><span class="dp-k" style="flex: 1; color: var(--stx); white-space: nowrap">VOTRE PAGE, EN DIRECT</span><span style="font-size: 11.5px; color: var(--faint)">{{pageState}}</span></div>
            <div style="{{pv.cover}}"></div>
            <div class="ob-part" style="{{pv.hl1}}"><div style="display: flex; align-items: center; gap: 10px; margin-top: -30px"><span aria-hidden="true" style="{{pv.logo}}">{{ini}}</span></div><div style="display: flex; align-items: center; gap: 7px; flex-wrap: wrap; margin-top: 8px"><span style="'''
    + SG
    + """; font-size: 18px; font-weight: 700">{{shopName}}</span><span class="{{tagCls}}" style="cursor: default; height: 24px; font-size: 11px"><span style="display: flex; color: {{tagColor}}">"""
    + ico("tagIcon", 11, "2.4")
    + """</span>{{tagLabel}}</span></div>
              """
    + iff(
        "pv.hasType",
        '<span class="hm-chip" style="margin-top: 7px; color: var(--text)">'
        + svg(STORE, 11)
        + "{{pv.type}}</span>",
    )
    + """
              """
    + iff(
        "pv.hasBio",
        '<p style="margin: 7px 0 0; font-size: 12.5px; line-height: 1.5; color: var(--muted)">{{bio}}</p>',
    )
    + iff(
        "pv.noBio",
        '<div style="display: flex; flex-direction: column; gap: 6px; margin-top: 9px">'
        + SKEL("94%")
        + SKEL("62%")
        + "</div>",
        "true",
    )
    + """
              <div style="display: flex; gap: 5px; flex-wrap: wrap; margin-top: 8px">"""
    + each("pv.tags", "pt", '<span style="{{pt.style}}">{{pt.t}}</span>', 3)
    + """</div>
              """
    + iff(
        "pv.hasPlace",
        '<div class="tl-up" style="display: flex; align-items: center; gap: 7px; margin-top: 9px; font-size: 12px; color: var(--text)"><span style="display: flex; color: var(--muted)">'
        + svg(PIN, 12)
        + '</span><span style="flex: 1; min-width: 0; '
        + ELL
        + '">{{pv.place}}</span><span class="hm-chip" style="height: 20px; font-size: 10.5px">Maps</span></div>',
    )
    + """</div>
            <div class="ob-part" style="{{pv.hl2}}">"""
    + iff(
        "pv.hasDeliv",
        '<div class="tl-up" style="display: flex; align-items: center; gap: 9px"><span style="display: flex; color: var(--muted)">'
        + ico("icons.truck", 15)
        + '</span><span style="flex: 1; min-width: 0; font-size: 12.5px; '
        + ELL
        + '">{{pv.deliv}}</span><span class="mk-tag" style="height: 24px; padding: 0 8px 0 14px; background: var(--text); color: var(--bg)"><span style="font-size: 12px">{{pv.fee}}</span></span></div>',
    )
    + iff(
        "pv.noDeliv",
        '<div style="display: flex; align-items: center; gap: 9px"><span style="display: flex; color: var(--faint)">'
        + ico("icons.truck", 15)
        + "</span>"
        + SKEL("70%")
        + "</div>",
        "true",
    )
    + """</div>
            <div class="ob-part" style="{{pv.hl3}}">"""
    + iff(
        "pv.hasPol",
        '<span class="sp-rstamp tl-up" style="font-size: 10px; padding: 4px 8px">{{pv.pol}}</span>',
    )
    + iff(
        "pv.noPol",
        '<div style="display: flex; align-items: center; gap: 9px"><span style="width: 74px; height: 24px; border: 1.5px dashed var(--line-hi); border-radius: 7px"></span>'
        + SKEL("46%")
        + "</div>",
        "true",
    )
    + """</div>
            <div class="ob-part" style="{{pv.hl4}}">"""
    + iff(
        "pv.hasProd",
        '<div class="tl-up" style="display: grid; grid-template-columns: 64px minmax(0, 1fr); gap: 12px; align-items: center"><span style="{{pv.shot}}">'
        + ico("icons.tag", 22, "1.4")
        + '</span><span><span style="display: block; font-size: 13.5px; font-weight: 700">{{pv.prod}}</span><span style="display: block; font-size: 12px; color: var(--green)">en ligne</span></span></div>',
    )
    + iff(
        "pv.noProd",
        '<div class="ob-ghost"><span style="display: flex; align-items: center; justify-content: center; height: 54px; border-radius: 10px; background: var(--line2); color: var(--faint)">'
        + ico("icons.plus", 18, "2.4")
        + '</span><span style="display: flex; flex-direction: column; gap: 7px">'
        + SKEL("80%")
        + SKEL("40%")
        + "</span></div>",
        "true",
    )
    + """</div>
          </div>"""
)

MAIN = (
    """<main class="hm-main" id="main" style="{{mainStyle}}">
      <span aria-hidden="true" class="sp-glow"></span>
      <header class="hm-bar" style="position: relative; z-index: 2">
        <div class="sp-top" style="gap: 12px"><span aria-hidden="true" style="{{logoSm}}">{{ini}}</span><h1 style="margin: 0; """
    + SG
    + """; font-size: 26px; font-weight: 700; letter-spacing: -0.02em">{{shopName}}</h1><span class="hm-chip" style="height: 26px; color: {{stateColor}}"><span aria-hidden="true" style="width: 6px; height: 6px; border-radius: 50%; background: currentColor"></span>{{stateLabel}}</span></div>
      </header>

      <!-- a line with three stations; the red marker sits on the current one -->
      <div class="ob-line" role="list" aria-label="Les trois étapes"><span class="ob-track" aria-hidden="true"><i style="{{line.done}}"></i></span><span class="ob-train" aria-hidden="true" style="{{line.train}}">"""
    + ico("line.icon", 18)
    + """</span>"""
    + each(
        "route",
        "rt",
        '<div class="ob-stn" role="listitem" aria-current="{{rt.cur}}"><span aria-hidden="true" style="{{rt.node}}">{{rt.mark}}</span><span><span style="display: block; '
        + SG
        + '; font-size: 17px; font-weight: 700; color: {{rt.c}}">{{rt.k}}</span><span style="display: block; font-size: 12.5px; color: var(--muted)">{{rt.v}}</span></span></div>',
    )
    + """</div>

      """
    + iff(
        "tape.show",
        """<section class="ob-hero" role="status" style="{{tape.style}}"><div style="position: relative; z-index: 1; min-width: 0"><div class="dp-k" style="color: var(--tc)">{{tape.kicker}}</div><h2 style="margin: 8px 0 0; """
        + SG
        + """; font-size: 34px; font-weight: 700; letter-spacing: -0.025em; line-height: 1.1">{{tape.k}}</h2><p style="margin: 12px 0 0; max-width: 580px; font-size: 15px; line-height: 1.6; color: var(--muted)">{{tape.v}}</p>
          <div class="ob-how">"""
        + each(
            "tape.how",
            "hw",
            '<div class="ob-howi"><span class="ob-hown">{{hw.n}}</span><span style="font-size: 14px; font-weight: 700">{{hw.k}}</span><span style="font-size: 12.5px; line-height: 1.4; color: var(--muted)">{{hw.v}}</span></div>',
            3,
        )
        + """</div>
          <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 20px">"""
        + iff(
            "tape.hasGo",
            '<button type="button" onClick="{{tape.go}}" class="hm-go" style="height: 48px; padding: 0 22px; border-radius: 13px; '
            + SG
            + '; font-size: 15.5px; font-weight: 700; cursor: pointer">{{tape.goLabel}}</button>',
            "true",
        )
        + iff(
            "tape.hasAlt",
            '<button type="button" onClick="{{tape.alt}}" class="hm-ghost" style="height: 48px; padding: 0 16px; border-radius: 13px; font-size: 14px; '
            + GHOST
            + '">{{tape.altLabel}}</button>',
        )
        + """<span style="font-size: 12.5px; color: var(--faint)">{{tape.foot}}</span></div>
        </div><div style="position: relative; z-index: 1">"""
        + FRONT
        + """</div></section>""",
        "true",
    )
    + """

      """
    + iff(
        "showLocked",
        """<div class="ob-two" style="display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 22px; margin-top: 22px; align-items: start">
        <section><div style="display: flex; align-items: center; gap: 10px"><span aria-hidden="true" class="sp-dot"></span><h2 class="dp-k" style="margin: 0">VERROUILLÉ JUSQU'À LA VÉRIFICATION</h2><span class="dp-rule"></span></div>
          <div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 12px">"""
        + each(
            "locks",
            "lk",
            '<button type="button" class="ob-lock" onClick="{{openWin}}" title="Après la vérification"><span style="display: flex; align-items: center; gap: 8px"><span style="display: flex">'
            + ico("lk.icon", 18)
            + '</span><span style="flex: 1"></span><span class="ob-pad" style="display: flex; color: var(--faint)">'
            + svg(LOCK, 14, "2.4")
            + '</span></span><span style="font-size: 14.5px; font-weight: 700">{{lk.k}}</span><span style="font-size: 12px; line-height: 1.4">{{lk.v}}</span></button>',
            6,
        )
        + """</div>
        </section>
        <section class="sp-box"><div class="dp-k" style="color: var(--green)">CE QUE VOUS POUVEZ DÉJÀ FAIRE</div><p style="margin: 6px 0 6px; font-size: 13px; line-height: 1.5; color: var(--muted)">En attendant, votre compte marche comme celui d'un acheteur.</p>"""
        + each(
            "cans",
            "cn",
            '<a class="ob-can" href="{{cn.href}}"><span style="display: flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: 11px; background: var(--panel2)">'
            + ico("cn.icon", 16)
            + '</span><span style="font-size: 14px; font-weight: 700">{{cn.k}}</span><span style="color: var(--muted)">›</span></a>',
            4,
        )
        + """</section>
      </div>""",
        "true",
    )
    + """

      """
    + iff(
        "showSetup",
        """<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 18px"><span class="dp-k" style="color: var(--green)">DÉVERROUILLÉ</span>"""
        + each(
            "unlocks",
            "un",
            '<span class="ob-unl" style="{{un.style}}"><span style="display: flex; color: var(--green)">'
            + svg(CHECK, 12, "3")
            + "</span>{{un.k}}</span>",
            6,
        )
        + """</div>
      <div class="ob-two" style="display: grid; grid-template-columns: minmax(0, 1fr) 372px; gap: 24px; margin-top: 18px; align-items: start">
        <section class="sp-box" style="padding: 0; overflow: hidden; border-color: var(--line-hi)">
          <div style="display: flex; align-items: center; gap: 16px; padding: 18px 22px"><div style="flex: 1; min-width: 0"><div class="dp-k" style="color: var(--stx)">MISE EN ROUTE</div><div style="margin-top: 3px; """
        + SG
        + """; font-size: 23px; font-weight: 700; letter-spacing: -0.02em">{{setupTitle}}</div><div style="font-size: 13px; color: var(--muted)">Quatre choses avant de vendre, dans l'ordre que vous voulez. Votre page se construit à droite.</div></div></div>
          """
        + each(
            "steps",
            "sp",
            """<div><button type="button" class="ob-sh" aria-expanded="{{sp.open}}" onClick="{{sp.flip}}"><span class="se-ico" aria-hidden="true" style="{{sp.ico}}">"""
            + ico("sp.icon", 19)
            + """</span><span style="min-width: 0"><span style="display: block; """
            + SG
            + """; font-size: 17px; font-weight: 700">{{sp.k}}</span><span style="display: block; font-size: 13px; color: var(--muted); """
            + ELL
            + """">{{sp.v}}</span></span><span class="hm-chip" style="color: {{sp.sc}}">{{sp.state}}</span><span style="display: flex; color: var(--muted); transition: transform .25s ease; transform: {{sp.rot}}">"""
            + svg("M6 9l6 6 6-6", 15, "2.6")
            + """</span></button>
            """
            + iff(
                "sp.is1",
                """<div class="ob-body tl-up">"""
                + iff(
                    "canFill",
                    '<button type="button" onClick="{{fillFromPage}}" class="tk-proof" aria-pressed="{{filled}}" style="width: 100%; height: 48px; flex-direction: row">'
                    + ico("icons.sparkles", 16)
                    + "{{fillLabel}}</button>",
                )
                + """
              <div style="display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 10px; margin-top: 12px"><label><span class="dp-k">NOM</span><input class="sp-in" type="text" value="{{shopName}}" onChange="{{onName}}" aria-disabled="{{nameLocked}}" aria-label="Nom de la boutique" style="margin-top: 5px"></label><label><span class="dp-k">EN UNE PHRASE</span><input class="sp-in" type="text" value="{{bio}}" onChange="{{onBio}}" maxlength="160" placeholder="Ce que vous vendez, et d\'où" aria-label="Votre boutique en une phrase" style="margin-top: 5px"></label></div><div style="margin-top: 4px; font-size: 12px; color: var(--faint)">{{nameNote}}</div>
              <span class="ob-lab">TYPE DE BOUTIQUE</span><div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px">"""
                + each(
                    "types",
                    "ty",
                    '<button type="button" class="ob-type" aria-pressed="{{ty.on}}" onClick="{{ty.pick}}"><span style="display: flex; color: var(--sc)">'
                    + ico("ty.icon", 18)
                    + '</span><span style="font-size: 13.5px; font-weight: 700">{{ty.k}}</span><span style="font-size: 11.5px; line-height: 1.35; color: var(--muted)">{{ty.v}}</span></button>',
                    4,
                )
                + """</div>
              <span class="ob-lab">CE QUE VOUS VENDEZ</span><div style="display: flex; gap: 6px; flex-wrap: wrap">"""
                + each(
                    "cats",
                    "ct",
                    '<button type="button" class="sp-chipb" aria-pressed="{{ct.on}}" onClick="{{ct.pick}}">{{ct.t}}</button>',
                    6,
                )
                + """</div>
              <span class="ob-lab">HASHTAGS DE LA BOUTIQUE · {{tagCount}}</span><div style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center">"""
                + each(
                    "myTags",
                    "mt",
                    '<span class="sp-htag" style="font-size: 13px; cursor: default">{{mt.t}}<button type="button" onClick="{{mt.drop}}" aria-label="Retirer {{mt.t}}" style="display: flex; padding: 2px; border: 0; background: transparent; color: inherit; opacity: .6; cursor: pointer">'
                    + svg(X, 10, "3")
                    + "</button></span>",
                    2,
                )
                + iff(
                    "canTag",
                    '<span style="display: inline-flex; gap: 6px"><input class="sp-in" type="text" value="{{tagDraft}}" onChange="{{onTag}}" onKeyDown="{{tagKey}}" maxlength="24" placeholder="#votre mot" aria-label="Ajouter un hashtag" style="width: 150px; padding: 7px 10px; font-size: 13px; '
                    + MONO
                    + '"><button type="button" class="sp-tool" onClick="{{addTag}}" style="height: auto">Ajouter</button></span>',
                )
                + """</div><div style="display: flex; gap: 6px; flex-wrap: wrap; margin-top: 7px">"""
                + each(
                    "tagIdeas",
                    "ti2",
                    '<button type="button" class="hm-chip hm-ghost" onClick="{{ti2.pick}}" style="background: transparent; font-family: \'JetBrains Mono\', monospace; cursor: pointer">+ {{ti2.t}}</button>',
                    3,
                )
                + """</div><div style="margin-top: 5px; font-size: 12px; color: var(--faint)">Un acheteur qui cherche ce mot dans le Marché trouve votre boutique.</div>
              <span class="ob-lab">AVEZ-VOUS UN MAGASIN OÙ L'ON PEUT VENIR ?</span><div class="sp-seg" role="group">"""
                + each(
                    "placeSeg",
                    "ps",
                    '<button type="button" aria-pressed="{{ps.on}}" onClick="{{ps.pick}}">{{ps.label}}</button>',
                    2,
                )
                + """</div>
              """
                + iff(
                    "hasPlace",
                    """<div class="tl-up" style="margin-top: 10px; padding: 14px; border: 1px solid var(--line-hi); border-radius: 16px; background: var(--input)"><div style="display: grid; grid-template-columns: minmax(0, 1fr) 150px; gap: 10px"><label><span class="dp-k">ADRESSE</span><input class="sp-in" type="text" value="{{placeAddr}}" onChange="{{onPlaceAddr}}" placeholder="Rue, numéro, ville" aria-label="Adresse du magasin" style="margin-top: 5px"></label><label><span class="dp-k">GOUVERNORAT</span><button type="button" onClick="{{flipPlaceGov}}" aria-expanded="{{placeGovOpen}}" class="sp-in" style="display: flex; align-items: center; gap: 7px; margin-top: 5px; cursor: pointer; text-align: left">"""
                    + svg(PIN, 13)
                    + """<span style="flex: 1">{{placeGov}}</span></button></label></div>"""
                    + iff(
                        "placeGovOpen",
                        '<div class="tl-up" style="display: flex; gap: 4px; flex-wrap: wrap; margin-top: 8px">'
                        + each(
                            "placeGovs",
                            "pg",
                            '<button type="button" class="{{pg.cls}}" onClick="{{pg.pick}}">{{pg.label}}</button>',
                            8,
                        )
                        + "</div>",
                    )
                    + """
                <span class="ob-lab" style="margin-top: 12px">HORAIRES</span><div style="display: flex; gap: 6px; flex-wrap: wrap">"""
                    + each(
                        "hoursSeg",
                        "hs",
                        '<button type="button" class="sp-chipb" style="height: 30px" aria-pressed="{{hs.on}}" onClick="{{hs.pick}}">{{hs.label}}</button>',
                    )
                    + '''</div>
                <span class="ob-lab" style="margin-top: 12px">LIEN GOOGLE MAPS</span><div style="display: flex; align-items: center; gap: 8px"><input class="sp-in" type="url" value="{{maps}}" onChange="{{onMaps}}" placeholder="Collez le lien : maps.app.goo.gl/…" aria-label="Lien Google Maps" style="'''
                    + MONO
                    + """; font-size: 13px"><span class="hm-chip" style="color: {{mapsColor}}; white-space: nowrap">{{mapsMsg}}</span></div><div style="margin-top: 6px; font-size: 12px; color: var(--faint)">Sur votre page : « Copier le lien Maps » et « Ouvrir dans Maps ». L'adresse est indiquée comme déclarée par la boutique.</div></div>""",
                )
                + """
              <div style="display: flex; align-items: center; gap: 8px; margin-top: 14px"><span class="dp-k">LOGO</span><span aria-hidden="true" style="{{logoSm}}">{{ini}}</span>"""
                + each(
                    "tints",
                    "tn",
                    '<button type="button" aria-pressed="{{tn.on}}" onClick="{{tn.pick}}" title="{{tn.label}}" aria-label="{{tn.label}}" style="{{tn.style}}"></button>',
                    6,
                )
                + """<label class="sp-tool ob-up" style="height: 30px">"""
                + ico("icons.image", 12)
                + """{{logoUpLabel}}<input type="file" accept="image/png,image/jpeg,image/webp" onChange="{{onLogo}}" aria-label="Importer un logo"></label>"""
                + iff(
                    "hasLogo",
                    '<button type="button" class="tl-link tl-plain" onClick="{{dropLogo}}" style="background: transparent; font-family: inherit">Retirer</button>',
                )
                + """</div></div>""",
                "true",
            )
            + """
            """
            + iff(
                "sp.is2",
                """<div class="ob-body tl-up"><div style="display: flex; gap: 16px; align-items: flex-start"><div class="ob-map" aria-hidden="true">"""
                + each("dots", "dt", '<i style="{{dt.style}}"></i>', 24)
                + """</div><div style="flex: 1; min-width: 0"><span class="ob-lab" style="margin-top: 0">VOUS EXPÉDIEZ DEPUIS</span><div style="display: flex; gap: 4px; flex-wrap: wrap">"""
                + each(
                    "govs",
                    "gv",
                    '<button type="button" class="{{gv.cls}}" onClick="{{gv.pick}}">{{gv.label}}</button>',
                    8,
                )
                + """</div></div></div><div style="margin-top: 12px">"""
                + each("modes", "md", ROWSW("md"), 3)
                + """</div>
              <span class="ob-lab">VOS FRAIS, POUR COMMENCER</span><div class="sp-seg" role="group">"""
                + each(
                    "fees",
                    "fe",
                    '<button type="button" aria-pressed="{{fe.on}}" onClick="{{fe.pick}}">{{fe.label}}</button>',
                )
                + """</div><a class="tl-link" href="dashboard-desktop-delivery-zones.html" style="margin: 6px 0 0 -10px">Régler gouvernorat par gouvernorat</a></div>""",
            )
            + """
            """
            + iff(
                "sp.is3",
                """<div class="ob-body tl-up"><div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px">"""
                + each(
                    "pols",
                    "po",
                    '<button type="button" class="tk-tile" aria-pressed="{{po.on}}" onClick="{{po.pick}}" style="gap: 12px"><span class="sp-rstamp" style="transform: rotate(-4deg); font-size: 11px">{{po.stamp}}</span><span style="font-size: 12.5px; line-height: 1.45; color: var(--muted)">{{po.v}}</span></button>',
                )
                + """</div><textarea class="sp-in" rows="2" value="{{polText}}" onChange="{{onPol}}" placeholder="Ou écrivez la vôtre, en deux phrases." aria-label="Votre politique de retour" style="margin-top: 10px; min-height: 60px"></textarea></div>""",
            )
            + """
            """
            + iff(
                "sp.is4",
                """<div class="ob-body tl-up"><p style="margin: 0 0 12px; font-size: 13.5px; line-height: 1.55; color: var(--muted)">{{prodText}}</p><button type="button" onClick="{{newProduct}}" class="hm-go" style="height: 44px; padding: 0 18px; border-radius: 12px; font-family: inherit; font-size: 14px; font-weight: 700; display: inline-flex; align-items: center; gap: 8px; cursor: pointer">"""
                + ico("icons.plus", 16, "2.4")
                + """{{prodLabel}}</button></div>""",
            )
            + """</div>""",
            4,
        )
        + """
          <div style="padding: 14px 22px 16px; border-top: 1px solid var(--line2); background: var(--input)"><div class="dp-k" style="margin-bottom: 8px">PEUT ATTENDRE</div><div style="display: flex; gap: 6px; flex-wrap: wrap">"""
        + each(
            "laters",
            "lt",
            '<a class="sp-tool" href="{{lt.href}}" style="height: 32px">'
            + ico("lt.icon", 12)
            + "{{lt.k}}</a>",
            5,
        )
        + """</div></div>
        </section>
        <aside style="position: sticky; top: 16px">"""
        + FRONT
        + PAGE
        + """
          <button type="button" onClick="{{openShop}}" aria-disabled="{{openOff}}" class="hm-go" style="width: 100%; height: 48px; margin-top: 14px; border-radius: 14px; """
        + SG
        + """; font-size: 15.5px; font-weight: 700; cursor: {{openCursor}}">{{openLabel}}</button>
          """
        + iff(
            "limitNote",
            '<div style="margin-top: 10px; font-size: 12px; line-height: 1.5; color: var(--faint); text-align: center">Pour commencer : 5 commandes en cours au plus, jusqu\'à 3 commandes terminées.</div>',
        )
        + """
        </aside>
      </div>""",
    )
    + """

      """
    + iff(
        "showOpen",
        """<section class="ob-open tl-up"><div style="position: relative; min-width: 0"><div style="display: flex; align-items: center; gap: 16px">"""
        + SEAL(104, "BOUTIQUE OUVERTE · TRUSTLINKTN · OUVERTE ·")
        + """<div><div class="dp-k" style="color: var(--green)">C'EST FAIT</div><div style="margin-top: 4px; """
        + SG
        + """; font-size: 34px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.1">{{shopName}} est ouverte.</div></div></div>
          <p style="margin: 14px 0 0; max-width: 520px; font-size: 15px; line-height: 1.6; color: var(--muted)">Le rideau est levé : les acheteurs voient votre page et peuvent commander. Vous êtes prévenu à chaque commande, et vous avez 24 heures pour la confirmer.</p>
          <div style="display: flex; gap: 10px; flex-wrap: wrap; margin-top: 20px"><a href="store-desktop-owner.html" class="hm-go" style="display: inline-flex; align-items: center; height: 46px; padding: 0 22px; border-radius: 12px; """
        + SG
        + """; font-size: 15px; font-weight: 700; text-decoration: none">Voir ma page</a><a href="store-desktop-owner-posts.html" class="hm-ghost" style="display: inline-flex; align-items: center; height: 46px; padding: 0 18px; border-radius: 12px; font-size: 14px; text-decoration: none; """
        + GHOST
        + """">Publier ma première annonce</a><a href="dashboard-desktop.html" class="hm-ghost" style="display: inline-flex; align-items: center; height: 46px; padding: 0 18px; border-radius: 12px; font-size: 14px; text-decoration: none; """
        + GHOST
        + """">Aller à Ma boutique</a></div>
          <div style="display: inline-flex; align-items: center; gap: 14px; margin-top: 22px; padding: 12px 14px; border: 1px dashed var(--line-hi); border-radius: 18px"><span class="ob-qr" aria-hidden="true">"""
        + each("qr", "qc", '<i style="{{qc.style}}"></i>', 17)
        + """</span><span><span class="dp-k">À PARTAGER</span><span style="display: block; margin-top: 4px; """
        + MONO
        + """; font-size: 13px">trustlinktn.tn/<strong>{{slug}}</strong></span><button type="button" onClick="{{copyLink}}" class="sp-tool" style="margin-top: 8px; height: 30px">{{copyLabel}}</button></span></div>
        </div><div style="position: relative">"""
        + FRONT
        + """</div></section>
      <div style="display: flex; align-items: center; gap: 10px; margin-top: 26px"><span aria-hidden="true" class="sp-dot"></span><h2 class="dp-k" style="margin: 0">ET MAINTENANT : VOTRE PREMIÈRE COMMANDE</h2><span class="dp-rule"></span></div>
      <div class="ob-nexts">"""
        + each(
            "nexts",
            "nx",
            '<div class="ob-next"><span class="se-ico" aria-hidden="true" style="{{nx.ico}}">'
            + ico("nx.icon", 17)
            + '</span><span class="ob-hown" style="margin-top: 6px; color: var(--faint)">{{nx.n}}</span><span style="font-size: 15px; font-weight: 700">{{nx.k}}</span><span style="font-size: 13px; line-height: 1.5; color: var(--muted)">{{nx.v}}</span></div>',
            4,
        )
        + """</div>""",
    )
    + """
      """
    + WINDOW
    + """
    </main>

    """
)
