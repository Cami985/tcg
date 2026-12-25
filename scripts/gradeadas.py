"""Sale prices of graded cards (PSA and TAG) from PokeInvest, written to each card's price document as `gr`.

Env: SUPABASE_URL, SUPABASE_SECRET_KEY, POKEINVEST_KEY (without it nothing is done), CARDTRADER_TOKEN (optional: it
identifies the cards that TCGdex gives without TCGplayer product, or with another card's one).
Usage: python scripts/gradeadas.py
Their terms forbid publishing or passing on the raw data: it is never stored in a file of the repository.
The log is public: only counts are printed, never the key, users or cards.
"""
import json, math, os, re, statistics, sys, time, urllib.error, urllib.parse, urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import sync as S

API = "https://www.pokeinvest.io/api/prices/"
SALES = "https://www.pokeinvest.io/api/sales/"
HISTORY = "https://www.pokeinvest.io/api/price-history/"
SITE = "https://www.pokeinvest.io/"
NEW_MAX = 300    # calls per run for cards never asked (the free key allows 1,000 a month)
BACK_MAX = 300   # calls per run to complete results saved before the PSA count and the history existed
OLD_MAX = 20     # calls per run to refresh old results
OLD_DAYS = 30
RESERVE = 20     # calls of the monthly quota left unused
MAX_FAILS = 5    # failed cards in a row before giving up
PAUSE = 0.3
JAPANESE = "Japonés"
NO_DATA = {"Coreano", "Chino"}  # they are in PokeInvest without TCGplayer product (no safe way to tell them) and without sales
# English sets whose Japanese edition has the same numbers: {set: its CardTrader expansion in pka.js}. Not the 30th
# anniversary one: its Japanese numbers are other cards.
SAME_NUMBERS = {"sv03.5": 3387}
# Japanese promos that CardTrader has without TCGplayer product, checked by hand: {Cardmarket product: TCGplayer product}
PROMOS = {839259: 649586}  # Pikachu 020/M-P
TRACKED = (("PSA", "10"), ("PSA", "9"), ("TAG", "10"))  # grades with a chart
POINTS = 40      # points kept in each chart: the page downloads them all
GRADERS = ("PSA", "TAG")
VERSION = 3      # raise it to ask again for the cards that came back empty or with a median of ours
HELD_MIN = 20    # euros: from this value on, a card without graded prices is also looked for in the sales they set aside
HELD_DAYS = 90
HELD_SALES = 3   # fewer sales than this give no price
HELD_SPANS = (14, 30, HELD_DAYS)  # the shortest one with HELD_ENOUGH sales is used, so that the price is today's
HELD_ENOUGH = 5
# Listings that are never a single genuine graded copy of the card
BAD_TITLE = re.compile(r"\b(lot|proxy|custom|replica|metal|gold plated|jumbo|1999|shadowless|unlimited|1st edition|japanese|"
                       r"korean|chinese|celebrations|25th|read)\b", re.I)


class Stop(Exception):
    """No more calls in this run (quota)."""


class Spent(Exception):
    """No more calls in this phase (new or old cards)."""


class Failed(Exception):
    """This card could not be read: it keeps what it had."""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None  # the key header must never travel to another address


OPEN = urllib.request.build_opener(NoRedirect).open


class Client:
    def __init__(self, key):
        self.key, self.calls, self.left, self.full = key, 0, 0, False

    def get(self, cid, base=API, query=""):
        """The card's JSON, or None if PokeInvest does not have it."""
        if self.full:
            raise Stop
        if self.left <= 0:
            raise Spent
        self.left -= 1
        req = urllib.request.Request(base + urllib.parse.quote(str(cid), safe="") + query,
                                     headers={"X-API-Key": self.key, "User-Agent": "tcg-price-sync"})
        for attempt in (0, 1):
            time.sleep(PAUSE)
            self.calls += 1
            try:
                with OPEN(req, timeout=30) as r:
                    self.quota(r.headers)
                    data = json.load(r)
                if not isinstance(data, dict):
                    raise Failed
                return data
            except urllib.error.HTTPError as e:
                if e.code == 429:
                    self.full = True
                    raise Stop
                if e.code == 401:
                    sys.exit("::warning::Precios gradeados: la clave de PokeInvest no es válida (POKEINVEST_KEY)")
                self.quota(e.headers)
                if e.code == 404:
                    return None
                if e.code < 500 or attempt:
                    raise Failed
            except (OSError, ValueError):  # network, timeout, broken answer
                if attempt:
                    raise Failed
            if self.full:
                raise Failed

    def quota(self, headers):
        try:
            if int(headers.get("X-Calls-Used")) >= int(headers.get("X-Calls-Limit")) - RESERVE:
                self.full = True
        except (TypeError, ValueError):
            pass


