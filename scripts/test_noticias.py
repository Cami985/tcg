"""Tests of scripts/noticias.py, without network. Run with: python3 scripts/test_noticias.py"""
import contextlib, copy, io, json, tempfile, unittest
from pathlib import Path
from unittest import mock

import noticias

TODAY = "2026-12-23"
URL = "https://playriftbound.com/"


def news(f="2026-12-20", g="pk", t="Titular", u=None, **extra):
    return {"id": t, "g": g, "f": f, "t": t, "s": "Fuente", "u": u or URL + t.replace(" ", "-"), **extra}


def release(f="2027-01-29", g="rb", t="Legacy", u=URL + "sets", **extra):
    return {"f": f, "g": g, "t": t, "k": "Expansión", "u": u, **extra}


def run(old_news=(), old_dates=(), new_news=(), new_dates=(), official=False):
    old = {"at": "2026-12-01", "noticias": list(old_news), "salidas": list(old_dates)}
    before = copy.deepcopy(old)
    out = noticias.merge(old, [(list(new_news), list(new_dates), official)], TODAY)
    assert old == before, "merge changed its input"
    return out


class News(unittest.TestCase):
    def test_hand_written_stays_and_new_is_added(self):
        hand = news("2026-12-01", t="A mano", x="Texto propio", top=1)
        out = run([hand], new_news=[news(t="Nueva", x="Texto ajeno", img="https://x/y.jpg")])
        self.assertEqual(out["noticias"][1], hand)
        self.assertEqual(out["noticias"][0], news(t="Nueva", auto=1))
        self.assertEqual(out["at"], TODAY)

    def test_duplicate_url(self):
        hand = news(t="A mano", u=URL + "nota/")
        out = run([hand], new_news=[news(t="Otro título", u=URL + "nota#parte"), news(t="Otro más", u=URL + "nota")])
        self.assertEqual(out["noticias"], [hand])

    def test_invalid_entries(self):
        bad = [news(g="xx"), news(f="2026-13-01"), news(f="20261201"), news(t="  "), news(u="http://playriftbound.com/a"), news(u="https://example.com/a", t="Ajena"),
               news(u="https://playriftbound.com@example.com/a", t="Trampa"),
               news(f="2026-12-24", t="Futura"), news(f="2026-08-01", t="Vieja"), None]
        self.assertEqual(run(new_news=bad)["noticias"], [])
        self.assertEqual(run(new_dates=[release(f="pronto"), release(u="ftp://x")])["salidas"], [])

    def test_title_is_trimmed(self):
        t = run(new_news=[news(t="  " + "a" * 200, u=URL + "a")])["noticias"][0]["t"]
        self.assertEqual(len(t), 160)

    def test_limit_per_game(self):
        hand = [news(f"2026-09-{d:02}", t=f"mano {d}") for d in (1, 2)]   # old, but not 120 days yet
        autos = [news(f"2026-12-{d:02}", t=f"auto {d}", auto=1) for d in range(1, 11)]
        out = run(hand + autos + [news(g="db", t="otra")])["noticias"]
        pk = [n["t"] for n in out if n["g"] == "pk"]
        self.assertEqual(pk, [f"auto {d}" for d in range(10, 7, -1)] + ["mano 2", "mano 1"])
        self.assertEqual(len(out), 6)

    def test_age_and_never_empty(self):
        old = [news("2026-08-01", t="vieja"), news("2026-12-01", t="reciente"),
               news("2026-07-02", g="rb", t="rb 1"), news("2026-07-01", g="rb", t="rb 2")]
        self.assertEqual([n["t"] for n in run(old)["noticias"]], ["reciente", "rb 1"])

    def test_top_expires(self):
        out = run([news("2026-10-23", t="a", top=1), news("2026-10-24", g="rb", t="b", top=1)])["noticias"]
        self.assertEqual({n["t"]: "top" in n for n in out}, {"a": False, "b": True})


