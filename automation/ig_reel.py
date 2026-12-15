#!/usr/bin/env python3
"""Instagram（@ubugoe_official）に「今日のアプリ」を1本、リールで出す。

X の夜の投稿（x_daily_post.py の slot 1）と同じアプリを、約11秒の縦動画にする:
  1. ひとこと（automation/x_spotlight.json）とアプリの名前（0〜3秒）
  2. アプリの本物の画面が、スマホの枠の中でゆっくり流れる（3〜8.5秒）
  3. 「登録なし・無料」と、プロフィールのリンク ubugoe.jp（8.5〜11秒）
画面は lab/<id>/index.html をその場で開いて撮る（Playwright）。「例を入れる」ボタンがあれば押してから撮る。

投稿は Instagram API の「Facebook ログイン」方式。動画は公開 URL に置かず、分割アップロードで直接送る:
  1. POST graph.facebook.com/{v}/{IG_USER_ID}/media  media_type=REELS, upload_type=resumable → id, uri
  2. POST rupload.facebook.com/ig-api-upload/{v}/{id}  （動画のバイト列）
  3. GET  graph.facebook.com/{v}/{id}?fields=status_code  が FINISHED になるまで待つ
  4. POST graph.facebook.com/{v}/{IG_USER_ID}/media_publish  creation_id={id}
リールのあと、同じ動画をストーリーにも出す（失敗してもリールは出し直さない）。

自分のアカウントに、自分のアプリの紹介を1日1本出すだけ。検索・返信・DM・いいね・フォローはしない。

必要な環境変数（GitHub のシークレット）。無いあいだは何もしない:
  IG_USER_ID       … Instagram のプロアカウントの ID（数字）
  IG_ACCESS_TOKEN  … instagram_content_publish 権限つきの長期トークン
  IG_GRAPH_VERSION … 任意。既定 v26.0
  IG_GRAPH_HOST    … 任意。既定 https://graph.facebook.com（Facebook ページ経由）。Instagram ログイン方式のトークンなら https://graph.instagram.com

    python3 automation/ig_reel.py --mp4 /tmp/reel.mp4          # 今日の1本を作るだけ（キャプションも表示）
    python3 automation/ig_reel.py --app bento --mp4 /tmp/b.mp4  # アプリを指定して作る
    python3 automation/ig_reel.py --post                        # 作って投稿する
"""
from __future__ import annotations

import argparse
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
APPS = ROOT / "site" / "apps"
LAB = ROOT / "lab"
HOOKS = pathlib.Path(__file__).resolve().parent / "x_spotlight.json"
ARCHIVO = ROOT / "site" / "static" / "fonts" / "archivo-latin-wdth.woff2"
JST = timezone(timedelta(hours=9))
GRAPH = (os.environ.get("IG_GRAPH_HOST") or "https://graph.facebook.com").rstrip("/")  # Instagram ログイン方式なら https://graph.instagram.com
W, H, FPS = 1080, 1920, 30
A_END, B_END, END = 3.0, 8.5, 11.0   # 場面の切り替わり（秒）
FADE = 0.35
HASHTAGS = {
    "lifestyle": "#暮らしの工夫 #生活の知恵 #家事",
    "productivity": "#仕事効率化 #時短 #効率化",
    "health": "#健康管理 #習慣化 #セルフケア",
    "learning": "#勉強 #学び #勉強垢",
    "creative": "#創作 #デザイン #お絵かき",
    "dev": "#プログラミング #エンジニア #プログラミング初心者",
    "fun": "#暇つぶし #ゲーム #遊び",
}
COMMON_TAGS = "#便利アプリ #無料アプリ #アプリ紹介 #個人開発 #UBUGOE"


# ---------- どのアプリを出すか（X の夜と同じ）----------

def load_apps() -> list[dict]:
    return [json.loads(p.read_text(encoding="utf-8")) for p in sorted(APPS.glob("*.json"))]


