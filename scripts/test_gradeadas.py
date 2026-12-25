"""Tests of gradeadas.py (and of how sync.py keeps `gr`) without network: python3 scripts/test_gradeadas.py"""
import contextlib, io, json, os, sys, urllib.error, urllib.parse
from datetime import datetime, timedelta, timezone
from pathlib import Path

os.environ["SUPABASE_URL"] = "https://example.invalid"
os.environ["SUPABASE_SECRET_KEY"] = "sb_secret_fake"
sys.path.insert(0, str(Path(__file__).resolve().parent))
import sync as S  # noqa: E402
import gradeadas as G  # noqa: E402


def check(what, got, want):
    if got != want:
        sys.exit(f"MAL {what}: {got} (debería ser {want})")
    print("bien:", what)


DB, PATCHES, ASKED, API = {}, [], [], {}
HEAD = {"X-Calls-Used": "1", "X-Calls-Limit": "1000"}
S.users_with_cards = lambda: sorted(DB)
S.docs = lambda user, coll: json.loads(json.dumps(DB[user][coll]))


def fake_api(method, path, body=None, headers=None, raw=None, ctype="application/json"):
    PATCHES.append((method, path, body, headers))


class Resp(io.BytesIO):
    def __init__(self, data, headers):
        super().__init__(json.dumps(data).encode())
        self.headers = headers


def fake_open(req, timeout=0):
    cid = urllib.parse.unquote(req.full_url.rsplit("/", 1)[1])
    if "/api/sales/" in req.full_url:
        cid = "ventas " + cid.split("?")[0]
    if "/api/price-history/" in req.full_url:
        cid = "historia " + cid
    ASKED.append(cid)
    r = API.get(cid, 404)
    if isinstance(r, list):
        r = r.pop(0) if len(r) > 1 else r[0]
    if isinstance(r, int):
        raise urllib.error.HTTPError(req.full_url, r, "x", dict(HEAD), None)
    if isinstance(r, Exception):
        raise r
    if isinstance(r, tuple):
        return Resp(*r)
    return Resp(r, HEAD)


S.api, G.OPEN, G.PAUSE = fake_api, fake_open, 0
S.rp.to_eur = lambda v, cur: round(v / 2, 2)


def card(num, lang="Inglés", game="pk", **x):
    return {"name": "X", "setId": "s", "number": num, "lang": lang, "game": game, **x}


def doc(c, tp, value=1.0, **x):
    return {"ok": True, "trend": value, "tp": {"pid": tp}, "sig": S.sig(c), **x}


def user(*items):
    return {"cards": {f"c{i}": c for i, (c, _) in enumerate(items)},
            "prices": {f"c{i}": d for i, (_, d) in enumerate(items)}}


def one(num, pid, value=1.0, lang="Inglés", game="pk", dx=None, **cx):
    c = card(num, lang, game, **cx)
    return c, doc(c, pid, value, **(dx or {}))


def answer(pid, num, graded=None, name="Umbreon", **x):
    return {"name": f"{name} #{num}", "tcgplayer_id": str(pid), "page_url": "https://www.pokeinvest.io/card/a",
            "graded": [{"grader": "PSA", "grade": "10", "basis": "median", "median_usd": 100, "sales": 9,
                        "window_days": 14, "newest_sale": {"date": "2026-12-15", "usd": 1}}]
            if graded is None else graded, **x}


def run(db, api, key="pi_secret_fake"):
    DB.clear(), DB.update(db), API.clear(), API.update(api), PATCHES.clear(), ASKED.clear()
    os.environ["POKEINVEST_KEY"] = key
    out = io.StringIO()
    code = 0
    with contextlib.redirect_stdout(out):
        try:
            G.main()
        except SystemExit as e:
            code = e.code
    if key and key in out.getvalue() + str(code):
        sys.exit("MAL: se ha impreso la clave")
    return code


def saved():
    return {(urllib.parse.parse_qs(p[1].split("?")[1])["user_id"][0][3:],
             urllib.parse.parse_qs(p[1].split("?")[1])["id"][0][3:]): p[2]["data"]["gr"] for p in PATCHES}


