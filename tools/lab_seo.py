#!/usr/bin/env python3
"""Lab のアプリのページを、検索と共有で見つけやすくする（何度流しても同じ結果になる）。

- <title> を「名前｜ひとこと」にする（掲載 JSON の name と tagline から）
- canonical、Open Graph（og:image は本サイトの共有画像 https://ubugoe.jp/og/<id>.png）、X のカードを足す
- lab/sitemap.xml と lab/robots.txt を書く（robots.txt は2階層より深い URL を読ませない）
外部のスクリプトは読み込まない（meta と link を足すだけ）。表示する文字はエスケープする。

    python3 -I tools/lab_seo.py            # すべての運営アプリ
"""
import html, json, pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent
LAB, APPS = ROOT / "lab", ROOT / "site" / "apps"
LAB_URL, SITE_URL = "https://lab.ubugoe.jp/", "https://ubugoe.jp/"
START, END = "<!-- seo -->", "<!-- /seo -->"
e = lambda s: html.escape(s, quote=True)

def main() -> None:
    urls, done = [LAB_URL], 0
    for p in sorted(APPS.glob("*.json")):
        a = json.loads(p.read_text(encoding="utf-8"))
        if not a.get("operator"):
            continue
        page = LAB / a["id"] / "index.html"
        if not page.is_file():
            continue
        s = page.read_text(encoding="utf-8")
        url = f"{LAB_URL}{a['id']}/"
        title = f"{a['name']}｜{a['tagline']}"
        desc_m = re.search(r'<meta name="description" content="([^"]*)">', s)
        desc = html.unescape(desc_m.group(1)) if desc_m else a["tagline"]
        s = re.sub(r"<title>.*?</title>", f"<title>{e(title)}</title>", s, count=1, flags=re.S)
        block = (f'{START}\n<link rel="canonical" href="{e(url)}">\n'
                 f'<meta property="og:type" content="website">\n<meta property="og:site_name" content="UBUGOE Lab">\n'
                 f'<meta property="og:title" content="{e(title)}">\n<meta property="og:description" content="{e(desc)}">\n'
                 f'<meta property="og:url" content="{e(url)}">\n<meta property="og:image" content="{SITE_URL}og/{e(a["id"])}.png">\n'
                 f'<meta name="twitter:card" content="summary_large_image">\n{END}')
        if START in s:
            s = re.sub(re.escape(START) + r".*?" + re.escape(END), block, s, count=1, flags=re.S)
        else:
            s = re.sub(r"(<title>.*?</title>)", r"\1\n" + block.replace("\\", "\\\\"), s, count=1, flags=re.S)
        page.write_text(s, encoding="utf-8")
        urls.append(url); done += 1
    (LAB / "sitemap.xml").write_text('<?xml version="1.0" encoding="utf-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                                     + "".join(f"<url><loc>{e(u)}</loc></url>\n" for u in urls) + "</urlset>\n", encoding="utf-8")
    (LAB / "robots.txt").write_text(f"User-agent: *\nAllow: /\n# アプリは /<id>/ の1階層だけ。それより深い URL は存在しない\nDisallow: /*/*/\n\nSitemap: {LAB_URL}sitemap.xml\n", encoding="utf-8")
    print(f"{done} pages, sitemap {len(urls)} urls")

if __name__ == "__main__":
    main()
