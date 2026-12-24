"""Which Cardmarket product is each Pokémon card, for the cards where TCGdex is wrong, ambiguous or has none (no AI).

TCGdex gives some cards the Cardmarket product of another card (the three Charizard of Expedition, the holo cards of
Aquapolis and Skyridge...), so their price was another card's. This compares it with two other sources:
  - CardTrader: printed number + name -> Cardmarket product (and the TCGplayer id, which TCGdex does have per card).
  - Cardmarket's own product list: the name includes the attacks, which must be those of the card.

vendor/cm-fix.json: {"at": date, "sets": {setId: [CardTrader expansions]}, "c": {setId: {card id: [cm, bp]}}}
cm = Cardmarket idProduct, or 0 when it cannot be known (then nobody should show a Cardmarket price for that card);
bp = CardTrader blueprint, or 0. Only cards that need it are listed: for the others TCGdex is right.
Read by refresh_prices.py, consulta.py and index.html.

Every week (catalogo.yml) it reviews the newest sets and a twelfth of the others. Usage:
  python -I scripts/correcciones.py [all | setId ...]      Needs CARDTRADER_TOKEN.
"""
import json, re, sys, unicodedata, urllib.error, urllib.parse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from consulta import CT_PK_SETS, GUIDE, ROOT, const, ct_get, get  # noqa: E402

OUT = ROOT / "vendor" / "cm-fix.json"
PRODUCTS = "https://downloads.s3.cardmarket.com/productCatalog/productList/products_singles_6.json"
CARD = "https://api.tcgdex.net/v2/en/cards/"
SINGLES = 73   # CardTrader category: Pokémon single cards
NEWEST, TURNS = 5, 12
# Words Cardmarket adds between the brackets that are not attacks
EXTRA = {"top", "bottom", "prime", "ecard", "ces", ""}


def flat(s):
    s = unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "", s)


def name_key(s):
    """Name without what each source writes its own way: level, star, delta, gender sign, brackets."""
    s = str(s or "").replace("♂", " M").replace("♀", " F").replace("[M]", " M").replace("[F]", " F")
    s = re.sub(r"\[[^\]]*\]|\([^)]*\)|[☆★δ]", "", s)
    return flat(re.sub(r"\bLv\.?\s?(\d+|X)\b|\bstar\b|\bdelta species\b", "", s, flags=re.I))


def number_key(n):
    n = str(n or "").split("/")[0].strip().upper()
    m = re.match(r"^([A-Z]*)0*(\d+)([A-Z]*)$", n)
    return "".join(m.groups()) if m else n


class Cardmarket:
    def __init__(self):
        self.names = {p["idProduct"]: p for p in get(PRODUCTS)["products"]}
        self.priced = {p["idProduct"] for p in get(GUIDE % 6)["priceGuides"]}
        if len(self.names) < 50000 or len(self.priced) < 50000:
            raise RuntimeError("las listas de Cardmarket llegan incompletas")
        self.by_name = defaultdict(list)
        for i, p in self.names.items():
            self.by_name[p["idExpansion"], name_key(p["name"].split(" [")[0])].append(i)

    def known(self, cm):
        return cm in self.names and cm in self.priced

    def expansion(self, cm):
        return (self.names.get(cm) or {}).get("idExpansion")

    def attacks(self, cm):
        m = re.search(r"\[(.*)\]\s*$", (self.names.get(cm) or {}).get("name", ""))
        return {flat(x) for x in m.group(1).split("|")} - EXTRA if m else set()


def read_card(tid):
    try:
        d = get(CARD + urllib.parse.quote(tid))
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
        raise
    return {"num": d.get("localId"), "name": d.get("name"),
            "cm": ((d.get("pricing") or {}).get("cardmarket") or {}).get("idProduct"),
            "tp": {(v.get("thirdParty") or {}).get("tcgplayer") for v in d.get("variants_detailed") or []} - {None},
            "attacks": {flat(a.get("name")) for a in (d.get("abilities") or []) + (d.get("attacks") or [])} - {""}}


def index(blueprints):
    """({Cardmarket product: expansions}, {(number, name): expansions}) of {expansion: blueprints}"""
    by_cm, by_num = defaultdict(set), defaultdict(set)
    for e, bps in blueprints.items():
        for b in bps:
            for cm in b.get("card_market_ids") or []:
                by_cm[cm].add(e)
            by_num[number_key((b.get("fixed_properties") or {}).get("collector_number")), name_key(b["name"])].add(e)
    return by_cm, by_num


def expansions_of(cards, by_cm, by_num):
    """CardTrader expansions of a set: those holding its products, or most of its numbers and names."""
    shared = Counter(c["cm"] for c in cards.values())
    p, n = Counter(), Counter()
    for c in cards.values():
        if c["cm"] and shared[c["cm"]] == 1:
            p.update(by_cm.get(c["cm"], ()))
        n.update(by_num.get((number_key(c["num"]), name_key(c["name"])), ()))
    return sorted({e for e, k in p.items() if k >= max(3, .1 * len(cards))}
                  | {e for e, k in n.items() if k >= max(4, .6 * len(cards))})