db = {"u1": user(one("058/102", 1, 5), one("7", 2, lang="Japonés", dx={"pid": 5}), one("7", 3, game="rb"), one("7", 4, lang="Coreano"),
                 one("7", 5, lang="Chino"), one("TG05/TG30", 6, 50)),
      "u2": user(one("58", 1, 9, lang="Español"))}
check("sin clave: sale con 0 y no pide nada", (run(db, {}, key=""), ASKED, PATCHES), (0, [], []))
code = run(db, {"1": answer(1, "58"), "6": answer(6, "TG5")})
check("termina bien", code, 0)
check("una llamada por carta distinta, la más valiosa primero; asiáticas y otros juegos fuera", ASKED, ["6", "1"])
check("se guarda en los dos usuarios", sorted(saved()), [("u1", "c0"), ("u1", "c5"), ("u2", "c0")])
gr = saved()[("u1", "c0")]
check("filas en euros", gr["q"], [["PSA", "10", 50.0, 9, 14, "2026-12-15", "m"]])
check("página", gr["url"], "https://www.pokeinvest.io/card/a")
check("PATCH con el documento entero y return=minimal",
      (PATCHES[0][0], sorted(PATCHES[0][2]["data"]), PATCHES[0][3], "coll=eq.prices" in PATCHES[0][1]),
      ("PATCH", ["gr", "ok", "sig", "tp", "trend"], {"Prefer": "return=minimal"}, True))

check("números", [G.norm_num(x) for x in ("058", "SWSH145", "TG05", "tg5", "007/102")],
      ["58", "SWSH145", "TG5", "TG5", "7"])
run({"u": user(one("58", 1), one("59", 2), one("60", 3), one("61", 4))},
    {"1": answer(1, "59"), "2": answer(99, "59"), "3": {"name": "Sin número", "tcgplayer_id": "3"}})
check("otro número, otro producto, sin # y 404: vacíos", [g["q"] for g in saved().values()], [[], [], [], []])

rev = {"u": user(one("5", 7, reverse=True))}
others = [{"name": "Umbreon Reverse Holo #5", "pokeinvest_id": "pi_9"}, {"name": "Stamp", "pokeinvest_id": "pi_8"}]
second = {**answer(7, "5", name="Umbreon Reverse Holo"), "tcgplayer_id": None, "page_url": "https://evil.example/x"}
run(rev, {"7": answer(7, "5", other_printings=others), "pi_9": second})
check("reverse: segunda llamada por su id", ASKED, ["7", "pi_9"])
check("reverse: sus ventas, sin una dirección ajena", (len(saved()[("u", "c0")]["q"]), "url" in saved()[("u", "c0")]),
      (1, False))
run(rev, {"7": answer(7, "5", other_printings=others + [{"name": "reverse 2", "pokeinvest_id": "pi_7"}])})
check("dos versiones reverse: vacío", (saved()[("u", "c0")]["q"], ASKED), ([], ["7"]))
run(rev, {"7": answer(7, "5", other_printings=None)})
check("sin versión reverse: vacío", saved()[("u", "c0")]["q"], [])
run({"u": user(one("5", 7))}, {"7": answer(7, "5", name="Umbreon Reverse Holo")})
check("carta normal y respuesta reverse: vacío", saved()[("u", "c0")]["q"], [])


def g(grader, grade, usd, **x):
    return {"grader": grader, "grade": grade, "median_usd": usd, **x}


check("solo PSA y TAG, notas >= 7, precios válidos y en orden",
      [r[:3] for r in G.rows([g("TAG", "Pristine 10", 8), g("BGS", "10", 8), g("PSA", "6", 8), g("PSA", 8.5, 8),
                              g("PSA", "10", 8), g("PSA", "9", None), g("PSA", "9", float("inf")), g("PSA", "9", -1),
                              g("PSA", "9", "8"), g("PSA", "Authentic", 8), g("TAG", None, 8), None, "x"])],
      [["PSA", "10", 4.0], ["PSA", "8.5", 4.0], ["TAG", "Pristine 10", 4.0]])
check("campos null", G.rows([g("PSA", "9", 2, basis="last", sales=None, window_days=None, newest_sale=None)]),
      [["PSA", "9", 1.0, None, None, None, "l"]])
