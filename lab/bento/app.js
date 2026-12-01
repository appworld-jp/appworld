// お弁当ローテ — 主菜・副菜・彩りの候補から、1週間ぶんのお弁当を重ならないように組む。作り置きの印、買い物メモのコピー。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-bento-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const now = new Date();
  const today = ymd(now);
  const monday = s => { const d = parse(s); const w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return ymd(d); };
  const THIS = monday(today);
  const DOW = ["月", "火", "水", "木", "金", "土", "日"];
  const md = s => { const d = parse(s); return `${d.getMonth() + 1}月${d.getDate()}日`; };

  const SLOTS = ["主菜", "副菜", "彩り"];
  const DEF_CNT = { "主菜": 1, "副菜": 2, "彩り": 1 };
  const COLORS = { "赤": "#D9483B", "黄": "#E8B931", "緑": "#4E9A4B", "茶": "#8B5A2B", "白": "#F6F1E4", "黒": "#2E2A27" };
  const COLOR_NAMES = Object.keys(COLORS);
  const isDate = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(parse(s)) === s;

  // ---------- 保存 ----------
  function cleanItem(r) {
    if (!r || typeof r !== "object") return null;
    const name = str(r.name, 20), slot = str(r.slot, 20);
    if (!name || !slot) return null;
    return { id: str(r.id, 24) || uid(), name, slot, color: str(r.color, 20), prep: r.prep === true, mats: str(r.mats, 80), added: Number.isFinite(r.added) ? r.added : Date.now(), sample: r.sample === true };
  }
  function cleanCell(c) {
    if (!c || typeof c !== "object") return null;
    const name = str(c.name, 20); if (!name) return null;
    return { id: str(c.id, 24), name, lock: c.lock === true };
  }
  function cleanWeek(w) {
    if (!w || typeof w !== "object" || !w.cells || typeof w.cells !== "object") return null;
    const cells = {};
    Object.keys(w.cells).forEach(d => {
      if (!/^[0-6]$/.test(d)) return;
      const day = w.cells[d]; if (!day || typeof day !== "object") return;
      const o = {};
      Object.keys(day).slice(0, 20).forEach(s => { const k = str(s, 20); if (k && Array.isArray(day[s])) o[k] = day[s].slice(0, 3).map(cleanCell); });
      cells[d] = o;
    });
    return { cells };
  }
  function cleanSet(s) {
    const o = s && typeof s === "object" ? s : {};
    const days = Array.isArray(o.days) ? [...new Set(o.days.filter(n => Number.isInteger(n) && n >= 0 && n <= 6))].sort() : [0, 1, 2, 3, 4];
    const count = {};
    if (o.count && typeof o.count === "object") Object.keys(o.count).slice(0, 30).forEach(k => { const kk = str(k, 20); const n = o.count[k]; if (kk && Number.isInteger(n) && n >= 0 && n <= 3) count[kk] = n; });
    const prepMax = Number.isInteger(o.prepMax) && o.prepMax >= 1 && o.prepMax <= 4 ? o.prepMax : 2;
    return { days: days.length ? days : [0, 1, 2, 3, 4], count, prepMax, avoidLast: o.avoidLast !== false };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.items)) return null;
    const weeks = {};
    if (raw.weeks && typeof raw.weeks === "object") Object.keys(raw.weeks).filter(isDate).sort().slice(-80).forEach(k => { const w = cleanWeek(raw.weeks[k]); if (w) weeks[k] = w; });
    return { v: 1, items: raw.items.slice(0, 500).map(cleanItem).filter(Boolean), set: cleanSet(raw.set), weeks };
  }
  const blank = () => ({ v: 1, items: [], set: cleanSet(null), weeks: {} });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = blank();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || blank(); save(); };

  let wk = THIS, tab = "week";

  // ---------- 種類と数 ----------
  const slotFc = window.FreeChoice({
    key: CK, set: "slot", label: "種類", max: 12, placeholder: "ごはん物",
    builtins: () => SLOTS.map(k => ({ value: k, label: k })),
    onChange: () => { renderSlot(); renderSet(); }, onPick: v => { slotSel = v; renderSlot(); clearErr(); }
  });
  const colorFc = window.FreeChoice({
    key: CK, set: "color", label: "色", max: 8, placeholder: "紫",
    builtins: () => COLOR_NAMES.map(k => ({ value: k, label: k })),
    onChange: () => renderColor(), onPick: v => { colorSel = v; renderColor(); }
  });
  function allSlots() {
    const out = SLOTS.slice();
    slotFc.values().forEach(s => { if (!out.includes(s)) out.push(s); });
    st.items.forEach(i => { if (!out.includes(i.slot)) out.push(i.slot); });
    return out;
  }
  const countOf = s => s in st.set.count ? st.set.count[s] : (s in DEF_CNT ? DEF_CNT[s] : 1);
  const itemById = id => st.items.find(i => i.id === id) || null;
  const nameOf = c => { const i = c && c.id ? itemById(c.id) : null; return i ? i.name : c ? c.name : ""; };
  const capOf = i => i && i.prep ? st.set.prepMax : 1;
  const dotColor = c => COLORS[c] || "";

  // ---------- 組む ----------
  function usedIn(w) {
    const ids = new Set();
    if (!w) return ids;
    Object.values(w.cells).forEach(day => Object.values(day).forEach(arr => arr.forEach(c => { if (c && c.id) ids.add(c.id); })));
    return ids;
  }
  function build(week, keep) {
    const prev = st.weeks[week];
    const last = st.set.avoidLast ? usedIn(st.weeks[addDays(week, -7)]) : new Set();
    const use = new Map();
    const bump = id => use.set(id, (use.get(id) || 0) + 1);
    const cells = {};
    const slots = allSlots();
    // 固定したおかずは先に数える
    st.set.days.forEach(d => {
      cells[d] = {};
      slots.forEach(s => {
        const n = countOf(s); if (!n) return;
        const arr = new Array(n).fill(null);
        const old = keep && prev && prev.cells[d] && prev.cells[d][s] ? prev.cells[d][s] : [];
        for (let k = 0; k < n; k++) if (old[k] && old[k].lock) { arr[k] = old[k]; if (old[k].id) bump(old[k].id); }
        cells[d][s] = arr;
      });
    });
    st.set.days.forEach(d => {
      slots.forEach(s => {
        const arr = cells[d][s]; if (!arr) return;
        const pool = st.items.filter(i => i.slot === s);
        for (let k = 0; k < arr.length; k++) {
          if (arr[k]) continue;
          const dayIds = new Set(), dayColors = new Set();
          Object.values(cells[d]).forEach(a => a.forEach(c => { if (c && c.id) { dayIds.add(c.id); const it = itemById(c.id); if (it && it.color) dayColors.add(it.color); } }));
          let best = null, bestScore = Infinity;
          pool.forEach(i => {
            if (dayIds.has(i.id)) return;
            const u = use.get(i.id) || 0;
            let sc = u >= capOf(i) ? 1000 + u * 100 : u * (i.prep ? 5 : 20);
            if (last.has(i.id)) sc += 40;
            if (i.color && dayColors.has(i.color)) sc += 8;
            sc += Math.random() * 6;
            if (sc < bestScore) { bestScore = sc; best = i; }
          });
          if (best) { arr[k] = { id: best.id, name: best.name, lock: false }; bump(best.id); }
        }
      });
    });
    st.weeks[week] = { cells };
    const keys = Object.keys(st.weeks).sort();
    while (keys.length > 80) delete st.weeks[keys.shift()];
  }

  function weekUse(w) {
    const use = new Map();
    if (!w) return use;
    Object.keys(w.cells).forEach(d => Object.values(w.cells[d]).forEach(arr => arr.forEach(c => { if (c && c.id) { const u = use.get(c.id) || []; u.push(Number(d)); use.set(c.id, u); } })));
    return use;
  }

  // ---------- 表示 ----------
  document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => setTab(b.dataset.tab)));
  function setTab(t) { tab = t; document.querySelectorAll(".tab").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.tab === t))); render(); }
  $("wPrev").addEventListener("click", () => { wk = addDays(wk, -7); render(); });
  $("wNext").addEventListener("click", () => { wk = addDays(wk, 7); render(); });

  function weekTag(w) { return w === THIS ? "今週" : w === addDays(THIS, 7) ? "来週" : w === addDays(THIS, -7) ? "先週" : ""; }
  function weekRange(w) {
    const ds = st.set.days.length ? st.set.days : [0, 1, 2, 3, 4];
    const sd = s => { const d = parse(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
    return `${sd(addDays(w, ds[0]))}（${DOW[ds[0]]}）〜${sd(addDays(w, ds[ds.length - 1]))}（${DOW[ds[ds.length - 1]]}）`;
  }

  function renderWeek() {
    const tag = weekTag(wk);
    $("wLabel").replaceChildren();
    if (tag) $("wLabel").append(el("b", "wk-tag", tag));
    $("wLabel").append(document.createTextNode(weekRange(wk)));
    const hasItems = st.items.length > 0;
    const w = st.weeks[wk];
    $("firstRun").hidden = hasItems;
    $("weekEmpty").hidden = !hasItems || !!w;
    $("plan").hidden = !w;
    $("setBox").hidden = !hasItems;
    if (hasItems && !w) {
      const missing = allSlots().filter(s => countOf(s) > 0 && !st.items.some(i => i.slot === s));
      $("weekEmptyH").textContent = `${tag || "この週"}の献立はまだありません。`;
      $("weekEmptyP").textContent = missing.length
        ? `${missing.join("・")}の候補がないので、そこは空になります。候補は「おかずの候補」で足せます。`
        : "候補から、同じおかずが重ならないように組みます。あとから1品ずつ変えられます。";
    }
    if (!w) { $("picks").hidden = true; return; }

    const use = weekUse(w);
    const slots = allSlots().filter(s => Object.keys(w.cells).some(d => w.cells[d][s]));
    const boxes = [];
    Object.keys(w.cells).map(Number).sort().forEach(d => {
      const date = addDays(wk, d);
      const li = el("li", "bx" + (date === today ? " today" : ""));
      const head = el("div", "bx-h");
      head.append(el("span", "bx-dow", DOW[d]), el("span", "bx-date", md(date)));
      if (date === today) head.append(el("span", "bx-today", "今日"));
      const dots = el("span", "bx-dots"); dots.setAttribute("aria-hidden", "true");
      const grid = el("div", "bx-in");
      slots.forEach(s => {
        const arr = (w.cells[d] && w.cells[d][s]) || [];
        arr.forEach((c, k) => {
          const b = el("button", "cell" + (s === "主菜" ? " main" : "") + (c ? "" : " none")); b.type = "button";
          b.append(el("span", "cell-s", s));
          const it = c && c.id ? itemById(c.id) : null;
          const nm = el("span", "cell-n", c ? nameOf(c) : "候補なし");
          b.append(nm);
          const marks = el("span", "cell-m");
          if (it && it.color) { const dot = el("i", "dot" + (COLORS[it.color] ? "" : " own")); if (COLORS[it.color]) dot.style.background = dotColor(it.color); marks.append(dot); const d2 = el("i", "dot" + (COLORS[it.color] ? "" : " own")); if (COLORS[it.color]) d2.style.background = dotColor(it.color); dots.append(d2); }
          if (it && it.prep) marks.append(el("span", "tag tp", "作り置き"));
          const u = c && c.id ? (use.get(c.id) || []).length : 0;
          if (it && u > capOf(it)) marks.append(el("span", "tag dup", `今週${u}回`));
          if (c && c.lock) marks.append(el("span", "tag lock", "固定"));
          if (marks.childNodes.length) b.append(marks);
          b.setAttribute("aria-label", `${DOW[d]}曜日の${s}：${c ? nameOf(c) : "候補なし"}${c && c.lock ? "、固定" : ""}${it && it.prep ? "、作り置き" : ""}。変える`);
          b.addEventListener("click", () => openCell(d, s, k));
          grid.append(b);
        });
      });
      head.append(dots);
      li.append(head, grid);
      boxes.push(li);
    });
    $("boxes").replaceChildren(...boxes);

    // 重なりと空き
    const over = [...use.entries()].filter(([id, ds]) => { const i = itemById(id); return i && ds.length > capOf(i); }).map(([id]) => itemById(id).name);
    const empty = [];
    Object.values(w.cells).forEach(day => Object.keys(day).forEach(s => { if (day[s].some(c => !c) && !empty.includes(s)) empty.push(s); }));
    const notes = [];
    if (over.length) notes.push(`候補が足りず、${over.slice(0, 3).join("、")}${over.length > 3 ? "など" : ""}が2回以上入っています。候補を足すと重なりが減ります。`);
    if (empty.length) notes.push(`${empty.join("・")}の候補が足りないので、空いているところがあります。`);
    if (!notes.length) notes.push("同じおかずは重ならずに組めています。");
    $("planNote").textContent = notes.join("");
    $("planNote").classList.toggle("warn", over.length > 0 || empty.length > 0);

    // 作り置き
    const preps = [...use.entries()].map(([id, ds]) => [itemById(id), ds]).filter(([i]) => i && i.prep);
    $("prepBox").hidden = !preps.length;
    $("prepList").replaceChildren(...preps.map(([i, ds]) => {
      const li = el("li");
      li.append(el("b", null, i.name), el("span", null, `${ds.sort().map(d => DOW[d]).join("・")}に使う`));
      return li;
    }));

    renderMemo(w, use);
    renderPicks();
  }

  function splitMats(s) { return String(s || "").split(/[、,，・\/／\n]+/).map(x => x.trim()).filter(Boolean); }
  function memoText(w, use) {
    const lines = [`お弁当 ${weekRange(wk)}`];
    Object.keys(w.cells).map(Number).sort().forEach(d => {
      const names = [];
      allSlots().forEach(s => ((w.cells[d] && w.cells[d][s]) || []).forEach(c => { if (c) names.push(nameOf(c)); }));
      lines.push(`${DOW[d]}　${names.join("／") || "—"}`);
    });
    const mats = new Map(); const noMats = [];
    [...use.entries()].forEach(([id, ds]) => {
      const i = itemById(id); if (!i) return;
      const m = splitMats(i.mats);
      if (!m.length) { noMats.push(i.name); return; }
      const times = i.prep ? 1 : ds.length;
      m.forEach(x => { const k = same(x); const cur = mats.get(k) || { name: x, n: 0 }; cur.n += times; mats.set(k, cur); });
    });
    lines.push("", "買う物");
    if (mats.size) [...mats.values()].forEach(x => lines.push(`・${x.name}${x.n > 1 ? `（${x.n}回ぶん）` : ""}`));
    else lines.push("（材料が登録されていません）");
    if (noMats.length) lines.push(`※材料を書いていないおかず：${noMats.join("、")}`);
    const preps = [...use.keys()].map(itemById).filter(i => i && i.prep);
    if (preps.length) lines.push("", `作り置き：${preps.map(i => i.name).join("、")}`);
    return lines.join("\n");
  }
  function renderMemo(w, use) {
    const t = memoText(w, use);
    $("memoText").value = t;
    const n = t.split("\n").filter(x => x.startsWith("・")).length;
    $("memoSub").textContent = n ? `買う物${n}品と、曜日ごとの献立をコピーできます。` : "おかずに材料を書いておくと、買う物がここにまとまります。";
  }
  $("copyBtn").addEventListener("click", async () => {
    const t = $("memoText").value;
    try { await navigator.clipboard.writeText(t); $("copyMsg").textContent = "コピーしました。メモアプリなどに貼り付けてください。"; }
    catch (e) { $("memoText").focus(); $("memoText").select(); $("copyMsg").textContent = "コピーできませんでした。上の文を長押しして選んでください。"; }
  });

  function renderItems() {
    const has = st.items.length > 0;
    $("itemsEmpty").hidden = has;
    const groups = allSlots().map(s => {
      const xs = st.items.filter(i => i.slot === s).sort((a, b) => a.added - b.added);
      if (!xs.length) return null;
      const sec = el("section", "grp");
      const h = el("h2", "grp-h"); h.append(el("span", null, s), el("small", null, `${xs.length}品・1日${countOf(s)}品`));
      const ul = el("ul", "it-list");
      xs.forEach(i => {
        const li = el("li");
        const b = el("button", "it"); b.type = "button";
        const dot = el("i", "dot" + (i.color && !COLORS[i.color] ? " own" : "") + (i.color ? "" : " none"));
        if (COLORS[i.color]) dot.style.background = COLORS[i.color];
        dot.setAttribute("aria-hidden", "true");
        const t = el("span", "it-t"); t.append(el("b", null, i.name));
        const sub = [i.color ? `${i.color}` : "", i.prep ? "作り置き" : "", i.mats ? `材料：${i.mats}` : ""].filter(Boolean).join("　");
        if (sub) t.append(el("span", "it-sub", sub));
        b.append(dot, t);
        b.setAttribute("aria-label", `${i.name}、${s}${i.color ? "、" + i.color : ""}${i.prep ? "、作り置き" : ""}。直す`);
        b.addEventListener("click", () => openItem(i.id));
        li.append(b); ul.append(li);
      });
      sec.append(h, ul);
      return sec;
    }).filter(Boolean);
    $("itemGroups").replaceChildren(...groups);
  }

  // ---------- 紹介枠 ----------
  function renderPicks() {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["弁当箱", "保冷バッグ", "お弁当", "作り置き"]);
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    const box = $("picks");
    if (!ok.length) { box.hidden = true; $("pickList").replaceChildren(); return; }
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
    $("cItems").textContent = st.items.length ? ` ${st.items.length}` : "";
    $("sampleBar").hidden = !st.items.some(i => i.sample);
    $("weekView").hidden = tab !== "week"; $("itemsView").hidden = tab !== "items";
    if (tab === "week") renderWeek(); else renderItems();
    if (!$("setBox").open) renderSet();
    $("addBtn").hidden = !st.items.length;
  }

  // ---------- 組む・組み直す ----------
  $("makeBtn").addEventListener("click", () => {
    const snap = snapshot(); build(wk, false); save(); render();
    toast("1週間ぶんを組みました。", () => { restore(snap); render(); });
  });
  $("remakeBtn").addEventListener("click", () => {
    const snap = snapshot(); build(wk, true); save(); render();
    const locks = JSON.stringify(st.weeks[wk]).split('"lock":true').length - 1;
    toast(locks ? `組み直しました（固定${locks}品はそのまま）。` : "組み直しました。", () => { restore(snap); render(); });
  });
  $("clearPlan").addEventListener("click", () => {
    const snap = snapshot(); delete st.weeks[wk]; save(); render();
    toast("この週の献立を空にしました。", () => { restore(snap); render(); });
  });

  // ---------- 1品を変える ----------
  let cur = null;
  function openCell(d, s, k) {
    cur = { d, s, k };
    const w = st.weeks[wk]; const c = w.cells[d][s][k];
    $("cH").textContent = `${DOW[d]}曜日の${s}`;
    $("cNow").textContent = c ? `いまは「${nameOf(c)}」です。` : "まだ入っていません。";
    $("cLock").checked = !!(c && c.lock); $("cLock").disabled = !c;
    $("cEmpty").hidden = !c;
    const use = weekUse(w);
    const pool = st.items.filter(i => i.slot === s).sort((a, b) => (use.get(a.id) || []).length - (use.get(b.id) || []).length || a.added - b.added);
    if (!pool.length) {
      const li = el("li", "c-none", `${s}の候補がありません。「おかずの候補」で登録してください。`);
      $("cList").replaceChildren(li);
    } else {
      $("cList").replaceChildren(...pool.map(i => {
        const li = el("li");
        const b = el("button", "c-it" + (c && c.id === i.id ? " on" : "")); b.type = "button";
        const dot = el("i", "dot" + (i.color && !COLORS[i.color] ? " own" : "") + (i.color ? "" : " none")); if (COLORS[i.color]) dot.style.background = COLORS[i.color];
        dot.setAttribute("aria-hidden", "true");
        const n = (use.get(i.id) || []).length;
        b.append(dot, el("span", "c-n", i.name), el("span", "c-u", n ? `今週${n}回` : "今週まだ"));
        if (c && c.id === i.id) b.setAttribute("aria-current", "true");
        b.addEventListener("click", () => {
          const snap = snapshot();
          st.weeks[wk].cells[d][s][k] = { id: i.id, name: i.name, lock: $("cLock").checked };
          save(); $("cDlg").close(); render();
          toast(`${DOW[d]}曜日の${s}を「${i.name}」にしました。`, () => { restore(snap); render(); });
        });
        li.append(b); return li;
      }));
    }
    $("cDlg").showModal();
  }
  $("cLock").addEventListener("change", () => {
    if (!cur) return; const c = st.weeks[wk].cells[cur.d][cur.s][cur.k]; if (!c) return;
    c.lock = $("cLock").checked; save(); render();
  });
  $("cEmpty").addEventListener("click", () => {
    if (!cur) return;
    const snap = snapshot(); st.weeks[wk].cells[cur.d][cur.s][cur.k] = null; save(); $("cDlg").close(); render();
    toast(`${DOW[cur.d]}曜日の${cur.s}を空にしました。`, () => { restore(snap); render(); });
  });
  $("cClose").addEventListener("click", () => $("cDlg").close());

  // ---------- 組み方 ----------
  function renderSet() {
    $("dayChecks").replaceChildren(...DOW.map((n, i) => {
      const l = el("label", "day"); const c = el("input"); c.type = "checkbox"; c.value = String(i); c.checked = st.set.days.includes(i);
      l.append(c, el("span", null, n)); return l;
    }));
    $("cntRows").replaceChildren(...allSlots().map((s, i) => {
      const l = el("label", "cnt");
      l.append(el("span", "cnt-s", s));
      const sel = el("select"); sel.id = "cnt" + i; sel.dataset.slot = s;
      [0, 1, 2, 3].forEach(n => { const o = el("option", null, n ? `${n}品` : "入れない"); o.value = String(n); sel.append(o); });
      sel.value = String(countOf(s));
      l.append(sel); return l;
    }));
    $("prepMax").value = String(st.set.prepMax);
    $("avoidLast").checked = st.set.avoidLast;
  }
  $("setForm").addEventListener("submit", e => {
    e.preventDefault();
    const days = [...$("dayChecks").querySelectorAll("input:checked")].map(c => Number(c.value));
    if (!days.length) { $("setErr").textContent = "お弁当の日を1日以上選んでください。"; $("dayChecks").querySelector("input").focus(); return; }
    const count = {};
    $("cntRows").querySelectorAll("select").forEach(s => { count[s.dataset.slot] = Number(s.value); });
    if (!Object.values(count).some(n => n > 0)) { $("setErr").textContent = "どれか1つは1品以上にしてください。"; return; }
    $("setErr").textContent = "";
    const snap = snapshot();
    st.set = cleanSet({ days, count, prepMax: Number($("prepMax").value), avoidLast: $("avoidLast").checked });
    save(); render();
    toast("組み方を保存しました。次に組むときから使います。", () => { restore(snap); renderSet(); render(); });
  });

  // ---------- おかずの登録 ----------
  let iId = null, slotSel = "", colorSel = "";
  function chip(name, v, checked, onClick, sw) {
    const l = el("label"); const r = el("input"); r.type = "radio"; r.name = name; r.value = v; r.checked = checked;
    r.addEventListener("click", onClick);
    const sp = el("span");
    if (sw !== undefined) { const d = el("i", "dot" + (sw ? "" : " own")); if (sw) d.style.background = sw; d.setAttribute("aria-hidden", "true"); sp.append(d); }
    sp.append(document.createTextNode(v));
    l.append(r, sp); return l;
  }
  function chipSet(box, fc, builtins, sel, name, set, toggle, sw) {
    const c = v => chip(name, v, v === sel(), e => { if (toggle && sel() === v) { set(""); e.target.checked = false; } else set(v); }, sw ? sw(v) : undefined);
    const own = fc.values();
    const nodes = builtins.map(c);
    own.forEach(v => { if (!builtins.includes(v)) nodes.push(fc.wrap(c(v), v)); });
    if (sel() && !builtins.includes(sel()) && !own.includes(sel())) nodes.push(c(sel()));
    box.replaceChildren(...nodes, fc.root);
  }
  function renderSlot() { chipSet($("slotChips"), slotFc, SLOTS, () => slotSel, "slot", v => { slotSel = v; clearErr(); }, false); }
  function renderColor() { chipSet($("colorChips"), colorFc, COLOR_NAMES, () => colorSel, "color", v => { colorSel = v; }, true, v => COLORS[v] || ""); }
  function clearErr() { $("iErr").textContent = ""; $("iName").removeAttribute("aria-invalid"); }
  function openItem(id) {
    iId = id || null;
    const r = id ? itemById(id) : null;
    $("iH").textContent = r ? "おかずを直す" : "おかずを登録";
    $("iName").value = r ? r.name : ""; $("iMats").value = r ? r.mats : ""; $("iPrep").checked = r ? r.prep : false;
    slotSel = r ? r.slot : (tab === "items" && lastSlot ? lastSlot : "主菜"); colorSel = r ? r.color : "";
    slotFc.close(); colorFc.close(); renderSlot(); renderColor();
    $("iDel").hidden = !r; clearErr();
    $("iDlg").showModal(); if (!r) $("iName").focus();
  }
  let lastSlot = "";
  $("iName").addEventListener("input", clearErr);
  $("addBtn").addEventListener("click", () => openItem());
  $("firstItem").addEventListener("click", () => openItem());
  $("firstItem2").addEventListener("click", () => openItem());
  $("iCancel").addEventListener("click", () => $("iDlg").close());
  $("iForm").addEventListener("submit", e => {
    e.preventDefault();
    const name = str($("iName").value, 20);
    if (!name) { $("iErr").textContent = "おかずの名前を入れてください（例：鶏の照り焼き）。"; $("iName").setAttribute("aria-invalid", "true"); $("iName").focus(); return; }
    if (!slotSel) { $("iErr").textContent = "種類を選んでください。"; return; }
    const old = iId ? itemById(iId) : null;
    const dup = st.items.find(i => i !== old && same(i.name) === same(name) && i.slot === slotSel);
    if (dup) { $("iErr").textContent = `「${name}」は${slotSel}にもうあります。`; $("iName").setAttribute("aria-invalid", "true"); $("iName").focus(); return; }
    const snap = snapshot();
    const rec = cleanItem({ id: iId || uid(), name, slot: slotSel, color: colorSel, prep: $("iPrep").checked, mats: $("iMats").value, added: old ? old.added : Date.now(), sample: old ? old.sample : false });
    if (old) st.items[st.items.indexOf(old)] = rec; else st.items.push(rec);
    lastSlot = slotSel;
    save(); $("iDlg").close(); render();
    toast(old ? "直しました。" : `「${name}」を${slotSel}に登録しました。`, () => { restore(snap); render(); });
  });
  $("iDel").addEventListener("click", () => {
    const r = itemById(iId); if (!r) return;
    const snap = snapshot(); st.items = st.items.filter(i => i !== r); save(); $("iDlg").close(); render();
    toast(`「${r.name}」を消しました。組んだ献立には残ります。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  function addSample() {
    const snap = snapshot(); const base = Date.now();
    [
      ["鶏の照り焼き", "主菜", "茶", false, "鶏もも肉、しょうゆ、みりん"],
      ["豚のしょうが焼き", "主菜", "茶", false, "豚こま肉、しょうが、玉ねぎ"],
      ["鮭の塩焼き", "主菜", "赤", false, "生鮭"],
      ["ミニハンバーグ", "主菜", "茶", true, "合いびき肉、玉ねぎ、パン粉、卵"],
      ["からあげ", "主菜", "茶", false, "鶏もも肉、片栗粉、にんにく"],
      ["卵焼き", "副菜", "黄", false, "卵"],
      ["ほうれん草のおひたし", "副菜", "緑", false, "ほうれん草、かつお節"],
      ["きんぴらごぼう", "副菜", "茶", true, "ごぼう、にんじん、ごま"],
      ["ポテトサラダ", "副菜", "白", true, "じゃがいも、きゅうり、ハム、マヨネーズ"],
      ["ちくわの磯辺揚げ", "副菜", "緑", false, "ちくわ、青のり"],
      ["ひじきの煮物", "副菜", "黒", true, "ひじき、にんじん、油揚げ"],
      ["にんじんしりしり", "副菜", "赤", true, "にんじん、卵、ツナ缶"],
      ["ミニトマト", "彩り", "赤", false, "ミニトマト"],
      ["ブロッコリー", "彩り", "緑", false, "ブロッコリー"],
      ["枝豆", "彩り", "緑", false, "冷凍枝豆"],
      ["コーン", "彩り", "黄", false, "コーン缶"],
      ["パプリカのマリネ", "彩り", "赤", true, "パプリカ、酢"]
    ].forEach(([name, slot, color, prep, mats], i) => st.items.push(cleanItem({ id: uid(), name, slot, color, prep, mats, added: base + i, sample: true })));
    save(); render();
    toast("例のおかずを17品入れました。「1週間ぶんを組む」を押してみてください。", () => { restore(snap); render(); });
  }
  $("sampleBtn").addEventListener("click", addSample);
  $("sampleBtn2").addEventListener("click", () => { addSample(); setTab("week"); });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot(); st.items = st.items.filter(i => !i.sample); save(); render();
    toast("例のおかずを消しました。組んだ献立には残ります。", () => { restore(snap); render(); });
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
    const blob = new Blob([JSON.stringify({ app: "bento", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `bento-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "bento") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || (!data.items.length && !Object.keys(data.weeks).length)) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if ((st.items.length || Object.keys(st.weeks).length) && !confirm(`今のおかずと献立を、ファイルの内容（おかず${data.items.length}品）と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {};
      ["slot", "color"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    slotFc.refresh(); colorFc.refresh(); renderSet(); render();
    $("moveMsg").textContent = `おかず${data.items.length}品と、${Object.keys(data.weeks).length}週ぶんの献立を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} renderSet(); render(); });
  });

  renderSet();
  render();
})();
