"""Pictures for the cards of the catalogue that would show an empty box: the ones TCGdex (Pokémon) or
vendor/consulta (the rest, see consulta.py) have no picture of. Every week, after consulta.py, in
.github/workflows/catalogo.yml (no AI). Needs CARDTRADER_TOKEN.

vendor/fotos.json: {"at": date, "c": {setId: {card id: picture}}}, read by fotoUrl() in index.html. A picture is
  "123/file.jpg"         CardTrader: /uploads/blueprints/image/123/show_file.jpg
  "es/sm/sm3.5/1"        TCGdex, in that language (without /low.webp or /high.webp)
and starts with "=" when it is the normal version of the same card (pre-release stamps, metal cards...), not this exact print.
TCGdex also lists some pictures that do not exist: every week those of the newest sets, a twelfth of the others and the
ones already replaced are tried («python -I scripts/fotos.py all» tries every one, about 10 minutes).
It is made again from scratch every time, so a card leaves the list when its usual source gets the picture.
If a source fails, the pictures already found with it are kept and the script ends in error.
"""
import json, re, sys, urllib.error, urllib.parse, urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from consulta import CT_PK_SETS, ROOT, UA, Pictures, const, field, get, old_file  # noqa: E402
from correcciones import SINGLES, name_key, number_key  # noqa: E402

OUT = ROOT / "vendor" / "fotos.json"
DEX = "https://assets.tcgdex.net/"
LANGS = ("en", "es", "fr", "it", "de", "pt")
# Sets whose cards CardTrader keeps in other expansions than the ones correcciones.py finds
MORE = {"xya": [1566, 1579, 1901, 1903, 1906, 1908], "xy8": [1470], "miscp": [1470]}
# Sets that CardTrader numbers in another way: only the name counts. Value: text of the versions that are of another set
BY_NAME = {"mfb": None, "miscp": None, "cel25cc": "/025"}
# The metal cards are in no source: normal card with the same artwork (same as ART_FROM in refresh_prices.py)
METAL = {"cel-4": "base1-4", "cel-58": "base1-58", "arc-122": "swsh9-122", "arc-123": "swsh9-123",
         "151-205": "sv03.5-205", "gre-106": "sv06-106"}
# Sets of cards.js whose pictures the page already takes from vendor/consulta
NEWEST, TURNS = 6, 12
PACKED = {*CT_PK_SETS, "jumbo"}
NOT_CARD = re.compile(r"jumbo|oversized|lenticular", re.I)
SPECIAL = re.compile(r"staff|stamp|prerelease|cosmos|cracked ice|reverse|sheen|\btop\b|error|winner", re.I)


def plain(name):
    return re.sub(r"^basic(?=.*energy)", "", name_key(name))


def closeness(a, b):
    """0 same name, 1 one starts with the other («Boss's Orders - Cyrus»), 2 same beginning (typos), None if they differ"""
    a, b = plain(a), plain(b)
    if not a or not b:
        return None
    if a == b:
        return 0
    if min(len(a), len(b)) >= 4:
        if a.startswith(b) or b.startswith(a):
            return 1
        if a[:4] == b[:4]:
            return 2
    return None


def numbers(b):
    """Every number a blueprint may be known by: «SM180p» in one field and «Prerelease SM180» in another."""
    words = re.findall(r"[^\s|]+", b.get("version") or "")
    return {number_key((b.get("fixed_properties") or {}).get("collector_number"))} | {number_key(w) for w in words}


def blueprint_of(cid, name, blueprints, by_name=False, skip=None):
    """CardTrader blueprint of a card among those with a picture: same number and name, the plainest version first."""
    num, best = number_key(urllib.parse.unquote(cid)), []
    for b in blueprints:
        version = b.get("version") or ""
        if b.get("category_id") != SINGLES or NOT_CARD.search(version) or skip and skip in version:
            continue
        near = closeness(name, b["name"])
        if near is None or (near and by_name and plain(name)[:6] != plain(b["name"])[:6]):
            continue
        if by_name or num in numbers(b):
            best.append((0, near, bool(SPECIAL.search(version)), len(version), b["id"]))
        elif near == 0 and re.fullmatch(r"SWSH\d+", num) and num[4:] in numbers(b):  # promo «SWSH074» listed as «74»
            best.append((1, near, bool(SPECIAL.search(version)), len(version), b["id"]))
    return min(best)[4] if best else None


def is_missing(path):
    """True only if TCGdex answers that this picture does not exist"""
    try:
        with urllib.request.urlopen(urllib.request.Request(DEX + path + "/low.webp", method="HEAD", headers=UA), timeout=20):
            return False
    except urllib.error.HTTPError as e:
        return e.code == 404
    except Exception:
        return False


def drop_missing(dex, cards, before):
    """Takes out of dex the pictures in English that do not exist."""
    newest = [s[0] for s in const("sets.js", "SETS") if s[0] in cards][:NEWEST]
    turn = date.today().isocalendar()[1] % TURNS
    ids = [f"{s}-{r[0]}" for i, (s, rows) in enumerate(cards.items()) for r in rows
           if "all" in sys.argv or s in newest or i % TURNS == turn or str(r[0]) in before.get(s, {})]
    ids = [i for i in ids if "en" in dex.get(i, {})]
    with ThreadPoolExecutor(16) as ex:
        gone = [i for i, m in zip(ids, ex.map(lambda i: is_missing(dex[i]["en"]), ids)) if m]
    for i in gone:
        del dex[i]["en"]
    print(f"TCGdex: {len(ids)} fotos probadas, {len(gone)} no existen" + (f" (p. ej. {', '.join(gone[:8])})" if gone else ""))


