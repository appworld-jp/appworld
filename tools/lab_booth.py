#!/usr/bin/env python3
"""Lab のアプリの下の方に、そのアプリのコードを売っている BOOTH のページへのリンクを入れる（何度流しても同じ結果になる）。

- 「開発：UBUGOE Lab」の行のすぐ下に <!-- booth --> … <!-- /booth --> の 1 行を入れる（すでにあれば書き換える）
- 商品の番号は tools/lab_booth.json（アプリの id → BOOTH の商品番号）
外部のスクリプトは読み込まない（リンクを 1 つ足すだけ）。表示する文字はエスケープする。

    python3 -I tools/lab_booth.py
"""
import html, json, pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent
LAB = ROOT / "lab"
ITEMS = json.loads((ROOT / "tools" / "lab_booth.json").read_text(encoding="utf-8"))
START, END = "<!-- booth -->", "<!-- /booth -->"
DEV = re.compile(r"(?m)^([ \t]*)<p>開発：UBUGOE Lab[^\n]*</p>\n")
e = lambda s: html.escape(s, quote=True)


def main() -> None:
    done = 0
    for app_id, item in sorted(ITEMS.items()):
        if not re.fullmatch(r"[a-z0-9-]+", app_id) or not re.fullmatch(r"\d+", str(item)):
            raise SystemExit(f"おかしな行: {app_id} {item}")
        page = LAB / app_id / "index.html"
        s = page.read_text(encoding="utf-8")
        url = f"https://ubugoe.booth.pm/items/{item}"
        line = f'<p>{START}<a href="{e(url)}">このアプリのコードを買う（BOOTH・改造して使えます）</a>{END}</p>'
        if START in s:
            s2 = re.sub(r"<p>" + re.escape(START) + r".*?" + re.escape(END) + r"</p>", line, s, count=1)
        else:
            m = DEV.search(s)
            if not m:
                raise SystemExit(f"開発の行が見つからない: {app_id}")
            s2 = s[: m.end()] + m.group(1) + line + "\n" + s[m.end():]
        if s2 != s:
            page.write_text(s2, encoding="utf-8")
            done += 1
    print(f"{len(ITEMS)} 件中 {done} 件を書き換えました")


if __name__ == "__main__":
    main()