class Releases(unittest.TestCase):
    def test_date_change(self):
        known = release()
        moved = release(f="2027-02-05", t="LEGACY", u=URL + "otra")
        self.assertEqual(run(old_dates=[known], new_dates=[moved])["salidas"], [known])
        self.assertEqual(run(old_dates=[known], new_dates=[moved], official=True)["salidas"],
                         [{**known, "f": "2027-02-05"}])

    def test_shared_url_is_not_enough(self):
        out = run(old_dates=[release()], new_dates=[release(f="2027-04-30", t="The Reckoning")])["salidas"]
        self.assertEqual([s["t"] for s in out], ["Legacy", "The Reckoning"])
        self.assertEqual(out[1]["auto"], 1)

    def test_name_inside_name(self):
        known = release(g="pk", t="Megaevolución: Puños Fluidos")
        out = run(old_dates=[known], new_dates=[release(g="pk", t="punos fluidos", u=URL + "x")])["salidas"]
        self.assertEqual(out, [known])

    def test_several_codes(self):
        known = release(g="db", t="Mazos de inicio (FS13 y FS14)")
        found = [release(g="db", t=f"Starter Deck {c}", u=URL + c) for c in ("FS13", "FS14")]
        self.assertEqual(run(old_dates=[known], new_dates=found)["salidas"], [known])

    def test_past_releases(self):
        old = [release(f="2026-12-08", t="Fuera"), release(f="2026-12-09", t="Aún")]
        found = [release(f="2026-10-01", t="Antigua"), release(f="2026-12-10", t="Reciente")]
        self.assertEqual([s["t"] for s in run(old_dates=old, new_dates=found)["salidas"]], ["Aún", "Reciente"])


class File(unittest.TestCase):
    def test_same_layout_byte_by_byte(self):
        raw = (noticias.ROOT / "noticias.json").read_bytes()
        self.assertEqual(noticias.dumps(json.loads(raw)).encode("utf8"), raw)

    def main(self, *sources):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "noticias.json"
            old = {"at": "2026-12-01", "noticias": [news(f=noticias.date.today().isoformat())], "salidas": []}
            path.write_text(noticias.dumps(old), encoding="utf8")
            with mock.patch.object(noticias, "PATH", path), mock.patch.object(noticias, "SOURCES", list(sources)), \
                    contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                code = noticias.main()
            return code, old, json.loads(path.read_text(encoding="utf8"))

    def test_broken_source_deletes_nothing(self):
        def broken():
            raise RuntimeError("caída")
        works = ("bien", lambda: ([], [release(f="2099-01-01")]), False)
        for source in (broken, lambda: ([], noticias.dotgg_releases("[]"))):
            code, old, new = self.main(("mal", source, False), works)
            self.assertEqual(code, 1)
            self.assertEqual(new["noticias"], old["noticias"])
            self.assertEqual(len(new["salidas"]), 1)
            code, old, new = self.main(("mal", source, False))
            self.assertEqual((code, new), (1, old))

    def test_nothing_left_after_filtering_is_not_an_error(self):
        code, old, new = self.main(("vacía", lambda: ([], []), True))
        self.assertEqual((code, new["noticias"]), (0, old["noticias"]))


def rift(*items):
    data = {"props": {"pageProps": {"page": {"blades": [{}, {"items": [
        {"publishedAt": "2026-12-10T17:00:00.000Z", "title": t, "action": {"payload": {"url": u}}} for t, u in items]}]}}}}
    return f'<script id="__NEXT_DATA__" type="application/json">{json.dumps(data)}</script>'


