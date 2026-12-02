#!/usr/bin/env python3
"""朝・夜の投稿を、1日に1回ずつ確実に出すための見張り（D-030 の補い）。

GitHub の時刻指定の実行は、混んでいると大きく遅れたり、出なかったりする
（2026-11-30 の夜の回は出ず、12-01 には朝の回が12時間以上遅れて動いた）。
そこで、ワークフローは1日に何度も（20分ごと）起こし、この見張りが「今の時刻」で決める:
  - 8時〜20時は朝の回（slot 0）、20時〜24時は夜の回（slot 1）、0時〜8時は出さない
  - 今日のその回の時間帯に、すでに投稿の手順が成功した実行があれば出さない（二重投稿を防ぐ）
  - お知らせ（手で本文を入れた実行。名前に「お知らせ」が付く）は数えない
手で動かした実行（workflow_dispatch）は、指定された回でそのまま出す。
ただし auto=1 で起こした実行（Cloudflare の Cron。automation/cron-worker/）は、時刻指定の実行と同じに扱う。
ワークフローは concurrency で1つずつ動かすので、前の実行が終わってから次が見に来る。

結果は GITHUB_OUTPUT に slot=0|1 と go=yes|no で書く。読むのは GitHub の Actions の記録だけ（書き込みはしない）。
"""
import json, os, sys, urllib.request
from datetime import datetime, timedelta, timezone

JST = timezone(timedelta(hours=9))
POST_STEP = "Post to X"   # 投稿の手順の名前（ワークフローと同じ。checkout の後片付け「Post Run …」と区別するため完全一致で見る）
MORNING = (8, 20)    # 朝の回の時間帯（時）
EVENING = (20, 24)   # 夜の回の時間帯（時）


def api(path: str):
    req = urllib.request.Request(f"https://api.github.com/repos/{os.environ['GITHUB_REPOSITORY']}/{path}",
                                 headers={"Authorization": f"Bearer {os.environ['GITHUB_TOKEN']}",
                                          "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)


def slot_of(t: datetime) -> int | None:
    h = t.astimezone(JST).hour
    if MORNING[0] <= h < MORNING[1]:
        return 0
    if EVENING[0] <= h < EVENING[1]:
        return 1
    return None


def decide(manual: bool, input_slot: str, now: datetime, posted: set) -> tuple[int, bool, str]:
    """posted は、今日すでに投稿した回の集まり（{0}、{0, 1} など）"""
    if manual:
        return (1 if input_slot == "1" else 0), True, "手で動かしたので、そのまま出す"
    slot = slot_of(now)
    if slot is None:
        return 0, False, "夜中（0時〜8時）なので出さない"
    if slot in posted:
        return slot, False, "今日のこの回は、もう投稿してあるので出さない"
    return slot, True, "出す"


def posted_today(now: datetime) -> set:
    """今日（日本時間）投稿の手順が成功した時刻から、済んだ回を集める"""
    me = int(os.environ["GITHUB_RUN_ID"])
    today = now.astimezone(JST).date()
    done = set()
    runs = api(f"actions/workflows/{os.environ.get('WORKFLOW_FILE', 'daily-post.yml')}/runs?per_page=50")["workflow_runs"]
    for run in runs:
        if run["id"] == me or "お知らせ" in (run.get("display_title") or ""):
            continue
        if datetime.fromisoformat(run["created_at"].replace("Z", "+00:00")).astimezone(JST).date() < today - timedelta(days=1):
            continue
        for job in api(f"actions/runs/{run['id']}/jobs")["jobs"]:
            for step in job.get("steps", []):
                if step["name"] == POST_STEP and step.get("conclusion") == "success" and step.get("completed_at"):
                    t = datetime.fromisoformat(step["completed_at"].replace("Z", "+00:00")).astimezone(JST)
                    if t.date() == today and slot_of(t) is not None:
                        done.add(slot_of(t))
    return done


if __name__ == "__main__":
    now = datetime.now(JST)
    # 外の Cron（Cloudflare）から auto=1 で起こした実行は、時刻指定の実行と同じに扱う
    manual = os.environ.get("EVENT", "") == "workflow_dispatch" and os.environ.get("INPUT_AUTO", "") != "1"
    try:
        posted = set() if manual else posted_today(now)
    except Exception as e:  # 記録が読めないときは出さない（毎回動くので、次の実行で読めれば出る。二重投稿の方を避ける）
        print(f"これまでの実行を確かめられなかったので、今回は出さない: {e}")
        posted = {0, 1}
    slot, go, why = decide(manual, os.environ.get("INPUT_SLOT", ""), now, posted)
    print(f"回: {'夜' if slot else '朝'} / {why}")
    with open(os.environ["GITHUB_OUTPUT"], "a") as f:
        f.write(f"slot={slot}\ngo={'yes' if go else 'no'}\n")
    sys.exit(0)
