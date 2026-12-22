"""Data files of the app views, refreshed every week by .github/workflows/catalogo.yml (no AI, no keys).

catalogo.json: {"sets": {set id: year}, "imgs": [sets with card pictures], "logos": [sets with logo]}  (TCGdex)
sellados.json: {"at": date, "p": [[product, name, type, set id or "", trend, from, "YYYY-MM"], ...]}    (Cardmarket's
               official list of non-single products and its price guide; Pokémon only)
If a source fails or answers with much less than before, its file is left as it was and the script ends in error.
"""
import collections, json, re, sys, unicodedata, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CM = "https://downloads.s3.cardmarket.com/productCatalog/"
DEX = "https://api.tcgdex.net/v2/en/sets/"
KIND = {"Pokémon Booster": "booster", "Pokémon Display": "display", "Pokémon Elite Trainer Boxes": "etb",
        "Pokémon Box Set": "box", "PCG Set": "box", "Pokémon Tins": "tin", "Pokémon Blisters": "blister",
        "Pokémon Theme Decks": "deck", "Pokémon Trainer Kits": "kit"}


def get(url):
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "tcg-tracker"}), timeout=90) as r:
                return json.load(r)
        except Exception as e:
            if i == 2:
                raise RuntimeError(f"{url}: {e}")


def old(name):
    try:
        return json.loads((ROOT / name).read_text(encoding="utf8"))
    except (OSError, ValueError):
        return {}


def save(name, data):
    (ROOT / name).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf8")


def sets():
    src = (ROOT / "sets.js").read_text(encoding="utf8")
    return json.loads(src[src.index("["):src.rindex("]") + 1])


def catalogo():
    known = {s["id"] for s in get(DEX.rstrip("/"))}
    ids = [s[0] for s in sets() if s[0] in known]
    with ThreadPoolExecutor(8) as ex:
        full = dict(zip(ids, ex.map(lambda i: get(DEX + i), ids)))
    before = old("catalogo.json")
    years = {**before.get("sets", {}), **{i: int(d["releaseDate"][:4]) for i, d in full.items() if d.get("releaseDate")}}
    imgs = [i for i, d in full.items() if d.get("cards") and all(c.get("image") for c in d["cards"][:3])]
    logos = [i for i, d in full.items() if d.get("logo")]
    if len(imgs) < .8 * len(before.get("imgs", [])):
        raise RuntimeError("TCGdex devuelve muchos menos sets con imágenes que antes")
    save("catalogo.json", {"sets": years, "imgs": imgs, "logos": logos})
    print(f"catalogo.json: {len(years)} años, {len(imgs)} sets con imágenes, {len(logos)} logos")


def sellados():
    fold = lambda s: re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower()).strip()
    names = sorted(((fold(s[2] or s[1]), s[0]) for s in sets()), key=lambda x: -len(x[0]))
    names = [x for x in names if len(x[0]) > 2]
    match = lambda n: next((i for k, i in names if n == k or n.startswith(k + " ")), "")
    lst = get(CM + "productList/products_nonsingles_6.json")
    guide = {g["idProduct"]: g for g in get(CM + "priceGuide/price_guide_6.json")["priceGuides"]}
    prods = [p for p in lst["products"] if p["categoryName"] in KIND]
    own = {p["idProduct"]: match(fold(p["name"])) for p in prods}
    # Products whose name does not say the set take the one most products of their Cardmarket expansion have
    votes = collections.defaultdict(collections.Counter)
    for p in prods:
        votes[p["idExpansion"]][own[p["idProduct"]]] += 1
    price = lambda v: round(v, 2) if v and v > 0 else None
    out = []
    for p in prods:
        sid, c = own[p["idProduct"]], votes[p["idExpansion"]]
        if not sid:
            top, n = max(((k, v) for k, v in c.items() if k), key=lambda x: x[1], default=("", 0))
            sid = top if n >= 3 and n > .6 * sum(c.values()) else ""
        g = guide.get(p["idProduct"], {})
        out.append([p["idProduct"], p["name"], KIND[p["categoryName"]], sid, price(g.get("trend")), price(g.get("low")), p["dateAdded"][:7]])
    if len(out) < .8 * len(old("sellados.json").get("p", [])):
        raise RuntimeError("Cardmarket devuelve muchos menos productos sellados que antes")
    out.sort(key=lambda x: (x[6], x[0]), reverse=True)
    save("sellados.json", {"at": lst["createdAt"][:10], "p": out})
    print(f"sellados.json: {len(out)} productos")


if __name__ == "__main__":
    bad = 0
    for f in (catalogo, sellados):
        try:
            f()
        except Exception as e:
            bad += 1
            print(f"ERROR en {f.__name__}: {e}", file=sys.stderr)
    sys.exit(1 if bad else 0)