def review(cards, bps, market):
    """{card id: [cm, bp]} of the cards of one set whose TCGdex product is not to be used as it comes."""
    shared = Counter(c["cm"] for c in cards.values() if c["cm"])
    main = Counter(market.expansion(c["cm"]) for c in cards.values() if market.expansion(c["cm"])).most_common(1)
    main = main[0][0] if main else None
    by_num, by_tp = defaultdict(list), defaultdict(list)
    for b in bps:
        by_num[number_key((b.get("fixed_properties") or {}).get("collector_number"))].append(b)
        if b.get("tcg_player_id"):
            by_tp[b["tcg_player_id"]].append(b)
    out = {}
    for cid, c in cards.items():
        name, attacks = name_key(c["name"]), c["attacks"]
        same_num = [b for b in by_num[number_key(c["num"])] if name_key(b["name"]) == name] \
            or [b for b in by_num[number_key(c["num"])] if name_key(b["name"])[:4] == name[:4]]
        same_tp = [b for t in c["tp"] for b in by_tp[t] if name_key(b["name"]) == name]
        clash = lambda cm: bool(attacks and market.attacks(cm) and not attacks & market.attacks(cm))
        ids = lambda L: {cm for b in L for cm in b.get("card_market_ids") or [] if market.known(cm)}
        cm, unclear = 0, False
        for found in (ids(same_num) & ids(same_tp), ids(same_num), ids(same_tp)):
            found = {x for x in found if not clash(x)}
            for better in (lambda x: market.expansion(x) == main, lambda x: attacks and market.attacks(x) == attacks):
                if len(found) > 1:
                    found = {x for x in found if better(x)} or found
            if found:
                if len(found) > 1 and c["cm"] in found:  # two finishes of the same number: TCGdex already chose one
                    found = {c["cm"]}
                cm, unclear = (next(iter(found)), False) if len(found) == 1 else (0, True)
                break
        if not cm and not unclear and c["cm"] and clash(c["cm"]):
            # Only one product of the same name and expansion has the attacks of this card
            found = [x for x in market.by_name[main, name] if attacks & market.attacks(x) and x in market.priced]
            cm = found[0] if len(found) == 1 else 0
        bp = next((b["id"] for b in same_num + same_tp if cm and cm in (b.get("card_market_ids") or [])), 0) \
            or (same_num[0]["id"] if len(same_num) == 1 else 0)
        if cm and (cm != c["cm"] or shared[cm] > 1):
            out[cid] = [cm, bp]
        elif not cm and (shared[c["cm"]] > 1 or not c["cm"] and bp):
            out[cid] = [0, bp]
    return out


def singles(expansion):
    try:
        return [b for b in ct_get("blueprints/export?expansion_id=%s" % expansion) or [] if b.get("category_id") == SINGLES]
    except urllib.error.HTTPError as e:
        if e.code == 404:  # an expansion of the list that has been removed
            return []
        raise


def main(args):
    cat = {s: [str(r[0]) for r in rows] for s, rows in const("cards.js", "CARDS").items() if rows and s not in CT_PK_SETS and s not in ("metal", "jumbo")}
    try:
        old = json.loads(OUT.read_text(encoding="utf8"))
    except OSError:
        old = {"sets": {}, "c": {}}
    newest = [s[0] for s in const("sets.js", "SETS") if s[0] in cat][:NEWEST]  # SETS goes from newest to oldest
    turn = date.today().isocalendar()[1] % TURNS
    todo = list(cat) if args == ["all"] else args or [s for i, s in enumerate(cat) if s in newest or s not in old["sets"] or i % TURNS == turn]
    market = Cardmarket()

    exps = [e["id"] for e in ct_get("expansions") or [] if e.get("game_id") == 5]
    known = {e for v in old["sets"].values() for e in v}
    # A set never seen needs looking everywhere new; one already seen, only its own expansions
    ask = {e for s in todo for e in old["sets"].get(s, [])}
    if any(s not in old["sets"] for s in todo):
        ask |= {e for e in exps if not known or e > max(known) - 100}
    if args == ["all"]:
        ask = set(exps)
    with ThreadPoolExecutor(4) as ex:
        blueprints = dict(zip(sorted(ask), ex.map(singles, sorted(ask))))

    where = index(blueprints)
    bad, changes = 0, 0
    with ThreadPoolExecutor(24 if args == ["all"] else 8) as ex:
        for s in todo:
            try:
                got = dict(zip(cat[s], ex.map(lambda i: read_card(s + "-" + i), cat[s])))
            except Exception as e:
                bad += 1
                print(f"ERROR en {s}: {e}", file=sys.stderr)
                continue
            cards = {i: c for i, c in got.items() if c}
            found = expansions_of(cards, *where)
            if not cards or not found and s in old["sets"]:
                continue
            new, prev = review(cards, [b for e in found for b in blueprints[e]], market), old["c"].get(s, {})
            for cid, v in prev.items():
                # A correction already found is not lost because a source has stopped listing the card
                if v[0] and cid in cards and not new.get(cid, [cards[cid]["cm"]])[0]:
                    new[cid] = v
            changes += sum(new.get(k) != prev.get(k) for k in {*new, *prev})
            old["sets"][s] = found
            old["c"].pop(s, None)
            if new:
                old["c"][s] = new
    rows = [v for c in old["c"].values() for v in c.values()]
    if changes or not OUT.exists():
        data = {"at": date.today().isoformat(), "sets": dict(sorted(old["sets"].items())), "c": dict(sorted(old["c"].items()))}
        OUT.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf8")
    print(f"Correcciones: {len(todo)} sets revisados, {changes} cambios; en total {sum(1 for v in rows if v[0])} cartas "
          f"con su producto y {sum(1 for v in rows if not v[0])} sin poder asegurarlo")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main(sys.argv[1:])
