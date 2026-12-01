// 菜園ノート — 育てている野菜ごとに、植えた日・作業・収穫を記録し、次にやる作業を予定に入れる。種まきの時期などの一般論は出さず、使う人の記録と予定だけを扱う。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-saien-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => iso(new Date());
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const okDate = s => { if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; const [y, m, d] = s.split("-").map(Number); const t = new Date(y, m - 1, d); return y >= 1990 && y <= 2200 && t.getMonth() === m - 1 && t.getDate() === d; };
  const dayNum = s => { const [y, m, d] = s.split("-").map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
  const diff = (a, b) => dayNum(b) - dayNum(a);
  const addDays = (s, n) => { const [y, m, d] = s.split("-").map(Number); return iso(new Date(y, m - 1, d + n)); };
  const WD = ["日", "月", "火", "水", "木", "金", "土"];
  const md = s => { const [y, m, d] = s.split("-").map(Number); const w = WD[new Date(y, m - 1, d).getDay()]; return `${m}月${d}日（${w}）`; };
  const ago = s => { const n = diff(s, today()); return n === 0 ? "今日" : n === 1 ? "昨日" : n > 0 ? `${n}日前` : n === -1 ? "明日" : `${-n}日後`; };
  const num = n => (Math.round(n * 100) / 100).toLocaleString("ja-JP");

  const VEG = ["ミニトマト", "トマト", "ナス", "キュウリ", "ピーマン", "シシトウ", "オクラ", "ゴーヤ", "エダマメ", "トウモロコシ", "ジャガイモ", "サツマイモ", "ダイコン", "ニンジン", "カブ", "ラディッシュ", "タマネギ", "ネギ", "ニンニク", "イチゴ", "レタス", "ホウレンソウ", "コマツナ", "ミズナ", "キャベツ", "ブロッコリー", "ハクサイ", "ソラマメ", "エンドウ", "シソ", "バジル", "パセリ"];
  const PLACES = ["プランター", "鉢", "畑", "庭", "市民農園"];
  const HOWS = ["苗の植え付け", "種まき", "種イモ・球根"];
  const KINDS = ["追肥", "間引き", "芽かき", "摘心", "支柱立て", "誘引", "土寄せ", "草取り", "防虫・防鳥", "花が咲いた", "実がついた", "収穫", "気づき"];
  const CAT = { "追肥": "care", "土寄せ": "care", "草取り": "care", "防虫・防鳥": "care", "間引き": "shape", "芽かき": "shape", "摘心": "shape", "支柱立て": "shape", "誘引": "shape", "花が咲いた": "see", "実がついた": "see", "気づき": "see", "収穫": "crop" };
  const cat = k => CAT[k] || "etc";
  const UNITS = ["個", "本", "株", "g", "kg", "束", "房", "枚", "さや"];
  const HARVEST = "収穫";

  // ---------- 保存 ----------
  function cleanPlant(r) {
    if (!r || typeof r !== "object") return null;
    const name = str(r.name, 20);
    if (!name || !okDate(r.start)) return null;
    return { id: str(r.id, 24) || uid(), name, variety: str(r.variety, 20), place: str(r.place, 20), how: str(r.how, 20), start: r.start, ended: r.ended === true, memo: str(r.memo, 60), added: Number.isFinite(r.added) ? r.added : Date.now(), sample: r.sample === true };
  }
  function cleanLog(r) {
    if (!r || typeof r !== "object") return null;
    const kind = str(r.kind, 20), pid = str(r.pid, 24);
    if (!kind || !pid || !okDate(r.date)) return null;
    const amt = typeof r.amt === "number" && Number.isFinite(r.amt) && r.amt > 0 && r.amt <= 99999 ? Math.round(r.amt * 100) / 100 : null;
    return { id: str(r.id, 24) || uid(), pid, date: r.date, kind, amt, unit: amt != null ? str(r.unit, 6) : "", memo: str(r.memo, 80), plan: r.plan === true, added: Number.isFinite(r.added) ? r.added : Date.now(), sample: r.sample === true };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.plants) || !Array.isArray(raw.logs)) return null;
    const plants = raw.plants.slice(0, 500).map(cleanPlant).filter(Boolean);
    const ids = new Set(plants.map(p => p.id));
    return { v: 1, plants, logs: raw.logs.slice(0, 20000).map(cleanLog).filter(x => x && ids.has(x.pid)) };
  }
  const blank = () => ({ v: 1, plants: [], logs: [] });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = blank();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || blank(); save(); };

  let tab = "field", flashId = null;
  const t0 = new Date();
  let calY = t0.getFullYear(), calM = t0.getMonth(), selDay = today();

  // ---------- 計算 ----------
  const plantOf = id => st.plants.find(p => p.id === id);
  const active = () => st.plants.filter(p => !p.ended).sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : a.added - b.added);
  const logsOf = pid => st.logs.filter(l => l.pid === pid);
  const plans = () => st.logs.filter(l => l.plan).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.added - b.added);
  const byDate = (a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : b.added - a.added;
  function crop(pid) {
    const m = new Map(); let times = 0;
    logsOf(pid).forEach(l => { if (l.plan || l.kind !== HARVEST) return; times++; if (l.amt != null) m.set(l.unit || "", (m.get(l.unit || "") || 0) + l.amt); });
    return { times, parts: [...m.entries()].map(([u, n]) => `${num(n)}${u}`) };
  }
  const pName = p => p ? p.name + (p.variety ? `（${p.variety}）` : "") : "（消した野菜）";
  const dayLabel = p => { const n = diff(p.start, today()); return n < 0 ? `${-n}日後に植える予定` : `${n + 1}日目`; };

  // ---------- 表示 ----------
  document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => setTab(b.dataset.tab)));
  function setTab(t) { tab = t; document.querySelectorAll(".tab").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.tab === t))); render(); }

  function renderToday() {
    const t = today();
    const due = plans().filter(l => l.date <= t);
    $("today").hidden = !due.length;
    if (!due.length) return;
    const late = due.filter(l => l.date < t).length;
    $("todayH").textContent = late ? `今日までの予定 ${due.length}件（過ぎているもの ${late}件）` : `今日の予定 ${due.length}件`;
    $("todayList").replaceChildren(...due.slice(0, 6).map(l => {
      const li = el("li", "td-it" + (l.date < t ? " late" : ""));
      const b = el("button", "td-b"); b.type = "button";
      b.append(el("b", null, l.kind), el("span", null, pName(plantOf(l.pid))), el("small", null, l.date < t ? `${ago(l.date)}の予定` : "今日"));
      b.addEventListener("click", () => openLog({ id: l.id }));
      const d = el("button", "td-done", "やった"); d.type = "button";
      d.setAttribute("aria-label", `${pName(plantOf(l.pid))}の${l.kind}をやった`);
      d.addEventListener("click", () => markDone(l.id));
      li.append(b, d); return li;
    }));
    if (due.length > 6) $("todayList").append(el("li", "td-more", `ほか${due.length - 6}件は「予定」にあります。`));
  }

  function lastWork(pid) {
    const l = logsOf(pid).filter(x => !x.plan).sort(byDate)[0];
    return l ? `${l.kind}・${ago(l.date)}` : "";
  }
  function nextPlan(pid) { return logsOf(pid).filter(x => x.plan).sort((a, b) => a.date < b.date ? -1 : 1)[0] || null; }

  function stake(p) {
    const li = el("li", "stake h" + hue(p.name));
    const b = el("button", "st-b"); b.type = "button";
    b.append(el("span", "st-place", p.place || "　"));
    b.append(el("span", "st-name", p.name));
    if (p.variety) b.append(el("span", "st-var", p.variety));
    b.append(el("span", "st-day", dayLabel(p)));
    const lw = lastWork(p.id);
    if (lw) b.append(el("span", "st-last", lw));
    const c = crop(p.id);
    if (c.times) b.append(el("span", "st-crop", `収穫 ${c.parts.length ? c.parts.join("・") : c.times + "回"}`));
    const np = nextPlan(p.id);
    if (np) b.append(el("span", "st-next" + (np.date < today() ? " late" : ""), `次：${np.kind}（${ago(np.date)}）`));
    b.setAttribute("aria-label", `${pName(p)}、${p.place ? p.place + "、" : ""}${dayLabel(p)}${lw ? "、最後の作業は" + lw : ""}${np ? "、次の予定は" + np.kind + " " + ago(np.date) : ""}。記録を見る`);
    if (p.id === flashId) b.classList.add("flash");
    b.addEventListener("click", () => openView(p.id));
    li.append(b, el("span", "st-pole"));
    return li;
  }
  function hue(s) { let h = 0; for (const c of s) h = (h * 31 + c.codePointAt(0)) % 997; return h % 5; }

  function renderField() {
    const a = active(), ended = st.plants.filter(p => p.ended);
    $("fieldEmpty").hidden = st.plants.length > 0;
    $("fieldActs").hidden = !st.plants.length;
    $("plantList").replaceChildren(...a.map(stake));
    $("endedBox").hidden = !ended.length;
    $("endedSum").textContent = `終わった野菜（${ended.length}）`;
    $("endedList").replaceChildren(...ended.sort((x, y) => y.start < x.start ? -1 : 1).map(p => {
      const li = el("li"); const b = el("button", "end-b"); b.type = "button";
      const c = crop(p.id);
      b.append(el("b", null, pName(p)), el("span", null, `${p.start.slice(0, 4)}年${Number(p.start.slice(5, 7))}月から${c.times ? `・収穫 ${c.parts.length ? c.parts.join("・") : c.times + "回"}` : ""}`));
      b.addEventListener("click", () => openView(p.id));
      li.append(b); return li;
    }));
    renderPicks();
  }

  function tlItem(l, showPlant) {
    const t = today();
    const li = el("li", `tl-it c-${cat(l.kind)}${l.plan ? " plan" : ""}${l.plan && l.date < t ? " late" : ""}`);
    const b = el("button", "tl-b"); b.type = "button";
    const head = el("span", "tl-h");
    head.append(el("b", null, l.kind));
    if (l.amt != null) head.append(el("span", "tl-amt", `${num(l.amt)}${l.unit}`));
    if (l.plan) head.append(el("span", "tl-tag", l.date < t ? "予定・過ぎています" : "予定"));
    b.append(el("span", "tl-d", `${md(l.date)}・${ago(l.date)}`), head);
    if (showPlant) b.append(el("span", "tl-p", pName(plantOf(l.pid))));
    if (l.memo) b.append(el("span", "tl-m", l.memo));
    if (l.id === flashId) b.classList.add("flash");
    b.addEventListener("click", () => openLog({ id: l.id }));
    li.append(b);
    if (l.plan) {
      const d = el("button", "tl-done", "やった"); d.type = "button";
      d.setAttribute("aria-label", `${l.kind}をやった`);
      d.addEventListener("click", () => markDone(l.id));
      li.append(d);
    }
    return li;
  }

  function renderPlans() {
    const ps = plans(), t = today();
    $("planEmpty").hidden = !!ps.length;
    const groups = [["過ぎている予定", ps.filter(l => l.date < t)], ["今日", ps.filter(l => l.date === t)], ["7日以内", ps.filter(l => l.date > t && diff(t, l.date) <= 7)], ["その先", ps.filter(l => diff(t, l.date) > 7)]];
    $("planGroups").replaceChildren(...groups.filter(g => g[1].length).map(([h, xs]) => {
      const s = el("section", "pg");
      s.append(el("h2", "pg-h", `${h}（${xs.length}）`));
      const ul = el("ul", "tl"); ul.append(...xs.map(l => tlItem(l, true))); s.append(ul); return s;
    }));
  }

  function renderCal() {
    $("mLabel").textContent = `${calY}年${calM + 1}月`;
    const first = new Date(calY, calM, 1), n = new Date(calY, calM + 1, 0).getDate();
    const byDay = new Map();
    st.logs.forEach(l => { if (!byDay.has(l.date)) byDay.set(l.date, []); byDay.get(l.date).push(l); });
    const cells = WD.map((w, i) => { const c = el("span", "cal-w" + (i === 0 ? " sun" : i === 6 ? " sat" : ""), w); c.setAttribute("role", "columnheader"); return c; });
    for (let i = 0; i < first.getDay(); i++) cells.push(el("span", "cal-x"));
    const t = today();
    for (let d = 1; d <= n; d++) {
      const ds = `${calY}-${pad(calM + 1)}-${pad(d)}`;
      const xs = byDay.get(ds) || [];
      const b = el("button", "cal-d" + (ds === t ? " now" : "") + (ds === selDay ? " sel" : "")); b.type = "button";
      b.append(el("span", "cal-n", String(d)));
      const dots = el("span", "dots");
      const cats = [...new Set(xs.map(l => l.plan ? "plan" : cat(l.kind)))].slice(0, 4);
      cats.forEach(c => dots.append(el("i", "dot d-" + c)));
      b.append(dots);
      b.setAttribute("aria-label", `${calM + 1}月${d}日${xs.length ? `、${xs.length}件` : ""}`);
      b.setAttribute("aria-pressed", String(ds === selDay));
      b.addEventListener("click", () => { selDay = ds; renderCal(); });
      cells.push(b);
    }
    $("cal").replaceChildren(...cells);
    $("dayH").textContent = md(selDay);
    const xs = (byDay.get(selDay) || []).slice().sort((a, b) => Number(a.plan) - Number(b.plan) || a.added - b.added);
    $("dayList").replaceChildren(...xs.map(l => tlItem(l, true)));
    $("dayEmpty").hidden = !!xs.length;
  }
  $("mPrev").addEventListener("click", () => { calM--; if (calM < 0) { calM = 11; calY--; } render(); });
  $("mNext").addEventListener("click", () => { calM++; if (calM > 11) { calM = 0; calY++; } render(); });

  // ---------- 紹介枠 ----------
  function renderPicks() {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["種", "肥料", "プランター"]);
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    const box = $("picks");
    if (!ok.length || !st.plants.length) { box.hidden = true; $("pickList").replaceChildren(); return; }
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
    const np = plans().length;
    $("cPlan").textContent = np ? ` ${np}` : "";
    $("sampleBar").hidden = !st.plants.some(p => p.sample);
    renderToday();
    $("fieldView").hidden = tab !== "field"; $("planView").hidden = tab !== "plan"; $("calView").hidden = tab !== "cal";
    if (tab === "field") renderField(); else if (tab === "plan") renderPlans(); else renderCal();
    $("recBtn").hidden = !active().length;
    if ($("vDlg").open && viewId) renderView();
    flashId = null;
  }

  // ---------- 選択肢（自分で入力つき） ----------
  function chip(name, v, checked, onClick) {
    const l = el("label"); const r = el("input"); r.type = "radio"; r.name = name; r.value = v; r.checked = checked;
    r.addEventListener("click", onClick);
    l.append(r, el("span", null, v)); return l;
  }
  function chipSet(box, fc, builtins, sel, name, set, toggle) {
    const c = v => chip(name, v, v === sel(), e => { if (toggle && sel() === v) { set(""); e.target.checked = false; } else set(v); });
    const own = fc.values();
    const nodes = builtins.map(c);
    own.forEach(v => { if (!builtins.includes(v)) nodes.push(fc.wrap(c(v), v)); });
    if (sel() && !builtins.includes(sel()) && !own.includes(sel())) nodes.push(c(sel()));
    box.replaceChildren(...nodes, fc.root);
  }

  // ---------- 野菜の追加・編集 ----------
  let pId = null, vegSel = "", placeSel = "", howSel = "";
  const vegFc = window.FreeChoice({ key: CK, set: "veg", label: "野菜の名前", max: 20, placeholder: "スナップエンドウ", builtins: () => VEG.map(k => ({ value: k, label: k })), onChange: () => renderVeg(), onPick: v => { vegSel = v; renderVeg(); clearErr("p"); } });
  const placeFc = window.FreeChoice({ key: CK, set: "place", label: "場所", max: 20, placeholder: "南の畝", builtins: () => PLACES.map(k => ({ value: k, label: k })), onChange: () => renderPlace(), onPick: v => { placeSel = v; renderPlace(); } });
  const howFc = window.FreeChoice({ key: CK, set: "how", label: "始め方", max: 20, placeholder: "挿し木", builtins: () => HOWS.map(k => ({ value: k, label: k })), onChange: () => renderHow(), onPick: v => { howSel = v; renderHow(); } });
  function renderVeg() { chipSet($("vegChips"), vegFc, VEG, () => vegSel, "veg", v => { vegSel = v; clearErr("p"); }, false); }
  function renderPlace() { chipSet($("placeChips"), placeFc, PLACES, () => placeSel, "place", v => { placeSel = v; }, true); }
  function renderHow() { chipSet($("howChips"), howFc, HOWS, () => howSel, "how", v => { howSel = v; }, true); }
  function clearErr(p) { $(p + "Err").textContent = ""; document.querySelectorAll(`#${p}Form [aria-invalid]`).forEach(x => x.removeAttribute("aria-invalid")); }
  function fail(p, id, msg) { $(p + "Err").textContent = msg; if (id) { $(id).setAttribute("aria-invalid", "true"); $(id).focus(); } }

  function openPlant(id) {
    pId = id || null;
    const p = id ? plantOf(id) : null;
    $("pH").textContent = p ? "野菜を直す" : "野菜を追加";
    vegSel = p ? p.name : ""; placeSel = p ? p.place : ""; howSel = p ? p.how : "";
    $("pVar").value = p ? p.variety : ""; $("pStart").value = p ? p.start : today(); $("pMemo").value = p ? p.memo : "";
    vegFc.close(); placeFc.close(); howFc.close(); renderVeg(); renderPlace(); renderHow();
    $("pDel").hidden = !p; $("pEnd").hidden = !p;
    $("pEnd").textContent = p && p.ended ? "育てている野菜に戻す" : "終わりにする";
    clearErr("p");
    $("pDlg").showModal();
  }
  $("firstPlant").addEventListener("click", () => openPlant());
  $("addPlant").addEventListener("click", () => openPlant());
  $("pCancel").addEventListener("click", () => $("pDlg").close());
  $("pStart").addEventListener("input", () => clearErr("p"));
  $("pForm").addEventListener("submit", e => {
    e.preventDefault();
    if (!vegSel) { fail("p", null, "野菜を選ぶか、「＋ 自分で入力」で名前を入れてください。"); const f = $("vegChips").querySelector("input"); if (f) f.focus(); return; }
    const start = $("pStart").value;
    if (!okDate(start)) return fail("p", "pStart", "植えた日を入れてください。まだ植えていなければ、植える予定の日でもかまいません。");
    const old = pId ? plantOf(pId) : null;
    const snap = snapshot();
    const rec = cleanPlant({ id: pId || uid(), name: vegSel, variety: $("pVar").value, place: placeSel, how: howSel, start, ended: old ? old.ended : false, memo: $("pMemo").value, added: old ? old.added : Date.now(), sample: old ? old.sample : false });
    if (old) st.plants[st.plants.indexOf(old)] = rec; else st.plants.push(rec);
    save(); flashId = rec.id; $("pDlg").close(); if (tab !== "field") setTab("field"); else render();
    toast(old ? "直しました。" : `${pName(rec)}を追加しました。`, () => { restore(snap); render(); });
  });
  $("pEnd").addEventListener("click", () => {
    const p = plantOf(pId); if (!p) return;
    const snap = snapshot(); p.ended = !p.ended;
    const dropped = p.ended ? st.logs.filter(l => l.pid === p.id && l.plan).length : 0;
    if (p.ended) st.logs = st.logs.filter(l => !(l.pid === p.id && l.plan));
    save(); $("pDlg").close(); if ($("vDlg").open) $("vDlg").close(); render();
    toast(p.ended ? `${pName(p)}を終わりにしました。${dropped ? `残っていた予定${dropped}件も消しました。` : ""}記録は「終わった野菜」に残ります。` : `${pName(p)}を育てている野菜に戻しました。`, () => { restore(snap); render(); });
  });
  $("pDel").addEventListener("click", () => {
    const p = plantOf(pId); if (!p) return;
    const n = logsOf(p.id).length;
    if (n && !confirm(`${pName(p)}と、その記録${n}件を消しますか？`)) return;
    const snap = snapshot();
    st.plants = st.plants.filter(x => x !== p); st.logs = st.logs.filter(l => l.pid !== p.id);
    save(); $("pDlg").close(); if ($("vDlg").open) $("vDlg").close(); render();
    toast(`${pName(p)}を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 野菜ごとの記録 ----------
  let viewId = null;
  function openView(id) { viewId = id; renderView(); if (!$("vDlg").open) $("vDlg").showModal(); }
  function renderView() {
    const p = plantOf(viewId); if (!p) { $("vDlg").close(); return; }
    $("vH").textContent = pName(p);
    $("vSub").textContent = [p.place, `${p.how ? p.how + "・" : ""}${md(p.start)}`, p.ended ? "終わった野菜" : dayLabel(p)].filter(Boolean).join("　");
    const c = crop(p.id);
    $("vCrop").hidden = !c.times;
    $("vCrop").textContent = c.times ? `収穫 ${c.times}回${c.parts.length ? `　合計 ${c.parts.join("・")}` : ""}` : "";
    $("vRec").hidden = p.ended; $("vPlan").hidden = p.ended;
    const logs = logsOf(p.id);
    const items = logs.filter(l => l.plan).sort((a, b) => a.date < b.date ? -1 : 1).map(l => tlItem(l, false))
      .concat(logs.filter(l => !l.plan).sort(byDate).map(l => tlItem(l, false)));
    const startLi = el("li", "tl-it c-start");
    const sb = el("div", "tl-b static");
    sb.append(el("span", "tl-d", `${md(p.start)}・${ago(p.start)}`), el("span", "tl-h", null));
    sb.lastChild.append(el("b", null, p.how || "スタート"));
    if (p.memo) sb.append(el("span", "tl-m", p.memo));
    startLi.append(sb); items.push(startLi);
    $("vList").replaceChildren(...items);
  }
  $("vClose").addEventListener("click", () => $("vDlg").close());
  $("vDlg").addEventListener("close", () => { viewId = null; });
  $("vRec").addEventListener("click", () => openLog({ pid: viewId }));
  $("vPlan").addEventListener("click", () => openLog({ pid: viewId, plan: true }));
  $("vEdit").addEventListener("click", () => openPlant(viewId));

  // ---------- 作業の記録・予定 ----------
  let lId = null, lPid = "", kindSel = "";
  const kindFc = window.FreeChoice({ key: CK, set: "kind", label: "作業", max: 20, placeholder: "わき芽を挿し木", builtins: () => KINDS.map(k => ({ value: k, label: k })), onChange: () => renderKind(), onPick: v => { kindSel = v; renderKind(); kindChanged(); } });
  function renderKind() { chipSet($("kindChips"), kindFc, KINDS, () => kindSel, "kind", v => { kindSel = v; clearErr("l"); kindChanged(); }, false); }
  function renderPlantChips() {
    const list = active();
    const cur = lPid && !list.some(p => p.id === lPid) ? [plantOf(lPid)].filter(Boolean) : [];
    $("plantChips").replaceChildren(...cur.concat(list).map(p => chip("lp", pName(p), p.id === lPid, () => { lPid = p.id; clearErr("l"); })));
  }
  const isPlan = () => $("mPlan").checked;
  function kindChanged() { $("qtyRow").hidden = kindSel !== HARVEST || isPlan(); }
  function modeChanged() {
    const plan = isPlan();
    $("lDateL").textContent = plan ? "やる日" : "やった日";
    $("nextRow").hidden = plan;
    kindChanged();
    if (!lId) $("lH").textContent = plan ? "予定を入れる" : "作業を記録";
  }
  [$("mRec"), $("mPlan")].forEach(r => r.addEventListener("change", () => {
    if (!lId) $("lDate").value = isPlan() ? addDays(today(), 7) : today();
    modeChanged();
  }));
  $("lNext").addEventListener("change", () => { $("lNextD").hidden = $("lNext").value !== "d"; if ($("lNext").value === "d") { if (!$("lNextD").value) $("lNextD").value = addDays($("lDate").value || today(), 14); $("lNextD").focus(); } });
  ["lDate", "lAmt", "lNextD"].forEach(k => $(k).addEventListener("input", () => clearErr("l")));
  $("lUnit").replaceChildren(...UNITS.map(u => { const o = el("option", null, u); o.value = u; return o; }));

  function lastUnit(pid) { const l = logsOf(pid).filter(x => x.kind === HARVEST && x.unit).sort(byDate)[0]; return l ? l.unit : "個"; }
  function openLog(o) {
    const l = o.id ? st.logs.find(x => x.id === o.id) : null;
    lId = l ? l.id : null;
    lPid = l ? l.pid : o.pid || (active().length === 1 ? active()[0].id : "");
    kindSel = l ? l.kind : "";
    const plan = l ? l.plan : !!o.plan;
    $("mRec").checked = !plan; $("mPlan").checked = plan;
    $("lH").textContent = l ? (l.plan ? "予定を直す" : "記録を直す") : plan ? "予定を入れる" : "作業を記録";
    $("lDate").value = l ? l.date : plan ? addDays(today(), 7) : today();
    $("lMemo").value = l ? l.memo : "";
    $("lAmt").value = l && l.amt != null ? String(l.amt) : "";
    const u = l && l.unit ? l.unit : lastUnit(lPid);
    if (![...$("lUnit").options].some(x => x.value === u)) { const x = el("option", null, u); x.value = u; $("lUnit").append(x); }
    $("lUnit").value = u;
    $("lNext").value = ""; $("lNextD").value = ""; $("lNextD").hidden = true;
    $("lDel").hidden = !l; $("lDone").hidden = !(l && l.plan);
    kindFc.close(); renderPlantChips(); renderKind(); modeChanged();
    clearErr("l");
    $("lDlg").showModal();
  }
  $("recBtn").addEventListener("click", () => openLog({}));
  $("lCancel").addEventListener("click", () => $("lDlg").close());
  function parseAmt(s) {
    const t = String(s || "").normalize("NFKC").replace(/[,，\s]/g, "");
    if (!t) return { ok: true, v: null };
    if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false };
    const n = Number(t); return n > 0 && n <= 99999 ? { ok: true, v: n } : { ok: false };
  }
  $("lForm").addEventListener("submit", e => {
    e.preventDefault();
    if (!lPid || !plantOf(lPid)) { fail("l", null, "どの野菜の作業かを選んでください。"); const f = $("plantChips").querySelector("input"); if (f) f.focus(); return; }
    if (!kindSel) { fail("l", null, "作業を選ぶか、「＋ 自分で入力」で入れてください。"); const f = $("kindChips").querySelector("input"); if (f) f.focus(); return; }
    const date = $("lDate").value;
    const plan = isPlan();
    if (!okDate(date)) return fail("l", "lDate", plan ? "やる日を入れてください。" : "やった日を入れてください。");
    const a = kindSel === HARVEST && !plan ? parseAmt($("lAmt").value) : { ok: true, v: null };
    if (!a.ok) return fail("l", "lAmt", "とれた量は数字で入れてください（例：12、0.5）。わからなければ空のままで保存できます。");
    let next = null;
    if (!plan && $("lNext").value) {
      next = $("lNext").value === "d" ? $("lNextD").value : addDays(date, Number($("lNext").value));
      if (!okDate(next)) return fail("l", "lNextD", "次の予定の日付を入れてください。");
      if (next <= date) return fail("l", "lNextD", "次の予定は、やった日より後の日にしてください。");
    }
    const old = lId ? st.logs.find(x => x.id === lId) : null;
    const snap = snapshot();
    const rec = cleanLog({ id: lId || uid(), pid: lPid, date, kind: kindSel, amt: a.v, unit: $("lUnit").value, memo: $("lMemo").value, plan, added: old ? old.added : Date.now(), sample: old ? old.sample : false });
    if (old) st.logs[st.logs.indexOf(old)] = rec; else st.logs.push(rec);
    if (next) st.logs.push(cleanLog({ id: uid(), pid: lPid, date: next, kind: kindSel, plan: true, added: Date.now() + 1 }));
    save(); flashId = rec.id; $("lDlg").close(); render();
    const p = plantOf(lPid);
    const msg = old ? "直しました。" : plan ? `${md(date)}に「${kindSel}」の予定を入れました。` : `${pName(p)}の「${kindSel}」を記録しました。${next ? `次は${md(next)}。` : ""}`;
    toast(msg, () => { restore(snap); render(); });
  });
  function markDone(id) {
    const l = st.logs.find(x => x.id === id); if (!l) return;
    const snap = snapshot();
    l.plan = false; l.date = today();
    save(); flashId = l.id; if ($("lDlg").open) $("lDlg").close(); render();
    toast(`「${l.kind}」を今日やったことにしました。`, () => { restore(snap); render(); });
  }
  $("lDone").addEventListener("click", () => { if (lId) markDone(lId); });
  $("lDel").addEventListener("click", () => {
    const l = st.logs.find(x => x.id === lId); if (!l) return;
    const snap = snapshot(); st.logs = st.logs.filter(x => x !== l); save(); $("lDlg").close(); render();
    toast(`「${l.kind}」の${l.plan ? "予定" : "記録"}を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot(); const base = Date.now(); const t = today();
    const P = [
      { name: "ミニトマト", variety: "アイコ", place: "プランター", how: "苗の植え付け", start: addDays(t, -62), memo: "ベランダの南側" },
      { name: "ナス", place: "市民農園", how: "苗の植え付け", start: addDays(t, -55) },
      { name: "コマツナ", place: "プランター", how: "種まき", start: addDays(t, -24) }
    ].map((x, i) => cleanPlant({ ...x, id: uid(), added: base + i, sample: true }));
    st.plants.push(...P);
    const [to, na, ko] = P.map(p => p.id);
    [
      [to, -55, "支柱立て", null, "", "150cmの支柱"], [to, -40, "芽かき"], [to, -33, "追肥", null, "", "化成肥料をひとつかみ"], [to, -26, "花が咲いた"], [to, -12, "収穫", 8, "個"], [to, -5, "収穫", 14, "個", "赤くなるのが早い"],
      [na, -48, "支柱立て"], [na, -30, "追肥"], [na, -9, "収穫", 3, "本"],
      [ko, -14, "間引き", null, "", "5cm間隔に"], [ko, -2, "気づき", null, "", "葉に小さな穴。虫よけネットを検討"]
    ].forEach(([pid, d, kind, amt, unit, memo], i) => st.logs.push(cleanLog({ id: uid(), pid, date: addDays(t, d), kind, amt, unit, memo: memo || "", added: base + 10 + i, sample: true })));
    st.logs.push(cleanLog({ id: uid(), pid: to, date: addDays(t, -1), kind: "追肥", plan: true, added: base + 40, sample: true }));
    st.logs.push(cleanLog({ id: uid(), pid: na, date: addDays(t, 4), kind: "追肥", plan: true, added: base + 41, sample: true }));
    st.logs.push(cleanLog({ id: uid(), pid: ko, date: addDays(t, 10), kind: "収穫", plan: true, added: base + 42, sample: true }));
    save(); render();
    toast("例を追加しました。立て札を押すと、その野菜の記録が見られます。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    const ids = new Set(st.plants.filter(p => p.sample).map(p => p.id));
    st.plants = st.plants.filter(p => !p.sample); st.logs = st.logs.filter(l => !ids.has(l.pid) && !l.sample);
    save(); render();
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
    const blob = new Blob([JSON.stringify({ app: "saien", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `saien-${today()}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "saien") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.plants.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.plants.length && !confirm(`今の記録を、ファイルの野菜${data.plants.length}種類・記録${data.logs.length}件と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {};
      ["veg", "place", "how", "kind"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    render();
    $("moveMsg").textContent = `野菜${data.plants.length}種類、記録${data.logs.length}件を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  render();
})();
