#!/usr/bin/env python3
"""Build UBUGOE from site/apps/*.json into site/dist/.

A static site: no server, no database, no login. The pages are fully
pre-rendered; small first-party scripts add the icon sphere, the search on the
all-apps page, a detail-page animation and (site.js, on every page) the service
worker and the add-to-home-screen hint (CSP script-src 'self').

    python3 site/build.py                     # local preview, today = today in Japan
    python3 site/build.py --today 2026-11-10  # fixed date (reproducible)
    python3 site/build.py --production --site-url https://... --submit-url https://... --contact-url https://...

Every piece of listing text goes through html.escape; data for the scripts is
JSON with <, > and & escaped. The generated HTML has no inline script, no
inline style and no event-handler attributes.
"""
import argparse
import hashlib
import html
import json
import pathlib
import re
import shutil
import sys
from datetime import date, datetime, time, timedelta, timezone
from email.utils import format_datetime
from urllib.parse import quote, urlencode, urlsplit

from check_listing import CATEGORIES, COLOR_RE, PLATFORMS, check_icon, load_all

HERE = pathlib.Path(__file__).resolve().parent
SITE_NAME = "UBUGOE"
CONTACT_EMAIL = "contact@ubugoe.jp"
X_URL = "https://x.com/ubugoe_jp"  # 運営の X。毎朝・毎晩アプリを1つずつ紹介している（D-030）
TAGLINE = "AIで作られたアプリが集まる場所"
JST = timezone(timedelta(hours=9))
RAIL_SIZE = 12        # listings in the home page's 新着 rail
FEED_SIZE = 30
# Used only by local builds; --production requires the real values.
DEV_SITE_URL = "http://localhost:8000"
DEV_SUBMIT_URL = "https://github.com/appworld-jp/appworld/issues/new?template=listing.yml"
DEV_CONTACT_URL = "https://github.com/appworld-jp/appworld/issues/new"
# Tile colour for a listing without "color" (picked by its id, so it never changes).
FALLBACK_COLORS = ["#D9775A", "#3E8C84", "#4C6FD1", "#B9567E", "#8A64C8", "#C9A13A",
                   "#4E9A6B", "#5A7FA0", "#C46B4E", "#3F8FB5", "#6C5BB0", "#8E6B9E"]
OPERATOR_NOTE = "UBUGOEの運営が作ったアプリです。"
# Share images (og:image), made by tools/make_og.mjs: og/<id>.png per listing, og/default.png for the rest.
OG_SIZE = (1200, 630)
OG_DEFAULT = "og/default.png"
OG_DEFAULT_ALT = f"{SITE_NAME} — AIで作られたアプリがここに集まる。"
# Add to home screen: the page background (white) and the icons made by tools/make_site_icons.mjs.
THEME_COLOR = "#FFFFFF"
PWA_ICONS = [("icon-192.png", "192x192", "image/png", "any"), ("icon-512.png", "512x512", "image/png", "any"),
             ("icon-maskable-512.png", "512x512", "image/png", "maskable"), ("favicon.svg", "any", "image/svg+xml", "any")]
# The service worker precaches the regular-weight pieces of the font that the shell pages need
# (fonts.css is split by unicode-range); 500 and 700 are cached as pages use them.
FONT_WEIGHTS = (400,)

e = html.escape


# ---------- small helpers ----------

def dotted(iso: str) -> str:
    return iso.replace("-", ".")


def jdate(iso: str) -> str:
    d = date.fromisoformat(iso)
    return f"{d.year}年{d.month}月{d.day}日"


def color(app: dict) -> str:
    c = app.get("color")
    if isinstance(c, str) and COLOR_RE.match(c):
        return c.upper()
    return FALLBACK_COLORS[int(hashlib.sha256(app["id"].encode()).hexdigest()[:6], 16) % len(FALLBACK_COLORS)]


def on_white_text(hex_color: str) -> str:
    """The colour, darkened just enough that white text on it reads (contrast 4.5:1 or more)."""
    r, g, b = (int(hex_color[i:i + 2], 16) for i in (1, 3, 5))

    def lum(cs):
        def ch(c):
            c /= 255
            return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
        return 0.2126 * ch(cs[0]) + 0.7152 * ch(cs[1]) + 0.0722 * ch(cs[2])
    for step in range(0, 101, 2):
        k = 1 - step / 100
        cs = (round(r * k), round(g * k), round(b * k))
        if 1.05 / (lum(cs) + 0.05) >= 4.5:
            return "#%02X%02X%02X" % cs
    return "#000000"


def genre(app: dict) -> str:
    return CATEGORIES[app["category"]]


def platform(app: dict) -> str:
    return PLATFORMS[app["platform"]]


def stage(app: dict) -> str:
    return "試作中" if app.get("beta") else "公開中"


def open_label(app: dict) -> str:
    if app["platform"] == "ios":
        return "TestFlightで開く ↗" if app.get("beta") else "App Storeで開く ↗"
    if app["platform"] == "android":
        return "Google Playで開く ↗"
    return "アプリを開く ↗"