def pick(apps: list[dict], day: date, hooks: dict) -> dict | None:
    """x_daily_post.spotlight の slot 1 と同じ選び方。lab にあるアプリだけ"""
    live = sorted((a for a in apps if a["launch_date"] <= day.isoformat() and not a.get("sample")
                   and a["id"] in hooks), key=lambda a: a["id"])
    if not live:
        return None
    a = live[(day.toordinal() * 2 + 1) % len(live)]
    return a if (LAB / a["id"] / "index.html").is_file() else None


def caption(a: dict, hook: str) -> str:
    desc = "。".join(s for s in a["description"].split("。")[:2] if s) + "。"
    return "\n".join([
        hook, "",
        f"「{a['name']}」{a['tagline']}。", "",
        desc, "",
        "登録なし・無料で、スマホのブラウザですぐ使えます。ホーム画面にも置けます。",
        f"アプリはプロフィールのリンク（ubugoe.jp）から「{a['name']}」で探せます。",
        "気に入ったアプリは、300円から中身を手に入れて、自分のアプリにできます。", "",
        f"{COMMON_TAGS} {HASHTAGS.get(a.get('category', ''), '')}".strip(),
    ])


# ---------- 画面を撮る ----------

# 撮る前に押すボタン（あれば順に押す）。アプリによって違うものだけ書く
DEFAULT_SETUP = (re.compile("^例(を|で)"), "サンプルを入れる", re.compile("組む$"))
SETUP = {"gomi": ("よくある分け方で始める", "カレンダー")}

def screenshot(app_id: str, out: pathlib.Path) -> pathlib.Path:
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="ja-JP",
                            timezone_id="Asia/Tokyo")
        pg = ctx.new_page()
        pg.goto((LAB / app_id / "index.html").as_uri())
        pg.wait_for_timeout(1200)
        # 例のデータがあるアプリは入れてから撮る（空の画面より、使っている様子が伝わる）
        for name in SETUP.get(app_id, DEFAULT_SETUP):
            btn = pg.get_by_role("button", name=name, exact=isinstance(name, str))
            if not btn.count() and isinstance(name, str):
                btn = pg.get_by_role("tab", name=name, exact=True)
            if btn.count():
                try:
                    btn.first.click(timeout=2000)
                    pg.wait_for_timeout(700)
                except Exception:  # noqa: BLE001  押せなくても、そのままの画面を撮る
                    pass
        # 画面に浮いている物（「〜しました」の知らせ、右下のボタンなど）は、長い1枚の写真では邪魔になるので隠す
        pg.evaluate("""() => { for (const e of document.querySelectorAll('body *')) {
            const s = getComputedStyle(e); if (s.position === 'fixed' || s.position === 'sticky') e.style.display = 'none'; } }""")
        pg.wait_for_timeout(300)
        pg.evaluate("window.scrollTo(0, 0)")
        pg.screenshot(path=str(out), full_page=True)
        b.close()
    im = Image.open(out)
    if im.height > im.width * 2.6:  # 長すぎるページは上だけ使う（下のほうは入力欄や設定になりがち）
        im.crop((0, 0, im.width, int(im.width * 2.6))).save(out)
    return out


# ---------- 絵を作る ----------

def latin_font(size: int) -> ImageFont.FreeTypeFont:
    """Archivo（幅広・極太）。woff2 は Pillow で読めないので、その場で TTF にする"""
    ttf = pathlib.Path(tempfile.gettempdir()) / "archivo-wide-black.ttf"
    if not ttf.exists():
        from fontTools.ttLib import TTFont
        from fontTools.varLib.instancer import instantiateVariableFont
        f = TTFont(str(ARCHIVO))
        inst = instantiateVariableFont(f, {"wght": 900, "wdth": 125})
        inst.flavor = None
        inst.save(str(ttf))
    return ImageFont.truetype(str(ttf), size)


