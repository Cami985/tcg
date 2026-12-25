"""Sale prices of graded cards (PSA and TAG) from PokeInvest, written to each card's price document as `gr`.

Env: SUPABASE_URL, SUPABASE_SECRET_KEY, POKEINVEST_KEY (without it nothing is done).
Usage: python scripts/gradeadas.py
Their terms forbid publishing or passing on the raw data: it is never stored in a file of the repository.
The log is public: only counts are printed, never the key, users or cards.
"""
import json, math, os, re, sys, time, urllib.error, urllib.parse, urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import sync as S

API = "https://www.pokeinvest.io/api/prices/"
SITE = "https://www.pokeinvest.io/"
NEW_MAX = 300    # calls per run for cards never asked (the free key allows 1,000 a month)
OLD_MAX = 20     # calls per run to refresh old results
OLD_DAYS = 30
RESERVE = 20     # calls of the monthly quota left unused
MAX_FAILS = 5    # failed cards in a row before giving up
PAUSE = 0.3
ASIAN = {"Japonés", "Coreano", "Chino"}  # the data is about the English print
GRADERS = ("PSA", "TAG")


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

    def get(self, cid):
        """The card's JSON, or None if PokeInvest does not have it."""
        if self.full:
            raise Stop
        if self.left <= 0:
            raise Spent
        self.left -= 1
        req = urllib.request.Request(API + urllib.parse.quote(str(cid), safe=""),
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


def same_number(data, num):
    name = str(data.get("name") or "")
    tail = name.rsplit("#", 1)[1].split() if "#" in name else []
    return bool(num and tail) and norm_num(tail[0]) == num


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


def lookup(client, pid, reverse, num):
    """The `gr` of a card. Empty q: no sales, or we cannot be sure it is this card."""
    gr = {"at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "pid": pid, "q": []}
    data = client.get(pid)
    if not data or str(data.get("tcgplayer_id")) != str(pid) or not same_number(data, num):
        return gr
    if reverse:
        others = data.get("other_printings")
        ids = [str(o.get("pokeinvest_id") or "") for o in (others if isinstance(others, list) else [])
               if isinstance(o, dict) and is_reverse(o.get("name"))]
        if len(ids) != 1 or not re.fullmatch(r"[A-Za-z0-9_-]{1,40}", ids[0]):
            return gr
        data = client.get(ids[0])
        if not data or not same_number(data, num) or data.get("tcgplayer_id") not in (None, "") \
                and str(data.get("tcgplayer_id")) != str(pid):
            return gr
    elif is_reverse(data.get("name")):
        return gr
    url = data.get("page_url")
    if isinstance(url, str) and url.startswith(SITE):
        gr["url"] = url
    gr["q"] = rows(data.get("graded"))
    return gr


def groups():
    """{(pid, reverse, number): [(user, card id, price doc)]}: one call for each different card of all the users."""
    out = {}
    for user in S.users_with_cards():
        cards, prices = S.docs(user, "cards"), S.docs(user, "prices")
        for cid, c in cards.items():
            doc = prices.get(cid)
            if not isinstance(c, dict) or not isinstance(doc, dict):
                continue
            if c.get("game") not in (None, "", "pk") or c.get("lang") in ASIAN:
                continue
            if doc.get("sig") and doc["sig"] != S.sig(c):
                continue  # the card changed and has not been priced again yet
            tp = doc.get("tp")
            pid = str((tp.get("pid") if isinstance(tp, dict) else None) or "")
            if re.fullmatch(r"[1-9]\d*", pid):
                out.setdefault((int(pid), bool(c.get("reverse")), norm_num(c.get("number"))), []).append((user, cid, doc))
    return out


def stored(doc, pid):
    """The card's `gr` if it is about this product."""
    gr = doc.get("gr")
    ok = isinstance(gr, dict) and str(gr.get("pid")) == str(pid) and isinstance(gr.get("q"), list)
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
    S.api("PATCH", "/rest/v1/docs?" + q, {"data": {**doc, "gr": gr}}, {"Prefer": "return=minimal"})


def run(key):
    if not S.rp.to_eur(1, "USD"):
        sys.exit("::warning::Precios gradeados: no hay cambio de moneda del BCE, no se guarda nada")
    all_ = groups()
    new, old, copied = [], [], 0
    limit = datetime.now(timezone.utc) - timedelta(days=OLD_DAYS)
    for k, members in all_.items():
        have = [g for g in (stored(d, k[0]) for _, _, d in members) if g]
        if not have:
            new.append(k)
            continue
        best = max(have, key=when)
        if when(best) < limit:
            old.append((when(best), k))
        for user, cid, doc in members:
            mine = stored(doc, k[0])
            if not mine or when(mine) < when(best):
                save(user, cid, doc, best)
                doc["gr"] = best
                copied += 1
    new.sort(key=lambda k: -max(S.rp.ref_value(d)[0] or 0 for _, _, d in all_[k]))
    old = [k for _, k in sorted(old)]

    client = Client(key)
    found = empty = failed = streak = 0
    for todo, budget in ((new, NEW_MAX), (old, OLD_MAX)):
        client.left = budget
        try:
            for k in todo:
                try:
                    gr = lookup(client, *k)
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
        except Spent:
            pass
        except Stop:
            break
        if streak >= MAX_FAILS:
            break
    print(f"precios gradeados: {len(all_)} carta(s) distinta(s), {len(new)} nueva(s) y {len(old)} antigua(s) por consultar")
    print(f"{client.calls} llamada(s): {found} con ventas, {empty} sin ventas, {failed} fallida(s), {copied} copiada(s)")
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
