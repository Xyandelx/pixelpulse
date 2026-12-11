#!/usr/bin/env python3
"""PixelPulse: lee feeds RSS/Atom de noticias de videojuegos y genera
news.json, feed.xml, sitemap.xml y robots.txt.

Solo usa la biblioteca estándar de Python: no hay nada que instalar ni pagar.
Para agregar o quitar medios, edita la lista FEEDS.
"""
import html
import json
import os
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime, parsedate_to_datetime
from urllib.parse import urlencode
from xml.sax.saxutils import escape
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

SITE_NAME = "PixelPulse"
SITE_URL = os.environ.get("SITE_URL", "").rstrip("/")
OUT_DIR = os.environ.get("OUT_DIR", os.path.dirname(os.path.abspath(__file__)))

# "cats" fuerza categorías para medios especializados en una plataforma.
FEEDS = [
    # Español
    {"name": "Vandal", "url": "https://vandal.elespanol.com/xml.cgi", "lang": "es"},
    {"name": "HobbyConsolas", "url": "https://www.hobbyconsolas.com/feed", "lang": "es"},
    {"name": "3DJuegos", "url": "https://www.3djuegos.com/feeds/noticias.xml", "lang": "es"},
    {"name": "LevelUp", "url": "https://www.levelup.com/rss", "lang": "es"},
    {"name": "Areajugones", "url": "https://www.areajugones.es/feed/", "lang": "es"},
    # Inglés
    {"name": "IGN", "url": "https://feeds.feedburner.com/ign/all", "lang": "en"},
    {"name": "GameSpot", "url": "https://www.gamespot.com/feeds/news/", "lang": "en"},
    {"name": "Eurogamer", "url": "https://www.eurogamer.net/feed", "lang": "en"},
    {"name": "PC Gamer", "url": "https://www.pcgamer.com/rss/", "lang": "en", "cats": ["pc"]},
    {"name": "Rock Paper Shotgun", "url": "https://www.rockpapershotgun.com/feed", "lang": "en", "cats": ["pc"]},
    {"name": "VG247", "url": "https://www.vg247.com/feed", "lang": "en"},
    {"name": "Nintendo Life", "url": "https://www.nintendolife.com/feeds/latest", "lang": "en", "cats": ["nintendo"]},
    {"name": "Push Square", "url": "https://www.pushsquare.com/feeds/latest", "lang": "en", "cats": ["playstation"]},
    {"name": "Pure Xbox", "url": "https://www.purexbox.com/feeds/latest", "lang": "en", "cats": ["xbox"]},
]

# Categorías por palabras clave (español e inglés) en título + resumen.
CATEGORIES = {
    "pc": [r"\bpc\b", r"\bsteam\b", r"epic games", r"\bgog\b", r"nvidia", r"\bamd\b", r"\bgpu\b"],
    "playstation": [r"playstation", r"\bps[345]\b", r"\bps vr"],
    "xbox": [r"xbox", r"game pass"],
    "nintendo": [r"nintendo", r"switch 2", r"zelda", r"\bmario\b", r"pok[eé]mon"],
    "mobile": [r"\bm[oó]vil(es)?\b", r"\bmobile\b", r"android", r"\bios\b", r"iphone", r"app store", r"google play"],
    "esports": [r"e-?sports?", r"valorant", r"league of legends", r"torneo", r"tournament", r"\bcs2\b", r"dota"],
    "releases": [r"lanzamiento", r"\blaunch", r"release date", r"fecha de (salida|lanzamiento)",
                 r"out now", r"disponible ya", r"tr[aá]iler", r"\btrailer"],
}

MAX_PER_FEED = 25
MAX_TOTAL = 200
MAX_AGE_DAYS = 30
EDITION_SIZE = 5
try:
    BOGOTA = ZoneInfo("America/Bogota")
except ZoneInfoNotFoundError:
    BOGOTA = timezone(timedelta(hours=-5))
MONTHS_ES = (
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
)
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; PixelPulseBot/1.0)"}


def local(tag):
    """Nombre de etiqueta sin namespace."""
    return tag.rsplit("}", 1)[-1] if "}" in tag else tag


def child_text(el, *names):
    for c in el:
        if local(c.tag) in names and (c.text or "").strip():
            return c.text.strip()
    return ""


def clean(text, limit=220):
    text = re.sub(r"<[^>]+>", " ", text or "")
    text = html.unescape(text)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) > limit:
        text = text[:limit].rsplit(" ", 1)[0] + "…"
    return text


def parse_date(raw):
    """Devuelve datetime UTC o None si no hay fecha válida."""
    if not raw:
        return None
    try:
        d = parsedate_to_datetime(raw)
    except Exception:
        try:
            d = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        except Exception:
            return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    d = d.astimezone(timezone.utc)
    return min(d, datetime.now(timezone.utc))  # sin fechas en el futuro


def to_dt(iso):
    return datetime.fromisoformat(iso)


