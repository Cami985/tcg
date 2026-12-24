"""Price and picture of the cards whose price the page cannot ask TCGdex for live, so it can show cards the user does
not own. Refreshed every week by .github/workflows/catalogo.yml (no AI).

vendor/consulta/<setId>.json: {"at": date of the price guide, "c": {card id: [avg7, trend, avg30, low, cm, bp,
"picture file", foil, reverse, other]}}; trailing zeros and empty strings are dropped (the page reads them as 0).
cm = Cardmarket idProduct, bp = CardTrader blueprint. The picture is /uploads/blueprints/image/<bp>/<file> at
cardtrader.com (medium size: .../show_<file>). foil = the prices come from the foil columns (Riftbound, Dragon Ball).
reverse = price of the reverse holo (Pokémon). other = cheapest offer at CardTrader, only for cards without a sure product.

Sets: Riftbound (rb.js, guide 22), Dragon Ball (db.js, guide 13), Asian Pokémon (pka.js, guide 6) and the Pokémon cards
with a known Cardmarket product (PRINTED in cards.js) or a corrected one (vendor/cm-fix.json, see correcciones.py), guide 6,
plus every oversized card (set "jumbo"; its PRINTED rows carry the CardTrader blueprint and expansion). Needs CARDTRADER_TOKEN for pictures.
If a source fails or answers with much less than before, the files are left as they were and the script ends in error.
"""
import json, os, re, sys, threading, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "vendor" / "consulta"
GUIDE = "https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_%d.json"
CT = "https://api.cardtrader.com/api/v2/"
UA = {"User-Agent": "tcg-tracker"}
# Same list as in refresh_prices.py: Cardmarket products that CardTrader lists without a card_market_ids link.
RB_CT_EXTRA = {923947: 400787, 923946: 400788, 923945: 400789, 923944: 400790, 923943: 400791}
CT_PK_SETS = {"151c": 4010, "30th-c": 4679, "mep": 4280}  # Pokémon sets of cards.js whose pictures come from CardTrader
CT_PK_NUM = {"mep": "MEP"}   # of those, the ones that TCGdex prices: only the picture is saved, found by this code and the number
NEWEST = 40                  # older sets with a missing picture are not asked again every week


def get(url, headers=UA, tries=4):
    for i in range(tries):
        wait = 2 * (i + 1)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=90) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code != 429 and e.code < 500 or i == tries - 1:
                raise
            after = e.headers.get("Retry-After") or ""
            wait = min(int(after), 120) if after.isdigit() else wait
        except Exception:
            if i == tries - 1:
                raise
        time.sleep(wait)


_lock, _next, _bad_token = threading.Lock(), [0.0], threading.Event()


def ct_get(path):
    token = os.environ.get("CARDTRADER_TOKEN") or ""
    if not token or _bad_token.is_set():
        raise RuntimeError("Falta CARDTRADER_TOKEN o no es válido")
    with _lock:  # all threads together stay under 10 requests/second
        time.sleep(max(0, _next[0] - time.monotonic()))
        _next[0] = time.monotonic() + 0.13
    try:
        return get(CT + path, {**UA, "Authorization": "Bearer " + token})
    except urllib.error.HTTPError as e:
        if e.code == 401:
            _bad_token.set()
            raise RuntimeError("Falta CARDTRADER_TOKEN o no es válido")
        raise


def const(file, name):
    """The JSON literal of `const NAME=...` in a catalogue file."""
    text = (ROOT / file).read_text(encoding="utf8")
    m = re.search(r"const %s=" % name, text)
    if not m:
        raise RuntimeError(f"No encuentro {name} en {file}")
    return json.JSONDecoder().raw_decode(text, m.end())[0]