class Parsers(unittest.TestCase):
    def test_pokemon_rss(self):
        item = lambda t, d: f"<item><title>{t}</title><link>https://pokemon.gamespress.com/es/a</link><pubDate>{d}</pubDate></item>"
        rss = lambda *i: f"<rss><channel>{''.join(i)}</channel></rss>"
        out = noticias.pokemon_rss(rss(item("ALERTA INFORMATIVA: Algo del JCC Pokémon", "Fri, 11 Dec 2026 14:54:53 Z"),
                                       item("Juego de Cartas Coleccionables nuevo", "Tue, 20 Oct 2026 14:19:40 +0100"),
                                       item("JCC Pokémon Pocket", "Fri, 11 Dec 2026 14:54:53 Z"),
                                       item("Un videojuego", "Fri, 11 Dec 2026 14:54:53 Z")))
        self.assertEqual([(n["t"], n["f"]) for n in out],
                         [("Algo del JCC Pokémon", "2026-12-11"), ("Juego de Cartas Coleccionables nuevo", "2026-10-20")])
        self.assertEqual(noticias.pokemon_rss(rss(item("Un videojuego", ""))), [])
        for bad in (rss(), '<!DOCTYPE x [<!ENTITY a "b">]><rss/>'):
            with self.assertRaises(RuntimeError):
                noticias.pokemon_rss(bad)

    def test_pokemon_release(self):
        text = ("<p>La nueva expansión del juego (JCC), <b>Serie-Nombre Inventado</b> , saldrá al mercado el "
                "sábado 6 de febrero de 2027 en tiendas.</p>")
        self.assertEqual(noticias.pokemon_release(text), ("Serie: Nombre Inventado", "2027-02-06"))
        for other in ("La expansión, Serie-Nombre, ya está disponible. Saldrá el 6 de febrero de 2027.",
                      "La expansión, Serie-Nombre, llegará el 6 de febrero de 2027 a JCC Pokémon Live.",
                      "Los torneos de la expansión, Serie-Nombre, comenzarán el 23 de enero de 2027."):
            self.assertIsNone(noticias.pokemon_release(other))

    def test_riftbound(self):
        english = rift(("News A", "/en-us/news/x/a"), ("News B", "/en-us/news/x/b/"), ("Merch drop", "/en-us/news/x/m"),
                       ("Video", "https://youtu.be/1"), ("Other", "https://example.com/news/1"))
        spanish = rift(("Noticia A", "/es-es/news/x/a/"), ("Sorteo", "/es-es/news/x/s"),
                       ("B en inglés", "https://playriftbound.com/en-us/news/x/b"))
        out = noticias.riftbound_news(english, spanish)
        self.assertEqual([(n["t"], n["u"]) for n in out],
                         [("Noticia A", "https://playriftbound.com/es-es/news/x/a/"),
                          ("News B", "https://playriftbound.com/en-us/news/x/b/")])
        with self.assertRaises(RuntimeError):
            noticias.riftbound_news("<html></html>")

    def test_translation_updates_only_automatic(self):
        en, es = URL + "en-us/news/a", URL + "es-es/news/a/"
        found = [news(g="rb", t="Noticia", u=es)]
        auto = run([news(g="rb", t="News", u=en, auto=1)], new_news=found)["noticias"]
        self.assertEqual([(n["t"], n["u"], n["id"]) for n in auto], [("Noticia", es, "News")])
        hand = news(g="rb", t="A mano", u=en)
        self.assertEqual(run([hand], new_news=found)["noticias"], [hand])
        spanish = news(g="rb", t="Noticia", u=es, auto=1)
        self.assertEqual(run([spanish], new_news=[news(g="rb", t="News", u=en)])["noticias"], [spanish])

    def test_dragonball_news(self):
        item = lambda c, t: (f'<li class="newsItem"><a href="/fw/en/news/1.html" class="newsLink"></a>'
                             f'<div class="newsCategory x"><p>{c}</p></div><time datetime="2026-12-19">x</time>'
                             f'<h3 class="newsText">{t}</h3></li>')
        out = noticias.dragonball_news(item("PRODUCTS", "BOOSTER PACK -MADE UP NAME- [FB99]") + item("EVENTS", "No")
                                       + item("NEWS", "[DIGITAL ver.] No") + item("NEWS", "FAQ &amp; RULES EX"))
        self.assertEqual([n["t"] for n in out], ["Booster Pack: Made Up Name (FB99)", "FAQ & Rules EX"])
        self.assertEqual(out[0]["u"], "https://www.dbs-cardgame.com/fw/en/news/1.html")
        with self.assertRaises(RuntimeError):
            noticias.dragonball_news("<ul></ul>")

    def test_dragonball_releases(self):
        card = lambda t, d: (f'<a href="/fw/en/products/1.html" class="cardLink"><h3 class="cardText">{t}</h3>'
                             f'<dl><dt class="x">RELEASE</dt>\n<dd class="y">{d}</dd></dl></a>')
        page = lambda *c: f'<section id="comingsoon">{"".join(c)}</section>'
        out = noticias.dragonball_releases(page(
            card("BOOSTER PACK THE MADE UP ONE [FB99]", "March 12, 2027"), card("STORY BOOSTER 09 [ST09]", "2027.01.15"),
            card("STARTER DECK EX THE END OF IT [FS99]", "January 22, 2027"), card("BOX", "January 2027"),
            card("SLEEVE", ".")))
        self.assertEqual([(s["t"], s["k"], s["f"]) for s in out],
                         [("The Made Up One (FB99)", "Expansión", "2027-03-12"),
                          ("Story Booster 09 (ST09)", "Expansión", "2027-01-15"),
                          ("The End of It (FS99)", "Mazo de inicio", "2027-01-22")])
        self.assertEqual(noticias.dragonball_releases(page(card("BOX", "."))), [])
        with self.assertRaises(RuntimeError):
            noticias.dragonball_releases(page())


if __name__ == "__main__":
    unittest.main()