check("graded null", G.rows(None), [])
run({"u": user(one("5", 7))}, {"7": {"name": None, "tcgplayer_id": None, "graded": None}})
check("respuesta con nulos: vacío", saved()[("u", "c0")]["q"], [])

three = {"u": user(one("1", 1, 30), one("2", 2, 20), one("3", 3, 10))}
code = run(three, {"1": answer(1, "1"), "2": 429, "3": answer(3, "3")})
check("429 a media ejecución: sin error, para y guarda lo anterior", (code, ASKED, list(saved())),
      (0, ["1", "2"], [("u", "c0")]))
run(three, {"1": (answer(1, "1"), {"X-Calls-Used": "980", "X-Calls-Limit": "1000"})})
check("cupo casi gastado: se deja la reserva", (ASKED, len(PATCHES)), (["1"], 1))
code = run(three, {"1": 401})
check("401: error con aviso y sin más llamadas", (str(code).startswith("::warning::"), ASKED, PATCHES), (True, ["1"], []))
run(three, {"1": 500, "2": answer(2, "2"), "3": urllib.error.URLError("x")})
check("error: un reintento y se salta la carta", (ASKED, list(saved())), (["1", "1", "2", "3", "3"], [("u", "c1")]))
many = {"u": user(*[one(str(i), i, 100 - i) for i in range(1, 9)])}
code = run(many, {str(i): 503 for i in range(1, 9)})
check("5 fallos seguidos: para y sale con error", (str(code).startswith("::warning::"), len(ASKED)), (True, 10))

now = datetime.now(timezone.utc).isoformat()
old = lambda pid, d: {"at": f"2026-01-{d:02d}T00:00:00+00:00", "pid": pid, "v": G.VERSION, "q": []}
keep = G.NEW_MAX, G.OLD_MAX
G.NEW_MAX, G.OLD_MAX = 2, 1
run({"u": user(one("1", 1, 1), one("2", 2, 3), one("3", 3, 2), one("4", 4, dx={"gr": old(4, 9)}),
               one("5", 5, dx={"gr": old(5, 2)}), one("6", 6, dx={"gr": {"at": now, "pid": 6, "v": G.VERSION, "q": []}}))}, {})
check("tope de nuevas y antiguas (la más vieja primero); las recientes no se piden", ASKED, ["2", "3", "5"])
G.NEW_MAX, G.OLD_MAX = keep
fresh = {"at": now, "pid": 1, "pop": None, "q": [["PSA", "10", 1.0, 1, 14, None, "m"]]}
run({"u1": user(one("1", 1, dx={"gr": fresh})), "u2": user(one("1", 1))}, {})
check("copia lo ya consultado sin gastar llamada", (ASKED, saved()), ([], {("u2", "c0"): {**fresh, "tp": 1}}))

# Cards that came back empty with an older version
empty = {"at": now, "pid": 1, "q": []}
run({"u": user(one("1", 1, 5, dx={"gr": empty}), one("2", 2, 5, dx={"gr": {**empty, "pid": 2, "url": "https://x"}}),
               one("3", 3, 50, dx={"gr": {**empty, "pid": 3, "url": "https://x"}}))}, {})
check("vacías de antes: se repiten las no reconocidas y las caras", ASKED, ["3", "1"])

# CardTrader: right product when TCGdex has none or another card's
BPS = {7: {"id": 7, "tcg_player_id": 70, "card_market_ids": [700], "fixed_properties": {"collector_number": "BS 004"}},
       8: {"id": 8, "tcg_player_id": 80, "card_market_ids": [999], "fixed_properties": {"collector_number": "8"}}}
S.rp.ct_offers = lambda t, bp, lang: [{"expansion": {"id": 1}}] if bp in BPS else []
S.rp.ct_get = lambda t, path: list(BPS.values())
os.environ["CARDTRADER_TOKEN"] = "x"
ct = {"u": user(one("CC002", None, 185, dx={"bp": 7, "pid": 700}), one("CC020", 5, 19, setId="cel25cc", dx={"bp": 7, "pid": 700}),
                one("8", None, 9, dx={"bp": 8, "pid": 800}))}
run(ct, {"70": answer(70, "4")})
check("CardTrader da el producto y el número impreso", (sorted(set(ASKED)), {k: (v["pid"], v["tp"], len(v["q"])) for k, v in saved().items()}),
      (["70"], {("u", "c0"): (70, None, 1), ("u", "c1"): (70, 5, 1)}))
