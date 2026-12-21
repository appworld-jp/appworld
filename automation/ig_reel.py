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
A_END, B_END, END = 3.0, 8.5, 11.0   # 場面の切り替わり（秒）の最短。声が長ければ延ばす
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
        VOICE_CREDIT, "",
        f"{COMMON_TAGS} {HASHTAGS.get(a.get('category', ''), '')}".strip(),
    ])


# ---------- 画面を撮る ----------

# 撮る前に押すボタン（あれば順に押す）。アプリによって違うものだけ書く
DEFAULT_SETUP = (re.compile("^例(を|で)"), "サンプルを入れる", re.compile("組む$"))
SETUP = {"gomi": ("よくある分け方で始める", "カレンダー")}
# 例のボタンがないアプリは、開く前にこの端末の保存場所へ例のデータを入れておく（撮影用の画面の中だけ）
SEED = {
    "kakei": """(() => { if (localStorage.getItem('kakei.v1')) return;
      const t = new Date(), p = n => String(n).padStart(2, '0');
      const day = k => { const d = new Date(t); d.setDate(Math.max(1, t.getDate() - k)); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
      const rows = [[0, 1280, 0, 'スーパー'], [0, 420, 3, '電車'], [1, 980, 2, 'ランチ'], [2, 650, 1, '洗剤'],
                    [3, 2140, 0, '週末のまとめ買い'], [4, 1500, 2, '友だちとカフェ'], [6, 860, 0, 'パン屋'], [8, 3200, 0, '']];
      localStorage.setItem('kakei.v1', JSON.stringify({ budget: 60000,
        e: rows.map(([k, a, c, m], i) => ({ id: 'ex' + i, d: day(k), a, c, m })) })); })();""",
    "mizu": """(() => { if (localStorage.getItem('mizu.v1')) return;
      const p = n => String(n).padStart(2, '0'), key = d => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
      const days = {}, past = [1350, 1600, 900, 1500, 1200, 1750];
      past.forEach((ml, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); d.setHours(12, 0, 0, 0);
        days[key(d)] = [{ t: d.getTime(), ml }]; });
      const t = new Date(), at = (h, m) => { const d = new Date(t); d.setHours(h, m, 0, 0); return d.getTime(); };
      days[key(t)] = [{ t: at(7, 30), ml: 200 }, { t: at(10, 15), ml: 250 }, { t: at(12, 40), ml: 150 }, { t: at(15, 5), ml: 500 }];
      localStorage.setItem('mizu.v1', JSON.stringify({ goal: 1500, days })); })();""",
}
# 入力欄に例の値を入れてから撮る（入れないと結果が出ないアプリ）。{選び方: 値}
FILL = {"danbou": {"#pK": "120", "#pG": "180"}}  # 灯油 1L・都市ガス 1㎥ の例
# 上の入力欄ではなく、結果の見出しから写すアプリ
START_AT = {"danbou": "#resH"}

def screenshot(app_id: str, out: pathlib.Path) -> pathlib.Path:
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="ja-JP",
                            timezone_id="Asia/Tokyo")
        if app_id in SEED:
            ctx.add_init_script(SEED[app_id])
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
        for sel, value in FILL.get(app_id, {}).items():
            if pg.locator(sel).count():
                pg.locator(sel).first.fill(value)
                pg.locator(sel).first.dispatch_event("change")
        if app_id in FILL:
            pg.wait_for_timeout(700)
        # 画面に浮いている物（「〜しました」の知らせ、右下のボタンなど）は、長い1枚の写真では邪魔になるので隠す
        pg.evaluate("""() => { for (const e of document.querySelectorAll('body *')) {
            const s = getComputedStyle(e); if (s.position === 'fixed' || s.position === 'sticky') e.style.display = 'none'; } }""")
        pg.wait_for_timeout(300)
        pg.evaluate("window.scrollTo(0, 0)")
        top = 0
        if app_id in START_AT and pg.locator(START_AT[app_id]).count():
            top = max(0, int(pg.locator(START_AT[app_id]).first.evaluate(
                "e => e.getBoundingClientRect().top + window.scrollY")) - 16)
        pg.screenshot(path=str(out), full_page=True)
        b.close()
    im = Image.open(out)
    if top:
        im.crop((0, top * 2, im.width, im.height)).save(out)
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


INK, TINT, LINE = (26, 26, 26), (242, 242, 243), (227, 227, 230)


