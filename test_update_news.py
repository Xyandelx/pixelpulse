import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree

import update_news
import write_reports


NOW = datetime(2026, 12, 11, 2, tzinfo=timezone.utc)
SOURCE = {
    "id": "reporte-steam-570-123456",
    "game": "Dota 2",
    "title": "Update released",
    "publisher": "Studio",
    "published": NOW.isoformat(),
    "source": "https://store.steampowered.com/news/app/570/view/123456",
    "content": "The new build provides fixes for the guild interface and adjusts cooperative missions.",
}
DRAFT = {
    "publish": True,
    "title": "Dota 2 ajusta las misiones cooperativas",
    "summary": "Una actualización corrige fallos en la interfaz del gremio y ajusta las misiones cooperativas.",
    "sections": [
        {
            "heading": "La actualización",
            "paragraphs": [
                "El estudio del juego anunció una nueva versión que toca las misiones cooperativas. La publicación describe ajustes a esas partidas y menciona además una corrección de la interfaz del gremio.",
                "Son dos áreas distintas. Una de ellas sirve para coordinar a los miembros del grupo, mientras que la segunda se relaciona con las tareas que se realizan durante una partida.",
            ],
        },
        {
            "heading": "La interfaz del gremio",
            "paragraphs": [
                "La información publicada señala cambios en los menús del gremio. Por ese motivo, quienes consultan ese apartado durante sus sesiones pueden identificarlo como uno de los elementos que toca esta entrega.",
                "El comunicado distingue las correcciones de interfaz de los ajustes a las misiones. La referencia de la actualización describe el alcance de los dos trabajos sin presentar funciones nuevas fuera de esos apartados.",
            ],
        },
        {
            "heading": "El juego cooperativo",
            "paragraphs": [
                "Los ajustes también llegan a la parte cooperativa de las partidas. El anuncio la señala entre los cambios confirmados junto con las correcciones en los menús, que corresponden a un apartado distinto.",
                "La publicación oficial permite identificar qué partes del juego reciben cambios con esta versión. Los detalles del comunicado son la referencia para distinguir esta actualización de los anuncios anteriores del estudio.",
            ],
        },
    ],
}


class ReportsTest(unittest.TestCase):
    def test_candidate_requires_recent_official_source(self):
        item = {
            "gid": "123456", "appid": 570, "date": int(NOW.timestamp()), "feedname": write_reports.STEAM_FEED,
            "title": "Update released", "contents": ("A detailed official announcement with facts. " * 30),
            "url": SOURCE["source"],
        }
        self.assertEqual(write_reports.candidate(item, 570, "Dota 2", NOW)["id"], SOURCE["id"])
        self.assertIsNone(write_reports.candidate({**item, "url": "https://example.com/a"}, 570, "Dota 2", NOW))
        self.assertIsNone(write_reports.candidate({**item, "feedname": "pcgamer"}, 570, "Dota 2", NOW))
        self.assertIsNone(write_reports.candidate({**item, "date": 100}, 570, "Dota 2", NOW))

    def test_report_uses_written_body_and_primary_source(self):
        with patch.object(write_reports, "chat", side_effect=[DRAFT, {"verified": True}]) as model:
            result = write_reports.draft_report(SOURCE, NOW)
        self.assertEqual(model.call_count, 2)
        self.assertEqual(result["title"], DRAFT["title"])
        self.assertEqual(result["officialSource"]["url"], SOURCE["source"])
        self.assertEqual(result["body"].count("## "), 3)
        self.assertGreater(len(result["body"].split()), 155)

    def test_rejects_short_or_unverified_articles(self):
        with self.assertRaises(ValueError):
            write_reports.validate_draft({**DRAFT, "sections": []}, SOURCE)
        with patch.object(write_reports, "chat", side_effect=[DRAFT, {"verified": False}]):
            with self.assertRaises(ValueError):
                write_reports.draft_report(SOURCE, NOW)

    def test_feed_includes_original_report_and_uses_internal_link(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(update_news, "OUT_DIR", directory), patch.object(
            update_news, "SITE_URL", "https://example.com/pixelpulse"
        ), patch.object(write_reports, "chat", side_effect=[DRAFT, {"verified": True}]):
            report = write_reports.draft_report(SOURCE, NOW)
            Path(directory, "reports.json").write_text(json.dumps({"items": [report]}), encoding="utf-8")
            update_news.write_metadata()
            expected = "https://example.com/pixelpulse/?nota=" + SOURCE["id"]
            feed = ElementTree.parse(Path(directory, "feed.xml"))
            self.assertIn(expected, [link.text for link in feed.findall("./channel/item/link")])
            sitemap = ElementTree.parse(Path(directory, "sitemap.xml"))
            self.assertIn(expected, [url.text for url in sitemap.findall(".//{*}loc")])
