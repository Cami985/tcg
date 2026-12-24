"""Keeps the page's card catalogue up to date: sets.js and cards.js (Pokémon, from TCGdex), rb.js (Riftbound, from dotgg)
db.js (Dragon Ball Super Card Game, Masters and Fusion World, from CardTrader; needs CARDTRADER_TOKEN), pka.js
(Japanese and other Asian Pokémon sets, from CardTrader) and the set "jumbo" of sets.js and cards.js (oversized
Pokémon cards, from CardTrader).

Only ADDS: new sets and new cards of existing sets. Nothing already in the files is changed or removed, so the
hand-made fixes (Spanish names, special numbering in PRINTED, Riftbound collections) are kept.
Pokémon TCG Pocket (the mobile game, series "tcgp") is left out on purpose.
A new set is only added once TCGdex lists its cards: an empty set would be useless in the page.
"rc" (Radiant Collection) is left out: its cards RC1-RC25 are already part of Legendary Treasures (bw11).

Usage: python scripts/catalogo.py     (prints what it added; writes the files only if something changed)
"""
import json, os, re, sys, time, unicodedata, urllib.request, urllib.error
from collections import Counter
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TCGDEX = "https://api.tcgdex.net/v2/"
RB_API = "https://api.dotgg.gg/cgfw/getcards?game=riftbound&mode=indexed"
UA = {"User-Agent": "Mozilla/5.0 (catalogo de coleccion TCG)"}
J = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))


