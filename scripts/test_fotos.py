"""Tests of fotos.py without network: python3 scripts/test_fotos.py"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fotos as F  # noqa: E402


def blue(i, name, num, version="", category=F.SINGLES):
    return {"id": i, "name": name, "version": version, "category_id": category, "fixed_properties": {"collector_number": num}}


BPS = [blue(1, "Bulbasaur", "SM198", "Non-Holo Promo | SM198 | Detective Pikachu Stamp"), blue(2, "Bulbasaur", "SM198", "Holo Promo | SM198"),
       blue(3, "Basic Grass Energy", "001", "001/198"), blue(4, "Pineco", "001", "001/198"),
       blue(5, "Boss's Orders - Cyrus", "SWSH251", "SWSH251"), blue(6, "Special Delivery Pikachu", "074", "74"),
       blue(7, "Stakataka", "SM180p", "Prerelease SM180"), blue(8, "Charizard ex", "196", "3D Lenticular Jumbo Oversized | SVP 196"),
       blue(9, "Unown [?]", "\xa0?/28", "Holo Rare | ?/28"), blue(10, "Reshiram", "002", "Holo Rare | 002/025"),
       blue(11, "Reshiram", "113/114", "Ultra Rare | 113/114"), blue(12, "Pikachu", "5", "Booster", category=69)]
find = lambda *a: F.blueprint_of(*a[:2], BPS, *a[2:])
assert find("SM198", "Bulbasaur") == 2, "la versión sin sello"
assert find("001", "Grass Energy") == 3, "la energía, no otra carta con el mismo número"
assert find("SWSH251", "Boss's Orders") == 5
assert find("SWSH074", "Special Delivery Pikachu") == 6
assert find("SM180", "Stakataka") == 7
assert find("196", "Charizard ex") is None, "las gigantes no valen"
assert find("%3F", "Unown") == 9
assert find("CC020", "Reshiram", True, "/025") == 11, "por nombre, sin confundir los dos sets"
assert find("5", "Pikachu") is None, "un sobre no es una carta"
assert find("198", "Bulbasaur") is None and find("SM198", "Ivysaur") is None
print("Todo correcto")
