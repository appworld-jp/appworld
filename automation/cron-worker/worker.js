// UBUGOE: X の投稿を決まった時刻に起こす Cloudflare Worker（GitHub の時刻指定の実行が大きく遅れるため）。
// することは1つだけ：GitHub の daily-post.yml を auto=1 で起こす。何を投稿するか・二重にしないかは
// ワークフローの見張り（automation/x_slot_guard.py）が決める。
// 必要な設定：Worker の Secret「GITHUB_TOKEN」（appworld-jp/appworld の Actions: Read and write だけの、
// 期限つきの fine-grained token）。Cron Triggers：5 23 * * *、35 23 * * *、5 11 * * *、35 11 * * *（UTC。日本時間の 8:05、8:35、20:05、20:35）。
const URL = "https://api.github.com/repos/appworld-jp/appworld/actions/workflows/daily-post.yml/dispatches";

export default {
  async scheduled(event, env, ctx) {
    const res = await fetch(URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "ubugoe-x-cron",
      },
      body: JSON.stringify({ ref: "main", inputs: { auto: "1" } }),
    });
    if (res.status !== 204) console.log("dispatch failed", res.status, await res.text());
  },
  // ブラウザなどから開かれても何もしない（起こすのは Cron だけ）
  async fetch() {
    return new Response("ok", { status: 200 });
  },
};
