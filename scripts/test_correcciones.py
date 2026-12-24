"""Tests of correcciones.py without network: python3 scripts/test_correcciones.py"""
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import correcciones as C  # noqa: E402


class Market(C.Cardmarket):
    def __init__(self, products):
        self.names = {i: {"idProduct": i, "name": n, "idExpansion": e} for i, n, e in products}
        self.priced = set(self.names)
        self.by_name = defaultdict(list)
        for i, p in self.names.items():
            self.by_name[p["idExpansion"], C.name_key(p["name"].split(" [")[0])].append(i)


def card(num, name, cm, attacks=(), tp=()):
    return {"num": num, "name": name, "cm": cm, "tp": set(tp), "attacks": {C.flat(a) for a in attacks}}


def blue(i, name, num, cms, tp=None):
    return {"id": i, "name": name, "fixed_properties": {"collector_number": num}, "card_market_ids": cms, "tcg_player_id": tp}


MARKET = Market([(1, "Charizard [Burning Energy | Scorching Whirlwind]", 9), (2, "Charizard [Tail Smash | Flamethrower]", 9),
                 (3, "Ledyba [Gnaw | Slam]", 9), (4, "Ledyba [Teary Eyes | Quick Turn]", 9), (5, "Unown [A] [Hidden Power]", 9),
                 (6, "Lugia LEGEND [Top]", 9), (7, "Lugia LEGEND [Elemental Blast | Bottom]", 9), (8, "Pikachu [Zap]", 9)])


def check(what, got, want):
    if got != want:
        sys.exit(f"MAL {what}: {got} (debería ser {want})")
    print("bien:", what)


check("tres cartas con el producto de una", C.review(
    {"6": card("6", "Charizard", 1, ["Burning Energy", "Scorching Whirlwind"], [61]),
     "39": card("39", "Charizard", 1, ["Tail Smash", "Flamethrower"], [62])},
    [blue(10, "Charizard", "006/165", [1], 61), blue(11, "Charizard", "039/165", [2], 62)], MARKET),
    {"6": [1, 10], "39": [2, 11]})
check("los ataques mandan sobre el número de la tienda", C.review(
    {"72": card("72", "Ledyba", 3, ["Teary Eyes", "Quick Turn"]), "73": card("73", "Ledyba", 4, ["Gnaw", "Slam"])},
    [blue(20, "Ledyba", "072/144", [3]), blue(21, "Ledyba", "073/144", [4])], MARKET), {"72": [4, 20], "73": [3, 21]})
check("las dos mitades de una LEGEND", C.review(
    {"113": card("113", "Lugia LEGEND", 6, ["Elemental Blast"]), "114": card("114", "Lugia LEGEND", 6, ["Elemental Blast"])},
    [blue(30, "Lugia LEGEND", "113", [6]), blue(31, "Lugia LEGEND", "114", [7])], MARKET), {"113": [6, 30], "114": [7, 31]})
check("sin forma de saberlo: 0, nunca el de otra", C.review(
    {"8": card("8", "Pikachu", 8, ["Zap"]), "8a": card("8a", "Pikachu", 8, ["Zap"])},
    [blue(40, "Pikachu", "8", [8]), blue(41, "Pikachu", "8a", [])], MARKET), {"8": [8, 40], "8a": [0, 41]})
check("una carta correcta no se toca", C.review(
    {"8": card("8", "Pikachu", 8, ["Zap"])}, [blue(40, "Pikachu", "008", [8])], MARKET), {})
check("nombres escritos de otra forma", [C.name_key(x) for x in ("Nidoran ♂", "Uxie LV.X", "Charizard ☆ δ", "Uxie Lv.55")],
      [C.name_key(x) for x in ("Nidoran [M]", "Uxie", "Charizard Star", "Uxie")])
