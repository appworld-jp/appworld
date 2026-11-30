// 暖房費くらべ — 暖房器具ごとの電気代・灯油代・ガス代を、1時間・1日・1か月で出して安い順に並べる。組み合わせも比べる。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-danbou-v1";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const today = (() => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; })();
  const same = s => String(s).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const tidy = s => String(s || "").replace(/\s+/g, " ").trim();
  // 全角の数字や「,」「円」が入っていても読む。空なら ""、読めなければ null。
  function parseNum(v) {
    const s = String(v || "").normalize("NFKC").replace(/[,，\s円¥￥]/g, "");
    if (!s) return "";
    if (!/^\d+(\.\d+)?$/.test(s) && !/^\.\d+$/.test(s)) return null;
    return Number(s);
  }
  const fmt = (n, d) => n.toLocaleString("ja-JP", { maximumFractionDigits: d, minimumFractionDigits: 0 });
  const yenH = n => n < 100 ? `${fmt(Math.round(n * 10) / 10, 1)}円` : `${fmt(Math.round(n), 0)}円`;
  const yen = n => `${fmt(Math.round(n), 0)}円`;

  // 一般的な目安（機種・部屋・外の気温で変わる）。w は消費電力（W）、l は灯油（L/時）、g は都市ガス（m³/時）。
  const BUILTIN = [
    { b: "ac", name: "エアコン（6畳・ふつう）", w: 500, l: 0, g: 0, area: "room" },
    { b: "acl", name: "エアコン（弱め）", w: 300, l: 0, g: 0, area: "room" },
    { b: "fan", name: "石油ファンヒーター", w: 12, l: 0.15, g: 0, area: "room" },
    { b: "stove", name: "石油ストーブ", w: 0, l: 0.25, g: 0, area: "room" },
    { b: "gas", name: "ガスファンヒーター", w: 15, l: 0, g: 0.15, area: "room" },
    { b: "oil", name: "オイルヒーター", w: 700, l: 0, g: 0, area: "room" },
    { b: "ceramic", name: "セラミックヒーター", w: 1000, l: 0, g: 0, area: "spot" },
    { b: "carbon", name: "カーボンヒーター", w: 800, l: 0, g: 0, area: "spot" },
    { b: "kotatsu", name: "こたつ", w: 120, l: 0, g: 0, area: "spot" },
    { b: "carpet", name: "ホットカーペット（2畳）", w: 250, l: 0, g: 0, area: "spot" },
    { b: "panel", name: "足元パネルヒーター", w: 160, l: 0, g: 0, area: "spot" },
    { b: "blanket", name: "電気毛布", w: 30, l: 0, g: 0, area: "body" }
  ];
  const BI = Object.fromEntries(BUILTIN.map(x => [x.b, x]));
  const AREA = { room: "部屋", spot: "足元", body: "体" };
  const DEF = { e: 31, hours: 8, days: 30 };

  // ---------- 保存 ----------
  const str = (v, max) => typeof v === "string" ? tidy(v).slice(0, max) : "";
  const numIn = (v, lo, hi) => typeof v === "number" && isFinite(v) && v >= lo && v <= hi;
  const r3 = n => Math.round(n * 1000) / 1000;
  function cleanDev(d) {
    if (!d || typeof d !== "object") return null;
    const b = typeof d.b === "string" && BI[d.b] ? d.b : null;
    const name = b ? BI[b].name : str(d.name, 20);
    if (!name) return null;
    const x = {
      id: b ? b : (str(d.id, 24) || uid()), b, name,
      w: numIn(d.w, 0, 5000) ? r3(d.w) : 0, l: numIn(d.l, 0, 2) ? r3(d.l) : 0, g: numIn(d.g, 0, 2) ? r3(d.g) : 0,
      area: AREA[d.area] ? d.area : b ? BI[b].area : "spot",
      on: d.on !== false, h: numIn(d.h, 0, 24) ? r3(d.h) : null
    };
    if (!x.w && !x.l && !x.g) { if (!b) return null; x.w = BI[b].w; x.l = BI[b].l; x.g = BI[b].g; }
    return x;
  }
  function cleanPart(p) {
    if (!p || typeof p !== "object" || !str(p.id, 24)) return null;
    const name = str(p.name, 20) || (BI[p.id] ? BI[p.id].name : "");
    if (!name) return null;
    return { id: str(p.id, 24), name, w: numIn(p.w, 0, 5000) ? r3(p.w) : 0, l: numIn(p.l, 0, 2) ? r3(p.l) : 0, g: numIn(p.g, 0, 2) ? r3(p.g) : 0,
      area: AREA[p.area] ? p.area : "spot", h: numIn(p.h, 0, 24) ? r3(p.h) : null };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const s = {
      v: 1,
      e: numIn(raw.e, 0.01, 200) ? raw.e : DEF.e,
      k: numIn(raw.k, 0.01, 1000) ? raw.k : null,
      gp: numIn(raw.gp, 0.01, 2000) ? raw.gp : null,
      hours: numIn(raw.hours, 0, 24) ? raw.hours : DEF.hours,
      days: Number.isInteger(raw.days) && raw.days >= 1 && raw.days <= 31 ? raw.days : DEF.days,
      sort: raw.sort === "h" ? "h" : "m",
      area: ["room", "spot"].includes(raw.area) ? raw.area : "all",
      dev: [], combos: []
    };
    const seen = new Set();
    (Array.isArray(raw.dev) ? raw.dev.slice(0, 80) : []).map(cleanDev).filter(Boolean).forEach(d => { if (!seen.has(d.id)) { seen.add(d.id); s.dev.push(d); } });
    BUILTIN.forEach((b, i) => { if (!seen.has(b.b)) s.dev.splice(Math.min(i, s.dev.length), 0, { id: b.b, b: b.b, name: b.name, w: b.w, l: b.l, g: b.g, area: b.area, on: true, h: null }); });
    (Array.isArray(raw.combos) ? raw.combos.slice(0, 30) : []).forEach(c => {
      if (!c || !Array.isArray(c.parts)) return;
      const parts = c.parts.slice(0, 4).map(cleanPart).filter(Boolean);
      if (parts.length >= 2) s.combos.push({ id: str(c.id, 24) || uid(), parts });
    });
    return s;
  }
  function fresh() {
    const s = clean({});
    const part = id => { const d = s.dev.find(x => x.id === id); return { id, name: d.name, w: d.w, l: d.l, g: d.g, area: d.area, h: null }; };
    s.combos.push({ id: uid(), parts: [part("kotatsu"), part("acl")] });
    return s;
  }
  let st = null;
  try { const raw = localStorage.getItem(KEY); st = raw ? clean(JSON.parse(raw)) : null; } catch (e) { st = null; }
  if (!st) st = fresh();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)); save(); };

  // ---------- 計算 ----------
  const hoursOf = d => d.h != null ? d.h : st.hours;
  // 1時間あたり。灯油やガスの値段が入っていないときは missing に名前を入れる。
  function perHour(d) {
    const miss = [];
    let y = st.e * d.w / 1000;
    if (d.l > 0) { if (st.k == null) miss.push("灯油"); else y += st.k * d.l; }
    if (d.g > 0) { if (st.gp == null) miss.push("ガス"); else y += st.gp * d.g; }
    return { y, miss };
  }
  const devById = id => st.dev.find(d => d.id === id);
  const resolve = p => devById(p.id) || p;
  function costOf(item) {
    const parts = item.combo ? item.combo.parts.map(resolve) : [item.dev];
    let h = 0, day = 0; const miss = new Set();
    parts.forEach(p => { const c = perHour(p); c.miss.forEach(m => miss.add(m)); h += c.y; day += c.y * hoursOf(p); });
    return { h, day, month: day * st.days, miss: [...miss], parts };
  }
  const fuels = d => [d.w > 0 && "電気", d.l > 0 && "灯油", d.g > 0 && "ガス"].filter(Boolean);
  const comboName = c => c.parts.map(p => resolve(p).name).join("＋");
  const comboArea = c => c.parts.map(resolve).some(p => p.area === "room") ? "room" : "spot";
  function items() {
    const list = st.dev.filter(d => d.on).map(d => ({ id: d.id, dev: d, name: d.name, area: d.area }));
    st.combos.forEach(c => list.push({ id: "k:" + c.id, combo: c, name: comboName(c), area: comboArea(c) }));
    list.forEach(it => { it.cost = costOf(it); });
    return list;
  }
  const inArea = it => st.area === "all" || (st.area === "room" ? it.area === "room" : it.area !== "room");
  const keyOf = it => st.sort === "h" ? it.cost.h : it.cost.month;

  // ---------- 条件 ----------
  const COND = [
    { id: "pE", get: () => st.e, set: v => { st.e = v; }, lo: 0.01, hi: 200, empty: "電気代の単価を入れてください。", bad: "電気代は 1kWh あたりの円で、200までの数で入れてください。" },
    { id: "pK", get: () => st.k, set: v => { st.k = v; }, lo: 0.01, hi: 1000, optional: true, bad: "灯油は 1L あたりの円を、数で入れてください。" },
    { id: "pG", get: () => st.gp, set: v => { st.gp = v; }, lo: 0.01, hi: 2000, optional: true, bad: "ガスは 1m³ あたりの円を、数で入れてください。" },
    { id: "hD", get: () => st.hours, set: v => { st.hours = v; }, lo: 0, hi: 24, empty: "1日に使う時間を入れてください。", bad: "1日に使う時間は、0から24までで入れてください。" },
    { id: "dM", get: () => st.days, set: v => { st.days = v; }, lo: 1, hi: 31, int: true, empty: "1か月に使う日数を入れてください。", bad: "1か月に使う日数は、1から31までの整数で入れてください。" }
  ];
  const condErr = {};
  function fillCond() { COND.forEach(c => { const v = c.get(); $(c.id).value = v == null ? "" : String(v); $(c.id).removeAttribute("aria-invalid"); condErr[c.id] = ""; }); showCondErr(); }
  function showCondErr() {
    const m = COND.map(c => condErr[c.id]).find(Boolean) || "";
    $("condErr").textContent = m;
  }
  COND.forEach(c => {
    const inp = $(c.id);
    inp.addEventListener("input", () => {
      const v = parseNum(inp.value);
      let msg = "";
      if (v === "") { if (c.optional) c.set(null); else msg = c.empty; }
      else if (v === null || v < c.lo || v > c.hi || (c.int && !Number.isInteger(v))) msg = c.bad;
      else c.set(v);
      condErr[c.id] = msg;
      if (msg) { inp.setAttribute("aria-invalid", "true"); inp.setAttribute("aria-describedby", "condErr"); }
      else { inp.removeAttribute("aria-invalid"); inp.removeAttribute("aria-describedby"); save(); render(); }
      showCondErr();
    });
    inp.addEventListener("blur", () => { if (!condErr[c.id]) { const v = c.get(); inp.value = v == null ? "" : String(v); } });
  });

  // ---------- 一覧 ----------
  let openId = null; // 目安を変えているカード
  const refs = new Map();
  function seg(id, key) {
    $(id).querySelectorAll("button").forEach(b => {
      b.setAttribute("aria-pressed", String(b.dataset.v === st[key]));
      b.onclick = () => { st[key] = b.dataset.v; save(); render(); };
    });
  }

  function render() {
    seg("sortSeg", "sort"); seg("areaSeg", "area");
    const all = items();
    const shown = all.filter(inArea);
    const ok = shown.filter(it => !it.cost.miss.length).sort((a, b) => keyOf(a) - keyOf(b) || a.name.localeCompare(b.name, "ja"));
    const miss = shown.filter(it => it.cost.miss.length);
    const rank = $("rank");
    refs.clear();
    rank.replaceChildren(...ok.map((it, i) => card(it, i + 1)), ...miss.map(it => card(it, 0)));
    $("rankEmpty").hidden = shown.length > 0;
    $("rankEmpty").textContent = all.length ? "この分け方に入る器具がありません。「すべて」を押すと全部出ます。" : "比べる器具がありません。下の「比べる器具」から選んでください。";
    updateNumbers();
    renderChips(); renderCombos(); renderPicks(shown);
  }

  function card(it, no) {
    const li = el("li", "card" + (it.combo ? " combo" : "") + (no === 1 ? " top" : ""));
    li.dataset.id = it.id;
    const top = el("div", "c-top");
    top.append(el("span", "no", no ? String(no) : "–"));
    const nm = el("div", "c-name");
    nm.append(el("b", null, it.name));
    const tags = el("span", "tags");
    if (it.combo) tags.append(el("span", "tag t-combo", "組み合わせ"));
    else {
      if (it.dev.b || it.area === "room") tags.append(el("span", "tag t-area", AREA[it.area]));
      fuels(it.dev).forEach(f => tags.append(el("span", "tag t-" + ({ 電気: "e", 灯油: "k", ガス: "g" })[f], f)));
      if (!it.dev.b) tags.append(el("span", "tag t-own", "自分で入力"));
    }
    nm.append(tags);
    const mBox = el("div", "c-m");
    const mVal = el("b"); const mLab = el("small");
    mBox.append(mLab, mVal);
    top.append(nm, mBox);
    const sub = el("p", "c-sub");
    const bar = el("div", "c-bar"); const fill = el("i"); bar.append(fill); bar.setAttribute("aria-hidden", "true");
    const calc = el("p", "c-calc");
    const acts = el("div", "c-acts");
    li.append(top, sub, bar, calc, acts);
    if (it.combo) {
      const del = el("button", "lnk", "組み合わせを消す"); del.type = "button";
      del.addEventListener("click", () => removeCombo(it.combo.id));
      acts.append(del);
    } else {
      const ed = el("button", "lnk", "目安を変える"); ed.type = "button";
      ed.setAttribute("aria-expanded", String(openId === it.id));
      const pid = "ed-" + it.id; ed.setAttribute("aria-controls", pid);
      ed.addEventListener("click", () => {
        if (openId === it.id) { closeEdit(it.id); return; }
        openId = it.id; render();
        const f = document.querySelector(`#${CSS.escape(pid)} input`); if (f) f.focus();
      });
      acts.append(ed);
      if (it.cost.miss.length) {
        const go = el("button", "lnk strong", `${it.cost.miss[0]}の値段を入れる`); go.type = "button";
        go.addEventListener("click", () => { const f = $(it.cost.miss[0] === "灯油" ? "pK" : "pG"); f.scrollIntoView({ block: "center", behavior: reduce() ? "auto" : "smooth" }); f.focus({ preventScroll: true }); });
        acts.append(go);
      }
      if (openId === it.id) li.append(editPanel(it.dev, pid));
    }
    refs.set(it.id, { it, mVal, mLab, sub, fill, calc });
    return li;
  }
  const reduce = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } };

  function updateNumbers() {
    const vis = [];
    refs.forEach(r => { r.it.cost = costOf(r.it); if (!r.it.cost.miss.length) vis.push(r.it); });
    const max = Math.max(1e-9, ...vis.map(keyOf));
    refs.forEach(r => {
      const c = r.it.cost;
      const hrs = r.it.combo ? null : hoursOf(r.it.dev);
      if (c.miss.length) {
        r.mLab.textContent = st.sort === "h" ? "1時間" : "1か月";
        r.mVal.textContent = "—";
        r.sub.textContent = `${c.miss.join("と")}の値段を入れると出ます。`;
        r.fill.style.width = "0%";
      } else {
        r.mLab.textContent = st.sort === "h" ? "1時間" : "1か月";
        r.mVal.textContent = st.sort === "h" ? yenH(c.h) : yen(c.month);
        r.sub.textContent = st.sort === "h"
          ? `1日 ${yen(c.day)}・1か月 ${yen(c.month)}`
          : `1時間 ${yenH(c.h)}・1日 ${yen(c.day)}${hrs != null && r.it.dev.h != null ? `（${fmt(hrs, 2)}時間）` : ""}`;
        r.fill.style.width = `${Math.max(1.5, keyOf(r.it) / max * 100)}%`;
      }
      r.calc.textContent = r.it.combo ? c.parts.map(p => `${p.name} ${fmt(hoursOf(p), 2)}時間`).join("、") : calcText(r.it.dev);
    });
    // まとめの一文
    const ranked = vis.slice().sort((a, b) => keyOf(a) - keyOf(b));
    const lacking = [...refs.values()].some(r => r.it.cost.miss.length);
    let s = "";
    if (ranked.length) {
      const lo = ranked[0], hi = ranked[ranked.length - 1];
      const unit = st.sort === "h" ? "1時間" : "1か月";
      const v = it => st.sort === "h" ? yenH(it.cost.h) : yen(it.cost.month);
      s = `いちばん安いのは「${lo.name}」で、${unit} ${v(lo)}です。`;
      if (ranked.length > 1 && keyOf(hi) - keyOf(lo) >= 0.05) s += `いちばん高い「${hi.name}」とは${unit}で${st.sort === "h" ? yenH(keyOf(hi) - keyOf(lo)) : yen(keyOf(hi) - keyOf(lo))}ちがいます。`;
    }
    if (lacking) s += (st.k == null && st.gp == null ? "灯油やガスの値段を入れると、石油やガスの器具も並びます。" : st.k == null ? "灯油の値段を入れると、石油の器具も並びます。" : st.gp == null ? "ガスの値段を入れると、ガスの器具も並びます。" : "");
    $("sum").textContent = s;
  }
  function calcText(d) {
    const p = [];
    if (d.w > 0) p.push(`${fmt(d.w, 1)}W × ${fmt(st.e, 2)}円/kWh`);
    if (d.l > 0) p.push(`灯油 ${fmt(d.l, 3)}L/時${st.k != null ? ` × ${fmt(st.k, 2)}円` : ""}`);
    if (d.g > 0) p.push(`ガス ${fmt(d.g, 3)}m³/時${st.gp != null ? ` × ${fmt(st.gp, 2)}円` : ""}`);
    return p.join(" ＋ ");
  }

  // ---------- 目安を変える ----------
  function editPanel(d, pid) {
    const box = el("div", "edit"); box.id = pid;
    const grid = el("div", "e-grid");
    const err = el("p", "err"); err.setAttribute("role", "alert"); err.id = pid + "-err";
    const showFuel = !d.b || d.l > 0 || d.g > 0 || !!(d.b && (BI[d.b].l || BI[d.b].g));
    const fields = [
      { k: "w", label: "消費電力（W）", hi: 5000, show: true },
      { k: "l", label: "灯油（L/時）", hi: 2, show: showFuel && (!d.b || BI[d.b].l > 0 || d.l > 0) },
      { k: "g", label: "ガス（m³/時）", hi: 2, show: showFuel && (!d.b || BI[d.b].g > 0 || d.g > 0) },
      { k: "h", label: "1日に使う時間", hi: 24, show: true, opt: true }
    ];
    const inputs = {};
    fields.filter(f => f.show).forEach(f => {
      const lab = el("label", "field");
      lab.append(el("span", null, f.label));
      const inp = el("input"); inp.type = "text"; inp.inputMode = "decimal"; inp.autocomplete = "off";
      inp.value = d[f.k] == null ? "" : String(d[f.k]);
      if (f.k === "h") inp.placeholder = `共通（${fmt(st.hours, 2)}）`;
      else if (d.b) inp.placeholder = String(BI[d.b][f.k]);
      inputs[f.k] = inp;
      inp.addEventListener("input", () => apply(f));
      inp.addEventListener("keydown", e => {
        if (e.key === "Escape") { e.preventDefault(); closeEdit(d.id); }
        else if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); if (!err.textContent) closeEdit(d.id); }
      });
      lab.append(inp); grid.append(lab);
    });
    function apply(f) {
      const inp = inputs[f.k];
      const v = parseNum(inp.value);
      let msg = "";
      if (v === "") { if (f.opt) d.h = null; else d[f.k] = 0; }
      else if (v === null || v < 0 || v > f.hi) msg = `${f.label.replace(/（.*/, "")}は、0から${f.hi}までの数で入れてください。`;
      else d[f.k] = r3(v);
      if (!msg && !d.w && !d.l && !d.g) msg = "どれか1つは、0より大きい値を入れてください。";
      Object.values(inputs).forEach(x => { x.removeAttribute("aria-invalid"); x.removeAttribute("aria-describedby"); });
      err.textContent = msg;
      if (msg) { inp.setAttribute("aria-invalid", "true"); inp.setAttribute("aria-describedby", err.id); return; }
      save(); updateNumbers();
    }
    const acts = el("div", "e-acts");
    const done = el("button", "btn small", "閉じる"); done.type = "button";
    done.addEventListener("click", () => closeEdit(d.id));
    const off = el("button", "btn ghost small", "比べない"); off.type = "button";
    off.addEventListener("click", () => {
      const snap = snapshot(); d.on = false; openId = null; save(); render();
      toast(`「${d.name}」を一覧から外しました。`, () => { restore(snap); render(); });
    });
    acts.append(done, off);
    if (d.b) {
      const rs = el("button", "lnk", "目安を初期値に戻す"); rs.type = "button";
      rs.addEventListener("click", () => {
        const b = BI[d.b]; d.w = b.w; d.l = b.l; d.g = b.g; d.h = null; save();
        openId = d.id; render(); const f = document.querySelector(`#${CSS.escape(pid)} input`); if (f) f.focus();
      });
      acts.append(rs);
    } else {
      const rm = el("button", "lnk danger", "この器具を消す"); rm.type = "button";
      rm.addEventListener("click", () => removeDev(d.id));
      acts.append(rm);
    }
    box.append(grid, err, acts);
    return box;
  }
  function closeEdit(id) {
    openId = null;
    // 入力の途中でだめな値があったら、保存されている値に戻して閉じる
    render();
    const b = document.querySelector(`.card[data-id="${CSS.escape(id)}"] .c-acts .lnk`);
    if (b) b.focus();
  }

  // ---------- 比べる器具（選ぶ・自分で入力） ----------
  function renderChips() {
    $("devChips").replaceChildren(...st.dev.map(d => {
      const b = el("button", "chip", d.name); b.type = "button";
      b.setAttribute("aria-pressed", String(d.on));
      b.addEventListener("click", () => { d.on = !d.on; save(); render(); const n = [...$("devChips").querySelectorAll(".chip")].find(x => x.textContent === d.name); if (n) n.focus(); });
      if (d.b) return b;
      const w = el("span", "chip-own"); b.classList.add("own");
      const x = el("button", "chip-x", "×"); x.type = "button"; x.setAttribute("aria-label", `「${d.name}」を消す`);
      x.addEventListener("click", () => removeDev(d.id));
      w.append(b, x); return w;
    }));
  }
  function removeDev(id) {
    const d = devById(id); if (!d) return;
    const snap = snapshot();
    // 組み合わせは、消す前の値を写して残す
    st.combos.forEach(c => c.parts.forEach(p => { if (p.id === id) Object.assign(p, { name: d.name, w: d.w, l: d.l, g: d.g, area: d.area, h: d.h }); }));
    st.dev = st.dev.filter(x => x.id !== id);
    if (openId === id) openId = null;
    save(); render();
    toast(`「${d.name}」を消しました。組み合わせはそのまま残ります。`, () => { restore(snap); render(); });
  }

  const cForm = $("cForm");
  function showC(on) {
    cForm.hidden = !on; $("cOpen").hidden = on; $("cOpen").setAttribute("aria-expanded", String(on));
    $("cErr").textContent = "";
    ["cName", "cW", "cL", "cG"].forEach(i => { $(i).removeAttribute("aria-invalid"); $(i).removeAttribute("aria-describedby"); });
    if (on) { ["cName", "cW", "cL", "cG"].forEach(i => { $(i).value = ""; }); $("cRoom").checked = false; $("cName").focus(); }
  }
  function cFail(id, msg) { $("cErr").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).setAttribute("aria-describedby", "cErr"); $(id).focus(); }
  $("cOpen").addEventListener("click", () => showC(true));
  $("cNo").addEventListener("click", () => { showC(false); $("cOpen").focus(); });
  cForm.addEventListener("keydown", e => {
    if (e.key === "Escape") { e.preventDefault(); showC(false); $("cOpen").focus(); }
    if (e.key === "Enter" && (e.isComposing || e.keyCode === 229)) e.preventDefault();
  });
  cForm.addEventListener("input", () => { if ($("cErr").textContent) { $("cErr").textContent = ""; ["cName", "cW", "cL", "cG"].forEach(i => $(i).removeAttribute("aria-invalid")); } });
  cForm.addEventListener("submit", e => {
    e.preventDefault();
    ["cName", "cW", "cL", "cG"].forEach(i => $(i).removeAttribute("aria-invalid"));
    const name = tidy($("cName").value);
    if (!name) return cFail("cName", "器具の名前を入れてください。");
    if (name.length > 20) return cFail("cName", "名前は20文字までで入れてください。");
    const has = st.dev.find(d => same(d.name) === same(name));
    if (has) {
      has.on = true; save(); showC(false); render();
      toast(`「${has.name}」はもう一覧にあります。比べる器具に入れました。`);
      return;
    }
    const vals = {};
    for (const [id, k, hi, lab] of [["cW", "w", 5000, "消費電力"], ["cL", "l", 2, "灯油"], ["cG", "g", 2, "ガス"]]) {
      const v = parseNum($(id).value);
      if (v === null || (v !== "" && (v < 0 || v > hi))) return cFail(id, `${lab}は、0から${hi}までの数で入れてください。`);
      vals[k] = v === "" ? 0 : r3(v);
    }
    if (!vals.w && !vals.l && !vals.g) return cFail("cW", "消費電力（W）か、灯油・ガスの量を入れてください。");
    const d = { id: "u" + uid(), b: null, name, w: vals.w, l: vals.l, g: vals.g, area: $("cRoom").checked ? "room" : "spot", on: true, h: null };
    const snap = snapshot();
    st.dev.push(d); save(); showC(false); render();
    toast(`「${name}」を追加しました。`, () => { restore(snap); render(); });
    $("cOpen").focus();
  });

  // ---------- 組み合わせ ----------
  let kSel = [];
  function renderCombos() {
    const list = $("comboList");
    list.replaceChildren(...st.combos.map(c => {
      const li = el("li");
      const cost = costOf({ combo: c });
      li.append(el("span", "k-name", comboName(c)), el("span", "k-m", cost.miss.length ? `${cost.miss.join("と")}の値段が必要` : `1か月 ${yen(cost.month)}`));
      const x = el("button", "chip-x", "×"); x.type = "button"; x.setAttribute("aria-label", `「${comboName(c)}」を消す`);
      x.addEventListener("click", () => removeCombo(c.id));
      li.append(x);
      return li;
    }));
    list.hidden = !st.combos.length;
    if (!$("kForm").hidden) renderK();
  }
  function removeCombo(id) {
    const c = st.combos.find(x => x.id === id); if (!c) return;
    const snap = snapshot(); const nm = comboName(c);
    st.combos = st.combos.filter(x => x.id !== id); save(); render();
    toast(`「${nm}」を消しました。`, () => { restore(snap); render(); });
  }
  function renderK() {
    kSel = kSel.filter(id => devById(id));
    $("kChips").replaceChildren(...st.dev.map(d => {
      const b = el("button", "chip", d.name); b.type = "button";
      b.setAttribute("aria-pressed", String(kSel.includes(d.id)));
      b.addEventListener("click", () => {
        $("kErr").textContent = "";
        if (kSel.includes(d.id)) kSel = kSel.filter(x => x !== d.id);
        else if (kSel.length >= 4) { $("kErr").textContent = "組み合わせは4つまでです。どれかを外してください。"; return; }
        else kSel.push(d.id);
        renderK();
        const n = [...$("kChips").querySelectorAll(".chip")].find(x => x.textContent === d.name); if (n) n.focus();
      });
      return b;
    }));
    if (kSel.length >= 2) {
      const c = { parts: kSel.map(id => ({ id })) };
      const cost = costOf({ combo: { parts: kSel.map(id => devById(id)) } });
      $("kPrev").textContent = `${comboName(c)}：${cost.miss.length ? `${cost.miss.join("と")}の値段を入れると出ます` : `1か月 ${yen(cost.month)}`}`;
    } else $("kPrev").textContent = kSel.length ? "もう1つ選んでください。" : "";
  }
  function showK(on) {
    $("kForm").hidden = !on; $("kOpen").hidden = on; $("kOpen").setAttribute("aria-expanded", String(on));
    $("kErr").textContent = "";
    if (on) { kSel = []; renderK(); const f = $("kChips").querySelector(".chip"); if (f) f.focus(); }
  }
  $("kOpen").addEventListener("click", () => showK(true));
  $("kNo").addEventListener("click", () => { showK(false); $("kOpen").focus(); });
  $("kForm").addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); showK(false); $("kOpen").focus(); } });
  $("kMake").addEventListener("click", () => {
    if (kSel.length < 2) { $("kErr").textContent = "器具を2つ以上選んでください。"; return; }
    const keyS = ids => ids.slice().sort().join("|");
    if (st.combos.some(c => keyS(c.parts.map(p => p.id)) === keyS(kSel))) { $("kErr").textContent = "同じ組み合わせがもうあります。"; return; }
    const snap = snapshot();
    const c = { id: uid(), parts: kSel.map(id => { const d = devById(id); return { id, name: d.name, w: d.w, l: d.l, g: d.g, area: d.area, h: d.h }; }) };
    st.combos.push(c); save(); showK(false); render();
    toast(`「${comboName(c)}」を作りました。安い順の一覧に入っています。`, () => { restore(snap); render(); });
    $("kOpen").focus();
  });

  // ---------- 紹介枠（いまは空。中身があるときだけ出す） ----------
  function renderPicks(shown) {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const want = new Set(["断熱シート", "暖房"]);
    shown.forEach(it => {
      const names = it.combo ? it.cost.parts.map(p => p.name) : [it.name];
      names.forEach(n => {
        want.add(n);
        if (n.includes("こたつ")) want.add("こたつ");
        if (n.includes("電気毛布")) want.add("電気毛布");
        if (n.includes("エアコン")) want.add("サーキュレーター");
        if (/灯油|石油/.test(n)) want.add("灯油");
      });
    });
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.when === "string" && want.has(p.when)
      && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url)).slice(0, 3);
    $("picks").hidden = !ok.length;
    $("pickList").replaceChildren(...ok.map(p => {
      const li = el("li", "pk");
      const a = el("a"); a.href = p.url; a.rel = "sponsored nofollow noopener noreferrer"; a.target = "_blank";
      a.append(el("span", "pk-pr", "PR"), el("b", "pk-t", p.title.trim().slice(0, 60)));
      if (typeof p.note === "string" && p.note.trim()) a.append(el("span", "pk-n", p.note.trim().slice(0, 80)));
      if (typeof p.shop === "string" && p.shop.trim()) a.append(el("span", "pk-s", p.shop.trim().slice(0, 20)));
      li.append(a); return li;
    }));
  }

  // ---------- 元に戻す ----------
  let toastTimer = 0, undoFn = null;
  function toast(msg, undo) {
    $("toastMsg").textContent = msg; undoFn = undo || null;
    $("toastUndo").hidden = !undo; $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $("toast").hidden = true; undoFn = null; }, 7000);
  }
  $("toastUndo").addEventListener("click", () => { if (undoFn) { undoFn(); fillCond(); } undoFn = null; $("toast").hidden = true; });

  $("resetBtn").addEventListener("click", () => {
    const snap = snapshot();
    st.e = DEF.e; st.hours = DEF.hours; st.days = DEF.days;
    st.dev.forEach(d => { if (d.b) { const b = BI[d.b]; d.w = b.w; d.l = b.l; d.g = b.g; d.h = null; d.on = true; } });
    openId = null; save(); fillCond(); render();
    toast("目安と電気代の単価、使う時間を初期値に戻しました。", () => { restore(snap); render(); });
  });

  // ---------- 引っ越し ----------
  $("expBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ app: "danbou", version: 1, exportedAt: new Date().toISOString(), data: st }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `danbou-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null;
    try { if (f.size > 2e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "danbou") data = clean(j.data); } catch (e) { data = null; }
    if (!data) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    const snap = snapshot();
    st = data; openId = null; save(); fillCond(); render();
    const own = st.dev.filter(d => !d.b).length;
    $("moveMsg").textContent = `読み込みました。自分で入れた器具${own}件、組み合わせ${st.combos.length}件です。`;
    toast("ファイルの内容に置き換えました。", () => { restore(snap); render(); });
  });

  fillCond();
  render();
})();
