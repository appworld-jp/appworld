// 体重の記録 — 毎日の体重（と体脂肪率）を記録して、7日の平均の線つきのグラフで見る。判定はしない。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-taiju-v1";
  const CK = KEY + ".custom";
  const SVGNS = "http://www.w3.org/2000/svg";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const sv = (tag, attrs) => { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const WD = ["日", "月", "火", "水", "木", "金", "土"];

  // 日付は "YYYY-MM-DD"。日数の計算は UTC の通し番号で。
  const dnum = s => { const [y, m, d] = s.split("-").map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
  const dstr = n => { const t = new Date(n * 864e5); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; };
  const todayStr = () => { const t = new Date(); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; };
  const okDate = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && dstr(dnum(s)) === s && s >= "1950-01-01" && s <= "2200-12-31";
  const md = s => { const n = dnum(s); const t = new Date(n * 864e5); return `${t.getUTCMonth() + 1}月${t.getUTCDate()}日（${WD[t.getUTCDay()]}）`; };
  const mdShort = s => { const [, m, d] = s.split("-").map(Number); return `${m}/${d}`; };

  const W = { min: 1, max: 350 }, F = { min: 1, max: 80 };
  const r1 = n => Math.round(n * 10) / 10;
  // 「62.4」「62,4」「624」「６２．４kg」を読む。小数点がなくて大きすぎるときは、最後の1けたを小数とみなす。
  function parseNum(s, lim) {
    let t = String(s || "").normalize("NFKC").replace(/\s|kg|ｋｇ|%|％/gi, "").replace(",", ".");
    if (!/^\d+(\.\d+)?$/.test(t)) return null;
    let n = Number(t);
    if (!t.includes(".") && n > lim.max && t.length >= 3) n = n / 10;
    n = r1(n);
    return n >= lim.min && n <= lim.max ? n : null;
  }
  const fmt = n => n.toFixed(1);
  const sign = n => (n > 0 ? "+" : n < 0 ? "−" : "±") + fmt(Math.abs(n));

  // ---------- 保存 ----------
  function cleanRec(r) {
    if (!r || typeof r !== "object" || !okDate(r.d)) return null;
    const w = typeof r.w === "number" && r.w >= W.min && r.w <= W.max ? r1(r.w) : null;
    if (w == null) return null;
    const f = typeof r.f === "number" && r.f >= F.min && r.f <= F.max ? r1(r.f) : null;
    return { id: str(r.id, 24) || uid(), d: r.d, w, f, when: str(r.when, 20), memo: str(r.memo, 40), sample: r.sample === true };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.recs)) return null;
    const byDate = new Map();
    raw.recs.slice(0, 20000).map(cleanRec).filter(Boolean).forEach(r => byDate.set(r.d, r)); // 1日1件
    const goal = typeof raw.goal === "number" && raw.goal >= W.min && raw.goal <= W.max ? r1(raw.goal) : null;
    return { v: 1, recs: [...byDate.values()].sort((a, b) => a.d < b.d ? -1 : 1), goal };
  }
  const blank = () => ({ v: 1, recs: [], goal: null });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = blank();
  const save = () => { st.recs.sort((a, b) => a.d < b.d ? -1 : 1); try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || blank(); save(); };

  // ---------- 表示の状態 ----------
  let ui = { m: "w", r: 28 };
  try { const u = JSON.parse(localStorage.getItem(KEY + ".ui") || "{}"); if (u.m === "f") ui.m = "f"; if ([28, 91, 365, 0].includes(u.r)) ui.r = u.r; } catch (e) {}
  const saveUi = () => { try { localStorage.setItem(KEY + ".ui", JSON.stringify(ui)); } catch (e) {} };
  let shown = 14;

  const byDate = d => st.recs.find(r => r.d === d);
  const avgIn = (from, to, k) => { const v = st.recs.filter(r => { const n = dnum(r.d); return n >= from && n <= to && r[k] != null; }).map(r => r[k]); return v.length ? { a: v.reduce((s, x) => s + x, 0) / v.length, n: v.length } : null; };

  // ---------- 上のパネルと数字 ----------
  function renderTop() {
    const last = st.recs[st.recs.length - 1];
    const t = todayStr(), tn = dnum(t);
    if (!last) {
      $("lcdCap").textContent = "まだ記録がありません";
      $("lcdW").textContent = "--.-";
      $("lcdSub").textContent = "体重計に乗ったら、数字を入れてみてください。";
    } else {
      $("lcdCap").textContent = last.d === t ? "今日の記録" : `${md(last.d)}の記録`;
      $("lcdW").textContent = fmt(last.w);
      const prev = st.recs[st.recs.length - 2];
      const bits = [];
      if (prev) bits.push(`${md(prev.d)}の記録から ${sign(last.w - prev.w)}kg`);
      if (last.f != null) bits.push(`体脂肪率 ${fmt(last.f)}%`);
      $("lcdSub").textContent = bits.join("\n") || "次の記録から、前との差が出ます。";
    }
    $("recBtn").textContent = byDate(t) ? "今日の記録を直す" : "今日の体重を記録";
    $("otherBtn").hidden = !last;

    $("stats").hidden = !last;
    if (!last) return;
    const a = avgIn(tn - 6, tn, "w"), b = avgIn(tn - 13, tn - 7, "w");
    $("sAvg").textContent = a ? `${fmt(a.a)}kg` : "-";
    $("sAvgSub").textContent = a ? `この7日の${a.n}日分から` : "この7日の記録がありません";
    $("sDiff").textContent = a && b ? `${sign(a.a - b.a)}kg` : "-";
    $("sDiffSub").textContent = a && b ? `前の7日は ${fmt(b.a)}kg` : "2週続けて記録すると出ます";
    $("sGoal").textContent = st.goal != null ? `${sign(last.w - st.goal)}kg` : "-";
    $("sGoalSub").textContent = st.goal != null ? `目標 ${fmt(st.goal)}kg` : "下の「目標」で決められます";
  }

  // ---------- グラフ ----------
  function niceStep(span) {
    for (const s of [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50]) if (span / s <= 5) return s;
    return 100;
  }
  function renderChart() {
    const k = ui.m;
    const hasF = st.recs.some(r => r.f != null);
    $("metricSeg").hidden = !hasF;
    if (!hasF && k === "f") ui.m = "w";
    document.querySelectorAll("#metricSeg button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.m === ui.m)));
    document.querySelectorAll("#rangeSeg button").forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.r) === ui.r)));
    const key = ui.m;
    const all = st.recs.filter(r => r[key] != null);
    const plot = $("plot");
    if (!all.length) { plot.replaceChildren(el("p", "ch-empty", "体脂肪率の記録がまだありません。")); $("chNote").textContent = ""; return; }
    const end = Math.max(dnum(todayStr()), dnum(all[all.length - 1].d));
    const start = ui.r ? end - ui.r + 1 : Math.min(dnum(all[0].d), end - 6);
    const pts = all.filter(r => { const n = dnum(r.d); return n >= start && n <= end; }).map(r => ({ x: dnum(r.d), y: r[key] }));
    // 7日の平均：その日を含む7日間にある記録の平均
    const avg = pts.map(p => { const a = avgIn(p.x - 6, p.x, key); return { x: p.x, y: a.a }; });
    const goal = key === "w" ? st.goal : null;

    const Wd = 360, Ht = 220, L = 38, R = 10, T = 12, B = 26;
    const svg = sv("svg", { viewBox: `0 0 ${Wd} ${Ht}`, role: "img", class: "plot-svg" });
    if (!pts.length) {
      plot.replaceChildren(el("p", "ch-empty", "この期間の記録はありません。期間を長くしてみてください。"));
      $("chNote").textContent = ""; return;
    }
    let lo = Math.min(...pts.map(p => p.y)), hi = Math.max(...pts.map(p => p.y));
    let goalIn = false;
    if (goal != null && goal >= lo - 8 && goal <= hi + 8) { lo = Math.min(lo, goal); hi = Math.max(hi, goal); goalIn = true; }
    if (hi - lo < 1) { const c = (hi + lo) / 2; lo = c - 0.5; hi = c + 0.5; }
    const step = niceStep(hi - lo);
    lo = Math.floor((lo - step * 0.3) / step) * step; hi = Math.ceil((hi + step * 0.3) / step) * step;
    const X = n => L + (end === start ? (Wd - L - R) / 2 : (n - start) / (end - start) * (Wd - L - R));
    const Y = v => T + (hi - v) / (hi - lo) * (Ht - T - B);

    const grid = sv("g", { class: "grid" });
    for (let v = lo; v <= hi + 1e-9; v += step) {
      const y = Y(v);
      grid.append(sv("line", { x1: L, x2: Wd - R, y1: y, y2: y }));
      const tx = sv("text", { x: L - 5, y: y + 3.5, "text-anchor": "end", class: "ax" }); tx.textContent = step < 1 ? v.toFixed(1) : String(Math.round(v)); grid.append(tx);
    }
    const span = end - start, nLab = 4;
    for (let i = 0; i <= nLab; i++) {
      const n = Math.round(start + span * i / nLab);
      const tx = sv("text", { x: X(n), y: Ht - 8, "text-anchor": i === 0 ? "start" : i === nLab ? "end" : "middle", class: "ax" });
      tx.textContent = mdShort(dstr(n)); grid.append(tx);
    }
    svg.append(grid);
    if (goalIn) svg.append(sv("line", { x1: L, x2: Wd - R, y1: Y(goal), y2: Y(goal), class: "goal" }));
    const dots = sv("g", { class: "dots" });
    const rDot = pts.length > 120 ? 1.6 : pts.length > 50 ? 2.2 : 3;
    pts.forEach(p => dots.append(sv("circle", { cx: X(p.x).toFixed(1), cy: Y(p.y).toFixed(1), r: rDot })));
    svg.append(dots);
    if (avg.length > 1) svg.append(sv("polyline", { points: avg.map(p => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(" "), class: "avg" }));
    else svg.append(sv("circle", { cx: X(avg[0].x), cy: Y(avg[0].y), r: 4.5, class: "avg-pt" }));

    const unit = key === "w" ? "kg" : "%";
    const first = avg[0], lastA = avg[avg.length - 1];
    const label = `${key === "w" ? "体重" : "体脂肪率"}のグラフ。${mdShort(dstr(start))}から${mdShort(dstr(end))}まで、${pts.length}日分。7日の平均は ${fmt(first.y)}${unit} から ${fmt(lastA.y)}${unit}。`;
    svg.setAttribute("aria-label", label);
    plot.replaceChildren(svg);
    $("lgGoal").hidden = $("lgGoalT").hidden = !goalIn;
    let note = pts.length > 1 ? `この期間の7日の平均：${fmt(first.y)}${unit} → ${fmt(lastA.y)}${unit}（${sign(lastA.y - first.y)}${unit}）` : "記録が2日分以上になると、平均の線が引けます。";
    if (goal != null && !goalIn && key === "w") note += `　目標 ${fmt(goal)}kg はグラフの外です。`;
    $("chNote").textContent = note;
  }
  $("metricSeg").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; ui.m = b.dataset.m; saveUi(); renderChart(); });
  $("rangeSeg").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; ui.r = Number(b.dataset.r); saveUi(); renderChart(); });

  // ---------- 記録の一覧 ----------
  function renderHist() {
    const box = $("hist");
    const list = st.recs.slice().reverse();
    const nodes = []; let month = "", ul = null;
    list.slice(0, shown).forEach((r, i) => {
      const m = r.d.slice(0, 7);
      if (m !== month) { month = m; nodes.push(el("h3", "h-m", `${Number(m.slice(0, 4))}年${Number(m.slice(5))}月`)); ul = el("ul", "h-l"); nodes.push(ul); }
      const prev = list[i + 1];
      const li = el("li");
      const b = el("button", "h-it"); b.type = "button"; b.dataset.id = r.id;
      b.append(el("span", "h-d", md(r.d)), el("b", "h-w", `${fmt(r.w)}kg`));
      b.append(el("span", "h-df", prev ? sign(r.w - prev.w) : ""));
      const extra = [r.f != null ? `体脂肪率 ${fmt(r.f)}%` : "", r.when, r.memo].filter(Boolean).join("・");
      if (extra || r.sample) { const x = el("span", "h-x", extra); if (r.sample) x.prepend(el("span", "h-s", "例")); b.append(x); }
      li.append(b); ul.append(li);
    });
    box.replaceChildren(...nodes);
    $("moreBtn").hidden = list.length <= shown;
    $("moreBtn").textContent = `もっと見る（あと${list.length - shown}件）`;
  }
  $("hist").addEventListener("click", e => { const b = e.target.closest(".h-it"); if (b) openDlg(st.recs.find(r => r.id === b.dataset.id)); });
  $("moreBtn").addEventListener("click", () => { shown += 30; renderHist(); });

  // ---------- 紹介枠 ----------
  function renderPicks() {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["体重計"]);
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    const box = $("picks");
    if (!ok.length || !st.recs.length) { box.hidden = true; $("pickList").replaceChildren(); return; }
    $("pickList").replaceChildren(...ok.map(p => {
      const li = el("li", "pk");
      const a = el("a"); a.href = p.url; a.target = "_blank"; a.rel = "sponsored nofollow noopener noreferrer";
      a.append(el("span", "pk-pr", "PR"), el("span", "pk-t", str(p.title, 60)));
      if (typeof p.note === "string" && p.note.trim()) a.append(el("span", "pk-n", str(p.note, 80)));
      if (typeof p.shop === "string" && p.shop.trim()) a.append(el("span", "pk-s", str(p.shop, 20)));
      li.append(a); return li;
    }));
    box.hidden = false;
  }

  function render() {
    const has = st.recs.length > 0;
    renderTop();
    $("empty").hidden = has;
    $("chartBox").hidden = !has;
    $("histBox").hidden = !has;
    $("sampleBar").hidden = !st.recs.some(r => r.sample);
    $("goalIn").value = st.goal != null ? fmt(st.goal) : "";
    if (has) { renderChart(); renderHist(); }
    renderPicks();
  }

  // ---------- 記録する ----------
  let editId = null, whenSel = "";
  const WHENS = ["起きてすぐ", "朝ごはんの後", "お風呂の後", "寝る前"];
  const whenFc = window.FreeChoice({
    key: CK, set: "when", label: "いつ測ったか", max: 20, placeholder: "ジムの後",
    builtins: () => WHENS.map(k => ({ value: k, label: k })),
    onChange: () => renderWhen(), onPick: v => { whenSel = v; renderWhen(); }
  });
  function chip(v) {
    const l = el("label"); const r = el("input"); r.type = "radio"; r.name = "when"; r.value = v; r.checked = v === whenSel;
    r.addEventListener("click", e => { if (whenSel === v) { whenSel = ""; e.target.checked = false; } else whenSel = v; });
    l.append(r, el("span", null, v)); return l;
  }
  function renderWhen() {
    const own = whenFc.values();
    const nodes = WHENS.map(chip);
    own.forEach(v => nodes.push(whenFc.wrap(chip(v), v)));
    if (whenSel && !WHENS.includes(whenSel) && !own.includes(whenSel)) nodes.push(chip(whenSel));
    $("whenChips").replaceChildren(...nodes, whenFc.root);
  }
  function lastWhen() { for (let i = st.recs.length - 1; i >= 0; i--) if (st.recs[i].when) return st.recs[i].when; return ""; }

  function clearErr() { ["wErr", "fErr"].forEach(i => { $(i).textContent = ""; }); ["fW", "fF", "fDate"].forEach(i => $(i).removeAttribute("aria-invalid")); }
  function sameCheck() {
    const d = $("fDate").value, o = okDate(d) ? byDate(d) : null;
    $("sameNote").textContent = o && o.id !== editId ? `${md(d)}にはもう記録（${fmt(o.w)}kg）があります。記録すると置き換わります。` : "";
  }
  function openDlg(rec, date) {
    editId = rec ? rec.id : null;
    clearErr();
    const last = st.recs[st.recs.length - 1];
    $("dH").textContent = rec ? "記録を直す" : "体重を記録";
    $("fDate").value = rec ? rec.d : date || todayStr();
    $("fDate").max = todayStr();
    $("fW").value = rec ? fmt(rec.w) : "";
    $("fW").placeholder = last ? fmt(last.w) : "62.4";
    $("fF").value = rec && rec.f != null ? fmt(rec.f) : "";
    const lastF = [...st.recs].reverse().find(r => r.f != null);
    $("fF").placeholder = lastF ? fmt(lastF.f) : "24.5";
    $("fMemo").value = rec ? rec.memo : "";
    whenSel = rec ? rec.when : lastWhen();
    whenFc.close(); renderWhen();
    $("delBtn").hidden = !rec;
    sameCheck();
    $("dlg").showModal();
    if (!rec) $("fW").focus();
  }
  $("recBtn").addEventListener("click", () => openDlg(byDate(todayStr()) || null));
  $("otherBtn").addEventListener("click", () => {
    // 記録のないいちばん近い日（今日から前へ）
    let n = dnum(todayStr()); while (byDate(dstr(n)) && n > dnum(todayStr()) - 400) n--;
    openDlg(null, dstr(n));
  });
  $("cancelBtn").addEventListener("click", () => $("dlg").close());
  $("fDate").addEventListener("change", sameCheck);
  function stepW(d) {
    const last = st.recs[st.recs.length - 1];
    const cur = parseNum($("fW").value, W) ?? (last ? last.w : null);
    if (cur == null) { $("fW").focus(); return; }
    const n = Math.min(W.max, Math.max(W.min, r1(cur + d)));
    $("fW").value = fmt(n); $("wErr").textContent = ""; $("fW").removeAttribute("aria-invalid");
  }
  $("wMinus").addEventListener("click", () => stepW(-0.1));
  $("wPlus").addEventListener("click", () => stepW(0.1));
  $("fW").addEventListener("input", () => { $("wErr").textContent = ""; $("fW").removeAttribute("aria-invalid"); });
  $("fF").addEventListener("input", () => { $("fErr").textContent = ""; $("fF").removeAttribute("aria-invalid"); });

  $("form").addEventListener("submit", e => {
    e.preventDefault(); clearErr();
    const d = $("fDate").value;
    if (!okDate(d)) { $("wErr").textContent = "日付を選んでください。"; $("fDate").setAttribute("aria-invalid", "true"); $("fDate").focus(); return; }
    const w = parseNum($("fW").value, W);
    if (w == null) { $("wErr").textContent = $("fW").value.trim() ? "体重を数字で入れてください（例：62.4）。" : "体重を入れてください。"; $("fW").setAttribute("aria-invalid", "true"); $("fW").focus(); return; }
    let f = null;
    if ($("fF").value.trim()) {
      f = parseNum($("fF").value, F);
      if (f == null) { $("fErr").textContent = "体脂肪率を数字で入れてください（例：24.5）。なければ空のままで大丈夫です。"; $("fF").setAttribute("aria-invalid", "true"); $("fF").focus(); return; }
    }
    const snap = snapshot();
    const other = byDate(d);
    const rec = cleanRec({ id: editId || uid(), d, w, f, when: whenSel, memo: $("fMemo").value });
    st.recs = st.recs.filter(r => r.id !== editId && r.d !== d);
    st.recs.push(rec);
    save(); $("dlg").close(); render();
    const msg = other && other.id !== editId ? `${md(d)}の記録を置き換えました。` : editId ? "記録を直しました。" : `${md(d)}　${fmt(w)}kg を記録しました。`;
    toast(msg, () => { restore(snap); render(); });
    const pop = $("lcdW"); pop.classList.remove("pop"); void pop.offsetWidth; pop.classList.add("pop");
  });
  $("delBtn").addEventListener("click", () => {
    const r = st.recs.find(x => x.id === editId); if (!r) return;
    const snap = snapshot();
    st.recs = st.recs.filter(x => x.id !== editId); save(); $("dlg").close(); render();
    toast(`${md(r.d)}の記録を消しました。`, () => { restore(snap); render(); });
  });
  $("dlg").addEventListener("close", () => { const b = $("recBtn"); if (document.activeElement === document.body || !document.activeElement) b.focus(); });

  // ---------- 目標 ----------
  $("goalForm").addEventListener("submit", e => {
    e.preventDefault();
    const v = $("goalIn").value.trim();
    $("goalErr").textContent = ""; $("goalIn").removeAttribute("aria-invalid");
    let g = null;
    if (v) { g = parseNum(v, W); if (g == null) { $("goalErr").textContent = "目標を数字で入れてください（例：60.0）。"; $("goalIn").setAttribute("aria-invalid", "true"); $("goalIn").focus(); return; } }
    const snap = snapshot();
    st.goal = g; save(); render();
    toast(g != null ? `目標を ${fmt(g)}kg にしました。` : "目標をなしにしました。", () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot();
    const tn = dnum(todayStr());
    for (let i = 27; i >= 0; i--) {
      if (i === 20 || i === 13 || i === 9) continue; // 測らなかった日
      const d = dstr(tn - i);
      if (byDate(d)) continue;
      const w = r1(64.6 - (27 - i) * 0.045 + Math.sin(i * 1.7) * 0.35 + (i % 7 === 1 ? 0.4 : 0));
      const f = r1(26.2 - (27 - i) * 0.02 + Math.cos(i * 1.3) * 0.4);
      st.recs.push(cleanRec({ id: uid(), d, w, f, when: "起きてすぐ", memo: i === 6 ? "飲み会の次の日" : "", sample: true }));
    }
    save(); render();
    toast("例を追加しました。行を押すと直せます。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot(); st.recs = st.recs.filter(r => !r.sample); save(); render();
    toast("例を消しました。", () => { restore(snap); render(); });
  });

  let toastTimer = 0, undoFn = null;
  function toast(msg, undo) {
    $("toastMsg").textContent = msg; undoFn = undo || null;
    $("toastUndo").hidden = !undo; $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $("toast").hidden = true; undoFn = null; }, 6000);
  }
  $("toastUndo").addEventListener("click", () => { if (undoFn) undoFn(); undoFn = null; $("toast").hidden = true; });

  // ---------- 引っ越し ----------
  const readCustom = () => { try { const o = JSON.parse(localStorage.getItem(CK) || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } };
  $("expBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ app: "taiju", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `taiju-${todayStr()}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "taiju") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.recs.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    const n = data.recs.length;
    if (st.recs.length && !confirm(`今の記録を、ファイルの${n}件と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object" && Array.isArray(custom.when)) {
      try { localStorage.setItem(CK, JSON.stringify({ when: custom.when.filter(v => typeof v === "string").slice(0, 60) })); } catch (e) {}
    }
    whenFc.refresh(); shown = 14; render();
    $("moveMsg").textContent = `${n}件を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  render();
})();