def normalize_image(url):
    url = (url or "").strip()
    if url.startswith("//"):
        url = "https:" + url
    if url.startswith("http://"):
        url = "https://" + url[len("http://"):]
    return url if url.startswith("https://") else ""


def find_image(item):
    for c in item.iter():
        name = local(c.tag)
        if name in ("content", "thumbnail") and c.get("url"):
            t = c.get("type", "")
            if name == "thumbnail" or t.startswith("image") or c.get("medium") == "image" or not t:
                return normalize_image(c.get("url"))
        if name == "enclosure" and c.get("type", "").startswith("image") and c.get("url"):
            return normalize_image(c.get("url"))
    blob = child_text(item, "encoded") + child_text(item, "description", "summary", "content")
    m = re.search(r'<img[^>]+src=["\']([^"\']+)["\']', html.unescape(blob))
    return normalize_image(m.group(1)) if m else ""


def find_link(item):
    for c in item:
        if local(c.tag) == "link":
            href = c.get("href") or (c.text or "").strip()
            if href:
                return href
    return ""


def categorize(feed, text):
    cats = list(feed.get("cats", []))
    low = text.lower()
    for cat, patterns in CATEGORIES.items():
        if cat not in cats and any(re.search(p, low) for p in patterns):
            cats.append(cat)
    return cats


def fetch_feed(feed):
    req = urllib.request.Request(feed["url"], headers=HEADERS)
    with urllib.request.urlopen(req, timeout=25) as resp:
        data = resp.read()
    root = ET.fromstring(data)
    entries = [e for e in root.iter() if local(e.tag) in ("item", "entry")]
    out = []
    for it in entries[:MAX_PER_FEED]:
        title = clean(child_text(it, "title"), 200)
        link = find_link(it)
        if not title or not link.lower().startswith(("http://", "https://")):
            continue
        date = parse_date(child_text(it, "pubDate", "published", "updated", "date"))
        summary = clean(child_text(it, "description", "summary", "content"))
        out.append(
            {
                "title": title,
                "link": link,
                "summary": summary,
                "image": find_image(it),
                "source": feed["name"],
                "lang": feed["lang"],
                "cats": categorize(feed, f"{title} {summary}"),
                "date": date.isoformat() if date else None,
                "feed_dated": date is not None,
            }
        )
    return out


def safe_fetch(feed):
    try:
        items = fetch_feed(feed)
        print(f"OK    {feed['name']}: {len(items)} noticias")
        return items
    except Exception as e:  # un medio caído no debe tumbar a los demás
        print(f"FALLO {feed['name']}: {e}", file=sys.stderr)
        return []


def load_previous():
    path = os.path.join(OUT_DIR, "news.json")
    try:
        with open(path, encoding="utf-8") as f:
            items = json.load(f).get("items", [])
        return [i for i in items if isinstance(i, dict) and i.get("link") and i.get("date")]
    except Exception:
        return []


def load_editorial():
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "editorial.json")
    with open(path, encoding="utf-8-sig") as f:
        items = json.load(f)["items"]
    items.extend(load_auto_editions())
    return sorted(items, key=lambda article: to_dt(article["date"]), reverse=True)


def load_auto_editions():
    try:
        with open(os.path.join(OUT_DIR, "editions.json"), encoding="utf-8-sig") as f:
            return json.load(f)["items"]
    except FileNotFoundError:
        return []


def select_headlines(items, language, now):
    earliest = now - timedelta(hours=24)
    selected = []
    sources = set()
    titles = set()
    for item in items:
        if item["lang"] != language or not item.get("feed_dated") or to_dt(item["date"]) < earliest:
            continue
        key = re.sub(r"[\W_]+", " ", item["title"].casefold()).strip()
        if item["source"] in sources or key in titles:
            continue
        selected.append(item)
        sources.add(item["source"])
        titles.add(key)
        if len(selected) == EDITION_SIZE:
            break
    return selected


def make_edition(items, language, now, previous):
    today = now.astimezone(BOGOTA)
    day = today.date().isoformat()
    edition_id = f"edicion-{day}-{language}"
    es = language == "es"
    date_label = f"{today.day} de {MONTHS_ES[today.month - 1]} de {today.year}" if es else today.strftime("%B %d, %Y")
    intro = (
        "PixelPulse reúne titulares recientes de los medios que consulta. Esta edición se actualiza cuando aparecen nuevas entradas. Cada bloque identifica al medio que reportó la información."
        if es else "PixelPulse rounds up recent headlines from the outlets it follows. This edition updates as new entries arrive. Each section credits the outlet that reported the story."
    )
    sections = [intro]
    for item in items:
        excerpt = clean(item["summary"], 150)
        credit = f"Fuente: {item['source']}." if es else f"Source: {item['source']}."
        if excerpt:
            credit += " " + ("Del resumen del medio: " if es else "From the outlet’s summary: ") + excerpt
        sections.extend((f"## {item['title']}", credit))
    return {
        "id": edition_id,
        "title": f"Noticias de videojuegos del {date_label}" if es else f"Gaming news for {date_label}",
        "summary": (
            "Titulares recientes de videojuegos, reunidos por PixelPulse en una edición que se actualiza automáticamente."
            if es else "Recent gaming headlines, collected by PixelPulse in an automatically updated edition."
        ),
        "body": "\n\n".join(sections),
        "author": "PixelPulse",
        "date": previous.get(edition_id, {}).get("date", now.isoformat()),
        "lang": language,
        "cats": list(dict.fromkeys(cat for item in items for cat in item["cats"])),
        "image": "assets/edicion-diaria.jpg",
        "imageAlt": "Teclado y mando de videojuegos" if es else "Gaming keyboard and controller",
        "automated": True,
    }


