import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree

import update_news


NOW = datetime(2026, 12, 11, 2, tzinfo=timezone.utc)


def headline(title, source, *, age=1, lang="es", dated=True):
    return {
        "title": title,
        "source": source,
        "summary": "Información de ejemplo para la prueba.",
        "lang": lang,
        "cats": [],
        "date": (NOW - timedelta(hours=age)).isoformat(),
        "feed_dated": dated,
    }


class AutomatedEditionsTest(unittest.TestCase):
    def test_editions_use_recent_dated_headlines_and_keep_the_same_link(self):
        items = [
            headline("Un parche llega esta semana", "Medio uno"),
            headline("Otra nota del mismo medio", "Medio uno"),
            headline("Un parche llega esta semana", "Medio dos"),
            headline("Novedades de un estudio", "Medio dos"),
            headline("Sin fecha confirmada", "Medio tres", dated=False),
            headline("Nota de ayer", "Medio cuatro", age=25),
            headline("A new game announcement", "English outlet", lang="en"),
        ]
        with tempfile.TemporaryDirectory() as directory, patch.object(update_news, "OUT_DIR", directory):
            editions = update_news.update_editions(items, NOW)
            self.assertEqual(len(editions), 2)
            es = next(edition for edition in editions if edition["lang"] == "es")
            self.assertEqual(es["id"], "edicion-2026-12-10-es")
            self.assertIn("Fuente: Medio uno.", es["body"])
            self.assertIn("Novedades de un estudio", es["body"])
            self.assertNotIn("del mismo medio", es["body"])
            self.assertEqual(es["body"].count("Un parche llega esta semana"), 1)
            self.assertNotIn("Sin fecha confirmada", es["body"])
            self.assertNotIn("Nota de ayer", es["body"])
            self.assertTrue(es["automated"])
            changed = [headline("Un nuevo anuncio", "Medio cinco"), *items]
            updated = update_news.update_editions(changed, NOW + timedelta(minutes=30))
            same = next(edition for edition in updated if edition["id"] == es["id"])
            self.assertEqual(same["date"], es["date"])
            self.assertIn("Un nuevo anuncio", same["body"])
            self.assertEqual(update_news.update_editions([], NOW + timedelta(days=1)), updated)
            disk = json.loads(Path(directory, "editions.json").read_text(encoding="utf-8"))
            self.assertEqual(disk["items"], updated)

    def test_feed_and_sitemap_use_links_inside_pixelpulse(self):
        with tempfile.TemporaryDirectory() as directory, (
            patch.object(update_news, "OUT_DIR", directory)
        ), patch.object(update_news, "SITE_URL", "https://example.com/pixelpulse"):
            update_news.update_editions([headline("Novedad & juego", "Medio")], NOW)
            update_news.write_metadata()
            expected = "https://example.com/pixelpulse/?nota=edicion-2026-12-10-es"
            feed = ElementTree.parse(Path(directory, "feed.xml"))
            self.assertIn(expected, [link.text for link in feed.findall("./channel/item/link")])
            sitemap = ElementTree.parse(Path(directory, "sitemap.xml"))
            self.assertIn(expected, [url.text for url in sitemap.findall(".//{*}loc")])