def prices(guide, cm, with_foil):
    """([avg7, trend, avg30, low], foil) of a Cardmarket product; 0 when there is no price."""
    g = guide.get(cm) or {}
    num = lambda k: round(g[k], 2) if (g.get(k) or 0) > 0 else 0
    out = [num(k) for k in ("avg7", "trend", "avg30", "low")]
    if with_foil and not any(num(k) for k in ("trend", "avg7", "avg30", "avg")):
        foil = [num(k + "-foil") for k in ("avg7", "trend", "avg30", "low")]
        if any(foil):
            foil[3] = foil[3] or out[3]
            return foil, 1
        out[3] = out[3] or num("low-foil")
    return out, 0


# ---- what each game needs: {setId: [(card id, cm, bp)]} and {setId: CardTrader expansion} ----

def riftbound():
    cards, printed = const("rb.js", "RB_CARDS"), const("rb.js", "RB_PRINTED")
    cm = lambda s, i: (printed.get(s, {}).get(i) or [None, 0])[1:2] or [0]
    return {s: [(r[0], cm(s, r[0])[0], 0) for r in rows] for s, rows in cards.items()}, {}


def dragonball():
    sets, cards = const("db.js", "DB_SETS"), const("db.js", "DB_CARDS")
    return ({s[0]: [(r[0], r[3], r[4]) for r in cards.get(s[0], [])] for s in sets},
            {s[0]: s[5] for s in sets})


def asian():
    sets, cards = const("pka.js", "PA_SETS"), const("pka.js", "PA_CARDS")
    return ({s[0]: [(r[0], r[2], r[3]) for r in cards.get(s[0], [])] for s in sets},
            {s[0]: s[5] for s in sets})


def pokemon():
    cards, printed = const("cards.js", "CARDS"), const("cards.js", "PRINTED")
    fix = json.loads((ROOT / "vendor" / "cm-fix.json").read_text(encoding="utf8"))["c"]
    out, jumbo = {}, ()
    for s, rows in cards.items():
        p, f = printed.get(s, {}), fix.get(s, {})
        if s == "jumbo":  # [number, Cardmarket product or 0, blueprint, expansion]: all of them
            out[s] = [(r[0], p[r[0]][1], p[r[0]][2]) for r in rows if r[0] in p]
            jumbo = tuple(sorted({p[r[0]][3] for r in rows if r[0] in p}))
            continue
        known = [(r[0], p[r[0]][1], 0) if len(p.get(r[0]) or []) > 1 and p[r[0]][1] else (r[0], *f[str(r[0])])
                 for r in rows if len(p.get(r[0]) or []) > 1 and p[r[0]][1] or str(r[0]) in f]
        if s in CT_PK_NUM:
            have = {k[0] for k in known}
            known += [(r[0], 0, 0) for r in rows if r[0] not in have]
        if known:
            out[s] = known
    exps = {s: e for s, e in CT_PK_SETS.items() if s in out}
    if jumbo:
        exps["jumbo"] = jumbo  # several expansions in one set
    return out, exps


# name, loader, price guide, foil columns
GAMES = [("Riftbound", riftbound, 22, True), ("Dragon Ball", dragonball, 13, True),
         ("Pokémon asiático", asian, 6, False), ("Pokémon (Cardmarket)", pokemon, 6, False)]


# ---- CardTrader pictures ----

def by_number(blueprints, code):
    """{printed number: blueprint} of the normal version of each promo («MEP 096»): no staff stamps, no jumbo cards."""
    out = {}
    for b in blueprints or []:
        m = re.search(r"\b%s ?(\d+)\b" % code, b.get("version") or "")
        if m and b.get("category_id") == 73 and "staff" not in b["version"].lower():
            out.setdefault(m[1], b["id"])
    return out