def norm_num(n):
    """Printed number without the set total, case or leading zeros: "058/102" -> "58", "TG05" -> "TG5"."""
    n = str(n or "").strip().split("/")[0].strip().upper()
    return re.sub(r"\d+", lambda m: str(int(m.group())), n)


def same_number(data, num, printed=None):
    """num: our number. printed: the one CardTrader gives for this very product ("BS 004"): then the digits are enough."""
    name = str(data.get("name") or "")
    tail = name.rsplit("#", 1)[1].split() if "#" in name else []
    if not tail:
        return False
    got = norm_num(tail[0])
    if num and got == num:
        return True
    digits = re.findall(r"\d+", got)
    return bool(printed and digits) and digits == re.findall(r"\d+", norm_num(printed.split()[-1]))


def is_reverse(name):
    return "reverse" in str(name or "").lower()


def finite(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def count(v):
    return int(v) if finite(v) and v >= 0 else None


def day(v):
    if not (isinstance(v, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", v)):
        return None
    try:
        date.fromisoformat(v)
    except ValueError:
        return None
    return v


def rows(graded):
    """[grader, grade, eur, sales, days, date or None, "m" median | "l" last sale], PSA first, best grade first."""
    out = {}
    for g in graded if isinstance(graded, list) else []:
        if not isinstance(g, dict):
            continue
        grader, grade, usd = str(g.get("grader") or "").strip().upper(), g.get("grade"), g.get("median_usd")
        if grader not in GRADERS or not (finite(usd) and usd > 0):
            continue
        if finite(grade):
            grade = "%g" % grade
        if not isinstance(grade, str):
            continue
        grade = grade.strip()[:20]
        n = re.search(r"\d+(?:\.\d+)?", grade)
        eur = S.rp.to_eur(usd, "USD")
        if not n or float(n.group()) < 7 or not eur:
            continue
        sale = g.get("newest_sale")
        out.setdefault((grader, grade), (float(n.group()), [
            grader, grade, round(eur, 2), count(g.get("sales")), count(g.get("window_days")),
            day(sale.get("date")) if isinstance(sale, dict) else None, "l" if g.get("basis") == "last" else "m"]))
    return [r for _, r in sorted(out.values(), key=lambda x: (GRADERS.index(x[1][0]), -x[0]))]


def population(data):
    """[copies in PSA 10, copies graded by PSA, date of the count], or None."""
    p = data.get("population")
    ten, total = (count(p.get("psa_10")), count(p.get("psa_total"))) if isinstance(p, dict) else (None, None)
    return [ten, total, day(p.get("psa_last_updated"))] if ten is not None and total and ten <= total else None


def thin(points):
    """At most POINTS: the inner point that is closest to its neighbours goes first, never the ends."""
    points = list(points)
    at = [date.fromisoformat(p[0]).toordinal() for p in points]
    while len(points) > POINTS:
        i = min(range(1, len(points) - 1), key=lambda j: at[j + 1] - at[j - 1])
        del points[i], at[i]
    return points


def history(client, pi):
    """{"PSA 10": [[date, eur]]}: the medians PokeInvest keeps, in euros at today's rate (single sales are left out)."""
    grades = (client.get(pi, HISTORY) or {}).get("grades")
    out = {}
    for grader, grade in TRACKED:
        rows_ = grades.get(f"{grader} {grade}") if isinstance(grades, dict) else None
        points = {}
        for x in rows_ if isinstance(rows_, list) else []:
            if isinstance(x, dict) and x.get("basis") == "median" and day(x.get("date")) and finite(x.get("price_usd")) \
                    and x["price_usd"] > 0:
                points[x["date"]] = S.rp.to_eur(x["price_usd"], "USD")
        if points:
            out[f"{grader} {grade}"] = thin([d, v] for d, v in sorted(points.items()))
    return out


def track(client, gr, pi, before):
    """Fills gr["h"]. PokeInvest's history is asked once for each card (one call); later every new median adds its point."""
    medians = {f"{q[0]} {q[1]}": q[2] for q in gr["q"] if (q[0], q[1]) in TRACKED and q[6] != "l"}
    h = before.get("h") if isinstance(before, dict) else None
    if isinstance(h, dict):
        h = {k: list(v) for k, v in h.items()}
    elif medians and re.fullmatch(r"[A-Za-z0-9_-]{1,40}", pi):
        try:
            h = history(client, pi)
        except (Stop, Spent, Failed):
            return  # without `h` it is asked again the next time
    else:
        return
    today = gr["at"][:10]
    for k, eur in medians.items():
        h[k] = thin([p for p in h.get(k, []) if p[0] < today] + [[today, eur]])
    gr["h"] = h


def title_ok(title, name, set_id, num):
    """Whether a listing's title says beyond doubt that it is this card: the 30th anniversary print (it shares name and
    number with the original one) or a promo whose code is unique (SWSH145)."""
    t = str(title or "")
    first = re.split(r"[\s#]", str(name or "").strip())[0]
    if not first or first.lower() not in t.lower() or BAD_TITLE.search(t):
        return False
    if set_id in ("30th", "30th-c"):
        n = re.findall(r"\d+", str(name).rsplit("#", 1)[-1])
        return bool(re.search(r"\b30th\b", t, re.I) and n and re.search(r"(?<!\d)0*%s(?!\d)" % n[0], t))
    return bool(re.fullmatch(r"[A-Z]+\d+", num) and re.search(r"\b%s\b" % num, t, re.I))


def held(client, pi, name, set_id, num):
    """Our own median, by grade, of the sales PokeInvest keeps but does not count, when their title is unmistakable."""
    data = client.get(pi, SALES, "?" + urllib.parse.urlencode({"days": HELD_DAYS, "limit": 500, "include_held": 1}))
    by = {}
    sales = data.get("sales") if data else None
    for x in sales if isinstance(sales, list) else []:
        if not isinstance(x, dict) or x.get("outlier") or not finite(x.get("price_usd")) or x["price_usd"] <= 0:
            continue
        grader, grade = str(x.get("grader") or "").strip().upper(), str(x.get("grade") or "").strip()
        if grader in GRADERS and grade and title_ok(x.get("title"), name, set_id, num):
            when_ = day(x.get("date"))
            if when_:
                by.setdefault((grader, grade), []).append((x["price_usd"], when_))
    found = []
    for (g, n), v in by.items():
        for span in HELD_SPANS:
            since = (datetime.now(timezone.utc) - timedelta(days=span)).date().isoformat()
            near = [x for x in v if x[1] >= since]
            if len(near) >= (HELD_SALES if span == HELD_DAYS else HELD_ENOUGH):
                found.append({"grader": g, "grade": n, "median_usd": statistics.median(p for p, _ in near), "sales": len(near),
                              "window_days": span, "newest_sale": {"date": max(d for _, d in near)}})
                break
    out = rows(found)
    return [q[:6] + ["c"] for q in out]


def lookup(client, pid, reverse, num, printed=None, set_id="", value=0, before=None):
    """The `gr` of a card. Empty q: no sales, or we cannot be sure it is this card."""
    gr = {"at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "pid": pid, "v": VERSION, "q": [], "pop": None}
    data = client.get(pid)
    if not data or str(data.get("tcgplayer_id")) != str(pid) or not same_number(data, num, printed):
        return gr
    if reverse:
        others = data.get("other_printings")
        ids = [str(o.get("pokeinvest_id") or "") for o in (others if isinstance(others, list) else [])
               if isinstance(o, dict) and is_reverse(o.get("name"))]
        if len(ids) != 1 or not re.fullmatch(r"[A-Za-z0-9_-]{1,40}", ids[0]):
            return gr
        data = client.get(ids[0])
        if not data or not same_number(data, num, printed) or data.get("tcgplayer_id") not in (None, "") \
                and str(data.get("tcgplayer_id")) != str(pid):
            return gr
    elif is_reverse(data.get("name")):
        return gr
    url = data.get("page_url")
    if isinstance(url, str) and url.startswith(SITE):
        gr["url"] = url
    gr["q"] = rows(data.get("graded"))
    pi = str(data.get("pokeinvest_id") or "")
    if not gr["q"] and value >= HELD_MIN and re.fullmatch(r"[A-Za-z0-9_-]{1,40}", pi):
        gr["q"] = held(client, pi, data.get("name"), set_id, num)
    gr["pop"] = population(data)
    track(client, gr, pi, before)
    return gr


def blueprint(token, doc):
    """(TCGplayer product, printed number) that CardTrader gives for the card's blueprint, or None. Only if that blueprint
    is also linked to the card's Cardmarket product: two independent ids that agree."""
    bp, cm = doc.get("bp"), doc.get("pid")
    if not (token and bp and cm):
        return None
    key = "gradbp:%s" % bp
    if key not in _bps:
        _bps[key] = None
        for lang in ("en", "it", "es"):  # any offer tells its expansion
            offers = S.rp.ct_offers(token, bp, lang)
            exp = ((offers or [{}])[0].get("expansion") or {}).get("id")
            if exp:
                _bps[key] = next((b for b in S.rp.ct_get(token, "/blueprints/export?expansion_id=%s" % exp) or []
                                  if b.get("id") == bp), None)
                break
    return product(_bps[key], cm)


def product(b, cm):
    """(TCGplayer product, printed number) of a CardTrader blueprint, if it is linked to Cardmarket product cm."""
    if not b or not b.get("tcg_player_id") or str(cm) not in [str(x) for x in b.get("card_market_ids") or []]:
        return None
    return int(b["tcg_player_id"]), str((b.get("fixed_properties") or {}).get("collector_number") or "")


def japanese(token, c, doc):
    """The same for a Japanese card. Its row in pka.js (Japanese sets, from CardTrader) comes from its Cardmarket product or,
    in the English sets of SAME_NUMBERS, from its number and name. TCGdex's product is the one of the English card."""
    if "" not in _pka:
        text = (Path(__file__).resolve().parent.parent / "pka.js").read_text(encoding="utf8")
        sets, cards = (json.JSONDecoder().raw_decode(text, text.index("const %s=" % n) + len("const %s=" % n))[0]
                       for n in ("PA_SETS", "PA_CARDS"))
        _pka[""] = [(s[5], r) for s in sets if s[6] == JAPANESE for r in cards.get(s[0], [])]
    cm, exp = str(c.get("cmId") or doc.get("pid") or ""), SAME_NUMBERS.get(c.get("setId"))
    if exp:
        num, name = norm_num(c.get("number")), str(c.get("name") or "").strip().lower()
        found = [(e, r) for e, r in _pka[""] if e == exp and norm_num(r[0]) == num and r[1].lower() == name]
    else:
        found = [(e, r) for e, r in _pka[""] if r[2] and str(r[2]) == cm]
    if not token or len(found) != 1:
        return None
    exp, row = found[0]
    if row[2] in PROMOS:
        return PROMOS[row[2]], row[0]
    return product(next((b for b in S.rp.ct_get(token, "/blueprints/export?expansion_id=%s" % exp) or []
                         if b.get("id") == row[3]), None), row[2])


_bps, _pka = {}, {}


def groups(token=None):
    """{(pid, reverse, number): [(user, card id, price doc)]}: one call for each different card of all the users.
    Also INFO[key] = (number printed according to CardTrader, set)."""
    out = {}
    INFO.clear()
    for user in S.users_with_cards():
        cards, prices = S.docs(user, "cards"), S.docs(user, "prices")
        for cid, c in cards.items():
            doc = prices.get(cid)
            if not isinstance(c, dict) or not isinstance(doc, dict):
                continue
            if c.get("game") not in (None, "", "pk") or c.get("lang") in NO_DATA:
                continue
            if doc.get("sig") and doc["sig"] != S.sig(c):
                continue  # the card changed and has not been priced again yet
            tp = doc.get("tp")
            pid = str((tp.get("pid") if isinstance(tp, dict) else None) or "")
            pid = int(pid) if re.fullmatch(r"[1-9]\d*", pid) else None
            gr, printed = doc.get("gr"), None
            # Ask CardTrader when TCGdex has no product, or when with its product the card was not recognised.
            if c.get("lang") == JAPANESE:
                pid, printed = japanese(token, c, doc) or (None, None)
            elif not pid or c.get("setId") in ("cel25cc", "30th-c") or isinstance(gr, dict) and not gr.get("url"):
                pid, printed = blueprint(token, doc) or (pid, None)
            if pid:
                num = printed if c.get("lang") == JAPANESE else c.get("number")
                key = (pid, bool(c.get("reverse")), norm_num(num))
                out.setdefault(key, []).append((user, cid, doc))
                if printed or key not in INFO:
                    INFO[key] = (printed, c.get("setId") or "")
    return out


INFO = {}


def stored(doc, pid):
    """The card's `gr` if it is about this product."""
    gr = doc.get("gr")
    ok = isinstance(gr, dict) and str(gr.get("pid")) == str(pid) and isinstance(gr.get("q"), list)
    if ok and not gr["q"] and gr.get("v") != VERSION and (not gr.get("url") or (S.rp.ref_value(doc)[0] or 0) >= HELD_MIN):
        return None  # empty with an older way of looking: worth asking again
    if ok and gr.get("v") != VERSION and any(isinstance(q, list) and q[-1:] == ["c"] for q in gr["q"]):
        return None
    return gr if ok else None


def when(gr):
    try:
        at = datetime.fromisoformat(gr["at"])
        return at if at.tzinfo else at.replace(tzinfo=timezone.utc)
    except (KeyError, TypeError, ValueError):
        return datetime.min.replace(tzinfo=timezone.utc)


def save(user, cid, doc, gr):
    # PATCH on purpose, not an upsert: it must not bring back a card deleted meanwhile.
    q = urllib.parse.urlencode({"user_id": "eq." + user, "coll": "eq.prices", "id": "eq." + cid})
    # tp: the card's TCGplayer product according to TCGdex at this moment. If it changes, sync.py and the page drop `gr`.
    gr = {**gr, "tp": (doc.get("tp") or {}).get("pid")}
    S.api("PATCH", "/rest/v1/docs?" + q, {"data": {**doc, "gr": gr}}, {"Prefer": "return=minimal"})


def run(key):
    if not S.rp.to_eur(1, "USD"):
        sys.exit("::warning::Precios gradeados: no hay cambio de moneda del BCE, no se guarda nada")
    all_ = groups(os.environ.get("CARDTRADER_TOKEN"))
    new, back, old, before, copied = [], [], [], {}, 0
    limit = datetime.now(timezone.utc) - timedelta(days=OLD_DAYS)
    for k, members in all_.items():
        have = [g for g in (stored(d, k[0]) for _, _, d in members) if g]
        if not have:
            new.append(k)
            continue
        best = max(have, key=when)
        before[k] = best
        if best["q"] and "pop" not in best:
            back.append(k)
        elif when(best) < limit:
            old.append((when(best), k))
        for user, cid, doc in members:
            mine = stored(doc, k[0])
            if not mine or when(mine) < when(best):
                save(user, cid, doc, best)
                doc["gr"] = best
                copied += 1
    worth = lambda k: max(S.rp.ref_value(d)[0] or 0 for _, _, d in all_[k])
    new.sort(key=lambda k: -worth(k))
    back.sort(key=lambda k: -worth(k))
    old = [k for _, k in sorted(old)]

    client = Client(key)
    found = empty = failed = streak = own = 0
    for todo, budget in ((new, NEW_MAX), (back, BACK_MAX), (old, OLD_MAX)):
        client.left = budget
        try:
            for k in todo:
                try:
                    gr = lookup(client, *k, *INFO[k], worth(k), before.get(k))
                except Failed:
                    failed += 1
                    streak += 1
                    if streak >= MAX_FAILS:
                        break
                    continue
                streak = 0
                for user, cid, doc in all_[k]:
                    save(user, cid, doc, gr)  # at once: whatever was obtained stays if the run stops
                found, empty = found + bool(gr["q"]), empty + (not gr["q"])
                own += any(q[6] == "c" for q in gr["q"])
        except Spent:
            pass
        except Stop:
            break
        if streak >= MAX_FAILS:
            break
    print(f"precios gradeados: {len(all_)} carta(s) distinta(s), {len(new)} nueva(s), {len(back)} por completar y {len(old)} antigua(s) por consultar")
    print(f"{client.calls} llamada(s): {found} con ventas, {empty} sin ventas, {own} con mediana propia, {failed} fallida(s), {copied} copiada(s)")
    if client.full:
        print("cupo de PokeInvest agotado: se seguirá más adelante")
    if streak >= MAX_FAILS:
        sys.exit(f"::warning::Precios gradeados: PokeInvest ha fallado {MAX_FAILS} veces seguidas")


def main():
    key = os.environ.get("POKEINVEST_KEY", "").strip()
    if not key:
        print("aviso: falta POKEINVEST_KEY, no se buscan precios de cartas gradeadas")
        return
    try:
        run(key)
    except Exception as e:  # the message could carry user ids or the key: only its type is printed
        sys.exit(f"::warning::Precios gradeados: no se ha podido terminar ({type(e).__name__})")


if __name__ == "__main__":
    main()