def script_json(value) -> str:
    """JSON that is safe inside a .js file served to the page."""
    return (json.dumps(value, ensure_ascii=False, separators=(",", ":"))
            .replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026"))


class Site:
    """Everything a page needs to know: URLs, asset versions, the listings."""

    def __init__(self, out: pathlib.Path, site_url: str, submit_url: str, contact_url: str, icons: pathlib.Path):
        self.out, self.site_url, self.submit_url, self.contact_url, self.icons = out, site_url.rstrip("/"), submit_url, contact_url, icons
        self.versions: dict[str, str] = {}

    def abs_url(self, page: str) -> str:
        """Absolute URL as the host serves it (Cloudflare Pages drops .html; index.html is /)."""
        if page in ("", "index.html"):
            return self.site_url + "/"
        return self.site_url + "/" + quote(page.removesuffix(".html"))

    def asset(self, name: str) -> str:
        """A same-origin asset with a content hash, so it can be cached for a long time."""
        if name not in self.versions:
            self.versions[name] = hashlib.sha256((self.out / name).read_bytes()).hexdigest()[:10]
        return f"{name}?v={self.versions[name]}"

    def og_image(self, app: dict | None = None) -> tuple[str, str]:
        """Absolute URL and alt text of a page's share image: the app's own when it has one, else the default."""
        if app and (self.out / "og" / f"{app['id']}.png").is_file():
            name, alt = f"og/{app['id']}.png", f"{app['name']} — {app['tagline']}"
        elif (self.out / OG_DEFAULT).is_file():
            name, alt = OG_DEFAULT, OG_DEFAULT_ALT
        else:
            return "", ""
        return f"{self.site_url}/{self.asset(name)}", alt

    def icon_src(self, app: dict) -> str:
        return self.asset(f"icons/{app['id']}.svg") if app.get("icon") else ""


# ---------- shared page parts ----------

# (href, label in the top bar, label in the phone tab bar, icon). The top bar is for wide screens;
# phones (<= 720px, app.css) get the tab bar at the bottom instead.
NAV = [("index.html", "ホーム", "ホーム", "home"), ("apps.html", "アプリ", "探す", "find"),
       ("index.html#new", "新着", "新着", "new"), ("index.html#own", "自分用にする", "", ""),
       ("submit.html", "掲載する", "掲載する", "add")]
# The code of each operator app is sold on BOOTH (tools/lab_booth.json: app id -> item number).
BOOTH_SHOP = "https://ubugoe.booth.pm/"
BOOTH_SET = "https://ubugoe.booth.pm/items/9401293"  # 自分の名前で公開セット（アプリはバリエーションで選ぶ）
_BOOTH_FILE = HERE.parent / "tools" / "lab_booth.json"
BOOTH_ITEMS = json.loads(_BOOTH_FILE.read_text(encoding="utf-8")) if _BOOTH_FILE.is_file() else {}
TAB_ICONS = {
    "home": '<path d="M4 10.4 12 4l8 6.4V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z"/>',
    "new": '<path d="M12 3.5l2.1 5.4 5.4 2.1-5.4 2.1L12 18.5l-2.1-5.4L4.5 11l5.4-2.1z"/><path d="M18.5 16.5v4M16.5 18.5h4"/>',
    "find": '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
    "add": '<rect x="4" y="4" width="16" height="16" rx="5"/><path d="M12 8.5v7M8.5 12h7"/>',
}


def nav_href(href: str, current: str, root: str) -> str:
    """On the home page 新着 is a plain in-page jump (no reload through the host's /index.html -> / redirect)."""
    return href[len("index.html"):] if current == "index.html" and href.startswith("index.html#") else root + href


def header(current: str, root: str, over: bool = False) -> str:
    links = ""
    for href, label, _, _ in NAV:
        if href == "index.html":
            continue  # the site's name is the way home
        on = href == current
        classes = " ".join(c for c in ("keep" if href == "submit.html" else "", "on" if on else "") if c)
        attrs = (f' class="{classes}"' if classes else "") + (' aria-current="page"' if on else "")
        links += f'<a{attrs} href="{nav_href(href, current, root)}">{label}</a>'
    return (f'<header class="nav g{" over" if over else ""}"><div class="in">'
            f'<a class="logo" href="{root}index.html" aria-label="{SITE_NAME} ホーム">{SITE_NAME}</a>'
            f'<nav class="top" aria-label="メイン">{links}</nav></div></header>')


def tab_bar(current: str, root: str) -> str:
    """The phone navigation: four tabs fixed at the bottom (hidden on wide screens by app.css)."""
    tabs = ""
    for href, _, label, icon in NAV:
        if not icon:
            continue
        on = ' class="on" aria-current="page"' if href == current else ""
        tabs += (f'<a{on} href="{nav_href(href, current, root)}" data-tab="{icon}">'
                 f'<svg viewBox="0 0 24 24" aria-hidden="true">{TAB_ICONS[icon]}</svg><span>{label}</span></a>')
    return f'<nav class="tabs" aria-label="メイン">{tabs}</nav>'


def footer(root: str) -> str:
    return (f'<footer class="g"><div class="in"><span>{SITE_NAME} 運営</span>'
            '<nav aria-label="サイトの情報">'
            f'<a href="{root}about.html">このサイトについて</a><a href="{root}about.html#terms">掲載規約</a>'
            f'<a href="{root}about.html#privacy">プライバシーポリシー</a><a href="{root}feed.xml">RSS</a>'
            f'<a href="{X_URL}" rel="me noopener">X（@ubugoe_jp）</a>'
            "</nav></div></footer>")


def page(site: Site, *, path: str, title: str, desc: str, body: str, css: tuple = (), js: tuple = (),
         current: str = "", over: bool = False, og_type: str = "website", root: str = "", app: dict | None = None,
         body_class: str = "") -> str:
    """One complete HTML page. `root` is "/" for 404.html, which is served at any path.
    `app` picks the share image for an app page (falls back to the site's default image)."""
    meta = ""
    if path:
        url = site.abs_url(path)
        image, alt = site.og_image(app)
        image_meta = (f'<meta property="og:image" content="{e(image)}">\n'
                      '<meta property="og:image:type" content="image/png">\n'
                      f'<meta property="og:image:width" content="{OG_SIZE[0]}">\n'
                      f'<meta property="og:image:height" content="{OG_SIZE[1]}">\n'
                      f'<meta property="og:image:alt" content="{e(alt)}">\n'
                      f'<meta name="twitter:image:alt" content="{e(alt)}">\n') if image else ""
        meta = (f'<link rel="canonical" href="{e(url)}">\n'
                f'<meta property="og:title" content="{e(title)}">\n'
                f'<meta property="og:description" content="{e(desc)}">\n'
                f'<meta property="og:url" content="{e(url)}">\n'
                f'<meta property="og:type" content="{og_type}">\n'
                f'<meta property="og:site_name" content="{SITE_NAME}">\n'
                '<meta property="og:locale" content="ja_JP">\n'
                + image_meta
                + f'<meta name="twitter:card" content="{"summary_large_image" if image else "summary"}">\n')
    styles = "".join(f'<link rel="stylesheet" href="{root}{site.asset(n)}">\n'
                     for n in ("fonts.css", "app.css", *css, "colors.css"))
    scripts = "".join(f'<script src="{root}{site.asset(n)}"></script>\n' for n in (*js, "site.js"))
    return (
        '<!doctype html>\n<html lang="ja"><head><meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
        f"<title>{e(title)}</title>\n"
        f'<meta name="description" content="{e(desc)}">\n'
        + meta
        + f'<link rel="icon" href="{root}{site.asset("favicon.svg")}" type="image/svg+xml">\n'
        f'<link rel="apple-touch-icon" href="{root}{site.asset("apple-touch-icon.png")}">\n'
        f'<link rel="manifest" href="/manifest.webmanifest">\n'
        f'<meta name="theme-color" content="{THEME_COLOR}">\n'
        f'<meta name="apple-mobile-web-app-title" content="{SITE_NAME}">\n'
        '<meta name="mobile-web-app-capable" content="yes">\n'
        '<meta name="apple-mobile-web-app-capable" content="yes">\n'
        f'<link rel="alternate" type="application/rss+xml" title="{SITE_NAME}の新着" href="{root}feed.xml">\n'
        + styles
        + (f'</head><body class="{body_class}">\n' if body_class else "</head><body>\n")
        + header(current, root, over) + "\n" + body + "\n" + footer(root) + "\n" + tab_bar(current, root) + "\n"
        + scripts
        + "</body></html>\n"
    )


def tile(site: Site, app: dict, cls: str, lazy: bool = True) -> str:
    """The app's icon: its SVG when it has one, otherwise a colour tile with the first letter."""
    if app.get("icon"):
        loading = ' loading="lazy"' if lazy else ""
        return (f'<span class="{cls} pic" aria-hidden="true"><img src="{site.icon_src(app)}" alt="" width="64" height="64"'
                f'{loading} decoding="async"></span>')
    return f'<span class="{cls}" aria-hidden="true"><b>{e(app["name"][0])}</b></span>'


def badges(app: dict) -> str:
    out = '<span class="op" title="UBUGOEの運営が作ったアプリ">運営</span>' if app.get("operator") else ""
    return out + ('<span class="beta">試作中</span>' if app.get("beta") else "")


def item(site: Site, app: dict, *, heading: str = "h2", data: bool = False, tools: bool = True) -> str:
    """A card in the all-apps grid and the related list."""
    attrs = ""
    if data:  # read by apps.js for search, filters and sort
        fields = {"n": app["name"], "t": app["tagline"], "m": app["maker_name"], "p": platform(app),
                  "g": genre(app), "a": "|".join(app["ai_tools"]), "s": stage(app), "d": app["launch_date"]}
        attrs = "".join(f' data-{k}="{e(v)}"' for k, v in fields.items())
    meta = [platform(app), genre(app), *(app["ai_tools"] if tools else [])]
    return (
        f'<li{attrs}><a class="item glass c-{app["id"]}" href="app-{app["id"]}.html">{tile(site, app, "mini")}'
        f'<span class="it"><time class="date" datetime="{app["launch_date"]}">{dotted(app["launch_date"])}</time>'
        f'<{heading}><span class="nm">{e(app["name"])}</span>{badges(app)}</{heading}>'
        f'<p>{e(app["tagline"])}</p>'
        f'<span class="meta">{"".join(f"<span>{e(m)}</span>" for m in meta)}</span></span></a></li>'
    )


def empty_state(text: str) -> str:
    return (f'<div class="none glass"><p>{e(text)}</p>'
            '<a class="link" href="submit.html">アプリを掲載する</a></div>')


# ---------- pages ----------

def home(site: Site, live: list[dict]) -> str:
    # the band of apps: every live app, twice over so home.js can loop it without a seam (the copy is hidden from screen readers)
    def belt_item(a: dict, copy: bool) -> str:
        hide = ' aria-hidden="true" tabindex="-1"' if copy else ""
        return (f'<li><a class="c-{a["id"]}" href="app-{a["id"]}.html"{hide} draggable="false">{tile(site, a, "icon")}'
                f'<span class="nm">{e(a["name"])}</span></a></li>')
    belt = "".join(belt_item(a, False) for a in live) + "".join(belt_item(a, True) for a in live)
    band = (f'<section class="band" aria-label="アプリの一覧（横に流れます。スワイプでも動かせます）">'
            f'<div class="track" id="track"><ul class="belt">{belt}</ul></div></section>') if live else ""

    def card(a: dict) -> str:
        own = (f'<a class="btn-o" href="app-{a["id"]}.html#own">自分用にする</a>' if a["id"] in BOOTH_ITEMS else "")
        return (f'<li><div class="card c-{a["id"]}"><div class="card-t">{tile(site, a, "mini")}'
                f'<div><h3><a href="app-{a["id"]}.html">{e(a["name"])}</a></h3><p>{e(a["tagline"])}</p></div></div>'
                f'<div class="card-b"><a class="btn" href="{e(a["url"])}" rel="noopener noreferrer nofollow ugc" target="_blank">'
                f'{"無料で試す" if a.get("operator") else open_label(a).removesuffix(" ↗")}</a>{own}</div></div></li>')
    if live:
        news = (f'<ul class="cards">{"".join(card(a) for a in live[:6])}</ul>'
                f'<div class="new-more"><a class="link" href="apps.html">すべてのアプリを見る（{len(live)}件）</a></div>')
    else:
        news = empty_state("まだアプリが掲載されていません。最初のアプリを掲載してみませんか。")

    body = f"""<section class="hero g" aria-label="トップ">
  <div class="in">
    <h1 class="word">{SITE_NAME}</h1>
    <div class="row">
      <p class="lede"><span>試して、気に入ったら、</span><span>あなたのものに。</span></p>
      <div class="hero-r">
        <p class="hero-lead"><span>AI で作られたアプリが集まる場所です。</span><span>ここでできることは3つ。</span></p>
        <div class="acts"><a class="btn" href="apps.html">アプリを探す</a><a class="btn-o" href="#own">しくみを見る</a></div>
      </div>
    </div>
    <ul class="can row">
      <li><b>無料で使う</b><span>登録なしで、開いてすぐ使えます。</span></li>
      <li><b>自分のものにする</b><span>気に入ったアプリの中身を手に入れて、自分の名前で公開できます。</span></li>
      <li><b>作ったアプリを載せる</b><span>AI で作ったアプリを、無料で紹介できます。</span></li>
    </ul>
  </div>
</section>

{band}

<section class="sec g" id="own" aria-labelledby="own-h">
  <div class="in row split">
    <h2 class="big" id="own-h" aria-label="自分用にする"><span>Try.</span> <span>Make it yours.</span></h2>
    <ol class="three">
      <li><h3>気に入ったものを選ぶ</h3><p>まずは無料で使ってみて、毎日使いたくなったアプリを選びます。</p></li>
      <li><h3>中身を手に入れる</h3><p>BOOTH で、アプリのプログラム一式を1つ300円から買えます。</p></li>
      <li><h3>自分の名前で公開</h3><p>付属の手順で、そのまま公開できます。色や項目は AI に頼んで変えられます。</p></li>
    </ol>
  </div>
</section>

<section class="g" id="new" aria-labelledby="new-h">
  <div class="in">
    <div class="new-h"><h2 id="new-h">新着</h2></div>
    {news}
  </div>
</section>

<section class="sec g prices" aria-labelledby="price-h">
  <div class="in row split">
    <h2 class="big" id="price-h" aria-label="料金"><span>Price.</span></h2>
    <ul class="three four">
      <li><p class="price">¥0</p><p>使うだけなら、すべて無料。</p></li>
      <li><p class="price">¥300</p><p>1つのアプリの中身。改造の手順書つき。</p></li>
      <li><p class="price">¥1,480</p><p>自分の名前で公開セット。AI への指示書、公開手順、ひな形つき。</p></li>
      <li><p class="price">¥6,980</p><p>運営の100個のアプリの中身をまとめて。</p></li>
    </ul>
    <div class="more"><a class="link" href="{BOOTH_SHOP}" rel="noopener" target="_blank">BOOTH のお店を見る</a></div>
  </div>
</section>"""
    return page(site, path="index.html", title=f"{SITE_NAME} | {TAGLINE}",
                desc="AIで作られたアプリが集まる場所。どれも登録なし・無料で使えます。気に入ったアプリは、中身を買って自分のアプリとして公開することもできます。",
                body=body, css=("home.css",), js=("data.js", "home.js"), current="index.html", body_class="home")


def apps_page(site: Site, live: list[dict]) -> str:
    if live:
        listing = (
            '<form class="finder glass" id="finder" role="search" aria-label="アプリを探す" hidden>'
            '<label class="search"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="6" fill="none" stroke="currentColor" stroke-width="1.5"/>'
            '<path d="M13 13l5 5" stroke="currentColor" stroke-width="1.5" fill="none"/></svg>'
            '<span class="vh">キーワード</span><input id="q" type="search" placeholder="アプリ名や説明で探す" autocomplete="off"></label>'
            '<div class="filters">'
            '<fieldset><legend class="cap">対応</legend><div class="chips" id="f-p"></div></fieldset>'
            '<fieldset><legend class="cap">ジャンル</legend><div class="chips" id="f-g"></div></fieldset>'
            '<fieldset><legend class="cap">使ったAI</legend><div class="chips" id="f-a"></div></fieldset>'
            '<fieldset><legend class="cap">開発の段階</legend><div class="chips" id="f-s"></div></fieldset>'
            "</div></form>"
            f'<div class="bar"><p class="count" id="count" aria-live="polite">全 <b>{len(live)}</b>件</p>'
            '<div class="bar-r" id="bar-r" hidden><button type="button" class="clear" id="clear" hidden>条件をクリア</button>'
            '<label class="sort"><span class="vh">並び順</span><select id="sort"><option value="new">新しい順</option>'
            '<option value="old">古い順</option><option value="name">名前順</option></select></label></div></div>'
            f'<ol class="grid" id="grid">{"".join(item(site, a, data=True) for a in live)}</ol>'
            '<div class="none glass" id="none" hidden><p>条件に合うアプリは見つかりませんでした。</p>'
            '<button type="button" class="link" id="clear2">条件をクリアする</button></div>'
        )
    else:
        listing = empty_state("まだアプリが掲載されていません。最初のアプリを掲載してみませんか。")
    body = f'<main class="g"><div class="in list"><div class="list-head"><h1>すべてのアプリ</h1></div>{listing}</div></main>'
    return page(site, path="apps.html", title=f"すべてのアプリ | {SITE_NAME}",
                desc=f"{SITE_NAME}に掲載されているアプリの一覧です。キーワード、対応、ジャンル、使ったAIで探せます。",
                body=body, css=("apps.css",), js=("apps.js",), current="apps.html")


def related_apps(app: dict, live: list[dict]) -> list[dict]:
    """Same genre first (newest first), padded with the newest from other genres."""
    others = [a for a in live if a is not app]
    return ([a for a in others if a["category"] == app["category"]]
            + [a for a in others if a["category"] != app["category"]])[:3]


def detail(site: Site, app: dict, live: list[dict]) -> str:
    aid = app["id"]
    g = genre(app)
    g_link = "apps.html?" + urlencode({"g": g})
    host = urlsplit(app["url"]).hostname or ""
    page_url = site.abs_url(f"app-{aid}.html")
    share = "https://x.com/intent/post?" + urlencode({"text": f"{app['name']} — {app['tagline']}", "url": page_url})
    line = "https://social-plugins.line.me/lineit/share?" + urlencode({"url": page_url})
    booth = BOOTH_ITEMS.get(aid)
    own = ""
    if booth:
        own = f"""<section class="d-own glass" id="own" aria-labelledby="own-h">
      <h2 id="own-h">このアプリを、自分用にする</h2>
      <p>気に入ったら、このアプリの中身（プログラム一式）を手に入れて、自分のアプリとして公開できます。見た目や項目は AI に頼めば変えられます。</p>
      <ul class="plans">
        <li><p class="d-price">¥300</p><h3>中身だけ</h3><p>プログラム一式と、改造の手順書。</p>
          <a class="btn-o" href="https://ubugoe.booth.pm/items/{e(str(booth))}" rel="noopener" target="_blank">300円で手に入れる</a></li>
        <li><p class="d-price">¥1,480</p><h3>自分の名前で公開セット</h3><p>中身に加えて、AI への指示書、図つきの公開手順、アイコンとシェア画像を作る道具、紹介文のひな形。</p>
          <p class="pick">買うときに「{e(app["name"])}」を選んでください</p>
          <a class="btn" href="{BOOTH_SET}" rel="noopener" target="_blank">1,480円で手に入れる</a></li>
      </ul>
      <p class="d-pay">お支払いは BOOTH（pixiv のお店）で行います。<a class="link" href="{BOOTH_SHOP}" rel="noopener" target="_blank">100個まとめて ¥6,980</a></p>
    </section>"""
    tools = "、".join(f'<a href="apps.html?{e(urlencode({"q": t}))}">{e(t)}</a>' for t in app["ai_tools"])
    if app.get("operator"):
        share_text = "<b>気に入ったら、だれかに送ってください</b>紹介ページを LINE や X で送れます。"
    else:
        share_text = "<b>このアプリの開発者の方へ</b>紹介ページをシェアすると、最初のユーザーに届きやすくなります。"

    rel = related_apps(app, live)
    more = ""
    if rel:
        same = all(a["category"] == app["category"] for a in rel)
        more = ('<section class="d-more" aria-labelledby="more-h"><div class="head">'
                + (f'<p class="cap">{e(g)}</p><h2 id="more-h">同じジャンルのアプリ</h2>' if same else '<h2 id="more-h">ほかのアプリ</h2>')
                + f'</div><ol class="grid">{"".join(item(site, a, heading="h3", tools=False) for a in rel)}</ol></section>')
    i = live.index(app)
    prev_a, next_a = (live[i - 1] if i > 0 else None), (live[i + 1] if i + 1 < len(live) else None)
    prev_l = f'<a class="link" href="app-{prev_a["id"]}.html">← {e(prev_a["name"])}</a>' if prev_a else "<span></span>"
    next_l = f'<a class="link" href="app-{next_a["id"]}.html">{e(next_a["name"])} →</a>' if next_a else "<span></span>"

    body = f"""<main class="g">
  <div class="in detail c-{aid}">
    <nav class="crumb cap" aria-label="現在地"><a href="apps.html">すべてのアプリ</a><span aria-hidden="true">/</span><a href="{e(g_link)}">{e(g)}</a></nav>

    <section class="d-hero glass" aria-labelledby="d-name">
      <div class="d-vis" aria-hidden="true"><div class="orbit"></div>{tile(site, app, "icon big", lazy=False)}</div>
      <div class="d-main">
        <p class="cap"><time datetime="{app["launch_date"]}">{dotted(app["launch_date"])}</time> に公開</p>
        <h1 id="d-name">{e(app["name"])}{badges(app)}</h1>
        <p class="d-tag">{e(app["tagline"])}</p>
        {f'<p class="d-op">{OPERATOR_NOTE}</p>' if app.get("operator") else ""}
        <div class="d-acts">
          <a class="btn" href="{e(app["url"])}" rel="noopener noreferrer nofollow ugc" target="_blank">{"無料で試す ↗" if app.get("operator") else open_label(app)}</a>{'<a class="btn-o" href="#own">自分用にする</a>' if booth else ""}
          <span class="d-note">別のサイト（{e(host)}）が新しいタブで開きます。</span>
        </div>
      </div>
    </section>

    {own}

    <div class="d-cols">
      <section class="d-about" aria-labelledby="about-h">
        <h2 id="about-h" class="cap">アプリについて</h2>
        <p>{e(app["description"])}</p>
        <div class="d-share glass">
          <p>{share_text}</p>
          <span class="acts"><a class="btn-o" href="{e(line)}" target="_blank" rel="noopener noreferrer">LINE で送る</a><a class="btn-o" href="{e(share)}" target="_blank" rel="noopener noreferrer">X で送る</a></span>
        </div>
      </section>
      <aside class="d-spec glass" aria-labelledby="spec-h">
        <h2 id="spec-h" class="cap">詳しい情報</h2>
        <dl>
          <div><dt>対応</dt><dd>{e(platform(app))}</dd></div>
          <div><dt>ジャンル</dt><dd><a href="{e(g_link)}">{e(g)}</a></dd></div>
          <div><dt>開発者</dt><dd>{e(app["maker_name"])}</dd></div>
          <div><dt>使ったAI</dt><dd>{tools}</dd></div>
          <div><dt>開発の段階</dt><dd>{"試作中（ベータ）" if app.get("beta") else "公開中"}</dd></div>
          <div><dt>公開日</dt><dd>{jdate(app["launch_date"])}</dd></div>
          <div><dt>掲載</dt><dd>{"運営のアプリ" if app.get("operator") else "無料掲載"}</dd></div>
        </dl>
        <p class="d-safe">リンク先は公式ストア（試作中はTestFlight）か公式サイトだけです。ファイルを直接ダウンロードさせるリンクは載せていません。</p>
      </aside>
    </div>

    {more}

    <nav class="d-pager" aria-label="前後のアプリ">{prev_l}{next_l}</nav>
    <p class="d-report">問題のある掲載を見つけたら、<a href="about.html#report">通報・お問い合わせ</a>からお知らせください。</p>
  </div>
</main>"""
    # 検索で見つけやすいよう、題名に「ひとこと」も入れ、説明は説明文の頭まで使う
    desc = app["tagline"] + "。" + app.get("description", "")
    desc = desc if len(desc) <= 120 else desc[:119] + "…"
    return page(site, path=f"app-{aid}.html", title=f"{app['name']}｜{app['tagline']} | {SITE_NAME}", desc=desc, body=body,
                css=("apps.css", "detail.css"), js=("detail.js",), current="apps.html", og_type="article", app=app)


def submit_page(site: Site) -> str:
    go = e(site.submit_url)
    body = f"""<main class="g">
  <div class="in sub">
    <section class="sub-hero" aria-labelledby="sub-h">
      <div class="sub-copy">
        <h1 id="sub-h">あなたのアプリを、<br>最初のユーザーへ。</h1>
        <p class="lead"><span>AIを使って作ったアプリを、無料で掲載できます。</span><span>試作中のアプリも歓迎です。</span><span>運営が文を軽く整え、あなたの OK のあと、公開日にトップページの「新着」で紹介され、</span><span>紹介ページはその後もずっと残ります。</span></p>
        <div class="acts"><a class="btn" href="{go}" target="_blank" rel="noopener noreferrer">申請フォームを開く<i>GitHub</i></a><a class="link" href="#ready">準備するものを見る</a></div>
      </div>
      <dl class="facts glass">
        <div><dt class="cap">掲載料</dt><dd>無料</dd></div>
        <div><dt class="cap">入力</dt><dd>約5分</dd></div>
        <div><dt class="cap">確認</dt><dd>1〜2日</dd></div>
        <div><dt class="cap">公開</dt><dd>1日10件まで</dd></div>
      </dl>
    </section>

    <section class="block" aria-labelledby="flow-h">
      <div class="head"><h2 id="flow-h">掲載までの流れ</h2></div>
      <ol class="steps">
        <li class="glass"><span class="cap">01</span><b>申請フォームに入力</b><span>下の「準備するもの」を入力して送信します。送信後すぐに、リンクの自動チェックの結果が届きます。</span></li>
        <li class="glass"><span class="cap">02</span><b>運営が確認</b><span>内容とリンク先を確認し、誤字や読みやすさを軽く整えます（意味や事実は変えません）。整えた文を申請ページでお見せするので、よければ「OK」と返事をください。目安は1〜2日です。</span></li>
        <li class="glass"><span class="cap">03</span><b>公開</b><span>申請の順に、1日10件まで公開します。公開日には、トップページの「新着」に並びます。</span></li>
      </ol>
    </section>

    <section class="block" id="ready" aria-labelledby="ready-h">
      <div class="head"><h2 id="ready-h">準備するもの</h2></div>
      <div class="ready glass">
        <dl>
          <div><dt>アプリ名</dt><dd>30文字まで</dd></div>
          <div><dt>一言説明</dt><dd>40文字まで。例：冷蔵庫の写真から、今夜の献立を3つ提案</dd></div>
          <div><dt>説明文</dt><dd>600文字まで。誰の、どんな困りごとを解決するアプリかを書いてください。</dd></div>
          <div><dt>開発の段階</dt><dd>「公開中」か「試作中」を選びます。試作中のアプリには「試作中」の表示が付きます。</dd></div>
          <div><dt>リンク</dt><dd>iPhoneはApp Store、AndroidはGoogle Play、Webはhttpsで始まるURLです。試作中のiPhoneアプリは、TestFlightの公開リンクも使えます。</dd></div>
          <div><dt>対応・ジャンル</dt><dd>選択肢から選びます。</dd></div>
          <div><dt>使ったAI</dt><dd>Claude Code、Cursor、Codexなどから、1つ以上選びます。</dd></div>
          <div><dt>表示名</dt><dd>30文字まで。ニックネームでも構いません。</dd></div>
        </dl>
        <p class="warn">申請の内容は、GitHub上で誰でも見られます。メールアドレスや電話番号などの個人情報は書かないでください。申請には、GitHubのアカウント（無料）が必要です。送信の前に、<a href="about.html#terms">掲載規約</a>をお読みください。</p>
      </div>
    </section>

    <section class="block two" aria-label="掲載の条件">
      <div class="rule glass">
        <h2>掲載できるアプリ</h2>
        <ul><li>自分、または自分のチームが作ったアプリ</li><li>開発にAIを使ったアプリ（一部だけでも構いません）</li><li>リンク先で、誰でも実際に使えるアプリ（試作中でも構いません）</li></ul>
      </div>
      <div class="rule glass ng">
        <h2>掲載できないもの</h2>
        <ul><li>ほかの人が作ったアプリ</li><li>紹介ページや動画、ソースコードだけで、まだ使えないもの</li><li>ファイルを直接ダウンロードさせるリンク（APK、ZIPなど）や、短縮URL</li><li>「稼げる」「副業で月○万円」などをうたうもの、アダルト、ギャンブル</li><li>個人情報を不正に集めるもの、法令や各ストアの規約に反するもの</li></ul>
      </div>
    </section>

    <section class="block" aria-labelledby="faq-h">
      <div class="head"><h2 id="faq-h">よくある質問</h2></div>
      <div class="faq">
        <details class="glass"><summary>本当に無料ですか？</summary><p>はい、申請から公開まで無料です。今後、希望の日に公開できる有料の枠を設ける場合も、無料の掲載はそのまま続けます。</p></details>
        <details class="glass"><summary>試作中のアプリでも掲載できますか？</summary><p>はい。リンク先で誰でも実際に使える状態であれば、完成度は問いません。Webは公開中のURL、iPhoneはTestFlightの公開リンク、AndroidはGoogle Playのテスト版のリンクで申請できます。</p></details>
        <details class="glass"><summary>掲載をやめたいときは？</summary><p>申請ページ、または<a href="about.html#report">お問い合わせ窓口</a>からご連絡ください。確認のうえ、速やかに取り下げます。</p></details>
        <details class="glass"><summary>掲載内容を直したいときは？</summary><p>公開前なら、申請ページを編集してください。自動チェックがもう一度行われます。公開後の修正は、<a href="about.html#report">お問い合わせ窓口</a>からご連絡ください。</p></details>
      </div>
    </section>

    <section class="final glass" aria-label="申請">
      <h2>準備ができたら、申請フォームへ。</h2>
      <a class="btn" href="{go}" target="_blank" rel="noopener noreferrer">申請フォームを開く<i>GitHub</i></a>
    </section>
  </div>
</main>"""
    return page(site, path="submit.html", title=f"アプリを掲載する | {SITE_NAME}",
                desc="AIを使って作ったアプリを、UBUGOEに無料で掲載できます。試作中のアプリも歓迎です。",
                body=body, css=("apps.css", "submit.css"), current="submit.html")


def about_page(site: Site) -> str:
    contact = f'<a href="{e(site.contact_url)}" target="_blank" rel="noopener noreferrer">お問い合わせ窓口（GitHub）</a>'
    body = f"""<main class="g">
  <div class="in prose">
    <h1>このサイトについて</h1>
    <p>{SITE_NAME}は、AIを使って作られたアプリやWebサービスを紹介するサイトです。アプリを作るのは開発者で、私たちは紹介する場所を用意しています。</p>
    <p>掲載しているアプリの一部は、{SITE_NAME}の運営が作ったものです。これらには「<span class="op">運営</span>」と表示しています。</p>
    <nav class="toc glass" aria-label="このページの内容"><a href="#safety">安全のために決めていること</a><a href="#report">通報・お問い合わせ</a><a href="#terms">掲載規約</a><a href="#privacy">プライバシーポリシー</a><a href="#code">コードについて</a><a href="#law">特定商取引法に基づく表記</a></nav>

    <h2 id="safety">安全のために決めていること</h2>
    <ul>
      <li>掲載するのは、公式ストア（App Store、Google Play）か https の公式サイトへのリンクだけです。ファイルの配布はしません。</li>
      <li>会員登録やログインはなく、個人情報を預かりません。</li>
      <li>広告や解析のための外部のプログラムを読み込みません。</li>
      <li>運営が作ったアプリには「運営」と表示します。</li>
      <li>有料の掲載を始めた場合は、その掲載に「PR」と表示します。</li>
    </ul>

    <h2 id="report">通報・お問い合わせ</h2>
    <p>問題のある掲載を見つけたら、メール（<a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a>）か、{contact}からお知らせください。確認のうえ、すぐに掲載を取り下げます。GitHub の窓口に書いた内容は公開されるので、個人情報は書かないでください。そのほかのお問い合わせも、同じメールで受け付けています。</p>

    <h2 id="terms">掲載規約</h2>
    <ol>
      <li>掲載できるのは、申請者（または申請者のチーム）が作ったアプリだけです。</li>
      <li>次のものは掲載できません。ほかの人のアプリ、ファイルを直接ダウンロードさせるもの、「稼げる」などをうたうもの、アダルト、ギャンブル、個人情報を不正に集めるもの、法令や各ストアの規約に反するもの。</li>
      <li>掲載するかどうかは運営が判断します。理由を詳しくお伝えできない場合があります。</li>
      <li>掲載後でも、問題が見つかった場合や申請者から依頼があった場合は、運営の判断で取り下げます。</li>
      <li>掲載されたアプリの内容や安全性は、開発者が責任を持ちます。運営はリンク先を自動と目視で確認していますが、アプリの安全や品質を保証するものではありません。アプリを使うときは、ご自身でも確かめてください。</li>
      <li>申請された文章は、このサイトと運営の X アカウントでの紹介に使います。掲載の前に、運営が誤字や読みやすさ、この規約に合わない言い方を軽く整えることがあります。整えた文は申請者に確かめてもらい、OK をいただいてから公開します。</li>
      <li>この規約は変更することがあります。変更したときは、このページでお知らせします。</li>
    </ol>

    <h2 id="privacy">プライバシーポリシー</h2>
    <ul>
      <li>このサイトには会員登録やログインがなく、利用者の個人情報を集めていません。Cookie や、広告・解析のためのプログラムも使っていません。</li>
      <li>このサイトのページは、ほかのサイトからプログラム、フォント、画像を読み込みません。</li>
      <li>ブラウザに保存するのは、「ホーム画面に追加」の案内を閉じたことと、オフラインでも開けるようにするためのページのコピーだけです。どちらもお使いの端末の中だけに残り、どこにも送りません。</li>
      <li>サイトの配信を担うサービスが、安全のためにアクセスの記録（IPアドレスなど）を一時的に残すことがあります。</li>
      <li>掲載の申請は GitHub で受け付けています。申請に書かれた内容と GitHub の公開プロフィールは、GitHub 上で公開されます。GitHub での情報の扱いは、GitHub のプライバシーポリシーに従います。</li>
      <li>掲載されているアプリを開くと、そのアプリのサイトに移動します。移動先での情報の扱いは、それぞれのサイトの方針に従います。</li>
      <li>お問い合わせへの対応に必要な範囲を超えて、情報を使ったり第三者に渡したりしません。</li>
    </ul>

    <h2 id="code">運営のアプリのコードについて</h2>
    <p>「運営」の印が付いたアプリは、ブラウザで使うのは無料です。コードを複製・改変して自分で使う、公開する、自分のアプリに組み込むには、有料の利用許諾が必要です。購入の窓口は準備中です。詳しくは<a href="https://github.com/appworld-jp/appworld/blob/main/LICENSE.md" target="_blank" rel="noopener noreferrer">ライセンス</a>をご覧ください。</p>

    <h2 id="law">特定商取引法に基づく表記</h2>
    <p>現在、有料のサービスは提供していません。有料のサービスを始める前に、このページに掲載します。</p>
  </div>
</main>"""
    return page(site, path="about.html", title=f"このサイトについて | {SITE_NAME}",
                desc=f"{SITE_NAME}の掲載規約、プライバシーポリシー、通報・お問い合わせの方法です。",
                body=body, css=("about.css",), current="about.html")


def not_found_page(site: Site) -> str:
    body = """<main class="g">
  <div class="in missing">
    <h1>ページが見つかりませんでした</h1>
    <p>掲載が終わったか、アドレスが間違っている可能性があります。</p>
    <p class="acts"><a class="btn" href="/apps.html">すべてのアプリを見る</a><a class="link" href="/index.html">ホームへ</a></p>
  </div>
</main>"""
    return page(site, path="", title=f"ページが見つかりません | {SITE_NAME}", desc=TAGLINE, body=body,
                css=("about.css",), root="/")


def offline_page(site: Site) -> str:
    """Shown by the service worker for a page that was never opened while online."""
    body = """<main class="g">
  <div class="in missing">
    <h1>オフラインです</h1>
    <p>このページはまだ保存されていません。インターネットにつながってから、もう一度開いてください。</p>
    <p class="acts"><a class="btn" href="/">ホームへ</a><a class="link" href="/apps.html">すべてのアプリ</a></p>
  </div>
</main>"""
    return page(site, path="", title=f"オフラインです | {SITE_NAME}", desc=TAGLINE, body=body,
                css=("about.css",), root="/")


# ---------- add to home screen, offline ----------

def manifest() -> str:
    return json.dumps({
        "name": SITE_NAME, "short_name": SITE_NAME, "description": TAGLINE, "lang": "ja", "dir": "ltr",
        "id": "/", "start_url": "/", "scope": "/", "display": "standalone",
        "background_color": THEME_COLOR, "theme_color": THEME_COLOR,
        "icons": [{"src": f"/{src}", "sizes": sizes, "type": kind, "purpose": purpose}
                  for src, sizes, kind, purpose in PWA_ICONS],
    }, ensure_ascii=False, indent=2) + "\n"


def font_files(fonts_css: str, text: str, weights=FONT_WEIGHTS) -> list[str]:
    """The font files (fonts.css is split by unicode-range) that `text` needs in the given weights."""
    codes = {ord(c) for c in text if not c.isspace()}
    files = []
    for block in re.findall(r"@font-face\s*\{([^}]*)\}", fonts_css):
        weight = re.search(r"font-weight:\s*(\d+)", block)
        src = re.search(r"url\(([^)]+)\)", block)
        ranges = re.search(r"unicode-range:\s*([^;]+)", block)
        if not (weight and src and ranges) or int(weight.group(1)) not in weights:
            continue
        spans = []
        for part in ranges.group(1).split(","):
            lo, _, hi = part.strip().removeprefix("U+").removeprefix("u+").partition("-")
            spans.append((int(lo, 16), int(hi or lo, 16)))
        if any(lo <= c <= hi for c in codes for lo, hi in spans):
            files.append(src.group(1).strip("'\""))
    return files


def page_assets(html_text: str) -> list[str]:
    """Same-origin CSS, JS and icons a page links (with their ?v= hash), as absolute paths."""
    refs = re.findall(r'<(?:link|script)\b[^>]*?\s(?:href|src)="([^"]+)"', html_text)
    out = []
    for r in refs:
        r = html.unescape(r)
        if urlsplit(r).scheme or r.startswith("//") or not re.search(r"\.(css|js|svg|png)(\?|$)", r):
            continue
        out.append("/" + r.lstrip("/"))
    return out


def service_worker(out: pathlib.Path, shell: dict[str, str]) -> str:
    """dist/sw.js from site/sw.js: precache the shell pages, everything they link, the font pieces
    they need and the home-screen icons. VERSION is a hash of all of it, so a new build replaces the cache."""
    entries = dict(shell)
    text = ""
    for name in shell.values():
        page_text = (out / (name.lstrip("/") or "index.html")).read_text(encoding="utf-8")
        text += re.sub(r"<[^>]+>", " ", page_text)
        for a in page_assets(page_text):
            entries.setdefault(a, a)
    for css in [k for k in entries if k.split("?")[0].endswith(".css")]:
        for f in font_files((out / css.split("?")[0].lstrip("/")).read_text(encoding="utf-8"), text):
            entries.setdefault("/" + f, "/" + f)
    for src, *_ in PWA_ICONS:
        entries.setdefault(f"/{src}", f"/{src}")
    entries.setdefault("/manifest.webmanifest", "/manifest.webmanifest")
    template = (HERE / "sw.js").read_text(encoding="utf-8")
    h = hashlib.sha256(template.encode())
    for key, src in sorted(entries.items()):
        h.update(f"\0{key}\0".encode())
        h.update((out / (src.split("?")[0].lstrip("/") or "index.html")).read_bytes())
    precache = json.dumps(sorted([k, v] for k, v in entries.items()), separators=(",", ":"))
    return (template.replace('"__VERSION__"', json.dumps(h.hexdigest()[:12])).replace('"__PRECACHE__"', precache)
            .replace("Template: site/build.py fills in VERSION and PRECACHE and writes dist/sw.js.",
                     "Generated by site/build.py from site/sw.js. Do not edit."))


def feed(site: Site, live: list[dict]) -> str:
    def pub(iso: str) -> str:
        return format_datetime(datetime.combine(date.fromisoformat(iso), time(0), JST))

    items = ""
    for a in live[:FEED_SIZE]:
        url = e(site.abs_url(f"app-{a['id']}.html"))
        items += (f"<item><title>{e(a['name'])} — {e(a['tagline'])}</title><link>{url}</link>"
                  f'<guid isPermaLink="true">{url}</guid><pubDate>{pub(a["launch_date"])}</pubDate>'
                  f"<description>{e(a['description'])}</description></item>\n")
    updated = f"<lastBuildDate>{pub(live[0]['launch_date'])}</lastBuildDate>" if live else ""
    return ('<?xml version="1.0" encoding="utf-8"?>\n<rss version="2.0"><channel>'
            f"<title>{SITE_NAME}</title><link>{e(site.abs_url(''))}</link>"
            f"<description>{e(TAGLINE)}</description><language>ja</language>{updated}\n"
            f"{items}</channel></rss>\n")


def sitemap(site: Site, live: list[dict]) -> str:
    rows = [(site.abs_url(p), "") for p in ("index.html", "apps.html", "submit.html", "about.html")]
    rows += [(site.abs_url(f"app-{a['id']}.html"), a["launch_date"]) for a in live]
    urls = "".join(f"<url><loc>{e(u)}</loc>{f'<lastmod>{d}</lastmod>' if d else ''}</url>\n" for u, d in rows)
    return f'<?xml version="1.0" encoding="utf-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{urls}</urlset>\n'


def script_data(site: Site, live: list[dict]) -> str:
    """window.APPS for the home page's icon sphere: only what home.js uses."""
    latest = live[0]["launch_date"] if live else ""
    apps = [{"id": a["id"], "n": a["name"], "t": a["tagline"], "p": platform(a), "g": genre(a),
             "b": bool(a.get("beta")), "d": a["launch_date"], "c": color(a), "i": site.icon_src(a),
             "h": f"app-{a['id']}.html"} for a in live]
    return ("/* Generated by site/build.py from site/apps/*.json. Do not edit. */\n"
            f"window.APPS={script_json(apps)};\nwindow.LATEST={script_json(latest)};\n")


# ---------- build ----------

def build(today: date, site_url: str | None = None, *, production: bool = False, submit_url: str | None = None,
          contact_url: str | None = None, apps_dir: pathlib.Path = HERE / "apps", icons_dir: pathlib.Path = HERE / "icons",
          og_dir: pathlib.Path = HERE / "og", out: pathlib.Path = HERE / "dist") -> list[dict]:
    listings, problems = load_all(apps_dir, icons_dir)
    blocking = {k: v for k, v in problems.items() if v[0]}
    if blocking:
        for name, (errs, _) in blocking.items():
            print(f"[NG] {name}: {'; '.join(errs)}", file=sys.stderr)
        sys.exit("自動チェックを通らない掲載があるため、公開をやめました")
    if production:
        samples = [a["id"] for a in listings if a.get("sample")]
        if samples:
            sys.exit(f"本番にサンプルが残っているため、公開をやめました: {', '.join(samples)}")
        for flag, value in (("--site-url", site_url), ("--submit-url", submit_url), ("--contact-url", contact_url)):
            if not value or not value.startswith("https://"):
                sys.exit(f"本番では {flag} に https の URL が必要です")

    live = sorted((a for a in listings if date.fromisoformat(a["launch_date"]) <= today), key=lambda a: a["name"])
    live.sort(key=lambda a: a["launch_date"], reverse=True)  # newest first, then by name

    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(HERE / "static", out)
    shutil.copy(HERE / "_headers", out / "_headers")
    (out / "icons").mkdir()
    for a in live:
        if a.get("icon"):
            src = icons_dir / f"{a['id']}.svg"
            errs = check_icon(src)  # checked again right before copying
            if errs:
                sys.exit(f"アイコンに問題があるため、公開をやめました（{a['id']}）: {'; '.join(errs)}")
            shutil.copy(src, out / "icons" / src.name)
    # Share images: the default, and one per live listing (a future listing's image waits for its launch date).
    (out / "og").mkdir()
    for name in ["default", *(a["id"] for a in live)]:
        src = og_dir / f"{name}.png"
        if src.is_file():
            shutil.copy(src, out / "og" / src.name)

    site = Site(out, site_url or DEV_SITE_URL, submit_url or DEV_SUBMIT_URL, contact_url or DEV_CONTACT_URL, icons_dir)
    (out / "colors.css").write_text(
        "/* Generated by site/build.py: each app's tile colour. */\n"
        + "".join(f".c-{a['id']}{{--c:{color(a)};--cd:{on_white_text(color(a))}}}\n" for a in live), encoding="utf-8")
    (out / "data.js").write_text(script_data(site, live), encoding="utf-8")

    pages = {
        "index.html": home(site, live),
        "apps.html": apps_page(site, live),
        "submit.html": submit_page(site),
        "about.html": about_page(site),
        "404.html": not_found_page(site),
        "offline.html": offline_page(site),
        **{f"app-{a['id']}.html": detail(site, a, live) for a in live},
    }
    for name, text in pages.items():
        (out / name).write_text(text, encoding="utf-8")
    (out / "feed.xml").write_text(feed(site, live), encoding="utf-8")
    (out / "sitemap.xml").write_text(sitemap(site, live), encoding="utf-8")
    (out / "manifest.webmanifest").write_text(manifest(), encoding="utf-8")
    # pages keyed as the host serves them (Cloudflare Pages drops .html), fetched by their file name
    (out / "sw.js").write_text(service_worker(out, {"/": "/", "/apps": "/apps.html", "/offline": "/offline.html"}),
                               encoding="utf-8")
    (out / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {site.abs_url('')}sitemap.xml\n", encoding="utf-8")
    print(f"built {len(live)} listings, {len(pages)} pages -> {out}")
    return live


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--today", type=date.fromisoformat, default=datetime.now(JST).date(),
                    help="この日までの掲載を公開する（既定は日本時間の今日）")
    ap.add_argument("--site-url", help="公開する URL（例: https://example.jp）。正規 URL、RSS、サイトマップに使う")
    ap.add_argument("--production", action="store_true", help="本番: サンプルがあれば止める。3つの URL は https が必須")
    ap.add_argument("--submit-url", help="申請フォームの URL（GitHub の新規 issue のページ）")
    ap.add_argument("--contact-url", help="通報・お問い合わせの窓口の URL")
    args = ap.parse_args()
    build(args.today, args.site_url, production=args.production, submit_url=args.submit_url, contact_url=args.contact_url)
