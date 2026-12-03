#!/usr/bin/env python3
"""Post today's debuts to the UBUGOE X account (requirement FR-AUTO2).

On a day with no debuts it posts one "app of the day" instead: the live
listings take turns by date (no stored state), each with its hook line from
automation/x_spotlight.json.

Two runs a day (D-030): the morning run (slot 0) posts today's debuts, or an
app of the day; the evening run (slot 1) always posts an app of the day, a
different one from the morning's. --slot auto picks 1 from 15:00 local time.

Only our own account, only our own listings, one post per run: allowed under
X's automation rules (the account must carry X's "Automated" label). It never
searches, replies, likes, follows or sends DMs (prohibited for unsolicited use).

Default is a dry run that prints the post. Posting needs --post and these
environment variables (an X app with OAuth 1.0a user context, "Read and write"):
    X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_SECRET
Set a monthly spending cap in the X developer console (COST-1).

    python3 automation/x_daily_post.py --today 2026-10-19 --site-url https://example.jp
    python3 automation/x_daily_post.py --post --site-url https://<domain>
"""
import argparse
import base64
import hashlib
import hmac
import json
import os
import pathlib
import secrets
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from datetime import date
from urllib.parse import quote

APPS = pathlib.Path(__file__).resolve().parent.parent / "site" / "apps"
HOOKS = pathlib.Path(__file__).resolve().parent / "x_spotlight.json"
ENDPOINT = "https://api.x.com/2/tweets"
MAX_WEIGHT = 280      # X counts most CJK characters as 2 and every URL as 23
URL_WEIGHT = 23


def weight(text: str) -> int:
    """Approximate X's weighted length (CJK and other wide characters count 2)."""
    total = 0
    for word in text.split(" "):
        if word.startswith("https://"):
            total += URL_WEIGHT
        else:
            total += sum(2 if unicodedata.east_asian_width(c) in "WF" else 1 for c in word)
    return total + text.count(" ")


def compose(apps: list[dict], day: date, site_url: str) -> str | None:
    """One post listing today's debuts; trims the list to fit the length limit."""
    todays = sorted((a for a in apps if a["launch_date"] == day.isoformat() and not a.get("sample")),
                    key=lambda a: a["name"])
    if not todays:
        return None
    head = f"本日のデビュー（{day.month}/{day.day}）"
    tail = f"\n\n一覧 {site_url.rstrip('/')}/ #AI個人開発"
    lines: list[str] = []
    for a in todays:
        candidate = "\n".join([head, *lines, f"・{a['name']} — {a['tagline']}"]) + tail
        if weight(candidate) > MAX_WEIGHT:
            rest = len(todays) - len(lines)
            lines.append(f"ほか{rest}件")
            break
        lines.append(f"・{a['name']} — {a['tagline']}")
    text = "\n".join([head, *lines]) + tail
    while weight(text) > MAX_WEIGHT and len(lines) > 1:  # "ほか◯件" may still overflow
        lines.pop(-2)
        text = "\n".join([head, *lines]) + tail
    return text


def spotlight(apps: list[dict], day: date, site_url: str, hooks: dict, slot: int = 0) -> str | None:
    """One app of the day, chosen by date from the live listings that have a hook line."""
    live = sorted((a for a in apps if a["launch_date"] <= day.isoformat() and not a.get("sample") and a["id"] in hooks),
                  key=lambda a: a["id"])
    if not live:
        return None
    a = live[(day.toordinal() * 2 + slot) % len(live)]  # 朝と夜で別のアプリ、日ごとに順番に
    url = f"{site_url.rstrip('/')}/app-{a['id']}"
    parts = [hooks[a["id"]], "", f"{a['name']}：{a['tagline']}", "登録なし・無料で、ブラウザですぐ使えます。", url, "#UBUGOE"]
    text = "\n".join(parts)
    if weight(text) > MAX_WEIGHT:
        text = "\n".join([hooks[a["id"]], "", f"{a['name']}：{a['tagline']}", url])
    return text


RECRUIT = [  # 日曜の夜は、アプリを作った人への掲載のお願い（週ごとに順番に）
    "AIでアプリを作った方へ。\n\nUBUGOE では、AIを使って作ったアプリを無料で紹介しています。試作中でも大丈夫です。公開日にトップで紹介し、紹介ページはずっと残ります。\n\n{submit}\n#個人開発",
    "週末に作ったアプリ、まだ誰にも見せていませんか。\n\nUBUGOE なら、申し込みは5分ほど、掲載は無料です。作ったアプリが、最初のユーザーに出会える場所にしたいと思っています。\n\n{submit}\n#個人開発",
    "Claude Code や Cursor で作ったアプリを、紹介させてください。\n\n掲載は無料で、作った人の言葉で紹介します（申し込みは GitHub から）。\n\n{submit}\n#個人開発",
]


