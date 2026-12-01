#!/usr/bin/env python3
"""朝・夜の投稿を、決まった回数だけ確実に出すための見張り（D-030 の補い）。

GitHub の時刻指定の実行は、混んでいると遅れたり、出ないことがある（2026-11-30 の夜の回は出なかった）。
そこで朝と夜にそれぞれ予備の時刻を足し、この見張りが次を決める:
  - どちらの回か（朝=0、夜=1）は、起こした時刻指定の式で決める（実行した時刻では決めない）
  - 遅れすぎた回は出さない（朝の回が19時を過ぎた、夜の回が日付をまたいで15時より前になった）
  - 同じ日・同じ回で、すでに投稿の手順まで成功した実行があれば出さない（予備の回の二重投稿を防ぐ）
手で動かした実行（workflow_dispatch）は、指定された回でそのまま出す。

結果は GITHUB_OUTPUT に slot=0|1 と go=yes|no で書く。読むのは GitHub の Actions の記録だけ（書き込みはしない）。
"""
import json, os, sys, urllib.request
from datetime import datetime, timedelta, timezone

JST = timezone(timedelta(hours=9))
EVENING = {"5 11 * * *", "35 12 * * *"}
POST_STEP = "Post"  # ワークフローの投稿の手順の名前（この名前で始まる手順）


def api(path: str):
    req = urllib.request.Request(f"https://api.github.com/repos/{os.environ['GITHUB_REPOSITORY']}/{path}",
                                 headers={"Authorization": f"Bearer {os.environ['GITHUB_TOKEN']}",
                                          "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)


def decide(schedule: str, input_slot: str, now: datetime, posted_today: bool) -> tuple[int, bool, str]:
    if not schedule:  # 手で動かした
        return (1 if input_slot == "1" else 0), True, "手で動かしたので、そのまま出す"
    slot = 1 if schedule in EVENING else 0
    if slot == 0 and now.hour >= 19:
        return slot, False, "朝の回が夜までずれ込んだので、出さない"
    if slot == 1 and now.hour < 15:
        return slot, False, "夜の回が翌日までずれ込んだので、出さない"
    if posted_today:
        return slot, False, "今日のこの回は、もう投稿してあるので出さない"
    return slot, True, "出す"


def posted_today(slot: int, today: str) -> bool:
    me = int(os.environ["GITHUB_RUN_ID"])
    runs = api(f"actions/workflows/{os.environ.get('WORKFLOW_FILE', 'daily-post.yml')}/runs?per_page=30")["workflow_runs"]
    for run in runs:
        if run["id"] == me or run.get("display_title") != f"daily-x-post slot {slot}":
            continue
        made = datetime.fromisoformat(run["created_at"].replace("Z", "+00:00")).astimezone(JST)
        if made.date().isoformat() != today:
            continue
        for job in api(f"actions/runs/{run['id']}/jobs")["jobs"]:
            for step in job.get("steps", []):
                if step["name"].startswith(POST_STEP) and step.get("conclusion") == "success":
                    return True
    return False


if __name__ == "__main__":
    now = datetime.now(JST)
    schedule = os.environ.get("SCHEDULE", "")
    slot = 1 if schedule in EVENING else 0
    try:
        done = bool(schedule) and posted_today(slot, now.date().isoformat())
    except Exception as e:  # 記録が読めないときは、出さないより出す方を選ぶ（予備の回だけ二重になることがある）
        print(f"これまでの実行を確かめられなかった: {e}")
        done = False
    slot, go, why = decide(schedule, os.environ.get("INPUT_SLOT", ""), now, done)
    print(f"回: {'夜' if slot else '朝'} / {why}")
    with open(os.environ["GITHUB_OUTPUT"], "a") as f:
        f.write(f"slot={slot}\ngo={'yes' if go else 'no'}\n")
    sys.exit(0)