def jp_font(size: int, bold: bool = True) -> ImageFont.FreeTypeFont:
    for path in ("/usr/share/fonts/opentype/noto/NotoSansCJK-Black.ttc" if bold else "",
                 "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
                 "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"):
        if path and os.path.exists(path):
            return ImageFont.truetype(path, size, index=0)  # index 0 = JP
    raise SystemExit("日本語フォント（fonts-noto-cjk）がない")


def on_white(hex_color: str) -> tuple[int, int, int]:
    """白い文字が読めるところまで暗くした色（site/build.py の on_white_text と同じ考え方）"""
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
            return cs
    return (0, 0, 0)


NO_START = "、。，．・：；？！ゃゅょっャュョッァィゥェォー）」』"


PARTICLES = "をにでがはのとへも"


def phrases(text: str, fine: bool) -> list[str]:
    """折ってよい切れ目で分ける。まず句読点の後ろ。fine のときは、助詞の後ろと「の前でも分ける"""
    out, cur = [], ""
    for i, c in enumerate(text):
        nxt = text[i + 1] if i + 1 < len(text) else ""
        if c == "「" and cur and fine:
            out.append(cur)
            cur = ""
        cur += c
        if not nxt or nxt in NO_START:
            continue
        if c in "、。？！" or (fine and len(cur) >= 2 and c in PARTICLES and nxt not in PARTICLES + "」"):
            out.append(cur)
            cur = ""
    if cur:
        out.append(cur)
    return out


def wrap(text: str, font: ImageFont.FreeTypeFont, width: int, strict: bool = False) -> list[str] | None:
    """切れ目で折り返す（まず句読点、入らなければ助詞の後ろ）。行頭に「、。」などを置かない。
    strict のときは、言葉の途中で折るしかなければ None を返す（文字を小さくして入れ直すため）"""
    for fine in (False, True):
        lines, cur, broke = [], "", False
        for ch in phrases(text, fine):
            if font.getlength(cur + ch) <= width:
                cur += ch
                continue
            if cur:
                lines.append(cur)
                cur = ""
            if font.getlength(ch) > width:
                broke = True
                for c in ch:  # 1つの切れ目が長すぎるときだけ、文字で折る
                    if font.getlength(cur + c) > width and cur and c not in NO_START:
                        lines.append(cur)
                        cur = ""
                    cur += c
            else:
                cur = ch
        if cur:
            lines.append(cur)
        if not broke:
            return lines
    return None if strict else lines


def rounded(im: Image.Image, r: int) -> Image.Image:
    m = Image.new("L", im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, im.width - 1, im.height - 1), r, fill=255)
    out = Image.new("RGBA", im.size)
    out.paste(im, (0, 0), m)
    return out


