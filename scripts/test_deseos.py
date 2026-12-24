"""Tests of the wish list part of sync.py without network: python3 scripts/test_deseos.py"""
import json, os, sys
from pathlib import Path

os.environ["SUPABASE_URL"] = "https://example.invalid"
os.environ["SUPABASE_SECRET_KEY"] = "sb_secret_fake"
sys.path.insert(0, str(Path(__file__).resolve().parent))
import sync as S  # noqa: E402


def check(what, got, want):
    if got != want:
        sys.exit(f"MAL {what}: {got} (debería ser {want})")
    print("bien:", what)


def wish(user, num, **extra):
    data = {"name": "Pikachu", "setId": "base1", "setName": "Base", "number": num, "lang": "Inglés", "game": "pk",
            "cmId": "", **extra}
    return {"user_id": user, "id": "base1|" + num, "data": data, "price": None}


def priced(row):
    return S.sig({**row["data"], "cond": "NM", "qty": 1})


CALLS, ASKED, ROWS = [], [], []


def fake_api(method, path, body=None, headers=None, raw=None, ctype="application/json"):
    CALLS.append((method, path, body, headers))
    return ROWS if method == "GET" else None


def fake_main(src, dst, existing=None, imgdir=None):
    cards = json.load(open(src, encoding="utf8"))
    ASKED.append((cards, json.load(open(existing, encoding="utf8")), imgdir))
    json.dump({"prices": {c["id"]: {"ok": True, "trend": 2.5} for c in cards}, "ok": len(cards), "fail": 0, "imgs": {}},
              open(dst, "w", encoding="utf8"))


def no_upload(*a):
    sys.exit("MAL: se ha subido una imagen")


S.api, S.rp.main, S.upload = fake_api, fake_main, no_upload


def run(new, rows):
    ROWS[:] = rows
    CALLS.clear()
    ASKED.clear()
    return S.wishes(new)


done = wish("u1", "58", intruso="x")
done["price"] = {"ok": True, "sig": priced(done)}
check("completa: devuelve True", run(False, [done, wish("u2", "58")]), True)
cards, old, imgdir = ASKED[0]
check("sin imágenes", imgdir, None)
check("la misma carta de dos usuarios no se mezcla", [c["id"] for c in cards], ["u1 base1|58", "u2 base1|58"])
check("solo los datos de la carta, en NM y una copia",
      sorted(cards[0]), sorted(["id", "name", "setId", "setName", "number", "lang", "game", "cmId", "cond", "qty"]))
check("el precio anterior se pasa", list(old), ["u1 base1|58"])
patches = [c for c in CALLS if c[0] == "PATCH"]
check("cada PATCH va a su fila, con «|» codificado", [c[1] for c in patches],
      ["/rest/v1/deseos?user_id=eq.u1&id=eq.base1%7C58", "/rest/v1/deseos?user_id=eq.u2&id=eq.base1%7C58"])
check("solo se escribe el precio (nunca target)", [list(c[2]) for c in patches], [["price"], ["price"]])
check("el precio lleva su firma", patches[0][2]["price"]["sig"], priced(done))
check("return=minimal", patches[0][3], {"Prefer": "return=minimal"})
check("nunca se envía POST", sorted({c[0] for c in CALLS}), ["GET", "PATCH"])

same = wish("u1", "58")
same["sig"] = priced(same)
fresh = wish("u1", "4")
fresh["sig"] = None
check("--new: devuelve True", run(True, [same, fresh]), True)
check("--new: no vuelve a pedir la que ya tiene precio", [c["id"] for c in ASKED[0][0]], ["u1 base1|4"])
check("--new: la consulta pide solo la firma", "sig%3Aprice-%3E%3Esig" in CALLS[0][1], True)
check("--new sin nada pendiente: False", run(True, [same]), False)
check("--new sin nada pendiente: no calcula ni escribe", (ASKED, [c[0] for c in CALLS]), ([], ["GET"]))


def no_table(method, path, *a, **k):
    raise RuntimeError(f"{method} {path}: 404 b'{{\"code\":\"PGRST205\"}}'")


S.api = no_table
ASKED.clear()
check("tabla inexistente: no falla", (S.wishes(False), S.wishes(True), ASKED), (False, False, []))