run(ct, {"70": answer(70, "5")})
check("si el número tampoco es el de CardTrader, vacío", [v["q"] for v in saved().values()], [[], []])
del os.environ["CARDTRADER_TOKEN"]

# Sales that PokeInvest sets aside
ago = lambda n: (datetime.now(timezone.utc) - timedelta(days=n)).date().isoformat()
sale = lambda t, usd, grade="10", **x: {"title": t, "price_usd": usd, "grader": "PSA", "grade": grade, "date": ago(20), **x}
T30 = "2026 Pokemon 30th Celebration Charizard 4/102 PSA 10"
api = {"1": answer(1, "4", [], "Charizard", pokeinvest_id="pi_9"),
       "ventas pi_9": {"sales": [sale(T30, 400), sale(T30, 420), sale(T30, 500), sale(T30, 9000, outlier=True),
                                 sale("1999 Pokemon Base Set Charizard 4/102 PSA 10 30th", 15000), sale("Charizard 4/102 PSA 10", 14000),
                                 sale("Celebrations 25th Charizard 4/102 PSA 10", 430), sale("30th Celebration Pikachu 4/102 PSA 10", 5),
                                 sale(T30, 170, "9"), sale(T30, 180, "9")]}}
run({"u": user(one("4/102", 1, 160, setId="30th-c"))}, api)
check("ventas apartadas: solo las de esta edición, y con tres o más", saved()[("u", "c0")]["q"],
      [["PSA", "10", 210.0, 3, 90, ago(20), "c"]])
api["ventas pi_9"]["sales"] += [sale(T30, 300, date=ago(2)) for _ in range(5)]
run({"u": user(one("4/102", 1, 160, setId="30th-c", dx={"gr": {"at": now, "pid": 1, "v": 2, "url": "x", "q": [["PSA", "10", 1, 3, 90, None, "c"]]}}))}, api)
check("ventas apartadas: manda lo más reciente, y se rehace la mediana antigua", saved()[("u", "c0")]["q"],
      [["PSA", "10", 150.0, 5, 14, ago(2), "c"]])
run({"u": user(one("4/102", 1, 5, setId="30th-c"))}, api)
check("carta barata: no gasta la segunda llamada", ASKED, ["1"])
run({"u": user(one("4/102", 1, 160, setId="base1"))}, api)
check("otro set con el mismo número: nada", saved()[("u", "c0")]["q"], [])

# PSA count and chart
point = lambda d, usd, basis="median": {"date": d, "price_usd": usd, "basis": basis}
full = answer(1, "1", pokeinvest_id="pi_1", population={"psa_10": 647, "psa_total": 849, "psa_last_updated": "2026-12-25"})
past = {"grades": {"PSA 10": [point("2026-11-08", 90), point("2026-11-01", 80), point("2026-10-01", 5, "last"), None],
                   "PSA 9": [point("2026-11-01", 20)], "CGC 10": [point("2026-11-01", 20)], "TAG 10": [point("x", 20)]}}
today = datetime.now(timezone.utc).date().isoformat()
run({"u": user(one("1", 1))}, {"1": full, "historia pi_1": past})
one_ = saved()[("u", "c0")]
check("copias en PSA 10, con su fecha", one_["pop"], [647, 849, "2026-12-25"])
check("historia: solo medianas de las notas del gráfico, en orden, y el punto de hoy", one_["h"],
      {"PSA 10": [["2026-11-01", 40.0], ["2026-11-08", 45.0], [today, 50.0]], "PSA 9": [["2026-11-01", 10.0]]})
aged = {**one_, "at": "2026-01-02T00:00:00+00:00", "h": {"PSA 10": [["2026-01-02", 7.0]]}}
run({"u": user(one("1", 1, dx={"gr": aged}))}, {"1": full})
check("al renovar solo se añade un punto, sin pedir la historia otra vez", (ASKED, saved()[("u", "c0")]["h"]),
      (["1"], {"PSA 10": [["2026-01-02", 7.0], [today, 50.0]]}))