def pokemon(before):
    """({setId: {card id: picture}}, sets left as they were because CardTrader failed)"""
    cards, listed = const("cards.js", "CARDS"), json.loads((ROOT / "catalogo.json").read_text(encoding="utf8"))["imgs"]
    seen = json.loads((ROOT / "vendor" / "cm-fix.json").read_text(encoding="utf8"))["sets"]
    dex = {}
    for l in LANGS:
        for c in get(f"https://api.tcgdex.net/v2/{l}/cards"):
            if str(c.get("image") or "").startswith(DEX):
                dex.setdefault(c["id"], {})[l] = c["image"][len(DEX):]
    if sum("en" in v for v in dex.values()) < 15000:
        raise RuntimeError("TCGdex devuelve muchas menos cartas con imagen que antes")
    drop_missing(dex, cards, before)
    need = {}
    for s, rows in cards.items():
        have = old_file(s) or {}
        need[s] = [(str(r[0]), r[-1]) for r in rows if not (s in listed and "en" in dex.get(f"{s}-{r[0]}", {}))
                   and not (s in PACKED and field(have.get(str(r[0])), 6, ""))]
    need = {s: v for s, v in need.items() if v}
    where = {s: ([CT_PK_SETS[s]] if s in CT_PK_SETS else seen.get(s, [])) + MORE.get(s, []) for s in need}
    pics = Pictures()
    got = pics.export(sorted({e for v in where.values() for e in v}))
    out, failed, left = {}, set(), []
    for s, rows in need.items():
        if any(got[e] is None for e in where[s]):
            failed.add(s)
        usable = [b for e in where[s] for b in got[e] or [] if b["id"] in pics.files]
        for cid, name in rows:
            langs = dex.get(f"{s}-{cid}", {})
            art = dex.get(METAL.get(cid), {}).get("en") if s == "metal" else None
            bp = None if "en" in langs else blueprint_of(cid, name, usable, s in BY_NAME, BY_NAME.get(s))
            v = langs.get("en") or (f"{bp}/{pics.files[bp]}" if bp else next((langs[l] for l in LANGS if l in langs), "")) \
                or ("=" + art if art else "") or (before.get(s, {}).get(cid, "") if s in failed else "")
            if v:
                out.setdefault(s, {})[cid] = v
            else:
                left.append(f"{s} {cid}")
    return out, failed, left


def same_number(sets, name_of, code_of):
    """Cards without a picture of their own that have one in another print with the same number and name.
    sets: {setId: rows}; the pictures are the ones in vendor/consulta."""
    pool, empty, out, left = defaultdict(list), [], {}, []
    for s, rows in sets.items():
        have = old_file(s) or {}
        for r in rows:
            row = have.get(str(r[0]))
            if field(row, 6, ""):
                pool[code_of(s, r)].append((name_of(r), f"={row[5]}/{row[6]}"))
            else:
                empty.append((s, r))
    for s, r in empty:
        same = [(closeness(name_of(r), n), i, v) for i, (n, v) in enumerate(pool[code_of(s, r)])]
        same = [x for x in same if x[0] is not None]
        if same:
            out.setdefault(s, {})[str(r[0])] = min(same)[2]
        else:
            left.append(f"{s} {r[0]}")
    return out, set(), left


def riftbound(before):
    # «002-P», «139-MB-P» and «193b» are other prints of 002, 139 and 193; the name of the event goes in brackets
    return same_number(const("rb.js", "RB_CARDS"), lambda r: re.sub(r"\s*\(.*", "", r[1]),
                       lambda s, r: (s, re.match(r"\d*", r[0])[0] or r[0]))


def dragonball(before):
    return same_number(const("db.js", "DB_CARDS"), lambda r: r[1], lambda s, r: r[0].split("~")[0])


def asian(before):
    # Only numbers with the total («007/207»): without it the same number is another card in each set
    return same_number(const("pka.js", "PA_CARDS"), lambda r: r[1],
                       lambda s, r: r[0].split("~")[0] if "/" in r[0] else (s, r[0]))


def main():
    try:
        before = json.loads(OUT.read_text(encoding="utf8"))["c"]
    except (OSError, ValueError, KeyError):
        before = {}
    game = lambda s: "Riftbound" if s.startswith("rb-") else "Dragon Ball" if s.startswith("db-") \
        else "Pokémon asiático" if re.match(r"ct\d", s) else "Pokémon"
    out, bad = {}, 0
    for name, loader in (("Pokémon", pokemon), ("Riftbound", riftbound), ("Dragon Ball", dragonball), ("Pokémon asiático", asian)):
        try:
            found, failed, left = loader(before)
            bad += bool(failed)
        except Exception as e:
            bad += 1
            print(f"ERROR en {name}: {e}", file=sys.stderr)
            out.update({s: v for s, v in before.items() if game(s) == name})
            continue
        out.update(found)
        print(f"{name}: {sum(map(len, found.values()))} fotos encontradas; {len(left)} cartas siguen sin foto"
              + (f" (p. ej. {', '.join(left[:8])})" if left else ""))
    if out != before:
        text = json.dumps({"at": date.today().isoformat(), "c": dict(sorted(out.items()))}, ensure_ascii=False, separators=(",", ":"))
        OUT.write_text(text + "\n", encoding="utf8")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
