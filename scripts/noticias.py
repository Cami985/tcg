"""News and release dates of the home page (noticias.json), renewed every 3 days by .github/workflows/noticias.yml
(no AI, no keys). Usage: python -I scripts/noticias.py [--prueba]   (--prueba only prints the result, writes nothing)

From each source only the original title, date, source name and link are taken: never texts or pictures of others.
Entries written by hand are respected; the ones added here carry "auto":1.
Sources: Pokémon press room (card news and release dates), official Riftbound news, official Dragon Ball Fusion World
news and release dates, and Riftbound release dates from dotgg.
Each one has a parser (text -> lists, no network) and a function that downloads. A parser that finds nothing at all in
a page raises (the site changed its layout). If a source fails, the others are still saved and the script ends in error;
if all fail, noticias.json is left as it was.
"""
import hashlib, html, json, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request, urllib.robotparser
import xml.etree.ElementTree as ET
from datetime import date, datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PATH = ROOT / "noticias.json"
AGENT = "cartuka-noticias"
UA = AGENT + " (+https://tcgtracker.es)"
GAMES = ("pk", "rb", "db")
PER_GAME, TOP_DAYS, PAST_DAYS, TITLE_MAX = 5, 60, 14, 160
NEWS_DAYS, AUTO_DAYS = 120, 90   # news written by hand / added here (their titles age worse: "on sale today")
PK_HOST, RB_HOST, DB_HOST = "pokemon.gamespress.com", "playriftbound.com", "www.dbs-cardgame.com"
HOSTS = (PK_HOST, RB_HOST, DB_HOST)   # the only places our entries may link to
ROBOTS = {}   # host -> parsed robots.txt, or None if the host has none
LAST = {}     # host -> time.monotonic() of the last request, for Crawl-Delay


def fetch(url):
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=30) as r:
                return r.read().decode("utf-8")
        except Exception as e:
            if i == 2 or getattr(e, "code", 0) in (404, 410):
                raise
            time.sleep(2)


def allowed(url):
    p = urllib.parse.urlsplit(url)
    host = f"{p.scheme}://{p.netloc}"
    if host not in ROBOTS:
        try:
            robots = urllib.robotparser.RobotFileParser()
            robots.parse(fetch(host + "/robots.txt").splitlines())
        except urllib.error.HTTPError as e:
            if e.code not in (404, 410):
                raise RuntimeError(f"{host}/robots.txt: {e}")
            robots = None
        except Exception as e:
            raise RuntimeError(f"{host}/robots.txt: {e}")
        ROBOTS[host] = robots
        LAST[host] = time.monotonic()   # downloading robots.txt counts for Crawl-Delay
    return ROBOTS[host] is None or ROBOTS[host].can_fetch(AGENT, url)


def get(url):
    if not allowed(url):
        raise RuntimeError(f"{url}: el robots.txt de la web no permite leer esta página")
    p = urllib.parse.urlsplit(url)
    host = f"{p.scheme}://{p.netloc}"
    delay = ROBOTS.get(host) and ROBOTS[host].crawl_delay(AGENT)
    if delay and host in LAST:
        time.sleep(max(0, LAST[host] + min(float(delay), 15) - time.monotonic()))
    try:
        return fetch(url)
    except Exception as e:
        raise RuntimeError(f"{url}: {e}")
    finally:
        LAST[host] = time.monotonic()


# ---- sources: each returns (news, release dates) ----

MESES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split()
MONTHS = "january february march april may june july august september october november december".split()


def found_any(items, what):
    if not items:
        raise RuntimeError(f"no se encuentra {what}: ¿ha cambiado el diseño de la web?")
    return items


def plain(markup):
    """Visible text of a piece of HTML, on one line."""
    markup = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", markup)
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", markup)).replace("\u200b", "").split())


