// 目標貯金 — 貯めたい額と期限から、1日・1週・1か月にいくら貯めればよいかを出し、貯めた額を輪で見せる。お金は預からない。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-chokin-v1";
  const CK = KEY + ".custom";
  const MAX = 9999999999;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const isYmd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseYmd(s)) && ymd(parseYmd(s)) === s;
  let today = ymd(new Date());
  const days = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const addMonths = (s, n) => { const d = parseYmd(s); const t = new Date(d.getFullYear(), d.getMonth() + n, 1); const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate(); t.setDate(Math.min(d.getDate(), last)); return ymd(t); };
  const WD = "日月火水木金土";
  const fullDate = s => { const d = parseYmd(s); return `${d.getFullYear() !== parseYmd(today).getFullYear() ? d.getFullYear() + "年" : ""}${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`; };
  const shortDate = s => { const d = parseYmd(s); return `${d.getFullYear() !== parseYmd(today).getFullYear() ? d.getFullYear() + "/" : ""}${d.getMonth() + 1}/${d.getDate()}`; };
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const yen = n => `${Math.round(n).toLocaleString("ja-JP")}円`;
  const reduce = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } };

  const KINDS = [
    ["旅行・帰省", "#2F7FC1"], ["家電・家具", "#6B5CA5"], ["引っ越し・新生活", "#2E8B57"], ["学費・習い事", "#C0762A"],
    ["車・バイク", "#4A5A66"], ["もしもの備え", "#9C3D54"], ["趣味・推し活", "#D0527A"]
  ];
  const KIND_COLOR = Object.fromEntries(KINDS);
  const colorOf = k => KIND_COLOR[k] || "#7A7480";

  // 「15万」「150,000円」「15万5千」などを円の整数に
  function parseYen(s) {
    let t = String(s || "").normalize("NFKC").replace(/[,，、\s]/g, "").replace(/円$/, "");
    if (!t) return { empty: true };
    let m = t.match(/^(\d+(?:\.\d+)?)万(?:(\d+)千|(\d+))?$/);
    let n;
    if (m) n = Number(m[1]) * 10000 + (m[2] ? Number(m[2]) * 1000 : m[3] ? Number(m[3]) : 0);
    else if ((m = t.match(/^(\d+)千$/))) n = Number(m[1]) * 1000;
    else if (/^\d+$/.test(t)) n = Number(t);
    else return { bad: true };
    n = Math.round(n);
    return n > MAX ? { big: true } : { v: n };
  }

  // ---------- 保存 ----------
  const money = (v, min) => typeof v === "number" && isFinite(v) && Math.abs(v) <= MAX && v >= min ? Math.round(v) : null;
  function cleanLog(r) {
    if (!r || typeof r !== "object") return null;
    const amt = money(r.amt, -MAX);
    if (amt == null || amt === 0 || !isYmd(r.date)) return null;
    return { id: str(r.id, 24) || uid(), date: r.date, amt, note: str(r.note, 30) };
  }
  function cleanGoal(g) {
    if (!g || typeof g !== "object") return null;
    const target = money(g.target, 1);
    if (!target) return null;
    const start = isYmd(g.start) ? g.start : today;
    return {
      id: str(g.id, 24) || uid(), kind: str(g.kind, 20) || "もしもの備え", name: str(g.name, 24), target,
      due: isYmd(g.due) ? g.due : "", start, base: money(g.base, 0) || 0,
      logs: Array.isArray(g.logs) ? g.logs.slice(0, 3000).map(cleanLog).filter(Boolean) : [],
      done: isYmd(g.done) ? g.done : "", sample: g.sample === true
    };
  }
  function clean(raw) {
    const goals = Array.isArray(raw && raw.goals) ? raw.goals.slice(0, 50).map(cleanGoal).filter(Boolean) : [];
    return { goals, sel: str(raw && raw.sel, 24) };
  }
  let st = { goals: [], sel: "" };
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast("保存できませんでした。ブラウザの設定で、サイトのデータの保存を許可してください。"); } }
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)); save(); };

  // ---------- 計算 ----------
  const title = g => g.name || g.kind;
  const savedOf = g => g.base + g.logs.reduce((a, r) => a + r.amt, 0);
  const pctOf = g => Math.max(0, Math.min(100, savedOf(g) / g.target * 100));
  const pctText = g => { const p = pctOf(g); return p >= 100 ? "100" : p > 0 && p < 1 ? "1未満" : String(Math.floor(p)); };
  const active = () => st.goals.filter(g => !g.done);
  function plan(g) {
    const saved = savedOf(g), rest = Math.max(0, g.target - saved);
    const out = { saved, rest, reached: rest === 0 };
    if (!g.due) return out;
    const d = days(today, g.due);
    out.left = d + 1; // 今日を入れた日数
    out.past = d < 0;
    if (!out.reached && !out.past) {
      const n = out.left;
      out.day = Math.ceil(rest / n);
      out.week = n <= 7 ? rest : Math.ceil(rest / (n / 7));
      out.month = n <= 30.4375 ? rest : Math.ceil(rest / (n / 30.4375));
    }
    const total = days(g.start, g.due);
    if (total > 0 && !out.past) {
      const el2 = Math.max(0, Math.min(total, days(g.start, today)));
      const expect = g.base + (g.target - g.base) * el2 / total;
      out.diff = Math.round(saved - expect);
    }
    return out;
  }

  // ---------- 表示 ----------
  const SVGNS = "http://www.w3.org/2000/svg";
  const C = 2 * Math.PI * 84;
  let lastPct = -1, lastSel = "", showAll = false;
  function miniRing(g) {
    const s = document.createElementNS(SVGNS, "svg");
    s.setAttribute("viewBox", "0 0 36 36"); s.setAttribute("width", "30"); s.setAttribute("height", "30"); s.setAttribute("aria-hidden", "true");
    const c = (cls) => { const x = document.createElementNS(SVGNS, "circle"); x.setAttribute("cx", "18"); x.setAttribute("cy", "18"); x.setAttribute("r", "14"); x.setAttribute("class", cls); return x; };
    const t = c("m-track"), b = c("m-bar");
    const cc = 2 * Math.PI * 14;
    b.setAttribute("stroke-dasharray", `${cc * pctOf(g) / 100} ${cc}`);
    b.style.stroke = colorOf(g.kind);
    s.append(t, b);
    return s;
  }
  function renderTabs() {
    const a = active();
    const box = $("goalTabs");
    box.hidden = a.length < 1;
    box.replaceChildren(...a.map(g => {
      const b = el("button", "gt"); b.type = "button";
      b.setAttribute("aria-pressed", String(g.id === st.sel));
      b.setAttribute("aria-label", `${title(g)}、${pctText(g)}パーセント`);
      const t = el("span", "gt-t"); t.append(el("b", null, title(g)), el("small", null, `${pctText(g)}%`));
      b.append(miniRing(g), t);
      b.addEventListener("click", () => { if (st.sel !== g.id) { st.sel = g.id; showAll = false; save(); render(); } });
      return b;
    }));
  }
  function renderHero(g) {
    const p = plan(g);
    $("hero").style.setProperty("--k", colorOf(g.kind));
    $("gKind").textContent = g.kind;
    $("gName").textContent = title(g);
    $("gDue").textContent = g.due ? (p.past ? `${fullDate(g.due)}まで（過ぎました）` : `${fullDate(g.due)}まで・今日を入れてあと${p.left}日`) : "期限なし";
    const pct = pctOf(g);
    const bar = $("rBar");
    if (lastSel !== g.id || reduce()) bar.classList.add("instant"); else bar.classList.remove("instant");
    bar.setAttribute("stroke-dasharray", `${C} ${C}`);
    bar.setAttribute("stroke-dashoffset", String(C * (1 - pct / 100)));
    if (lastSel !== g.id) void bar.getBoundingClientRect();
    $("pct").textContent = pctText(g);
    $("saved").textContent = yen(p.saved);
    $("target").textContent = `目標 ${yen(g.target)}`;
    $("hero").classList.toggle("reached", p.reached);
    let s = "";
    if (p.reached) s = "目標の額に届きました！おつかれさまでした。";
    else if (!g.due) s = `あと${yen(p.rest)}です。期限を入れると、1日あたりの額が出ます。`;
    else if (p.past) s = `期限の日を過ぎました。あと${yen(p.rest)}です。期限を延ばすときは「編集」から変えられます。`;
    else if (p.diff == null || Math.abs(p.diff) < 1) s = `あと${yen(p.rest)}。予定どおりです。`;
    else if (p.diff > 0) s = `あと${yen(p.rest)}。予定より${yen(p.diff)}先を進んでいます。`;
    else s = `あと${yen(p.rest)}。予定より${yen(-p.diff)}遅れています。下の額で貯めれば、期限に間に合います。`;
    $("status").textContent = s;
    $("status").className = "status" + (p.reached ? " ok" : p.diff < 0 || p.past ? " late" : "");
    const showPace = p.day != null;
    $("pace").hidden = !showPace;
    if (showPace) {
      $("pDay").textContent = yen(p.day); $("pWeek").textContent = yen(p.week); $("pMonth").textContent = yen(p.month);
      const w = p.left / 7, m = p.left / 30.4375;
      $("paceNote").textContent = p.left <= 7 ? `期限まで今日を入れて${p.left}日です。` : `期限まで約${w < 10 ? w.toFixed(1).replace(/\.0$/, "") : Math.round(w)}週・約${m < 10 ? m.toFixed(1).replace(/\.0$/, "") : Math.round(m)}か月です。`;
    }
    $("paceNote").hidden = !showPace;
    $("doneBox").hidden = !p.reached;
    if (lastSel === g.id && lastPct >= 0 && lastPct < 100 && pct >= 100 && !reduce()) {
      $("hero").classList.remove("yay"); void $("hero").offsetWidth; $("hero").classList.add("yay");
    }
    lastPct = pct; lastSel = g.id;
  }
  function renderLogs(g) {
    const list = g.logs.slice().sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
    $("hist").hidden = !list.length && !g.base;
    $("histCount").textContent = `${list.length}件`;
    const shown = showAll ? list : list.slice(0, 15);
    const items = shown.map(r => {
      const li = el("li", "lg " + (r.amt < 0 ? "out" : "in"));
      if (r.id === flashId) li.classList.add("flash");
      li.append(el("span", "lg-d", shortDate(r.date)));
      const t = el("span", "lg-t");
      t.append(el("b", null, (r.amt < 0 ? "−" : "＋") + yen(Math.abs(r.amt))));
      if (r.note) t.append(el("small", null, r.note));
      const del = el("button", "lg-del", "×"); del.type = "button";
      del.setAttribute("aria-label", `${shortDate(r.date)}の${r.amt < 0 ? "引き出し" : "貯金"}${yen(Math.abs(r.amt))}を消す`);
      del.addEventListener("click", () => {
        const snap = snapshot();
        g.logs = g.logs.filter(x => x.id !== r.id); save(); render();
        toast(`${yen(Math.abs(r.amt))}の記録を消しました。`, () => { restore(snap); render(); });
      });
      li.append(t, del); return li;
    });
    if (g.base && (showAll || list.length < 15)) {
      const li = el("li", "lg base");
      li.append(el("span", "lg-d", shortDate(g.start)));
      const t = el("span", "lg-t"); t.append(el("b", null, yen(g.base)), el("small", null, "はじめに貯まっていた額"));
      li.append(t, el("span", "lg-sp"));
      items.push(li);
    }
    $("logs").replaceChildren(...items);
    $("moreLogs").hidden = showAll || list.length <= 15;
  }
  function renderDone() {
    const d = st.goals.filter(g => g.done).sort((a, b) => a.done < b.done ? 1 : -1);
    $("doneList").hidden = !d.length;
    $("doneSum").textContent = `達成した目標（${d.length}）`;
    $("doneUl").replaceChildren(...d.map(g => {
      const li = el("li");
      const t = el("div", "dn-t");
      t.append(el("b", null, title(g)), el("small", null, `${yen(savedOf(g))}・${fullDate(g.done)}にしまった`));
      const back = el("button", "btn ghost small", "戻す"); back.type = "button";
      back.setAttribute("aria-label", `「${title(g)}」を目標に戻す`);
      back.addEventListener("click", () => { const snap = snapshot(); g.done = ""; st.sel = g.id; save(); render(); toast(`「${title(g)}」を目標に戻しました。`, () => { restore(snap); render(); }); });
      const del = el("button", "lg-del", "×"); del.type = "button";
      del.setAttribute("aria-label", `「${title(g)}」を消す`);
      del.addEventListener("click", () => delGoal(g.id));
      li.append(miniRing(g), t, back, del); return li;
    }));
  }
  function renderPicks() {
    const box = $("picks");
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const ok = p => { if (!p || typeof p !== "object" || typeof p.url !== "string" || typeof p.title !== "string" || !p.title.trim()) return false; if (!/^https:\/\//i.test(p.url)) return false; try { return new URL(p.url).protocol === "https:"; } catch (e) { return false; } };
    const list = st.goals.length ? raw.filter(p => ok(p) && p.when === "貯金").slice(0, 3) : [];
    if (!list.length) { box.hidden = true; box.replaceChildren(); return; }
    const ul = el("ul", "pk-list");
    list.forEach(p => {
      const li = el("li");
      const a = el("a", "pk");
      a.href = p.url; a.target = "_blank"; a.rel = "sponsored nofollow noopener noreferrer";
      a.append(el("span", "pk-pr", "PR"), el("b", "pk-t", str(p.title, 60)));
      if (typeof p.note === "string" && p.note.trim()) a.append(el("span", "pk-note", str(p.note, 80)));
      if (typeof p.shop === "string" && p.shop.trim()) a.append(el("small", "pk-shop", str(p.shop, 20)));
      li.append(a); ul.append(li);
    });
    box.replaceChildren(el("h2", null, "あると便利なもの"), ul, el("p", "pk-fine", "リンクから買うと、運営に紹介料が入ることがあります。"));
    box.hidden = false;
  }
  let flashId = "";
  function render() {
    today = ymd(new Date());
    const a = active();
    if (!a.some(g => g.id === st.sel)) st.sel = a.length ? a[0].id : "";
    const g = a.find(x => x.id === st.sel);
    $("empty").hidden = !!a.length;
    $("sampleBar").hidden = !st.goals.some(x => x.sample);
    $("hero").hidden = $("put").hidden = !g;
    $("addBtn").hidden = !a.length;
    renderTabs();
    if (g) { renderHero(g); renderLogs(g); } else { $("hist").hidden = true; lastSel = ""; lastPct = -1; }
    renderDone(); renderPicks();
    flashId = "";
  }

  // ---------- 貯金の記録 ----------
  const mode = () => document.querySelector("input[name=mode]:checked").value;
  function syncMode() {
    const out = mode() === "out";
    $("putBtn").textContent = out ? "引き出しを記録" : "記録する";
    $("put").classList.toggle("out", out);
  }
  document.querySelectorAll("input[name=mode]").forEach(r => r.addEventListener("change", () => { syncMode(); clearPErr(); }));
  $("quickAmt").replaceChildren(...[500, 1000, 3000, 5000, 10000].map(n => {
    const b = el("button", "q", `${n.toLocaleString("ja-JP")}円`); b.type = "button";
    b.addEventListener("click", () => { $("pAmt").value = n.toLocaleString("ja-JP"); clearPErr(); $("pAmt").focus(); });
    return b;
  }));
  function clearPErr() { $("pErr").textContent = ""; $("pAmt").removeAttribute("aria-invalid"); $("pDate").removeAttribute("aria-invalid"); }
  function pFail(id, msg) { $("pErr").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); }
  ["pAmt", "pDate"].forEach(id => $(id).addEventListener("input", () => { if ($("pErr").textContent) clearPErr(); }));
  $("putForm").addEventListener("submit", e => {
    e.preventDefault();
    const g = active().find(x => x.id === st.sel); if (!g) return;
    const a = parseYen($("pAmt").value);
    if (a.empty) return pFail("pAmt", "金額を入れてください（例：3000）。");
    if (a.bad || !a.v) return pFail("pAmt", "金額は数字で入れてください（例：3000、1万）。");
    if (a.big) return pFail("pAmt", "金額が大きすぎます。");
    const date = $("pDate").value || today;
    if (!isYmd(date)) return pFail("pDate", "日付を入れ直してください。");
    const out = mode() === "out";
    const saved = savedOf(g);
    if (out && a.v > saved) return pFail("pAmt", `貯まっている額（${yen(saved)}）より多くは引き出せません。`);
    const snap = snapshot();
    const r = { id: uid(), date, amt: out ? -a.v : a.v, note: str($("pNote").value, 30) };
    g.logs.push(r); flashId = r.id;
    save();
    $("pAmt").value = ""; $("pNote").value = ""; $("pDate").value = today;
    if (!out) dropCoin();
    render();
    const p = plan(g);
    toast(out ? `${yen(a.v)}の引き出しを記録しました。` : p.reached ? `${yen(a.v)}を記録しました。目標に届きました！` : `${yen(a.v)}を記録しました。あと${yen(p.rest)}です。`, () => { restore(snap); render(); });
  });
  function dropCoin() {
    if (reduce()) return;
    const c = $("coinDrop"); c.classList.remove("go"); void c.offsetWidth; c.classList.add("go");
  }
  $("moreLogs").addEventListener("click", () => { showAll = true; render(); });
  $("doneBtn").addEventListener("click", () => {
    const g = active().find(x => x.id === st.sel); if (!g) return;
    const snap = snapshot();
    g.done = today; save(); render();
    toast(`「${title(g)}」を達成した目標にしまいました。`, () => { restore(snap); render(); });
  });
  function delGoal(id) {
    const g = st.goals.find(x => x.id === id); if (!g) return;
    const snap = snapshot();
    st.goals = st.goals.filter(x => x.id !== id); save(); render();
    toast(`「${title(g)}」を消しました。`, () => { restore(snap); render(); });
  }

  // ---------- 目的（自分で入力つき） ----------
  let kindSel = KINDS[0][0];
  const kindFc = window.FreeChoice({
    key: CK, set: "kind", label: "目的", max: 20, placeholder: "結婚式",
    builtins: () => KINDS.map(([k]) => ({ value: k, label: k })),
    onChange: () => renderKinds(),
    onPick: v => { kindSel = v; renderKinds(); }
  });
  function renderKinds() {
    const chip = v => {
      const l = el("label"); const r = el("input"); r.type = "radio"; r.name = "kind"; r.value = v; r.checked = v === kindSel;
      r.addEventListener("change", () => { kindSel = v; });
      const s = el("span"); const dot = el("i", "dot"); dot.style.background = colorOf(v);
      s.append(dot, document.createTextNode(v));
      l.append(r, s); return l;
    };
    const own = kindFc.values();
    const nodes = KINDS.map(([k]) => chip(k));
    own.forEach(v => { if (!KIND_COLOR[v]) nodes.push(kindFc.wrap(chip(v), v)); });
    if (kindSel && !KIND_COLOR[kindSel] && !own.includes(kindSel)) nodes.push(chip(kindSel));
    $("kindChips").replaceChildren(...nodes, kindFc.root);
  }

  // ---------- 目標の編集 ----------
  let editId = null;
  function renderDueChips() {
    const y = parseYmd(today).getFullYear(), mo = parseYmd(today).getMonth();
    const opts = [["3か月後", addMonths(today, 3)], ["半年後", addMonths(today, 6)], ["1年後", addMonths(today, 12)],
      [mo < 2 ? `${y}年3月末` : `${y + 1}年3月末`, mo < 2 ? `${y}-03-31` : `${y + 1}-03-31`],
      [mo < 11 ? `${y}年12月末` : `${y + 1}年12月末`, mo < 11 ? `${y}-12-31` : `${y + 1}-12-31`]];
    const seen = new Set();
    $("dueChips").replaceChildren(...opts.filter(([, v]) => !seen.has(v) && seen.add(v)).map(([t, v]) => {
      const b = el("button", "q", t); b.type = "button";
      b.addEventListener("click", () => { $("fDue").value = v; clearErr(); });
      return b;
    }));
  }
  function clearErr() { $("fErr").textContent = ""; ["fTarget", "fDue", "fBase"].forEach(id => $(id).removeAttribute("aria-invalid")); }
  function openEdit(g) {
    editId = g ? g.id : null;
    $("eH").textContent = g ? "目標を編集" : "目標をつくる";
    kindSel = g ? g.kind : KINDS[0][0];
    $("fName").value = g ? g.name : "";
    $("fTarget").value = g ? g.target.toLocaleString("ja-JP") : "";
    $("fDue").value = g ? g.due : "";
    $("fBase").value = g && g.base ? g.base.toLocaleString("ja-JP") : "";
    $("baseF").querySelector("span").textContent = g ? "はじめに貯まっていた額" : "もう貯まっている額";
    $("fSave").textContent = g ? "保存" : "つくる";
    $("eMore").hidden = !g;
    kindFc.close(); renderKinds(); renderDueChips(); clearErr();
    $("edit").showModal();
    if (!g) $("fTarget").focus();
  }
  $("addBtn").addEventListener("click", () => openEdit(null));
  $("firstBtn").addEventListener("click", () => openEdit(null));
  $("gEdit").addEventListener("click", () => { const g = st.goals.find(x => x.id === st.sel); if (g) openEdit(g); });
  $("eCancel").addEventListener("click", () => $("edit").close());
  ["fTarget", "fDue", "fBase"].forEach(id => $(id).addEventListener("input", () => { if ($("fErr").textContent) clearErr(); }));
  function fail(id, msg) { $("fErr").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); }
  $("form").addEventListener("submit", e => {
    e.preventDefault();
    const t = parseYen($("fTarget").value);
    if (t.empty) return fail("fTarget", "貯めたい額を入れてください（例：150000、15万）。");
    if (t.bad || !t.v) return fail("fTarget", "貯めたい額は数字で入れてください（例：150000、15万）。");
    if (t.big) return fail("fTarget", "額が大きすぎます。");
    const old = editId ? st.goals.find(x => x.id === editId) : null;
    const due = $("fDue").value;
    if (due && !isYmd(due)) return fail("fDue", "期限の日付を入れ直してください。");
    if (due && (!old || due !== old.due) && due <= today) return fail("fDue", "期限は明日より後の日付にしてください。");
    const b = parseYen($("fBase").value);
    if (b.bad || b.big) return fail("fBase", "貯まっている額は数字で入れてください。なければ空のままで大丈夫です。");
    const base = b.v || 0;
    const snap = snapshot();
    const rec = cleanGoal({ id: editId || uid(), kind: kindSel || KINDS[0][0], name: str($("fName").value, 24), target: t.v, due, base,
      start: old ? old.start : today, logs: old ? old.logs : [], done: old ? old.done : "", sample: old ? old.sample : false });
    if (old) Object.assign(old, rec); else st.goals.push(rec);
    st.sel = rec.id; showAll = false;
    save(); $("edit").close(); render();
    const p = plan(rec);
    toast(old ? `「${title(rec)}」を保存しました。` : p.day != null ? `「${title(rec)}」をつくりました。1日${yen(p.day)}ずつ貯めると間に合います。` : `「${title(rec)}」をつくりました。`, () => { restore(snap); render(); });
  });
  $("eDel").addEventListener("click", () => { const id = editId; $("edit").close(); delGoal(id); });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot();
    const L = (d, amt, note) => ({ id: uid(), date: addDays(today, d), amt, note: note || "" });
    const g1 = cleanGoal({ id: uid(), kind: "旅行・帰省", name: "夏の沖縄旅行", target: 150000, start: addDays(today, -40), due: addMonths(today, 7), base: 20000,
      logs: [L(-38, 10000, "給料日"), L(-24, 5000), L(-10, 10000, "給料日"), L(-3, 2000, "おつりの小銭")], sample: true });
    const g2 = cleanGoal({ id: uid(), kind: "家電・家具", name: "新しい洗濯機", target: 80000, start: addDays(today, -60), due: addMonths(today, 3), base: 0,
      logs: [L(-55, 20000, "ボーナスから"), L(-30, 10000), L(-12, -5000, "急な出費")], sample: true });
    const g3 = cleanGoal({ id: uid(), kind: "もしもの備え", name: "", target: 300000, start: addDays(today, -5), due: "", base: 50000, logs: [], sample: true });
    st.goals.push(g1, g2, g3); st.sel = g1.id;
    save(); render();
    toast("例を入れました。上の名前を押すと、目標を切り替えられます。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    st.goals = st.goals.filter(g => !g.sample); save(); render();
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
    const blob = new Blob([JSON.stringify({ app: "chokin", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `chokin-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "chokin") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.goals.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.goals.length && !confirm(`今の目標を、ファイルの${data.goals.length}件と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && Array.isArray(custom.kind)) { try { localStorage.setItem(CK, JSON.stringify({ kind: custom.kind.filter(v => typeof v === "string").slice(0, 60) })); } catch (e) {} }
    lastSel = ""; renderKinds(); render();
    $("moveMsg").textContent = `目標を${data.goals.length}件読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} renderKinds(); render(); });
  });

  document.addEventListener("visibilitychange", () => { if (!document.hidden && ymd(new Date()) !== today) render(); });
  $("pDate").value = today;
  syncMode();
  renderKinds();
  render();
})();