def recruit(day: date, site_url: str) -> str:
    """日曜の夜の、掲載のお願い。週ごとに文を変える"""
    return RECRUIT[day.isocalendar()[1] % len(RECRUIT)].format(submit=f"{site_url.rstrip('/')}/submit.html")


def oauth1_header(method: str, url: str, keys: dict) -> str:
    params = {
        "oauth_consumer_key": keys["X_API_KEY"],
        "oauth_nonce": secrets.token_hex(16),
        "oauth_signature_method": "HMAC-SHA1",
        "oauth_timestamp": str(int(time.time())),
        "oauth_token": keys["X_ACCESS_TOKEN"],
        "oauth_version": "1.0",
    }
    enc = lambda s: quote(str(s), safe="~-._")
    base = "&".join([method, enc(url), enc("&".join(f"{enc(k)}={enc(v)}" for k, v in sorted(params.items())))])
    signing_key = f"{enc(keys['X_API_SECRET'])}&{enc(keys['X_ACCESS_SECRET'])}"
    params["oauth_signature"] = base64.b64encode(hmac.new(signing_key.encode(), base.encode(), hashlib.sha1).digest()).decode()
    return "OAuth " + ", ".join(f'{enc(k)}="{enc(v)}"' for k, v in sorted(params.items()))


def post(text: str) -> None:
    names = ("X_API_KEY", "X_API_SECRET", "X_ACCESS_TOKEN", "X_ACCESS_SECRET")
    missing = [n for n in names if not os.environ.get(n)]
    if missing:
        sys.exit(f"環境変数がない: {', '.join(missing)}")
    keys = {n: os.environ[n].strip() for n in names}  # 貼り付けで入った前後の空白・改行を取り除く
    req = urllib.request.Request(
        ENDPOINT, data=json.dumps({"text": text}).encode(), method="POST",
        headers={"Authorization": oauth1_header("POST", ENDPOINT, keys), "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            print(f"投稿しました（HTTP {resp.status}）")
    except urllib.error.HTTPError as e:
        # X が返す理由（鍵そのものは含まれない）を記録に残して、原因を絞り込めるようにする
        sys.exit(f"投稿できませんでした（HTTP {e.code}）: {e.read().decode(errors='replace')[:500]}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--today", type=date.fromisoformat, default=date.today())
    ap.add_argument("--site-url", required=True)
    ap.add_argument("--slot", default="0", choices=["0", "1", "auto"], help="0=朝（新着を優先）、1=夜（今日のアプリ）。auto は15時以降なら夜")
    ap.add_argument("--text", default="", help="お知らせを1回だけ投稿するときの本文（手で動かすときだけ。空なら通常の投稿）")
    ap.add_argument("--post", action="store_true", help="実際に投稿する（指定しなければ表示だけ）")
    ap.add_argument("--include-samples", action="store_true", help="試験用: サンプルも対象にする（投稿はしない）")
    args = ap.parse_args()
    apps = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(APPS.glob("*.json"))]
    if args.include_samples:
        if args.post:
            sys.exit("サンプルは投稿しない")
        apps = [{**a, "sample": False} for a in apps]
    if args.text.strip():  # お知らせ（手で動かしたときだけ）。長さを確かめて、そのまま出す
        text = args.text.strip().replace("\\n", "\n")
        if weight(text) > MAX_WEIGHT:
            sys.exit(f"長すぎる（{weight(text)} / {MAX_WEIGHT}）")
        print(text); print(f"\n（長さ {weight(text)} / {MAX_WEIGHT}）")
        if args.post:
            post(text)
        sys.exit(0)
    slot = (1 if time.localtime().tm_hour >= 15 else 0) if args.slot == "auto" else int(args.slot)
    text = compose(apps, args.today, args.site_url) if slot == 0 else None
    if slot == 1 and args.today.weekday() == 6:  # 日曜の夜は掲載のお願い
        text = recruit(args.today, args.site_url)
    if text is None:
        hooks = json.loads(HOOKS.read_text(encoding="utf-8")) if HOOKS.exists() else {}
        text = spotlight(apps, args.today, args.site_url, hooks, slot)
    if text is None:
        print("投稿することがないので、投稿しない")
        sys.exit(0)
    print(text)
    print(f"\n（長さ {weight(text)} / {MAX_WEIGHT}）")
    if args.post:
        post(text)