class Pictures:
    """Blueprints of the expansions asked to CardTrader, and the picture file name of each."""

    def __init__(self):
        self.files, self.bad, self.none = {}, set(), set()

    def add(self, b):
        bp = b["id"]
        im = b.get("image") if isinstance(b.get("image"), dict) else {}
        url = im.get("url")
        if not url:
            self.none.add(bp)
            return
        name = url.rsplit("/", 1)[-1]
        name = name[5:] if name.startswith("show_") else name
        base = f"/uploads/blueprints/image/{bp}/"
        if url == base + name and (im.get("show") or {}).get("url") == base + "show_" + name:
            self.files[bp] = name
        else:
            self.bad.add(bp)

    def export(self, expansions):
        """{expansion: blueprints or None if it failed}"""
        def one(e):
            try:
                return ct_get("blueprints/export?expansion_id=%s" % e) or []
            except Exception as x:
                print(f"ERROR CardTrader, expansión {e}: {x}", file=sys.stderr)
                return None
        expansions = list(expansions)
        with ThreadPoolExecutor(4) as ex:
            got = dict(zip(expansions, ex.map(one, expansions)))
        for bps in got.values():
            for b in bps or []:
                self.add(b)
        return got


def cheapest(bp):
    """Lowest offer in euros at CardTrader, of any language and condition; 0 if there is none."""
    try:
        offers = (ct_get("marketplace/products?blueprint_id=%s" % bp) or {}).get(str(bp)) or []
    except Exception as x:
        print(f"ERROR CardTrader, ofertas de {bp}: {x}", file=sys.stderr)
        return 0
    return min((o["price"]["cents"] / 100 for o in offers if o["price"].get("currency") == "EUR" and not o.get("graded")
                and (o.get("bundle_size") or 1) == 1 and not (o.get("properties_hash") or {}).get("altered")), default=0)


def old_file(sid):
    try:
        return json.loads((OUT / (sid + ".json")).read_text(encoding="utf8"))["c"]
    except (OSError, ValueError, KeyError):
        return None


def field(row, i, empty):
    return row[i] if row and len(row) > i else empty


def rb_blueprints(pics):
    """({cm idProduct: blueprint}, True if something failed)"""
    try:
        exps = [e["id"] for e in ct_get("expansions") or [] if e.get("game_id") == 22]
    except Exception as x:
        print(f"ERROR CardTrader, lista de expansiones: {x}", file=sys.stderr)
        return {}, True
    got = pics.export(exps)
    by_cm = {}
    for bps in got.values():
        for b in bps or []:
            for cm in b.get("card_market_ids") or []:
                by_cm[cm] = b["id"]
            for cm, bp in RB_CT_EXTRA.items():
                if bp == b["id"]:
                    by_cm[cm] = bp
    return by_cm, not exps or any(v is None for v in got.values())