def scenes(a: dict, hook: str, shot: pathlib.Path):
    bg = on_white(a.get("color") or "#1A1A1A")
    white = (255, 255, 255)
    raw = Image.open(LAB / a["id"] / "icon-512.png").convert("RGBA")
    icon = Image.new("RGBA", raw.size, (255, 255, 255, 255))  # 透明なアイコンも白い台に載せる
    icon.alpha_composite(raw)

    def base() -> Image.Image:
        im = Image.new("RGB", (W, H), bg)
        ImageDraw.Draw(im).text((80, 96), "UBUGOE", font=latin_font(44), fill=white)
        return im

    # 場面1: ひとこと＋アプリの名前
    s1 = base()
    d = ImageDraw.Draw(s1)
    for size in (104, 96, 88, 80, 72, 64):  # 言葉の途中で折らずに入る、いちばん大きい文字
        f = jp_font(size)
        lines = wrap(hook, f, W - 160, strict=True)
        if lines and len(lines) <= 4:
            break
    else:
        lines = wrap(hook, f, W - 160)
    y = 560 - len(lines) * 70
    for ln in lines:
        d.text((80, y), ln, font=f, fill=white)
        y += round(f.size * 1.45)
    y += 80
    ic = rounded(icon.resize((150, 150)), 34)
    s1.paste(ic, (80, y), ic)
    nf = jp_font(64)
    d.text((260, y + 75), a["name"], font=nf, fill=white, anchor="lm")
    tf = jp_font(46, bold=False)
    ty = y + 210
    for ln in wrap(a["tagline"], tf, W - 160)[:3]:
        d.text((80, ty), ln, font=tf, fill=white)
        ty += 70

    # 場面2: 画面（スマホの枠の中で流れる）
    head = base()
    d = ImageDraw.Draw(head)
    d.text((80, 200), a["name"], font=jp_font(76), fill=white)
    d.text((80, 310), "登録なし・無料ですぐ使える", font=jp_font(46, bold=False), fill=white)
    sc = Image.open(shot).convert("RGB")
    pw = 700
    sc = sc.resize((pw - 40, round(sc.height * (pw - 40) / sc.width)))
    ph = 1360
    frame_top = 440

    def s2(t: float) -> Image.Image:
        im = head.copy()
        view = ph - 40
        travel = max(0, sc.height - view)
        k = min(1.0, max(0.0, (t - 0.6) / 4.2))
        k = k * k * (3 - 2 * k)  # ゆっくり始まり、ゆっくり止まる
        off = round(travel * k)
        phone = Image.new("RGB", (pw, ph), (17, 17, 17))
        phone.paste(sc.crop((0, off, sc.width, off + view)), (20, 20))
        phone = rounded(phone, 64)
        sh = Image.new("RGBA", (pw + 120, ph + 120), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle((60, 80, pw + 60, ph + 60), 64, fill=(0, 0, 0, 110))
        sh = sh.filter(ImageFilter.GaussianBlur(28))
        im.paste(sh, ((W - pw) // 2 - 60, frame_top - 60), sh)
        im.paste(phone, ((W - pw) // 2, frame_top), phone)
        return im

    # 場面3: 無料・登録なし／プロフィールのリンク
    s3 = base()
    d = ImageDraw.Draw(s3)
    rows = [("登録なし・無料で", jp_font(84)), ("ブラウザですぐ使える", jp_font(84))]
    y = 620
    for txt, fnt in rows:
        d.text((80, y), txt, font=fnt, fill=white)
        y += 130
    y += 90
    d.text((80, y), "プロフィールのリンクから", font=jp_font(56), fill=white)
    d.text((80, y + 110), "ubugoe.jp", font=latin_font(150), fill=white)
    s3.paste(ic, (80, y + 360), ic)
    d.text((260, y + 435), a["name"], font=jp_font(56), fill=white, anchor="lm")
    return s1, s2, s3


def render(a: dict, hook: str, out: pathlib.Path, work: pathlib.Path) -> pathlib.Path:
    shot = screenshot(a["id"], work / "screen.png")
    s1, s2, s3 = scenes(a, hook, shot)
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
           "-r", str(FPS), "-i", "-", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo",
           "-shortest", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
           "-c:a", "aac", "-b:a", "64k", "-movflags", "+faststart", str(out)]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    last_b = None
    for i in range(int(END * FPS)):
        t = i / FPS
        if t < A_END:
            im = s1
            if t > A_END - FADE:
                last_b = s2(0)
                im = Image.blend(s1, last_b, (t - (A_END - FADE)) / FADE)
        elif t < B_END:
            last_b = s2(t - A_END)
            im = last_b
            if t > B_END - FADE:
                im = Image.blend(last_b, s3, (t - (B_END - FADE)) / FADE)
        else:
            im = s3
        proc.stdin.write(im.tobytes())
    proc.stdin.close()
    if proc.wait() != 0:
        raise SystemExit("ffmpeg が失敗した")
    return out


# ---------- 投稿 ----------

def _req(method: str, url: str, params: dict | None = None, data: bytes | None = None,
         headers: dict | None = None, timeout: int = 60) -> dict:
    if params:
        url += ("&" if "?" in url else "?") + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, data=data if method == "POST" else None, method=method, headers=headers or {})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read()
        return json.loads(raw) if raw else {}


def publish(video: pathlib.Path, media_type: str, text: str | None = None) -> str:
    ig = os.environ["IG_USER_ID"].strip()
    token = os.environ["IG_ACCESS_TOKEN"].strip()
    v = os.environ.get("IG_GRAPH_VERSION", "v26.0").strip() or "v26.0"
    params = {"media_type": media_type, "upload_type": "resumable", "access_token": token}
    if media_type == "REELS":
        params.update({"caption": text or "", "share_to_feed": "true", "thumb_offset": "1500"})
    c = _req("POST", f"{GRAPH}/{v}/{ig}/media", params)
    cid = c.get("id")
    if not cid:
        raise ValueError(f"container を作れなかった: {c}")
    up = _req("POST", c.get("uri") or f"https://rupload.facebook.com/ig-api-upload/{v}/{cid}",
              data=video.read_bytes(), timeout=300,
              headers={"Authorization": f"OAuth {token}", "offset": "0", "file_size": str(video.stat().st_size)})
    if up and up.get("success") is False:
        raise ValueError(f"動画を送れなかった: {up}")
    status = ""
    for _ in range(60):
        status = _req("GET", f"{GRAPH}/{v}/{cid}", {"fields": "status_code", "access_token": token}).get("status_code", "")
        if status == "FINISHED":
            break
        if status in ("ERROR", "EXPIRED"):
            raise ValueError(f"Instagram 側の動画処理が失敗した: {status}")
        time.sleep(5)
    if status != "FINISHED":
        raise ValueError(f"動画の処理が終わらなかった: {status}")
    pub = _req("POST", f"{GRAPH}/{v}/{ig}/media_publish", {"creation_id": cid, "access_token": token})
    if not pub.get("id"):
        raise ValueError(f"公開できなかった: {pub}")
    return pub["id"]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--today", type=date.fromisoformat, default=datetime.now(JST).date())
    ap.add_argument("--app", default=None, help="今日のアプリの代わりに、このアプリ（id）を出す")
    ap.add_argument("--mp4", default=None, help="動画をここに書き出す（投稿しないで確かめるとき）")
    ap.add_argument("--post", action="store_true")
    a = ap.parse_args()
    hooks = json.loads(HOOKS.read_text(encoding="utf-8"))
    apps = load_apps()
    if a.app:
        app = next((x for x in apps if x["id"] == a.app), None)
        if app is None or a.app not in hooks:
            sys.exit(f"{a.app} は出せない（掲載がないか、ひとことがない）")
    else:
        app = pick(apps, a.today, hooks)
    if app is None:
        print("出すアプリがないので、投稿しない")
        return
    hook = hooks[app["id"]]
    text = caption(app, hook)
    print(f"--- Instagram {a.today}: {app['id']}\n{text}\n---")
    if a.post and not (os.environ.get("IG_USER_ID") and os.environ.get("IG_ACCESS_TOKEN")):
        print("Instagram のシークレットがまだないので、投稿しない")
        return
    with tempfile.TemporaryDirectory() as td:
        out = pathlib.Path(a.mp4) if a.mp4 else pathlib.Path(td) / "reel.mp4"
        render(app, hook, out, pathlib.Path(td))
        print(f"動画: {out}（{out.stat().st_size // 1024} KB）")
        if not a.post:
            return
        try:
            mid = publish(out, "REELS", text)
        except (urllib.error.HTTPError, urllib.error.URLError, ValueError) as e:
            detail = e.read().decode(errors="replace")[:400] if isinstance(e, urllib.error.HTTPError) else str(e)
            sys.exit(f"Instagram に出せなかった: {detail}")
        print(f"リールを出しました: media id {mid}")
        try:  # ストーリーが失敗しても、リールは出し直さない
            print(f"ストーリーも出しました: media id {publish(out, 'STORIES')}")
        except (urllib.error.HTTPError, urllib.error.URLError, ValueError) as e:
            detail = e.read().decode(errors="replace")[:400] if isinstance(e, urllib.error.HTTPError) else str(e)
            print(f"::warning::ストーリーは出せなかった: {detail}")


if __name__ == "__main__":
    main()