def pokemon_rss(text):
    """Physical card news of the press room feed."""
    if "<!DOCTYPE" in text or "<!ENTITY" in text:
        raise RuntimeError("el RSS trae DOCTYPE o ENTITY, no se lee")
    out = []
    for i in found_any(ET.fromstring(text.lstrip("\ufeff")).findall(".//item"), "ninguna noticia en el RSS"):
        t, u = (i.findtext("title") or "").strip(), (i.findtext("link") or "").strip()
        if not re.search(r"Juego de Cartas Coleccionables|\bJCC\b", t) or "Pocket" in t:
            continue
        try:
            f = parsedate_to_datetime(i.findtext("pubDate")).date().isoformat()
        except (TypeError, ValueError):
            continue
        out.append({"g": "pk", "f": f, "t": re.sub(r"^ALERTA INFORMATIVA:\s*", "", t),
                    "s": "The Pokémon Company", "u": u})
    return out


def pokemon_release(text):
    """(expansion name, release date) told by an article, or None. Nothing is guessed."""
    c = r"(?:(?!\. )[^,])"   # a character of the same sentence, no comma
    pattern = (r"\bexpansión\b(?:(?!\. ).){0,200}?,\s*(" + c + r"{3,80}?)\s*,\s*"
               r"(?:saldrá|llegará|estará disponible)(?: al mercado| a las tiendas)? el "
               r"(?:(?:lunes|martes|miércoles|jueves|viernes|sábado|domingo),? )?"
               r"(\d{1,2}) de (" + "|".join(MESES) + r") de (\d{4})")
    body = plain(text)
    for m in re.finditer(pattern, body):
        sentence = m[0] + body[m.end():].split(". ")[0]
        if re.search(r"(?i)prelanzamiento|\bLive\b|\bPocket\b", sentence):
            continue
        try:
            f = date(int(m[4]), MESES.index(m[3]) + 1, int(m[2])).isoformat()
        except ValueError:
            continue
        return re.sub(r"(?<=\w)\s*[-–—]\s*(?=\w)", ": ", m[1], count=1), f


def pokemon():
    news = pokemon_rss(get(f"https://{PK_HOST}/es/News/RSS"))
    today, dates = datetime.now(timezone.utc).date(), []
    recent = [n for n in sorted(news, key=lambda n: n["f"], reverse=True)
              if (today - date.fromisoformat(n["f"])).days <= AUTO_DAYS
              and urllib.parse.urlsplit(n["u"]).netloc == PK_HOST]
    for n in recent[:3]:
        try:
            release = pokemon_release(get(n["u"]))
        except Exception as e:
            print(f"AVISO: no se pudo leer un artículo: {e}", file=sys.stderr)
            continue
        if release:
            dates.append({"f": release[1], "g": "pk", "t": release[0], "k": "Expansión", "u": n["u"]})
    return news, dates


def route(u):
    """A link without the language of the page, so both versions of a news item match."""
    return re.sub(r"/(en-us|es-es)(?=/|$)", "", link(u))


def riftbound_page(text):
    """{route: news item} of one language of the official news page."""
    m = re.search(r'(?s)<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', text)
    blades = json.loads(m[1])["props"]["pageProps"]["page"]["blades"] if m else []
    out = {}
    for i in found_any([i for b in blades for i in b.get("items") or []], "ninguna noticia de Riftbound"):
        try:
            u = urllib.parse.urljoin(f"https://{RB_HOST}/", i["action"]["payload"]["url"])
            p = urllib.parse.urlsplit(u)
            if p.netloc != RB_HOST or "/news/" not in p.path or re.search(r"(?i)merch|drawing|sorteo", i["title"]):
                continue
            out[route(u)] = {"g": "rb", "f": i["publishedAt"][:10], "t": i["title"], "s": "Riot Games", "u": u}
        except (KeyError, TypeError, ValueError):
            pass   # an item without link, title or date
    return out


def riftbound_news(english, spanish=None):
    """English list, with title and link in Spanish where that version exists."""
    out = riftbound_page(english)
    if spanish:
        out.update((k, n) for k, n in riftbound_page(spanish).items() if "/es-es/" in n["u"])
    return list(out.values())


