"""Template pieces shared by the settings page and the store page for what the set-up asks: store type, shop hashtags,
the real shop (address, hours, Maps link). Self-contained (no import from st_tpl, which imports this file)."""

PIN = (
    "M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"
)
X = "M6 6l12 12M18 6L6 18"
MONO = "font-family: 'JetBrains Mono', monospace"


def iff(cond, body, ph="false"):
    return '<sc-if value="{{%s}}" hint-placeholder-val="{{%s}}">%s</sc-if>' % (cond, ph, body)


def each(lst, name, body, n=3):
    return '<sc-for list="{{%s}}" as="%s" hint-placeholder-count="%d">%s</sc-for>' % (
        lst,
        name,
        n,
        body,
    )


def svg(d, w=15, sw="2.2"):
    return (
        '<svg width="%d" height="%d" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="%s" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="%s"></path></svg>'
        % (w, w, sw, d)
    )


LAB = lambda t: '<div class="dp-k" style="margin: 16px 0 7px">%s</div>' % t

# settings > Boutique: the same three things as in the set-up, editable later
ENSEIGNE = iff(
    "b.ens",
    """<div class="se-blk"><div class="se-bh"><span class="dp-k" style="flex: 1; color: var(--text)">L'ENSEIGNE ET LE MAGASIN</span>"""
    + iff("b.ensJust", '<span class="se-stp">enregistré</span>')
    + """<a class="tl-link" href="store-desktop-owner.html">Voir sur ma page</a></div>
              <div class="dp-k" style="margin-bottom: 7px">TYPE DE BOUTIQUE</div><div class="sp-seg" role="group">"""
    + each(
        "ens.types",
        "et",
        '<button type="button" aria-pressed="{{et.on}}" onClick="{{et.pick}}">{{et.label}}</button>',
        4,
    )
    + """</div>
              """
    + LAB("HASHTAGS DE LA BOUTIQUE · {{ens.tagCount}}")
    + """<div style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center">"""
    + each(
        "ens.tags",
        "eg",
        '<span class="sp-htag" style="font-size: 13px; cursor: default">{{eg.t}}<button type="button" onClick="{{eg.drop}}" aria-label="Retirer {{eg.t}}" style="display: flex; padding: 2px; border: 0; background: transparent; color: inherit; opacity: .6; cursor: pointer">'
        + svg(X, 10, "3")
        + "</button></span>",
        3,
    )
    + iff(
        "ens.canTag",
        '<span style="display: inline-flex; gap: 6px"><input class="sp-in" type="text" value="{{ens.draft}}" onChange="{{ens.onDraft}}" onKeyDown="{{ens.key}}" maxlength="24" placeholder="#votre mot" aria-label="Ajouter un hashtag" style="width: 150px; padding: 7px 10px; font-size: 13px; '
        + MONO
        + '"><button type="button" class="sp-tool" onClick="{{ens.add}}" style="height: auto">Ajouter</button></span>',
        "true",
    )
    + """</div><div style="margin-top: 6px; font-size: 12px; color: var(--faint)">Cinq au plus. Un acheteur qui cherche ce mot dans le Marché trouve aussi votre boutique.</div>
              """
    + LAB("UN MAGASIN OÙ L'ON PEUT VENIR ?")
    + """<div class="sp-seg" role="group">"""
    + each(
        "ens.placeSeg",
        "ep",
        '<button type="button" aria-pressed="{{ep.on}}" onClick="{{ep.pick}}">{{ep.label}}</button>',
        2,
    )
    + """</div>
              """
    + iff(
        "ens.hasPlace",
        """<div class="tl-up" style="margin-top: 10px; padding: 14px; border: 1px solid var(--line-hi); border-radius: 16px; background: var(--input)"><div style="display: grid; grid-template-columns: minmax(0, 1fr) 170px; gap: 10px"><label><span class="dp-k">ADRESSE</span><input class="sp-in" type="text" value="{{ens.addr}}" onChange="{{ens.onAddr}}" placeholder="Rue, numéro, ville" aria-label="Adresse du magasin" style="margin-top: 5px"></label><label><span class="dp-k">GOUVERNORAT</span><input class="sp-in" type="text" value="{{ens.gov}}" onChange="{{ens.onGov}}" aria-label="Gouvernorat du magasin" style="margin-top: 5px"></label></div>
                <div class="dp-k" style="margin: 12px 0 7px">HORAIRES</div><div style="display: flex; gap: 6px; flex-wrap: wrap">"""
        + each(
            "ens.hours",
            "eh",
            '<button type="button" class="sp-chipb" style="height: 30px" aria-pressed="{{eh.on}}" onClick="{{eh.pick}}">{{eh.label}}</button>',
            4,
        )
        + '''</div>
                <div class="dp-k" style="margin: 12px 0 7px">LIEN GOOGLE MAPS</div><div style="display: flex; align-items: center; gap: 8px"><input class="sp-in" type="url" value="{{ens.maps}}" onChange="{{ens.onMaps}}" placeholder="Collez le lien : maps.app.goo.gl/…" aria-label="Lien Google Maps" style="'''
        + MONO
        + """; font-size: 13px"><span class="hm-chip" style="color: {{ens.mapsColor}}; white-space: nowrap">{{ens.mapsMsg}}</span></div>
                <div style="margin-top: 8px; font-size: 12px; color: var(--faint)">Sur votre page : la carte « Le magasin », avec « Copier le lien Maps » et « Ouvrir dans Maps ». L'adresse est indiquée comme déclarée par la boutique.</div></div>""",
        "true",
    )
    + """
            </div>""",
    "true",
)