before = {"at": now, "pid": 1, "v": G.VERSION, "q": fresh["q"]}
run({"u": user(one("1", 1, dx={"gr": before}), one("2", 2, dx={"gr": {**before, "pid": 2, "q": []}}))}, {"1": full, "historia pi_1": 404})
check("las guardadas antes se completan si tienen ventas; sin historia, empieza hoy", (ASKED, saved()[("u", "c0")]["h"]),
      (["1", "historia pi_1"], {"PSA 10": [[today, 50.0]]}))
run({"u": user(one("1", 1))}, {"1": full, "historia pi_1": 429})
check("cupo agotado en la historia: se guarda el precio", (len(saved()[("u", "c0")]["q"]), "h" in saved()[("u", "c0")]), (1, False))
check("recuentos sin sentido: nada", [G.population({"population": x}) for x in (None, {}, {"psa_10": 5, "psa_total": 2}, {"psa_10": 0, "psa_total": 0})],
      [None] * 4)
long = G.thin([[(datetime(2022, 1, 1) + timedelta(days=7 * i)).date().isoformat(), i] for i in range(200)])
check("gráfico largo: se aligera sin perder los extremos", (len(long), long[0][1], long[-1][1]), (G.POINTS, 0, 199))

# Japanese cards: their own product, never the English one that TCGdex gives
JP = {251260: {"id": 251260, "tcg_player_id": 90, "card_market_ids": [719472], "fixed_properties": {"collector_number": "031"}},
      403171: {"id": 403171, "tcg_player_id": 91, "card_market_ids": [900114], "fixed_properties": {"collector_number": "088"}}}
G._pka[""] = [(3387, ["031/165", "Nidoqueen", 719472, 251260]), (4690, ["088/076", "Kecleon", 900114, 403171]),
              (3387, ["032/165", "Nidoran", 1, 2])]
S.rp.ct_get = lambda t, path: list(JP.values())
os.environ["CARDTRADER_TOKEN"] = "x"
run({"u": user(one("031/165", 516004, lang="Japonés", setId="sv03.5", name="Nidoqueen", dx={"pid": 733626}),
               one("", None, lang="Japonés", setId="me06", name="Kecleon", cmId=900114, dx={"pid": 900114}),
               one("036/128", 696680, lang="Japonés", setId="30th", name="Pikachu", dx={"pid": 907643}))},
    {"90": answer(90, "31"), "91": answer(91, "88")})
check("japonesas: por su producto de Cardmarket o su número; la que no se puede asegurar, fuera",
      (sorted(ASKED), {k[1]: (v["pid"], v["tp"], len(v["q"])) for k, v in saved().items()}),
      (["90", "91"], {"c0": (90, 516004, 1), "c1": (91, None, 1)}))
del os.environ["CARDTRADER_TOKEN"]

S.rp.to_eur = lambda v, cur: None
code = run(three, {})
check("sin cambio de moneda: error y nada", (str(code).startswith("::warning::"), ASKED, PATCHES), (True, [], []))

# sync.price keeps gr while the card is the same
NEW = {}


def fake_main(src, dst, existing=None, imgdir=None):
    json.dump({"prices": {"c": dict(NEW)}, "imgs": {}}, open(dst, "w", encoding="utf8"))


S.rp.main = fake_main


def kept(new, before, c, pid=1):
    NEW.clear(), NEW.update(new)
    o = {"sig": S.sig(before), "gr": {"pid": pid, "q": []}}
    return "gr" in S.price("", {"c": c}, {"c": o}, pics=False)["prices"]["c"]


a = card("1")
check("sync: se conserva", kept({"tp": {"pid": 1}}, a, a), True)
check("sync: se conserva si falta el producto", kept({}, a, a), True)
check("sync: se quita si cambia la carta", kept({"tp": {"pid": 1}}, a, card("2")), False)
check("sync: se quita si cambia el producto", kept({"tp": {"pid": 2}}, a, a), False)
check("sync: se conserva con el producto de CardTrader", "gr" in (lambda: (NEW.clear(), NEW.update({"tp": {"pid": 5}}), S.price(
    "", {"c": a}, {"c": {"sig": S.sig(a), "gr": {"pid": 70, "tp": 5, "q": []}}}, pics=False))[2])()["prices"]["c"], True)