def update_editions(items, now):
    previous = load_auto_editions()
    editions = {edition["id"]: edition for edition in previous}
    for language in ("es", "en"):
        headlines = select_headlines(items, language, now)
        if headlines:
            edition = make_edition(headlines, language, now, editions)
            editions[edition["id"]] = edition
    saved = sorted(editions.values(), key=lambda edition: to_dt(edition["date"]), reverse=True)
    if saved != previous:
        write_json("editions.json", {"items": saved})
    return saved


def write_json(name, payload):
    path = os.path.join(OUT_DIR, name)
    temporary = f"{path}.{os.getpid()}.tmp"
    with open(temporary, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
        f.write("\n")
    os.replace(temporary, path)


def editorial_url(article):
    return f"{SITE_URL}/?{urlencode({'nota': article['id']})}"


def write_feed(items):
    parts = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0"><channel>',
        f"<title>{escape(SITE_NAME)}</title>",
        f"<link>{escape(SITE_URL)}/</link>",
        "<description>Guías y noticias de videojuegos de PixelPulse</description>",
    ]
    if items:
        parts.append(f"<lastBuildDate>{format_datetime(to_dt(items[0]['date']))}</lastBuildDate>")
    for it in items[:50]:
        link = escape(editorial_url(it))
        categories = "".join(f"<category>{escape(cat)}</category>" for cat in it["cats"])
        parts.append(
            "<item>"
            f"<title>{escape(it['title'])}</title>"
            f"<link>{link}</link>"
            f'<guid isPermaLink="true">{link}</guid>'
            f"<description>{escape(it['summary'])}</description>"
            f"{categories}"
            f"<pubDate>{format_datetime(to_dt(it['date']))}</pubDate>"
            "</item>"
        )
    parts.append("</channel></rss>")
    with open(os.path.join(OUT_DIR, "feed.xml"), "w", encoding="utf-8") as f:
        f.write("\n".join(parts))


def write_site_files(editorial):
    if SITE_URL:
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        pages = ["", "about.html", "privacy.html", "contact.html"]
        urls = "".join(
            f"<url><loc>{escape(SITE_URL)}/{p}</loc><lastmod>{today}</lastmod></url>" for p in pages
        )
        urls += "".join(f"<url><loc>{escape(editorial_url(article))}</loc></url>" for article in editorial)
        with open(os.path.join(OUT_DIR, "sitemap.xml"), "w", encoding="utf-8") as f:
            f.write(
                '<?xml version="1.0" encoding="UTF-8"?>'
                f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>'
            )
    robots = "User-agent: *\nAllow: /\n"
    if SITE_URL:
        robots += f"Sitemap: {SITE_URL}/sitemap.xml\n"
    with open(os.path.join(OUT_DIR, "robots.txt"), "w", encoding="utf-8") as f:
        f.write(robots)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    if sys.argv[1:] == ["--editorial-only"]:
        write_metadata()
        return

    with ThreadPoolExecutor(max_workers=6) as pool:
        fresh = [it for res in pool.map(safe_fetch, FEEDS) for it in res]

    if not fresh:
        print("No se obtuvo ninguna noticia; se conserva el news.json anterior.", file=sys.stderr)
        write_metadata()
        return

    previous = {i["link"]: i for i in load_previous()}
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()
    merged = dict(previous)
    for it in fresh:
        if it["date"] is None:  # sin fecha en el feed: conserva la que ya tenía
            old_item = previous.get(it["link"], {})
            it["date"] = old_item.get("date", now_iso)
            it["feed_dated"] = old_item.get("feed_dated", False)
        merged[it["link"]] = it

    cutoff = now - timedelta(days=MAX_AGE_DAYS)
    items = [i for i in merged.values() if to_dt(i["date"]) >= cutoff]
    items.sort(key=lambda x: to_dt(x["date"]), reverse=True)
    items = items[:MAX_TOTAL]

    write_json("news.json", {"updated": now_iso, "items": items})
    update_editions(items, now)
    write_metadata()
    print(f"Listo: {len(items)} noticias guardadas.")


def write_metadata():
    editorial = load_editorial()
    if SITE_URL:
        write_feed(editorial)
    write_site_files(editorial)


if __name__ == "__main__":
    main()