def game(name, loader, guide, created, with_foil):
    """Writes the files of one game. Returns False if something failed."""
    sets, exps = loader()
    sets = {s: r for s, r in sets.items() if r and re.fullmatch(r"[A-Za-z0-9._-]+", s)}
    old = {s: old_file(s) for s in sets}
    priced = {s: {cid: prices(guide, cm, with_foil) for cid, cm, _ in rows} for s, rows in sets.items()}
    now = sum(any(p[0]) for v in priced.values() for p in v.values())
    before = sum(any(row[:4]) for v in old.values() if v for row in v.values())
    if not now or now < .8 * before:
        raise RuntimeError(f"la guía de precios trae muchos menos precios que antes ({now} frente a {before})")

    pics, ok, skip = Pictures(), True, set()
    rb = name == "Riftbound"
    if rb:
        by_cm, failed = rb_blueprints(pics)
        ok = not failed
        sets = {s: [(cid, cm, by_cm.get(cm, 0) or (field(((old[s] or {}).get(cid)), 5, 0) if failed else 0))
                    for cid, cm, _ in rows] for s, rows in sets.items()}
    elif name.startswith("Pokémon ("):
        # Blueprint and picture by Cardmarket id, or by printed number
        got = pics.export(dict.fromkeys(x for e in exps.values() for x in (e if isinstance(e, tuple) else [e])))
        for s, e in exps.items():
            if isinstance(e, tuple):  # jumbo: the blueprints are already known
                ok = ok and all(got[x] is not None for x in e)
                continue
            by_cm = {cm: b["id"] for b in got[e] or [] for cm in b.get("card_market_ids") or []}
            nums = by_number(got[e], CT_PK_NUM[s]) if s in CT_PK_NUM else {}
            keep = got[e] is None
            ok = ok and not keep
            sets[s] = [(cid, cm, by_cm.get(cm, 0) or nums.get(cid, 0) or (field((old[s] or {}).get(cid), 5, 0) if keep else 0))
                       for cid, cm, _ in sets[s]]
    else:
        newest = set(sorted((s for s in sets if exps.get(s)), key=lambda s: -exps[s])[:NEWEST])
        def missing(s):
            prev = old[s] or {}
            return any(bp and not (field(prev.get(cid), 5, 0) == bp and field(prev.get(cid), 6, ""))
                       for cid, _, bp in sets[s])
        ask = [s for s in sets if exps.get(s) and missing(s) and (s in newest or old[s] is None)]
        got = pics.export(exps[s] for s in ask)
        for s in ask:
            if got[exps[s]] is None:
                ok = False
                if old[s] is None:
                    skip.add(s)  # not written, so that it is asked again next time
        print(f"{name}: {len(ask)} expansiones pedidas a CardTrader")

    sizes = [0, 0, 0, 0]  # sets, cards, with price, with picture
    for s, rows in sets.items():
        if s in skip:
            continue
        out = {}
        for cid, cm, bp in rows:
            price, foil = priced[s][cid]
            prev = (old[s] or {}).get(cid)
            pic = ""
            if bp:
                if bp in pics.files:
                    pic = pics.files[bp]
                elif bp not in pics.bad and bp not in pics.none and field(prev, 5, 0) == bp:
                    pic = field(prev, 6, "")  # not asked this time, or the request failed
            row = price + [cm or 0, bp or 0, pic, foil]
            if name.startswith("Pokémon ("):
                g = guide.get(cm) or {}
                row += [round(next((g[k] for k in ("avg7-holo", "trend-holo") if (g.get(k) or 0) > 0), 0), 2),
                        cheapest(bp) if bp and not cm and s not in CT_PK_NUM else 0]
            if not (any(price) or cm or bp):
                continue
            while row and row[-1] in (0, ""):
                row.pop()
            out[cid] = row
            sizes[1] += 1
            sizes[2] += any(price)
            sizes[3] += bool(pic)
        if not out:
            continue
        sizes[0] += 1
        text = json.dumps({"at": created, "c": out}, ensure_ascii=False, separators=(",", ":")) + "\n"
        (OUT / (s + ".json")).write_text(text, encoding="utf8")
    print(f"{name}: {sizes[0]} sets, {sizes[1]} cartas, {sizes[2]} con precio, {sizes[3]} con imagen")
    used = {bp for rows in sets.values() for _, _, bp in rows if bp}
    if pics.files or pics.bad or pics.none:
        print(f"{name}: de las imágenes revisadas, {len(pics.bad & used)} no cumplen la regla del nombre "
              f"y {len(pics.none & used)} cartas no tienen imagen en CardTrader")
    return ok


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    guides, bad = {}, 0
    for name, loader, number, with_foil in GAMES:
        try:
            if number not in guides:
                try:
                    d = get(GUIDE % number)
                    guides[number] = ({x["idProduct"]: x for x in d["priceGuides"]}, d["createdAt"][:10])
                except Exception as e:
                    guides[number] = RuntimeError(f"no se pudo descargar la guía de precios {number}: {e}")
            if isinstance(guides[number], Exception):
                raise guides[number]
            if not game(name, loader, *guides[number], with_foil):
                bad += 1
        except Exception as e:
            bad += 1
            print(f"ERROR en {name}: {e}", file=sys.stderr)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