# store page > Infos: the real shop, in a wide row
INFOS_PLACE = iff(
    "place.has",
    """<section class="sp-box"><div style="display: flex; align-items: center; gap: 8px"><div class="dp-k" style="flex: 1">LE MAGASIN</div><span style="display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 700; color: var(--green)"><span aria-hidden="true" class="sp-pulse"></span>{{place.today}}</span></div>
            <div style="display: grid; grid-template-columns: 200px minmax(0, 1fr) 190px; gap: 18px; align-items: center; margin-top: 10px"><div class="sp-mapt" aria-hidden="true" style="margin-top: 0"><span class="sp-pin">"""
    + svg(PIN, 17)
    + """</span></div>
              <div style="min-width: 0"><div style="font-size: 15px; font-weight: 700">{{place.addr}}</div><div style="font-size: 13px; color: var(--muted)">{{place.gov}} · {{place.hours}}</div><div style="display: grid; grid-template-columns: repeat(7, 34px); gap: 4px; margin-top: 10px">"""
    + each("place.days", "pd", '<span style="{{pd.style}}">{{pd.d}}</span>', 7)
    + """</div></div>
              <div style="display: flex; flex-direction: column; gap: 8px"><button type="button" class="sp-tool" onClick="{{place.copy}}" style="height: 36px; justify-content: center; color: var(--text)">{{place.copyLabel}}</button><button type="button" class="sp-tool" onClick="{{place.go}}" style="height: 36px; justify-content: center; color: var(--text)">{{place.goLabel}}</button></div></div>
            <div style="display: flex; align-items: center; gap: 8px; margin-top: 10px"><span style="flex: 1; font-size: 11.5px; color: var(--faint)">Adresse déclarée par la boutique.</span>"""
    + iff(
        "place.mine",
        '<a class="tl-link tl-plain" href="settings-desktop-store-shop.html" style="font-size: 12px">Modifier</a>',
    )
    + """</div></section>""",
    "true",
) + iff(
    "place.none",
    '<section class="sp-box"><div class="dp-k">LE MAGASIN</div><p style="margin: 8px 0 0; font-size: 14px; line-height: 1.55; color: var(--muted)">Boutique en ligne seulement : pas de magasin où venir.</p></section>',
)

# an upload control: a real file picker under a label
UPCSS = ".ob-up{position:relative;overflow:hidden;cursor:pointer}\n.ob-up input[type=file]{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;font-size:0}\n.ob-up:focus-within{outline:2px solid var(--text);outline-offset:2px}\n"
IMG = "M4 5h16v14H4zM4 16l4.5-4.5 4 4 3-3L20 17M9 9.5h.01"
