"""Tests of the brake for incomplete Cardmarket price guides, without network: python3 scripts/test_precios.py"""
import os, sys
from pathlib import Path

os.environ["SUPABASE_URL"] = "https://example.invalid"
os.environ["SUPABASE_SECRET_KEY"] = "sb_secret_fake"
sys.path.insert(0, str(Path(__file__).resolve().parent))
import sync as S  # noqa: E402
rp = S.rp


def check(what, got, want):
    if got != want:
        sys.exit(f"MAL {what}: {got} (debería ser {want})")
    print("bien:", what)


GUIDE = {}
rp.warn = lambda *a: None
rp.fetch = lambda url: GUIDE.get("g")


def guide(rows, blank=0):
    GUIDE["g"] = {"createdAt": "x", "priceGuides": [{"idProduct": i, "trend": 1.0} for i in range(rows)]
                  + [{"idProduct": -i, "trend": 0} for i in range(blank)]}


def reset():
    rp.FAILED.clear()
    rp.SHORT.clear()


rp.GUIDE_MIN = {6: 10, 13: 10, 22: 10}
guide(12)
check("lista completa: se usa", (rp.price_guide(6) is GUIDE["g"], rp.FAILED, rp.SHORT), (True, set(), set()))
guide(5)
check("lista corta: no se usa", (rp.price_guide(6), len(rp.FAILED), rp.SHORT), (None, 1, {6}))
reset()
guide(5, blank=20)
check("lista larga pero sin precios: no se usa", (rp.price_guide(6), rp.SHORT), (None, {6}))
reset()
GUIDE["g"] = {}
check("archivo sin lista: no se usa", (rp.price_guide(6), rp.SHORT), (None, {6}))

CARD = {"name": "Pikachu", "setId": "base1", "number": "1", "lang": "Inglés", "qty": 2}
OLD = {"ok": True, "trend": 10.0, "sig": S.sig(CARD)}


def after(new, old=OLD, failed=True):
    rp.FAILED.clear()
    if failed:
        rp.FAILED.add("x")
    out = {"prices": {"a": new}, "ok": 0, "fail": 0, "total_trend": 0}
    S.keep_old({"a": CARD}, {"a": old}, out)
    return out["prices"]["a"], out["total_trend"]


check("sin precio por el fallo: conserva el anterior", after({"ok": False}), (OLD, 20.0))
other = {"ok": False, "key": "tp", "tp": {"eur": 3.0}}
check("no cambia Cardmarket por otra tienda", after(other), (OLD, 20.0))
check("si no ha fallado nada, vale lo nuevo", after(other, failed=False)[0], other)
fresh = {"ok": True, "trend": 11.0}
check("un precio nuevo de Cardmarket se guarda", after(fresh)[0], fresh)
check("carta cambiada: el precio anterior no vale", after({"ok": False}, {**OLD, "sig": "otra"})[0], {"ok": False})
print("Todo bien")