def get(url, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if i == tries - 1:
                raise
        except Exception:
            if i == tries - 1:
                raise
        time.sleep(2 * (i + 1))


def block(text, name, opener, closer):
    """Returns (start, end) of the JSON literal of `const NAME=...;` in text."""
    m = re.search(r"const %s=" % name, text)
    if not m:
        raise RuntimeError(f"No encuentro {name}")
    start = m.end()
    assert text[start] == opener
    depth, i, instr = 0, start, False
    while i < len(text):
        ch = text[i]
        if instr:
            if ch == "\\":
                i += 1
            elif ch == '"':
                instr = False
        elif ch == '"':
            instr = True
        elif ch == opener:
            depth += 1
        elif ch == closer:
            depth -= 1
            if depth == 0:
                return start, i + 1
        i += 1
    raise RuntimeError(f"{name} sin cerrar")


def load(text, name, opener, closer):
    a, b = block(text, name, opener, closer)
    return json.loads(text[a:b]), (a, b)


# Sets never added: their cards are already in another set.
SKIP = {"rc"}


def pokemon(added):
    sp, cp = ROOT / "sets.js", ROOT / "cards.js"
    stext, ctext = sp.read_text(encoding="utf8"), cp.read_text(encoding="utf8")
    SETS, sspan = load(stext, "SETS", "[", "]")
    CARDS, cspan = load(ctext, "CARDS", "{", "}")
    known = {s[0] for s in SETS}
    dates, new_sets = {}, []
    for meta in get(TCGDEX + "en/sets") or []:
        sid = meta["id"]
        en = get(TCGDEX + "en/sets/" + sid)
        if not en or (en.get("serie") or {}).get("id") == "tcgp" or sid in SKIP:
            continue
        es = get(TCGDEX + "es/sets/" + sid) or {}
        dates[sid] = en.get("releaseDate") or ""
        if sid not in known and not en.get("cards"):
            continue  # TCGdex knows the set but not its cards yet: try again next week
        if sid not in known:
            name_es, name_en = es.get("name") or en["name"], en["name"]
            new_sets.append([sid, name_es, name_en if name_es != name_en else "",
                             (en.get("serie") or {}).get("name") or "", (en.get("cardCount") or {}).get("official") or 0])
        es_names = {c["localId"]: c["name"] for c in es.get("cards") or []}
        have = {r[0] for r in CARDS.get(sid, [])}
        rows = []
        for c in en.get("cards") or []:
            lid = c["localId"]
            if lid in have:
                continue
            n_es, n_en = es_names.get(lid) or c["name"], c["name"]
            rows.append([lid, n_es] + ([n_en] if n_es != n_en else []))
        if rows:
            CARDS.setdefault(sid, []).extend(rows)
            added.append(f"Pokémon · {sid}: {len(rows)} carta(s) nueva(s)")
        time.sleep(0.05)
    if not new_sets and not any(a.startswith("Pokémon") for a in added):
        return False
    # New sets go in release order (newest first), before the first older set already in the list.
    for s in sorted(new_sets, key=lambda s: dates.get(s[0], "")):
        d = dates.get(s[0], "")
        pos = next((i for i, x in enumerate(SETS) if dates.get(x[0], "") and dates[x[0]] <= d), 0)
        SETS.insert(pos, s)
        added.append(f"Pokémon · set nuevo: {s[1]} ({s[0]})")
    sp.write_text(stext[:sspan[0]] + J(SETS) + stext[sspan[1]:], encoding="utf8")
    cp.write_text(ctext[:cspan[0]] + J(CARDS) + ctext[cspan[1]:], encoding="utf8")
    return True


RARITY = {"Common": "Común", "Uncommon": "Infrecuente", "Rare": "Rara", "Epic": "Épica", "Showcase": "Showcase", "Promo": "Promo"}


def riftbound(added):
    p = ROOT / "rb.js"
    text = p.read_text(encoding="utf8")
    RS, sspan = load(text, "RB_SETS", "[", "]")
    RC, cspan = load(text, "RB_CARDS", "{", "}")
    RP, pspan = load(text, "RB_PRINTED", "{", "}")
    d = get(RB_API) or {"names": [], "data": []}
    rows = [dict(zip(d["names"], r)) for r in d["data"]]
    have = {x[0] for v in RP.values() for x in v.values()}
    # Learn from the current file: printed prefix -> set, whether a set keys cards by full code, rarity in Spanish.
    pre, full_key, rar = {}, {}, {}
    for sid, v in RP.items():
        for lid, x in v.items():
            pre.setdefault(x[0].split("-")[0], sid)
            full_key[sid] = full_key.get(sid, False) or lid == x[0]
    by_code = {x[0]: (sid, lid) for sid, v in RP.items() for lid, x in v.items()}
    for r in rows:
        if r["id"] in by_code:
            sid, lid = by_code[r["id"]]
            es = next((c[2] for c in RC.get(sid, []) if c[0] == lid), None)
            if es:
                rar.setdefault((r.get("rarity"), r.get("promo")), es)
    names = {s[1].lower(): s[0] for s in RS} | {s[2].lower(): s[0] for s in RS if s[2]}
    count = 0
    for r in rows:
        code = r["id"]
        if code in have:
            continue
        prefix = code.split("-")[0]
        sid = pre.get(prefix) or names.get(str(r.get("set_name") or "").lower())
        if not sid:
            sid = "rb-" + re.sub(r"[^a-z0-9]", "", prefix.lower())
            RS.insert(0, [sid, r.get("set_name") or prefix, "", "Riftbound", 0])
            pre[prefix] = sid
            names[str(r.get("set_name") or "").lower()] = sid
            added.append(f"Riftbound · set nuevo: {r.get('set_name')} ({sid})")
        lid = code if full_key.get(sid) else code[len(prefix) + 1:]
        if any(c[0] == lid for c in RC.get(sid, [])):
            continue
        rarity = "Promo" if str(r.get("promo")) == "1" else rar.get((r.get("rarity"), r.get("promo"))) or RARITY.get(r.get("rarity"), r.get("rarity") or "")
        RC.setdefault(sid, []).append([lid, r.get("name") or code, rarity])
        cm = int(r["cmid"]) if str(r.get("cmid") or "").isdigit() else None
        RP.setdefault(sid, {})[lid] = [code, cm] if cm else [code]
        have.add(code)
        count += 1
    if not count:
        return False
    added.append(f"Riftbound: {count} carta(s) nueva(s)")
    # Replace from the end so earlier offsets stay valid.
    for (a, b), val in sorted([(sspan, RS), (cspan, RC), (pspan, RP)], key=lambda t: -t[0][0]):
        text = text[:a] + J(val) + text[b:]
    p.write_text(text, encoding="utf8")
    return True


CT = "https://api.cardtrader.com/api/v2/"
DB_HEAD = """// Dragon Ball Super Card Game catalogue (Masters and Fusion World), from CardTrader, with Cardmarket product ids.
// Generated by scripts/catalogo.py (only adds). It is big, so the page loads it only when it is needed (loadDb in index.html).
// DB_SETS: [setId, name, "", series, cards, CardTrader expansion]. DB_CARDS[setId]: [id, name, rarity (index in DB_R),
// Cardmarket product or 0, CardTrader blueprint]. The printed number is the id up to "~" (variants of one number get ~1, ~2...).
"""


def ct_get(path):
    tok = os.environ.get("CARDTRADER_TOKEN") or ""
    for i in range(3):
        try:
            req = urllib.request.Request(CT + path, headers={**UA, "Authorization": "Bearer " + tok})
            with urllib.request.urlopen(req, timeout=90) as r:
                time.sleep(0.15)  # under 10 requests/second
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 401:
                raise RuntimeError("Falta CARDTRADER_TOKEN o no es válido")
            if i == 2:
                raise
        except Exception:
            if i == 2:
                raise
        time.sleep(2 * (i + 1))


def db_series(e):
    """Fusion World (2024-) or Masters (the original game)."""
    code, name = str(e.get("code") or "").lower(), str(e.get("name") or "")
    fw = "fusion world" in name.lower() or re.match(r"^(fb|fs|fp|sb|e\d|st0|2nd)", code)
    return "Dragon Ball · Fusion World" if fw else "Dragon Ball · Masters"


def dragonball(added):
    p = ROOT / "db.js"
    if p.exists():
        text = p.read_text(encoding="utf8")
        S, _ = load(text, "DB_SETS", "[", "]")
        C, _ = load(text, "DB_CARDS", "{", "}")
        R, _ = load(text, "DB_R", "[", "]")
    else:
        S, C, R = [], {}, []
    known = {s[0]: s for s in S}
    exps = sorted((e for e in (ct_get("expansions") or []) if e.get("game_id") == 9), key=lambda e: -e["id"])
    new_sets, count = [], 0
    for e in exps:
        sid = "db-" + re.sub(r"[^a-z0-9]", "", str(e.get("code") or e["id"]).lower())
        bps = [b for b in (ct_get("blueprints/export?expansion_id=%s" % e["id"]) or [])
               if (b.get("fixed_properties") or {}).get("collector_number")]
        if not bps:
            continue  # sealed products only
        rows = C.setdefault(sid, [])
        have_bp = {r[4] for r in rows}
        used = {r[0] for r in rows}
        for b in sorted(bps, key=lambda b: (b["fixed_properties"]["collector_number"], b["id"])):
            if b["id"] in have_bp:
                continue
            code = str(b["fixed_properties"]["collector_number"]).strip()
            lid, n = code, 0
            while lid in used:
                n += 1
                lid = "%s~%d" % (code, n)
            used.add(lid)
            rar = str(b["fixed_properties"].get("dragonball_rarity") or "")
            if rar not in R:
                R.append(rar)
            cm = (b.get("card_market_ids") or [0])[0] or 0
            rows.append([lid, b["name"], R.index(rar), cm, b["id"]])
            count += 1
        if sid not in known:
            entry = [sid, e["name"], "", db_series(e), len(rows), e["id"]]
            known[sid] = entry
            new_sets.append(entry)
        else:
            known[sid][4] = len(rows)
    if not count and not new_sets:
        return False
    S = [s for s in S] + [s for s in new_sets]
    order = {e["id"]: i for i, e in enumerate(exps)}
    S.sort(key=lambda s: order.get(s[5], 10 ** 6))  # newest CardTrader expansion first
    for s in new_sets:
        added.append(f"Dragon Ball · set nuevo: {s[1]} ({s[0]})")
    added.append(f"Dragon Ball: {count} carta(s) nueva(s)")
    p.write_text(DB_HEAD + "const DB_R=" + J(R) + ";\nconst DB_SETS=" + J(S) + ";\nconst DB_CARDS=" + J(C) + ";\n",
                 encoding="utf8")
    return True


PA_HEAD = """// Pokémon sets that are not in TCGdex's English list: Japanese and other Asian sets (Japanese, Korean, Chinese,
// Thai, Indonesian prints) and a few French-only ones, from CardTrader, with Cardmarket product ids.
// Generated by scripts/catalogo.py (only adds). It is big, so the page loads it only when adding or editing a card (loadPa).
// PA_SETS: [setId ("ct" + CardTrader expansion), name, "", series, cards, CardTrader expansion, default language].
// PA_CARDS[setId]: [printed number, name, Cardmarket product or 0, CardTrader blueprint] ("~1", "~2"... after the
// number when several cards share it). PA_SKIP: CardTrader expansions already checked that are not for this file
// (English sets, which come from TCGdex, sealed products only, or sets added by hand like "151c").
"""
# Language of a set (CardTrader code) -> series shown in the page and the language preselected in the form.
PA_LANG = {"jp": ("Japón", "Japonés"), "kr": ("Corea", "Coreano"), "zh-CN": ("China", "Chino"), "zh-TW": ("China", "Chino"),
           "id": ("Indonesia y Tailandia", "Inglés"), "th": ("Indonesia y Tailandia", "Inglés"), "fr": ("Francia", "Francés")}
PA_HAND = {4010}  # Collect 151 (Simplified Chinese): set "151c" in sets.js/cards.js
PA_NEW = 25       # newest Asian sets checked every week for new cards


def ct_offer_langs(bps):
    """Languages of the copies for sale of a few cards (for sets whose cards do not say their language)."""
    langs = {}
    for b in bps[:3]:
        r = ct_get("marketplace/products?blueprint_id=%s" % b["id"]) or {}
        for o in r.get(str(b["id"])) or []:
            l = (o.get("properties_hash") or {}).get("pokemon_language")
            langs[l] = langs.get(l, 0) + 1
        if sum(langs.values()) >= 5:
            break
    return langs


def pa_lang(e, bps):
    """Language of a CardTrader Pokémon expansion, or None if it is an English one (those come from TCGdex)."""
    langs, fixed = set(), set()
    for b in bps:
        for prop in b.get("editable_properties") or []:
            if prop.get("name") == "pokemon_language":
                langs |= set(prop.get("possible_values") or [])
        if (b.get("fixed_properties") or {}).get("pokemon_language"):
            fixed.add(b["fixed_properties"]["pokemon_language"])
    if "en" in langs or "en" in fixed:
        return None
    if langs == {"fr"}:
        return "fr"
    if "jp" in langs:
        return "jp"
    if langs or fixed:
        return sorted(langs | fixed)[0]
    off = ct_offer_langs(bps)
    top = max(off, key=off.get) if off else None
    if top == "en":
        return None
    if top:
        return top
    n = (str(e.get("name")) + " " + str(e.get("code"))).lower()
    return "fr" if "french" in n else "kr" if "korean" in n else "id" if ("thailand" in n or "asian" in n) \
        else "zh-CN" if re.match(r"^(cs|svp-c)", str(e.get("code") or "")) else "jp"


def asia(added):
    p = ROOT / "pka.js"
    if p.exists():
        text = p.read_text(encoding="utf8")
        S, _ = load(text, "PA_SETS", "[", "]")
        C, _ = load(text, "PA_CARDS", "{", "}")
        K, _ = load(text, "PA_SKIP", "[", "]")
    else:
        S, C, K = [], {}, []
    known = {s[5]: s for s in S}
    skip = set(K) | PA_HAND
    exps = sorted((e for e in (ct_get("expansions") or []) if e.get("game_id") == 5), key=lambda e: -e["id"])
    recent = {s[5] for s in sorted(S, key=lambda s: -s[5])[:PA_NEW]}
    new_sets, count = [], 0
    for e in exps:
        if e["id"] in skip or (e["id"] in known and e["id"] not in recent):
            continue
        bps = [b for b in (ct_get("blueprints/export?expansion_id=%s" % e["id"]) or [])
               if b.get("category_id") == 73 and (b.get("fixed_properties") or {}).get("collector_number")]
        if e["id"] not in known:
            lang = pa_lang(e, bps) if bps else None
            if not lang:
                skip.add(e["id"])
                continue
        sid = "ct%d" % e["id"]
        rows = C.setdefault(sid, [])
        have_bp = {r[3] for r in rows}
        used = {r[0] for r in rows}
        num = lambda b: (lambda m: m.group(0) if m else str(b["fixed_properties"]["collector_number"]).strip())(
            re.search(r"\b\d+/\d+\b", str(b.get("version") or "")))
        for b in sorted(bps, key=lambda b: (str(b["fixed_properties"]["collector_number"]).zfill(4), b["id"])):
            if b["id"] in have_bp:
                continue
            code = num(b)
            lid, n = code, 0
            while lid in used:
                n += 1
                lid = "%s~%d" % (code, n)
            used.add(lid)
            rows.append([lid, b["name"], (b.get("card_market_ids") or [0])[0] or 0, b["id"]])
            count += 1
        if e["id"] not in known:
            series, deflang = PA_LANG.get(lang, ("Japón", "Japonés"))
            entry = [sid, e["name"], "", series, len(rows), e["id"], deflang]
            known[e["id"]] = entry
            new_sets.append(entry)
        else:
            known[e["id"]][4] = len(rows)
    K2 = sorted(skip - PA_HAND)
    if not count and not new_sets and K2 == sorted(K):
        return False
    S = sorted(known.values(), key=lambda s: -s[5])  # newest CardTrader expansion first
    for s in new_sets:
        added.append(f"Pokémon (Asia) · set nuevo: {s[1]} ({s[3]})")
    if count:
        added.append(f"Pokémon (Asia): {count} carta(s) nueva(s)")
    p.write_text(PA_HEAD + "const PA_SETS=" + J(S) + ";\nconst PA_CARDS=" + J(C) + ";\nconst PA_SKIP=" + J(K2) + ";\n",
                 encoding="utf8")
    return True


# Oversized ("jumbo") Pokémon cards: a set of our own with the cards of CardTrader's category "Pokémon Oversized".
# CARDS.jumbo: [id, name, English name if different]; PRINTED.jumbo: {id: [printed number, Cardmarket product or 0,
# CardTrader blueprint, CardTrader expansion]}. Each one has its own Cardmarket product, not the normal card's.
JUMBO_CATEGORY = 78
JUMBO_SINGLES = "https://downloads.s3.cardmarket.com/productCatalog/productList/products_singles_6.json"
# Products CardTrader does not link, {blueprint: product}: TCGdex marks them with size "jumbo"
JUMBO_CM = {231180: 583684, 323831: 866036, 414872: 885517}
# Printed numbers that CardTrader has wrong, {blueprint: number} (checked in TCGdex or in the picture)
JUMBO_NUM = {268605: "067", 323065: "05", 258420: "25"}
# Promo sets, newest first: (setId, prefix of their numbers, Cardmarket expansion)
JUMBO_PROMOS = [("mep", "MEP", 6232), ("svp", "SVP", 5241), ("swshp", "SWSH", 2916), ("smp", "SM", 1757),
                ("xyp", "XY", 1612), ("bwp", "BW", 1611), ("dpp", "DP", 1609)]
JUMBO_NEWEST, JUMBO_TURNS = 40, 12  # expansions checked every week: the newest ones and a twelfth of the others


def jumbo_number(b):
    """Printed number of a jumbo blueprint, or "" (years and the 3 of «3D» are not numbers)."""
    if b["id"] in JUMBO_NUM:
        return JUMBO_NUM[b["id"]]
    cn = str((b.get("fixed_properties") or {}).get("collector_number") or "").split("/")[0]
    for text in (str(b.get("version") or ""), cn):
        m = re.search(r"(?<!\d)\d{1,3}[a-z]?(?![\dA-Za-z])", re.sub(r"\b(?:(?:19|20)\d\d|3D)\b", " ", text))
        if m:
            return m[0]
    return ""


def jumbo_extra(version):
    """What tells a print apart in CardTrader's version («BEAMS», «Winner»...), without numbers and set codes."""
    out = []
    for part in str(version or "").split("|"):
        t = re.sub(r"\b3D Lenticular\b", "3D", part)
        t = re.sub(r"\b(?:Jumbo|Oversized)\b", " ", t, flags=re.I)
        t = re.sub(r"\b(?:XY-P|SM-P|S-P|SVP|MEP|TWM|SM|XY)(?=\s?\d|\b)", " ", t)
        t = re.sub(r"(?<![\w.])(?!(?:19|20)\d\d\b)\d+[a-z]?(?!\w)|/", " ", t)
        t = " ".join(t.split())
        if t and t not in out:
            out.append(t)
    return ", ".join(out)


def jumbo_key(name):
    """A name to compare: «MGarchomp EX» is «M Garchomp EX», without level, «δ», «[C]», accents, spaces or signs."""
    t = re.sub(r"\bLv\.? ?\d+|\[C\]|δ", " ", str(name), flags=re.I)
    return re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFD", t).lower())


def jumbo_same(name, number):
    """(name, number) as the page compares them: two cards must never share it."""
    return (" ".join(unicodedata.normalize("NFD", name.lower().replace("’", "").replace("'", "")).split()),
            re.sub(r"^([a-z]*)0+(?=\d)", r"\1", number.split("/")[0].lower()))


def jumbo_promo(cards, name, number, expansion):
    """(setId, prefix, row of CARDS or None) of the promo set a jumbo card belongs to, or None. The Cardmarket
    expansion of its product decides; without one, the only promo set with a card of that number and name."""
    n = re.match(r"\d+", number)
    if expansion and expansion not in {p[2] for p in JUMBO_PROMOS}:
        return None
    found = []
    for sid, prefix, exp in JUMBO_PROMOS:
        if expansion and exp != expansion:
            continue
        rows = [r for r in cards.get(sid, []) if n and jumbo_key(r[-1]) == jumbo_key(name)
                and int((re.search(r"\d+", r[0]) or [-1])[0]) == int(n[0])]
        if rows or expansion:
            exact = [r for r in rows if r[0].lower().endswith(number.lower())]
            found.append((sid, prefix, (exact or rows or [None])[0]))
    return found[0] if len(found) == 1 else None


def jumbo_cards(bps, cards, products, exp_names, taken):
    """New rows [(CARDS row, PRINTED value)] of the jumbo blueprints bps = [(expansion, blueprint)].
    products: {Cardmarket product: its expansion}; taken: [(CARDS row, PRINTED value)] already saved."""
    spanish = {}
    for sid, rows in cards.items():
        if sid not in ("jumbo", "metal"):
            for r in rows:
                spanish.setdefault(r[-1].lower(), set()).add(r[1])
    new = []
    for e, b in bps:
        cm = (b.get("card_market_ids") or [0])[0] or JUMBO_CM.get(b["id"], 0)
        number = jumbo_number(b)
        name = re.sub(r"^M(?=[A-Z][a-z])", "M ", " ".join(str(b["name"]).split()))  # CardTrader: «MBlaziken EX»
        promo = jumbo_promo(cards, name, number, products.get(cm)) if number else None
        if promo:
            sid, prefix, row = promo
            lid = row[0] if row else number
            lid = prefix + lid if lid[:1].isdigit() else lid
            shown, es, en = lid, row[1] if row else name, row[-1] if row else name
            group = (JUMBO_PROMOS.index(next(p for p in JUMBO_PROMOS if p[0] == sid)), "")
        else:
            lid, shown = number or "b%d" % b["id"], number or "Sin número"
            names = spanish.get(name.lower()) or ()
            es, en = next(iter(names)) if len(names) == 1 else name, name
            group = (len(JUMBO_PROMOS), jumbo_key(en))
        extra = jumbo_extra(b.get("version"))
        new.append({"es": es, "en": en, "extra": [extra] if extra else [], "lid": lid, "shown": shown[:20],
                    "value": [cm, b["id"], e], "order": (group, jumbo_number(b).zfill(4), b["id"])})
    new.sort(key=lambda c: c["order"])

    def title(c, key, more=()):
        extra = [re.sub(r"\bwinner\b", "ganador", x, flags=re.I) if key == "es" else x for x in c["extra"]] + list(more)
        tail = "".join(" (%s)" % x for x in extra)
        return c[key][:max(0, 80 - len(tail))] + tail

    keys = lambda es, en, shown: {jumbo_same(es, shown), jumbo_same(en, shown)}
    used = set().union(*(keys(r[1], r[-1], p[0]) for r, p in taken)) if taken else set()
    count = Counter(k for c in new for k in keys(title(c, "es"), title(c, "en"), c["shown"]))
    for c in [c for c in new if any(count[k] > 1 or k in used for k in keys(title(c, "es"), title(c, "en"), c["shown"]))]:
        c["extra"].append(exp_names.get(c["value"][2], str(c["value"][2])))
    ids = {r[0] for r, _ in taken}
    out = []
    for c in new:
        es, en, n = title(c, "es"), title(c, "en"), 1
        while keys(es, en, c["shown"]) & used:
            n += 1
            es, en = title(c, "es", ["versión %d" % n]), title(c, "en", ["versión %d" % n])
        used |= keys(es, en, c["shown"])
        lid, k = c["lid"], 0
        while lid in ids:
            k += 1
            lid = "%s~%d" % (c["lid"], k)
        ids.add(lid)
        out.append(([lid, es] + ([en] if en != es else []), [c["shown"], *c["value"]]))
    return out


def jumbo_blueprints(expansion):
    try:
        return [b for b in ct_get("blueprints/export?expansion_id=%s" % expansion) or []
                if b.get("category_id") == JUMBO_CATEGORY and "metal" not in str(b.get("version") or "").lower()]
    except urllib.error.HTTPError as e:
        if e.code == 404:  # an expansion of the list that has been removed
            return []
        raise


def jumbo(added):
    sp, cp = ROOT / "sets.js", ROOT / "cards.js"
    stext, ctext = sp.read_text(encoding="utf8"), cp.read_text(encoding="utf8")
    SETS, sspan = load(stext, "SETS", "[", "]")
    CARDS, cspan = load(ctext, "CARDS", "{", "}")
    PRINTED, pspan = load(ctext, "PRINTED", "{", "}")
    rows, printed = CARDS.get("jumbo", []), PRINTED.get("jumbo", {})
    exps = {e["id"]: e["name"] for e in ct_get("expansions") or [] if e.get("game_id") == 5}
    ask = sorted(exps)
    if rows:  # the expansions that have them, the newest ones and, each week, a twelfth of the rest
        turn = date.today().isocalendar()[1] % JUMBO_TURNS
        near = {v[3] for v in printed.values()} | set(ask[-JUMBO_NEWEST:])
        ask = [e for i, e in enumerate(ask) if e in near or i % JUMBO_TURNS == turn]
    have = {v[2] for v in printed.values()}
    bps = [(e, b) for e in ask for b in jumbo_blueprints(e) if b["id"] not in have]
    if not bps:
        return False
    products = {p["idProduct"]: p["idExpansion"] for p in (get(JUMBO_SINGLES) or {}).get("products") or []}
    if not products:
        raise RuntimeError("Cardmarket no ha dado la lista de productos")
    new = jumbo_cards(bps, CARDS, products, exps, [(r, printed[r[0]]) for r in rows])
    CARDS["jumbo"] = rows + [r for r, _ in new]
    PRINTED["jumbo"] = {**printed, **{r[0]: p for r, p in new}}
    entry = next((s for s in SETS if s[0] == "jumbo"), None)
    if not entry:
        entry = ["jumbo", "Cartas jumbo (tamaño grande)", "Jumbo cards", "Jumbo", 0]
        SETS.append(entry)
        added.append("Pokémon · set nuevo: %s (jumbo)" % entry[1])
    entry[4] = len(CARDS["jumbo"])
    added.append(f"Cartas jumbo: {len(new)} carta(s) nueva(s)")
    sp.write_text(stext[:sspan[0]] + J(SETS) + stext[sspan[1]:], encoding="utf8")
    # Replace from the end so earlier offsets stay valid.
    for (a, b), val in sorted([(cspan, CARDS), (pspan, PRINTED)], key=lambda t: -t[0][0]):
        ctext = ctext[:a] + J(val) + ctext[b:]
    cp.write_text(ctext, encoding="utf8")
    return True


if __name__ == "__main__":
    added = []
    changed = False
    failed = []
    for part in (pokemon, riftbound, dragonball, asia, jumbo):
        try:
            changed = part(added) or changed
        except Exception as e:  # one source down must not block the other
            print(f"Aviso: {part.__name__} no se pudo actualizar: {e}", file=sys.stderr)
            failed.append(part.__name__)
    print("\n".join(added) if added else "El catálogo ya estaba al día.")
    if failed:
        print("Partes con error: " + ", ".join(failed), file=sys.stderr)
        sys.exit(1)  # job goes red, but the parts that worked were already written