def riftbound():
    url = f"https://{RB_HOST}/{{}}/news/announcements/"
    english, spanish = get(url.format("en-us")), None
    try:
        spanish = get(url.format("es-es"))
        riftbound_page(spanish)
    except Exception as e:
        spanish = None
        print(f"AVISO: sin las noticias de Riftbound en español: {e}", file=sys.stderr)
    return riftbound_news(english, spanish), []


ACRONYMS = {"DBS", "DBSCG", "EX", "FAQ", "FW", "GT", "II", "III", "IV", "PR", "SP", "TV"}
SMALL = {"a", "an", "and", "at", "for", "from", "in", "of", "on", "or", "the", "to", "vs"}


def title_case(t):
    """Bandai titles: ALL CAPS words to English title case, no decorative hyphens, [FB13] -> (FB13)."""
    t = re.sub(r"(?<!\S)-(?=\S)(.*?\S)-(?!\S)", r"\1", t).replace("[", "(").replace("]", ")")

    def word(m):
        w = m[0]
        if w in ACRONYMS:
            return w
        first = not t[:m.start()].strip() or t[:m.start()].rstrip()[-1] in ':("“-'
        return w.lower() if w.lower() in SMALL and not first else w.capitalize()

    return re.sub(r"(?<![\w'’])[A-Z]+(?:['’][A-Z]+)*(?![\w'’])", word, t)


def english_date(t):
    """'2027.01.15' or 'January 22, 2027' as ISO, or None if there is no exact day."""
    try:
        if m := re.fullmatch(r"(\d{4})\.(\d\d)\.(\d\d)", t):
            return date(*map(int, m.groups())).isoformat()
        if m := re.fullmatch(r"([A-Za-z]+) (\d{1,2}), (\d{4})", t):
            return date(int(m[3]), MONTHS.index(m[1].lower()) + 1, int(m[2])).isoformat()
    except ValueError:
        pass


def first(pattern, text):
    m = re.search(pattern, text, re.S)
    return plain(m[1]) if m else ""


PREFIX = r"(?i)^(BOOSTER PACK|STARTER DECK(?: EX)?)\s+"
PAGES = {"OFFICIAL RULES", "JUDGE PROGRAM"}   # permanent pages that Bandai lists as news when it edits them


def dragonball_news(text):
    out = []
    for li in found_any(re.findall(r'(?s)<li class="newsItem">(.*?)</li>', text), "ninguna noticia de Dragon Ball"):
        t = first(r'<h3 class="newsText">(.*?)</h3>', li)
        u = first(r'<a href="([^"]+)" class="newsLink"', li)
        if first(r'class="newsCategory[^"]*">\s*<p>(.*?)</p>', li) not in ("NEWS", "PRODUCTS") \
                or re.search(r"(?i)(\[|【)digital ver", t) or t.upper() in PAGES or not u:
            continue
        out.append({"g": "db", "f": first(r'datetime="([^"]+)"', li), "t": title_case(re.sub(PREFIX, r"\1: ", t)), "s": "Bandai",
                    "u": urllib.parse.urljoin(f"https://{DB_HOST}/fw/en/", u)})
    return out


def dragonball_releases(text):
    section = re.search(r'(?s)id="comingsoon"(.*?)</section>', text)
    cards = re.findall(r'(?s)<a href="([^"]+)" class="cardLink">(.*?)</a>', section[1] if section else "")
    out = []
    for u, card in found_any(cards, "ningún producto próximo de Dragon Ball"):
        raw = first(r'<h3 class="cardText">(.*?)</h3>', card)
        f = english_date(first(r'>RELEASE</dt>\s*<dd[^>]*>(.*?)</dd>', card))
        if not raw or not f:
            continue
        upper = raw.upper()
        k = "Expansión" if "BOOSTER" in upper else "Mazo de inicio" if "STARTER DECK" in upper else "Producto"
        name = re.sub(PREFIX, "", raw)
        out.append({"f": f, "g": "db", "t": title_case(name), "k": k,
                    "u": urllib.parse.urljoin(f"https://{DB_HOST}/fw/en/", u)})
    return out