def scenes(a: dict, hook: str, shot: pathlib.Path, scroll: float = 4.2):
    """どのアプリも同じ配色（白・黒・薄い灰色。サイトと同じ）。色はアプリのアイコンと画面だけ"""
    white = (255, 255, 255)
    raw = Image.open(LAB / a["id"] / "icon-512.png").convert("RGBA")
    icon = Image.new("RGBA", raw.size, (255, 255, 255, 255))  # 透明なアイコンも白い台に載せる
    icon.alpha_composite(raw)

    def base(bg=white, fg=INK) -> Image.Image:
        im = Image.new("RGB", (W, H), bg)
        ImageDraw.Draw(im).text((80, 96), "UBUGOE", font=latin_font(44), fill=fg)
        return im

    ic = rounded(icon.resize((150, 150)), 34)
    ic_line = Image.new("RGBA", (154, 154), (0, 0, 0, 0))  # 白いアイコンが白地に溶けないよう、細い線で囲む
    ImageDraw.Draw(ic_line).rounded_rectangle((0, 0, 153, 153), 36, fill=LINE + (255,))
    ic_line.paste(ic, (2, 2), ic)

    # 場面1: ひとこと＋アプリの名前（白地に黒）
    s1 = base()
    d = ImageDraw.Draw(s1)
    for size in (136, 128, 120, 112, 104, 96, 88, 80, 72, 64):  # 言葉の途中で折らずに入る、いちばん大きい文字
        f = jp_font(size)
        lines = wrap(hook, f, W - 160, strict=True)
        if lines and len(lines) <= 4:
            break
    else:
        lines = wrap(hook, f, W - 160)
    tf = jp_font(58, bold=False)
    tlines = wrap(a["tagline"], tf, W - 160)[:3]
    step = round(f.size * 1.45)
    block = len(lines) * step + 70 + 70 + 154 + 70 + len(tlines) * 86
    # 上下の真ん中に置く（下の約 380px はリールのボタンと説明文に隠れるので、その上で真ん中）
    y = 180 + max(0, (H - 380 - 180 - block) // 2)
    for ln in lines:
        d.text((80, y), ln, font=f, fill=INK)
        y += step
    y += 70
    d.line((80, y, W - 80, y), fill=INK, width=6)
    y += 70
    s1.paste(ic_line, (78, y - 2), ic_line)
    d.text((262, y + 75), a["name"], font=jp_font(76), fill=INK, anchor="lm")
    ty = y + 224
    for ln in tlines:
        d.text((80, ty), ln, font=tf, fill=INK)
        ty += 86

    # 場面2: 画面（上は白、下は薄い灰色の台。スマホの枠の中で流れる）
    head = base()
    d = ImageDraw.Draw(head)
    d.text((80, 200), a["name"], font=jp_font(76), fill=INK)
    d.text((80, 310), "登録なし・無料ですぐ使える", font=jp_font(46, bold=False), fill=INK)
    d.rectangle((0, 470, W, H), fill=TINT)
    d.line((0, 470, W, 470), fill=INK, width=6)
    sc = Image.open(shot).convert("RGB")
    pw = 700
    sc = sc.resize((pw - 40, round(sc.height * (pw - 40) / sc.width)))
    ph = 1340
    frame_top = 530

    def s2(t: float) -> Image.Image:
        im = head.copy()
        view = ph - 40
        travel = max(0, sc.height - view)
        k = min(1.0, max(0.0, (t - 0.6) / scroll))
        k = k * k * (3 - 2 * k)  # ゆっくり始まり、ゆっくり止まる
        off = round(travel * k)
        phone = Image.new("RGB", (pw, ph), INK)
        phone.paste(sc.crop((0, off, sc.width, off + view)), (20, 20))
        phone = rounded(phone, 64)
        im.paste(phone, ((W - pw) // 2, frame_top), phone)
        return im

    # 場面3: 締め（黒地に白。サイトの下の帯と同じ）
    s3 = base(INK, white)
    d = ImageDraw.Draw(s3)
    y = 620
    for txt in ("登録なし・無料で", "ブラウザですぐ使える"):
        d.text((80, y), txt, font=jp_font(84), fill=white)
        y += 130
    y += 90
    d.text((80, y), "プロフィールのリンクから", font=jp_font(56), fill=white)
    d.text((80, y + 110), "ubugoe.jp", font=latin_font(150), fill=white)
    s3.paste(ic, (80, y + 360), ic)
    d.text((260, y + 435), a["name"], font=jp_font(56), fill=white, anchor="lm")
    return s1, s2, s3


# ---------- 音（声と BGM） ----------

SR = 48000
# 声は VOICEVOX のずんだもん。規約でクレジット「VOICEVOX:ずんだもん」が要る
VOICE_CREDIT = "VOICEVOX:ずんだもん"
SPEAKER = 3  # ずんだもん（ノーマル）
# VOICEVOX_DIR に、onnxruntime（voicevox_onnxruntime-linux-x64-*/）、辞書（open_jtalk_dic_utf_8-*/）、0.vvm を置く
VOICEVOX_DIR = pathlib.Path(os.environ.get("VOICEVOX_DIR", pathlib.Path.home() / "voicevox"))
_synth = None


def narration(a: dict, hook: str) -> list[str]:
    """場面ごとに読み上げる文。画面に出ている言葉と同じことを言う"""
    return [hook,
            f"{a['name']}。{a['tagline']}。",
            "登録なし、無料で、ブラウザですぐ使えます。プロフィールのリンクからどうぞ。"]


# 読み上げで読み違える言葉（画面の文字はそのまま。声だけ直す）
READ = {
    "いただきもの帳": "いただきものちょう", "いつやった？帳": "いつやった？ちょう", "こんだて帖": "こんだてちょう",
    "いただき物": "いただきもの", "飲み薬": "のみぐすり", "一行日記": "いちぎょう日記", "時刻合わせ": "じこくあわせ",
    "一目で": "ひとめで", "並べて": "ならべて", "Conventional Commits": "コンベンショナル・コミッツ",
    "git diff": "ギット・ディフ",
}


def spoken(text: str) -> str:
    for k, v in READ.items():
        text = text.replace(k, v)
    return text


def synthesizer():
    global _synth
    if _synth is None:
        from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile
        lib = next(VOICEVOX_DIR.glob("voicevox_onnxruntime-*/lib/libvoicevox_onnxruntime.so.*"))
        dic = next(VOICEVOX_DIR.glob("open_jtalk_dic_utf_8-*"))
        _synth = Synthesizer(Onnxruntime.load_once(filename=str(lib)), OpenJtalk(str(dic)))
        with VoiceModelFile.open(str(VOICEVOX_DIR / "0.vvm")) as m:
            _synth.load_voice_model(m)
    return _synth


def has_voice() -> bool:
    try:
        import voicevox_core  # noqa: F401
    except ImportError:
        return False
    return (VOICEVOX_DIR / "0.vvm").exists()


def reading(text: str) -> str:
    """読み上げのカナ（読み違いの確認用）"""
    return synthesizer().create_audio_query(spoken(text), SPEAKER).kana


def voice(text: str):
    import io
    import wave
    import numpy as np
    syn = synthesizer()
    q = syn.create_audio_query(spoken(text), SPEAKER)
    q.speed_scale = 1.1
    q.pre_phoneme_length = q.post_phoneme_length = 0.05
    with wave.open(io.BytesIO(syn.synthesis(q, SPEAKER))) as w:
        sr = w.getframerate()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float32) / 32768
    if sr != SR:
        x = np.interp(np.arange(0, len(x), sr / SR), np.arange(len(x)), x).astype(np.float32)
    nz = np.nonzero(np.abs(x) > np.abs(x).max() * 0.02)[0]  # 前後の無音を切る
    if len(nz):
        x = x[nz[0]:nz[-1] + 1]
    return x * (0.85 / max(float(np.abs(x).max()), 1e-6))


def bgm(seconds: float):
    """自前で作る BGM（借りた曲ではないので権利の心配がない）。明るめのゆったりしたループ"""
    import numpy as np
    n = int(seconds * SR)
    out = np.zeros(n, np.float32)
    hz = lambda m: 440.0 * 2 ** ((m - 69) / 12)
    beat = 60 / 96
    chords = [(60, 64, 67, 71), (57, 60, 64, 67), (53, 57, 60, 64), (55, 59, 62, 65)]  # Cmaj7 Am7 Fmaj7 G7

    def add(start: float, length: float, f: float, amp: float, decay: float, attack: float = 0.005, harm: float = 0.25):
        s = int(start * SR)
        if s >= n:
            return
        m = min(n - s, int(length * SR))
        tt = np.arange(m, dtype=np.float32) / SR
        env = np.minimum(1, tt / attack) * np.exp(-tt * decay) * np.minimum(1, (length - tt) / 0.08)
        w = np.sin(2 * np.pi * f * tt) + harm * np.sin(4 * np.pi * f * tt)
        out[s:s + m] += (amp * env * w).astype(np.float32)

    bar, i = 4 * beat, 0
    while i * bar < seconds:
        ch = chords[i % 4]
        t0 = i * bar
        for m in ch:  # やわらかい和音
            add(t0, bar + 0.3, hz(m), 0.035, 0.25, attack=0.35, harm=0.1)
            add(t0, bar + 0.3, hz(m) * 1.004, 0.02, 0.25, attack=0.35, harm=0.0)
        for k, m in enumerate((ch[0] - 24, ch[0] - 24, ch[2] - 24, ch[0] - 24)):  # ベース
            add(t0 + k * beat, beat * 0.95, hz(m), 0.11, 2.5, attack=0.01, harm=0.3)
        arp = (ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[3] + 12, ch[2] + 12, ch[1] + 12, ch[2] + 12, ch[3] + 12)
        for k, m in enumerate(arp):  # 8分の分散和音
            add(t0 + k * beat / 2, beat, hz(m), 0.05, 6.0)
        i += 1
    rng = np.random.default_rng(7)  # 裏拍の小さなシェイカー
    j = 0.5
    while j * beat < seconds:
        s = int(j * beat * SR)
        m = min(n - s, int(0.06 * SR))
        noise = rng.standard_normal(m).astype(np.float32)
        noise = np.diff(noise, prepend=0)  # 高い音だけ
        out[s:s + m] += 0.012 * noise * np.exp(-np.arange(m) / SR * 60)
        j += 1
    return out / max(float(np.abs(out).max()), 1e-6)


def soundtrack(a: dict, hook: str, out: pathlib.Path) -> tuple[float, float, float]:
    """声と BGM を重ねて wav に書き出す。場面の切り替わり（秒）を返す"""
    import numpy as np
    import wave
    v = [voice(t) for t in narration(a, hook)]
    a_end = max(A_END, len(v[0]) / SR + 0.8)
    b_end = a_end + max(B_END - A_END, len(v[1]) / SR + 1.2)
    end = b_end + max(END - B_END, len(v[2]) / SR + 1.0)
    n = int(end * SR)
    vo = np.zeros(n, np.float32)
    for x, start in zip(v, (0.25, a_end + 0.35, b_end + 0.35)):
        s = int(start * SR)
        vo[s:s + len(x)] += x[: n - s]
    # 声があるところは BGM を下げる（なめらかに）
    talk = np.convolve(np.abs(vo) > 0.02, np.ones(int(0.25 * SR)) / int(0.25 * SR), mode="same")
    duck = 0.24 - 0.14 * np.clip(talk * 3, 0, 1)
    music = bgm(end) * duck
    fade = np.ones(n, np.float32)
    fade[: int(0.3 * SR)] = np.linspace(0, 1, int(0.3 * SR))
    fade[-int(1.0 * SR):] = np.linspace(1, 0, int(1.0 * SR))
    mix = (vo + music) * fade
    mix /= max(1.0, float(np.abs(mix).max()) / 0.95)
    pcm = (mix * 32767).astype("<i2")
    with wave.open(str(out), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(np.repeat(pcm, 2).tobytes())
    return a_end, b_end, end


def render(a: dict, hook: str, out: pathlib.Path, work: pathlib.Path) -> pathlib.Path:
    shot = screenshot(a["id"], work / "screen.png")
    a_end, b_end, end = soundtrack(a, hook, work / "sound.wav")
    s1, s2, s3 = scenes(a, hook, shot, scroll=max(2.0, b_end - a_end - 1.3))
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
           "-r", str(FPS), "-i", "-", "-i", str(work / "sound.wav"),
           "-shortest", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
           "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(out)]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    last_b = None
    for i in range(int(end * FPS)):
        t = i / FPS
        if t < a_end:
            im = s1
            if t > a_end - FADE:
                last_b = s2(0)
                im = Image.blend(s1, last_b, (t - (a_end - FADE)) / FADE)
        elif t < b_end:
            last_b = s2(t - a_end)
            im = last_b
            if t > b_end - FADE:
                im = Image.blend(last_b, s3, (t - (b_end - FADE)) / FADE)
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
        params.update({"caption": text or "", "share_to_feed": "false", "thumb_offset": "1500"})  # リールは投稿の一覧に出さない（リールのタブだけ）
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
    if not has_voice():
        sys.exit(f"VOICEVOX が見つからない（{VOICEVOX_DIR} に onnxruntime・辞書・0.vvm を置き、voicevox_core を入れる）")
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