def dragonball():
    base = f"https://{DB_HOST}/fw/en/"
    news = [n for page in ("", "?page=2", "?page=3") for n in dragonball_news(get(base + "archive/" + page))]
    return news, dragonball_releases(get(base + "products/"))


def dotgg_releases(text):
    out = []
    for s in found_any(json.loads(text), "ningún set en dotgg"):
        try:
            day = datetime.fromtimestamp(int(s["ReleaseDate"]), timezone.utc).date().isoformat()
            out.append({"f": day, "g": "rb", "t": str(s["name"]), "k": "Expansión",
                        "u": f"https://{RB_HOST}/en-us/news/announcements", "auto": 1})
        except (KeyError, TypeError, ValueError, OverflowError, OSError):
            pass   # a set without a usable date
    return out


def riftbound_dotgg():
    return [], dotgg_releases(get("https://api.dotgg.gg/cgfw/getsets?game=riftbound"))


# (name, function, official): only an official source may move the date of an entry we already have.
# Official ones go first, so their entries win.
SOURCES = [("Pokémon (sala de prensa)", pokemon, True),
           ("Riftbound (web oficial)", riftbound, True),
           ("Dragon Ball Fusion World (web oficial)", dragonball, True),
           ("Riftbound (dotgg)", riftbound_dotgg, False)]


# ---- merge ----

def day(s):
    if isinstance(s, str) and re.fullmatch(r"\d{4}-\d\d-\d\d", s):
        try:
            return date.fromisoformat(s)
        except ValueError:
            pass


def clean(item, keys):
    """A copy of a found entry with only the fields we publish, or None if it is not valid."""
    if not isinstance(item, dict) or item.get("g") not in GAMES or not day(item.get("f")):
        return None
    t, u = item.get("t"), item.get("u")
    if not isinstance(t, str) or not t.strip() or not isinstance(u, str) or not re.fullmatch(r"https://[^\s/]\S*", u):
        return None
    if urllib.parse.urlsplit(u).netloc not in HOSTS:
        return None
    t = " ".join(t.split())
    if len(t) > TITLE_MAX:
        t = t[:TITLE_MAX - 1].rstrip() + "…"
    out = {k: item[k] for k in keys if k in item}
    out.update(t=t, auto=1)
    return out


def link(u):
    return str(u).split("#")[0].rstrip("/")


def words(t):
    plain = unicodedata.normalize("NFKD", str(t)).encode("ascii", "ignore").decode().lower()
    return " ".join(re.findall(r"[a-z0-9]+", plain))


def codes(t):
    return set(re.findall(r"\b[A-Z]{2,3}\d{2}\b", str(t)))


def same_release(found, known):
    """The entry of `known` that is the same release as `found`, or None. Several releases share one URL."""
    name, mine = words(found["t"]), codes(found["t"])
    tests = (lambda k: link(k.get("u")) == link(found["u"]) and words(k.get("t")) == name,
             lambda k: k.get("g") == found["g"] and words(k.get("t")) == name,
             lambda k: k.get("g") == found["g"] and mine & codes(k.get("t")),
             lambda k: k.get("g") == found["g"] and name and words(k.get("t"))
             and (f" {name} " in f" {words(k.get('t'))} " or f" {words(k.get('t'))} " in f" {name} "))
    for test in tests:
        for k in known:
            if test(k):
                return k


def merge(old, found, today):
    """New contents of noticias.json from the old ones and [(news, releases, official), ...]. `old` is not changed."""
    now = day(today)
    age = lambda x: (now - day(x.get("f"))).days if day(x.get("f")) else 0
    news = [dict(n) for n in old.get("noticias", [])]
    dates = [dict(s) for s in old.get("salidas", [])]
    seen = {route(n.get("u")): n for n in news}
    for found_news, found_dates, official in found:
        for item in found_news:
            n = clean(item, ("id", "g", "f", "t", "s", "u"))
            if not n or not 0 <= age(n) <= AUTO_DAYS:
                continue
            known = seen.get(route(n["u"]))
            if known is not None:
                # Our own entry follows the source (e.g. once translated), but never goes back from Spanish
                if known.get("auto") and ("/es-es/" in n["u"] or "/es-es/" not in known["u"]):
                    known.update(t=n["t"], u=n["u"])
                continue
            n.setdefault("id", f"{n['g']}-{hashlib.sha1(link(n['u']).encode()).hexdigest()[:10]}")
            seen[route(n["u"])] = n
            news.append(n)
        for item in found_dates:
            s = clean(item, ("f", "g", "t", "k", "u"))
            if not s:
                continue
            known = same_release(s, dates)
            if known:
                if official:
                    known["f"] = s["f"]
            elif age(s) <= PAST_DAYS:
                dates.append(s)

    news.sort(key=lambda n: str(n.get("f")), reverse=True)
    keep = []
    for g in dict.fromkeys(n.get("g") for n in news):
        mine = [n for n in news if n.get("g") == g]   # newest first
        fresh = [n for n in mine if age(n) <= (AUTO_DAYS if n.get("auto") else NEWS_DAYS)] or mine[:1]   # never leave a game without news
        # Over the limit, the oldest automatic ones go first; recent ones written by hand always stay
        drop = [n for n in reversed(fresh) if n.get("auto")][:max(0, len(fresh) - PER_GAME)]
        keep += [n for n in fresh if n not in drop]
    news = [n for n in news if n in keep]
    for n in news:
        if age(n) > TOP_DAYS:
            n.pop("top", None)
    dates = sorted((s for s in dates if age(s) <= PAST_DAYS), key=lambda s: str(s.get("f")))
    return {**old, "at": today, "noticias": news, "salidas": dates}


# ---- file ----

def dumps(data):
    """Same layout as the file written by hand: one entry per line."""
    j = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"))
    value = lambda v: "[\n" + ",\n".join(map(j, v)) + "\n]" if isinstance(v, list) else j(v)
    return "{" + ",\n".join(f"{j(k)}:{value(v)}" for k, v in data.items()) + "}\n"


def summary(old, new):
    lines = []
    for key, label, ident in (("noticias", "noticia", lambda x: route(x.get("u"))),
                              ("salidas", "salida", lambda x: (x.get("g"), x.get("t"), x.get("u")))):
        before = {ident(x): x for x in old.get(key, [])}
        after = {ident(x): x for x in new.get(key, [])}
        lines += [f"+ {label} {x['g']}: {x['t']} ({x['f']})" for i, x in after.items() if i not in before]
        lines += [f"- {label} {x.get('g')}: {x.get('t')} ({x.get('f')})" for i, x in before.items() if i not in after]
        lines += [f"Cambia de fecha, {x.get('g')}: {x.get('t')} ({before[i].get('f')} -> {x.get('f')})"
                  for i, x in after.items() if i in before and before[i].get("f") != x.get("f")]
    return "\n".join(lines) or "Sin novedades"


def main(argv=()):
    old = json.loads(PATH.read_text(encoding="utf8"))
    found, bad = [], 0
    for name, source, official in SOURCES:
        try:
            news, dates = source()
            found.append((news, dates, official))
        except Exception as e:
            bad += 1
            print(f"ERROR en {name}: {e}", file=sys.stderr)
    if not found:
        print("No ha funcionado ninguna fuente: noticias.json se queda como estaba.", file=sys.stderr)
        return 1
    new = merge(old, found, datetime.now(timezone.utc).date().isoformat())
    print(summary(old, new))
    if "--prueba" in argv:
        print(dumps(new), end="")
    else:
        PATH.write_text(dumps(new), encoding="utf8")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
