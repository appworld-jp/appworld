// 赤ちゃんの記録 — 授乳（左右・時間）、ミルク、おむつ、ねんねを押すだけで記録。今日の回数と、前回から何時間かを出す。医療の判断はしない。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-akachan-v1";
  const CK = KEY + ".custom";
  const TK = KEY + ".theme";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const dayKey = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const hm = ms => { const d = new Date(ms); return `${d.getHours()}:${pad(d.getMinutes())}`; };
  const toLocal = ms => { const d = new Date(ms); return `${dayKey(ms)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const fromLocal = s => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s || ""); if (!m) return null; const d = new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]); return isNaN(d) ? null : d.getTime(); };
  const MIN = 60000, HOUR = 3600000, DAY = 86400000;
  const okT = v => Number.isFinite(v) && v > 946684800000 && v < 7258118400000;
  function num(s, max) {
    const t = String(s == null ? "" : s).normalize("NFKC").replace(/[,，\s]|ml|ｍｌ|分/gi, "");
    if (t === "") return "";
    if (!/^\d+$/.test(t)) return null;
    const n = Number(t); return n <= max ? n : null;
  }
  // 「1時間5分」「12分」
  function dur(ms) {
    const m = Math.max(0, Math.round(ms / MIN));
    if (m === 0 && ms > 0) return "1分未満";
    if (m < 60) return `${m}分`;
    const h = Math.floor(m / 60), r = m % 60;
    return r ? `${h}時間${r}分` : `${h}時間`;
  }
  // 時計の形「1:05:09」「4:12」
  function clock(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
    return h ? `${h}:${pad(m)}:${pad(x)}` : `${m}:${pad(x)}`;
  }
  function ago(ms) {
    const d = Date.now() - ms;
    if (d < MIN) return "いま";
    if (d < 2 * DAY) return `${dur(d)}前`;
    return `${Math.floor(d / DAY)}日前`;
  }

  const KINDS = { nurse: "授乳", milk: "ミルク", diaper: "おむつ", sleep: "ねんね" };
  const DIAPERS = ["おしっこ", "うんち", "両方"];
  const MLS = [40, 60, 80, 100, 120, 140, 160, 180, 200, 220];

  // ---------- 保存 ----------
  function cleanRec(r, kids) {
    if (!r || typeof r !== "object" || !okT(r.t)) return null;
    const k = ["nurse", "milk", "diaper", "sleep", "other"].includes(r.k) ? r.k : null;
    if (!k) return null;
    const kid = str(r.kid, 24);
    if (!kids.some(x => x.id === kid)) return null;
    const o = { id: str(r.id, 24) || uid(), kid, k, t: r.t, memo: str(r.memo, 60), sample: r.sample === true };
    const sec = v => Number.isInteger(v) && v >= 0 && v <= 4 * 3600 ? v : 0;
    if (k === "nurse") { o.l = sec(r.l); o.r = sec(r.r); o.last = r.last === "l" || r.last === "r" ? r.last : ""; }
    if (k === "milk") { if (!(Number.isInteger(r.ml) && r.ml > 0 && r.ml <= 1000)) return null; o.ml = r.ml; }
    if (k === "diaper") { o.d = str(r.d, 20) || "おしっこ"; }
    if (k === "sleep") { if (!(okT(r.end) && r.end >= r.t && r.end - r.t <= DAY)) return null; o.end = r.end; }
    if (k === "other") { o.label = str(r.label, 20); if (!o.label) return null; }
    return o;
  }
  function cleanRun(o, kids) {
    const out = {};
    if (!o || typeof o !== "object") return out;
    kids.forEach(({ id }) => {
      const r = o[id]; if (!r || typeof r !== "object") return;
      const x = {};
      const n = r.nurse;
      if (n && typeof n === "object" && okT(n.start)) {
        const ms = v => Number.isFinite(v) && v >= 0 && v <= DAY ? v : 0;
        x.nurse = { start: n.start, side: n.side === "l" || n.side === "r" ? n.side : "", sideAt: okT(n.sideAt) ? n.sideAt : n.start, l: ms(n.l), r: ms(n.r), last: n.last === "l" || n.last === "r" ? n.last : "" };
      }
      if (r.sleep && typeof r.sleep === "object" && okT(r.sleep.start)) x.sleep = { start: r.sleep.start };
      if (x.nurse || x.sleep) out[id] = x;
    });
    return out;
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.recs)) return null;
    let kids = Array.isArray(raw.kids) ? raw.kids.slice(0, 8).map(k => k && typeof k === "object" ? { id: str(k.id, 24), name: str(k.name, 12) } : null).filter(k => k && k.id) : [];
    kids = kids.filter((k, i) => kids.findIndex(x => x.id === k.id) === i);
    if (!kids.length) kids = [{ id: "k1", name: "" }];
    const cur = kids.some(k => k.id === raw.cur) ? raw.cur : kids[0].id;
    const recs = raw.recs.slice(0, 50000).map(r => cleanRec(r, kids)).filter(Boolean);
    const lastMl = Number.isInteger(raw.lastMl) && raw.lastMl > 0 && raw.lastMl <= 1000 ? raw.lastMl : 0;
    return { v: 1, kids, cur, recs, run: cleanRun(raw.run, kids), lastMl };
  }
  const blank = () => ({ v: 1, kids: [{ id: "k1", name: "" }], cur: "k1", recs: [], run: {}, lastMl: 0 });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = blank();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || blank(); save(); };

  const kid = () => st.kids.find(k => k.id === st.cur) || st.kids[0];
  const kidName = k => k.name || (st.kids.length > 1 ? `${st.kids.indexOf(k) + 1}人目` : "赤ちゃん");
  const run = () => st.run[st.cur] || (st.run[st.cur] = {});
  const tidyRun = () => { const r = st.run[st.cur]; if (r && !r.nurse && !r.sleep) delete st.run[st.cur]; };
  const mine = () => st.recs.filter(r => r.kid === st.cur);
  const lastOf = (k, label) => mine().filter(r => r.k === k && (k !== "other" || r.label === label)).reduce((a, r) => (!a || r.t > a.t ? r : a), null);

  let day = dayKey(Date.now());

  // ---------- 見た目（夜は暗く） ----------
  let theme = "";
  try { theme = localStorage.getItem(TK) || ""; } catch (e) {}
  const mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function applyTheme() {
    if (theme === "dark" || theme === "light") document.documentElement.dataset.theme = theme; else delete document.documentElement.dataset.theme;
    const dark = theme === "dark" || (theme !== "light" && mq && mq.matches);
    $("nightBtn").textContent = dark ? "明るくする" : "暗くする";
    $("nightBtn").setAttribute("aria-pressed", String(dark));
  }
  $("nightBtn").addEventListener("click", () => {
    const dark = theme === "dark" || (theme !== "light" && mq && mq.matches);
    theme = dark ? "light" : "dark";
    try { localStorage.setItem(TK, theme); } catch (e) {}
    applyTheme();
  });
  if (mq && mq.addEventListener) mq.addEventListener("change", applyTheme);
  applyTheme();

  // ---------- トースト ----------
  let undoFn = null, toastTimer = 0;
  function toast(msg, undo) {
    $("toastMsg").textContent = msg; undoFn = undo || null;
    $("toastUndo").hidden = !undo; $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $("toast").hidden = true; undoFn = null; }, 6000);
  }
  $("toastUndo").addEventListener("click", () => { if (undoFn) undoFn(); undoFn = null; $("toast").hidden = true; });
  const pulse = node => { node.classList.remove("pop"); void node.offsetWidth; node.classList.add("pop"); };

  function addRec(o, msg) {
    const snap = snapshot();
    const r = Object.assign({ id: uid(), kid: st.cur, memo: "", sample: false }, o);
    st.recs.push(r); save();
    day = dayKey(r.t);
    render();
    toast(msg, () => { restore(snap); render(); });
    return r;
  }

  // ---------- 子ども ----------
  function renderKids() {
    const nav = $("kids");
    nav.hidden = st.kids.length < 2;
    nav.replaceChildren(...st.kids.map(k => {
      const b = el("button", "kid", kidName(k)); b.type = "button";
      b.setAttribute("aria-pressed", String(k.id === st.cur));
      const r = st.run[k.id];
      if (k.id !== st.cur && r && (r.nurse || r.sleep)) b.append(el("span", "kid-dot", r.nurse ? "授乳中" : "ねんね中"));
      b.addEventListener("click", () => { st.cur = k.id; save(); render(); });
      return b;
    }));
  }
  let kidDraft = null;
  function renderKidEdit() {
    if (!kidDraft) kidDraft = st.kids.map(k => ({ id: k.id, name: k.name }));
    $("kidEdit").replaceChildren(...kidDraft.map((k, i) => {
      const li = el("li");
      const lab = el("label", "field");
      lab.append(el("span", null, kidDraft.length > 1 ? `${i + 1}人目` : "名前"));
      const inp = el("input"); inp.type = "text"; inp.maxLength = 12; inp.autocomplete = "off"; inp.value = k.name; inp.placeholder = i ? "ゆい" : "そうた";
      inp.addEventListener("input", () => { k.name = inp.value; });
      lab.append(inp); li.append(lab);
      if (kidDraft.length > 1) {
        const d = el("button", "link danger", "外す"); d.type = "button";
        d.setAttribute("aria-label", `${i + 1}人目を外す`);
        d.addEventListener("click", () => { kidDraft.splice(i, 1); renderKidEdit(); });
        li.append(d);
      }
      return li;
    }));
  }
  $("kidAdd").addEventListener("click", () => {
    if (kidDraft.length >= 8) { $("kidErr").textContent = "8人までです。"; return; }
    kidDraft.push({ id: "k" + uid(), name: "" }); renderKidEdit();
    const ins = $("kidEdit").querySelectorAll("input"); ins[ins.length - 1].focus();
  });
  $("kidSave").addEventListener("click", () => {
    $("kidErr").textContent = "";
    const gone = st.kids.filter(k => !kidDraft.some(d => d.id === k.id));
    const lost = st.recs.filter(r => gone.some(g => g.id === r.kid) && !r.sample).length;
    if (gone.length && lost && !confirm(`外した子の記録${lost}件も消えます。保存しますか？`)) return;
    const snap = snapshot();
    st.kids = kidDraft.map(d => ({ id: d.id, name: str(d.name, 12) }));
    st.recs = st.recs.filter(r => st.kids.some(k => k.id === r.kid));
    gone.forEach(g => { delete st.run[g.id]; });
    if (!st.kids.some(k => k.id === st.cur)) st.cur = st.kids[0].id;
    save(); kidDraft = null; renderKidEdit(); render();
    toast("名前を保存しました。", () => { restore(snap); kidDraft = null; renderKidEdit(); render(); });
  });

  // ---------- 授乳（左右のタイマー） ----------
  const sideMs = (n, s) => n[s] + (n.side === s ? Date.now() - n.sideAt : 0);
  function lastSide() { const r = lastOf("nurse"); return r && r.last ? r.last : ""; }
  $("kNurse").addEventListener("click", () => {
    const r = run();
    if (!r.nurse) { r.nurse = { start: 0, side: "", sideAt: 0, l: 0, r: 0, last: "" }; }
    renderRun();
    $("nurseRun").scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    (r.nurse.side === "r" ? $("sideR") : $("sideL")).focus();
  });
  function pickSide(s) {
    const n = run().nurse; if (!n) return;
    const now = Date.now();
    if (!n.start) n.start = now;
    if (n.side) { n[n.side] += now - n.sideAt; }
    if (n.side === s) { n.side = ""; }
    else { n.side = s; n.sideAt = now; n.last = s; }
    save(); renderRun(); renderPad();
  }
  $("sideL").addEventListener("click", () => pickSide("l"));
  $("sideR").addEventListener("click", () => pickSide("r"));
  $("nrDone").addEventListener("click", () => {
    const r = run(), n = r.nurse; if (!n) return;
    if (!n.start) { delete r.nurse; tidyRun(); save(); render(); return; }
    const l = Math.round(sideMs(n, "l") / 1000), rr = Math.round(sideMs(n, "r") / 1000);
    const runSnap = JSON.stringify(n), cur = st.cur;
    delete r.nurse; tidyRun();
    const rec = addRec({ k: "nurse", t: n.start, l, r: rr, last: n.last }, `授乳を記録しました（${dur((l + rr) * 1000)}）。`);
    undoFn = () => { st.recs = st.recs.filter(x => x.id !== rec.id); (st.run[cur] || (st.run[cur] = {})).nurse = JSON.parse(runSnap); save(); render(); };
  });
  $("nrStop").addEventListener("click", () => {
    const r = run(), n = r.nurse; if (!n) return;
    const keep = JSON.stringify(n), cur = st.cur;
    delete r.nurse; tidyRun(); save(); render();
    if (n.start) toast("授乳の計測をやめました。", () => { (st.run[cur] || (st.run[cur] = {})).nurse = JSON.parse(keep); save(); render(); });
  });

  // ---------- ねんね ----------
  $("kSleep").addEventListener("click", () => {
    const r = run();
    if (r.sleep) { $("slDone").focus(); return; }
    r.sleep = { start: Date.now() }; save(); render();
    const cur = st.cur;
    toast("ねんねを数えはじめました。", () => { const x = st.run[cur]; if (x) { delete x.sleep; } tidyRun(); save(); render(); });
  });
  $("slDone").addEventListener("click", () => {
    const r = run(); if (!r.sleep) return;
    const s = r.sleep, cur = st.cur;
    const now = Date.now();
    delete r.sleep; tidyRun();
    const rec = addRec({ k: "sleep", t: s.start, end: Math.min(now, s.start + DAY) }, `ねんねを記録しました（${dur(now - s.start)}）。`);
    undoFn = () => { st.recs = st.recs.filter(x => x.id !== rec.id); (st.run[cur] || (st.run[cur] = {})).sleep = s; save(); render(); };
  });
  $("slStop").addEventListener("click", () => {
    const r = run(); if (!r.sleep) return;
    const s = r.sleep, cur = st.cur;
    delete r.sleep; tidyRun(); save(); render();
    toast("ねんねの計測をやめました。", () => { (st.run[cur] || (st.run[cur] = {})).sleep = s; save(); render(); });
  });

  // ---------- ミルク ----------
  let ml = 0;
  function renderMl() {
    $("mlChips").replaceChildren(...MLS.map(v => {
      const b = el("button", "mlc", String(v)); b.type = "button";
      b.setAttribute("aria-pressed", String(v === ml));
      b.addEventListener("click", () => { ml = v; $("mlIn").value = String(v); $("mErr").textContent = ""; renderMl(); });
      return b;
    }));
    $("mSave").textContent = ml ? `${ml}mlを記録` : "記録する";
  }
  $("kMilk").addEventListener("click", () => {
    ml = st.lastMl || 0;
    $("mlIn").value = ml ? String(ml) : ""; $("mErr").textContent = ""; $("mlIn").removeAttribute("aria-invalid");
    renderMl(); $("milkDlg").showModal();
  });
  $("mlIn").addEventListener("input", () => { const n = num($("mlIn").value, 1000); ml = n || 0; $("mErr").textContent = ""; $("mlIn").removeAttribute("aria-invalid"); renderMl(); });
  const step = d => { ml = Math.max(10, Math.min(1000, (ml || 0) + d)); $("mlIn").value = String(ml); renderMl(); };
  $("mlMinus").addEventListener("click", () => step(-10));
  $("mlPlus").addEventListener("click", () => step(10));
  $("mCancel").addEventListener("click", () => $("milkDlg").close());
  $("milkForm").addEventListener("submit", e => {
    e.preventDefault();
    const n = num($("mlIn").value, 1000);
    if (!n) { $("mErr").textContent = "量を選ぶか、数字で入れてください（例：120）。"; $("mlIn").setAttribute("aria-invalid", "true"); $("mlIn").focus(); return; }
    $("milkDlg").close();
    st.lastMl = n;
    addRec({ k: "milk", t: Date.now(), ml: n }, `ミルク${n}mlを記録しました。`);
  });

  // ---------- おむつ ----------
  const dpFc = window.FreeChoice({
    key: CK, set: "diaper", label: "おむつの中身", max: 20, placeholder: "ゆるめのうんち",
    builtins: () => DIAPERS.map(v => ({ value: v, label: v })),
    onChange: () => { renderDp(); renderEDp(); },
    onPick: v => { $("diaperDlg").close(); addRec({ k: "diaper", t: Date.now(), d: v }, `おむつ（${v}）を記録しました。`); }
  });
  function renderDp() {
    const mk = v => { const b = el("button", "dp-key", v); b.type = "button"; b.dataset.d = DIAPERS.includes(v) ? String(DIAPERS.indexOf(v)) : "x"; b.addEventListener("click", () => { $("diaperDlg").close(); addRec({ k: "diaper", t: Date.now(), d: v }, `おむつ（${v}）を記録しました。`); }); return b; };
    $("dpKeys").replaceChildren(...DIAPERS.map(mk), ...dpFc.values().map(v => dpFc.wrap(mk(v), v)), dpFc.root);
  }
  $("kDiaper").addEventListener("click", () => { dpFc.close(); renderDp(); $("diaperDlg").showModal(); });
  $("dCancel").addEventListener("click", () => $("diaperDlg").close());

  // ---------- ほかの記録（自分で入れた種類） ----------
  const kindFc = window.FreeChoice({
    key: CK, set: "kind", label: "記録の種類", max: 20, placeholder: "離乳食",
    builtins: () => Object.keys(KINDS).map(k => ({ value: k, label: KINDS[k] })),
    onChange: () => { renderMore(); renderEKinds(); },
    onPick: (v, isNew) => {
      if (KINDS[v]) { $("k" + v[0].toUpperCase() + v.slice(1)).click(); return; }
      addRec({ k: "other", t: Date.now(), label: v }, `${v}を記録しました。`);
    }
  });
  kindFc.root.querySelector(".fc-open").textContent = "＋ 記録の種類を足す";
  function renderMore() {
    const btns = kindFc.values().map(v => {
      const b = el("button", "mk"); b.type = "button";
      b.append(el("span", "mk-l", v));
      const last = lastOf("other", v);
      b.append(el("span", "mk-s", last ? ago(last.t) : "まだ"));
      b.dataset.label = v;
      b.addEventListener("click", () => { addRec({ k: "other", t: Date.now(), label: v }, `${v}を記録しました。`); pulse(b); });
      return kindFc.wrap(b, v);
    });
    $("moreRow").replaceChildren(...btns, kindFc.root);
  }

  // ---------- 記録の編集・あとから記録 ----------
  let edit = null; // { id|null, k, label, d }
  const eKindFc = window.FreeChoice({
    key: CK, set: "kind", label: "記録の種類", max: 20, placeholder: "離乳食",
    builtins: () => Object.keys(KINDS).map(k => ({ value: k, label: KINDS[k] })),
    onChange: () => { renderMore(); renderEKinds(); },
    onPick: v => { if (KINDS[v]) { edit.k = v; edit.label = ""; } else { edit.k = "other"; edit.label = v; } renderEKinds(); showFields(); }
  });
  const eDpFc = window.FreeChoice({
    key: CK, set: "diaper", label: "おむつの中身", max: 20, placeholder: "ゆるめのうんち",
    builtins: () => DIAPERS.map(v => ({ value: v, label: v })),
    onChange: () => { renderDp(); renderEDp(); },
    onPick: v => { edit.d = v; renderEDp(); }
  });
  function chip(name, label, checked, onClick) {
    const l = el("label"); const r = el("input"); r.type = "radio"; r.name = name; r.checked = checked;
    r.addEventListener("change", onClick);
    l.append(r, el("span", null, label)); return l;
  }
  function renderEKinds() {
    if (!edit) return;
    const nodes = Object.keys(KINDS).map(k => chip("ek", KINDS[k], edit.k === k, () => { edit.k = k; edit.label = ""; showFields(); }));
    const own = eKindFc.values();
    own.forEach(v => nodes.push(eKindFc.wrap(chip("ek", v, edit.k === "other" && edit.label === v, () => { edit.k = "other"; edit.label = v; showFields(); }), v)));
    if (edit.k === "other" && edit.label && !own.includes(edit.label)) nodes.push(chip("ek", edit.label, true, () => {}));
    $("eKinds").replaceChildren(...nodes, eKindFc.root);
  }
  function renderEDp() {
    if (!edit) return;
    const own = eDpFc.values();
    const nodes = DIAPERS.map(v => chip("ed", v, edit.d === v, () => { edit.d = v; }));
    own.forEach(v => nodes.push(eDpFc.wrap(chip("ed", v, edit.d === v, () => { edit.d = v; }), v)));
    if (edit.d && !DIAPERS.includes(edit.d) && !own.includes(edit.d)) nodes.push(chip("ed", edit.d, true, () => {}));
    $("eDp").replaceChildren(...nodes, eDpFc.root);
  }
  function showFields() {
    const k = edit.k;
    $("eNurse").hidden = k !== "nurse"; $("eMilk").hidden = k !== "milk"; $("eDiaper").hidden = k !== "diaper"; $("eSleep").hidden = k !== "sleep";
    $("eTimeL").textContent = k === "sleep" ? "寝た時刻" : k === "nurse" ? "始めた時刻" : "時刻";
    if (k === "diaper") { if (!edit.d) edit.d = DIAPERS[0]; renderEDp(); }
    $("eErr").textContent = "";
  }
  function openEdit(r) {
    const now = Date.now();
    const base = r || { k: "milk", t: day === dayKey(now) ? now : fromLocal(day + "T12:00") };
    edit = { id: r ? r.id : null, k: base.k, label: base.label || "", d: base.d || "" };
    $("eH").textContent = r ? (r.sample ? "例の記録" : "記録を直す") : "あとから記録";
    $("eKindF").hidden = !!r;
    $("eTime").value = toLocal(base.t);
    $("eL").value = r && r.k === "nurse" ? String(Math.round(r.l / 60)) : "";
    $("eR").value = r && r.k === "nurse" ? String(Math.round(r.r / 60)) : "";
    $("eMl").value = r && r.k === "milk" ? String(r.ml) : st.lastMl ? String(st.lastMl) : "";
    $("eEnd").value = r && r.k === "sleep" ? toLocal(r.end) : toLocal(base.t + HOUR);
    $("eMemo").value = r ? r.memo : "";
    $("eDel").hidden = !r;
    [...$("editForm").querySelectorAll("input")].forEach(i => i.removeAttribute("aria-invalid"));
    eKindFc.close(); eDpFc.close();
    renderEKinds(); showFields();
    $("editDlg").showModal();
  }
  function bad(id, msg) { $("eErr").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); }
  $("editForm").addEventListener("submit", e => {
    e.preventDefault();
    [...$("editForm").querySelectorAll("input")].forEach(i => i.removeAttribute("aria-invalid"));
    const t = fromLocal($("eTime").value);
    if (!t || !okT(t)) return bad("eTime", "日付と時刻を入れてください。");
    if (t > Date.now() + 5 * MIN) return bad("eTime", "これからの時刻は入れられません。いまより前の時刻にしてください。");
    const o = { k: edit.k, t, memo: str($("eMemo").value, 60) };
    if (edit.k === "nurse") {
      const l = num($("eL").value, 240), r = num($("eR").value, 240);
      if (l === null) return bad("eL", "左の時間を分の数字で入れてください（例：10）。測っていなければ空のままで大丈夫です。");
      if (r === null) return bad("eR", "右の時間を分の数字で入れてください（例：8）。");
      o.l = (l || 0) * 60; o.r = (r || 0) * 60;
      const old = edit.id && st.recs.find(x => x.id === edit.id);
      o.last = old && old.k === "nurse" && Math.round(old.l / 60) === (l || 0) && Math.round(old.r / 60) === (r || 0) ? old.last : (o.r && !o.l ? "r" : o.l && !o.r ? "l" : old && old.last || "");
    }
    if (edit.k === "milk") {
      const n = num($("eMl").value, 1000);
      if (!n) return bad("eMl", "量を数字で入れてください（例：120）。");
      o.ml = n;
    }
    if (edit.k === "diaper") o.d = edit.d || DIAPERS[0];
    if (edit.k === "sleep") {
      const end = fromLocal($("eEnd").value);
      if (!end) return bad("eEnd", "起きた時刻を入れてください。");
      if (end <= t) return bad("eEnd", "起きた時刻は、寝た時刻より後にしてください。");
      if (end - t > DAY) return bad("eEnd", "24時間より長いねんねは入れられません。日付を見直してください。");
      if (end > Date.now() + 5 * MIN) return bad("eEnd", "これからの時刻は入れられません。");
      o.end = end;
    }
    if (edit.k === "other") { if (!edit.label) { $("eErr").textContent = "種類を選んでください。"; return; } o.label = edit.label; }
    const snap = snapshot();
    if (edit.id) {
      const i = st.recs.findIndex(x => x.id === edit.id);
      if (i >= 0) { const prev = st.recs[i]; st.recs[i] = Object.assign({ id: prev.id, kid: prev.kid, sample: false }, o); }
    } else {
      st.recs.push(Object.assign({ id: uid(), kid: st.cur, sample: false }, o));
      if (o.k === "milk") st.lastMl = o.ml;
    }
    save(); $("editDlg").close();
    day = dayKey(t); render();
    toast(edit.id ? "直しました。" : "記録しました。", () => { restore(snap); render(); });
  });
  $("eCancel").addEventListener("click", () => $("editDlg").close());
  $("eDel").addEventListener("click", () => {
    if (!edit || !edit.id) return;
    const snap = snapshot();
    st.recs = st.recs.filter(x => x.id !== edit.id); save();
    $("editDlg").close(); render();
    toast("記録を消しました。", () => { restore(snap); render(); });
  });
  $("laterBtn").addEventListener("click", () => openEdit(null));

  // ---------- 表示 ----------
  function recText(r) {
    if (r.k === "nurse") {
      const parts = [];
      if (r.l) parts.push(`左${dur(r.l * 1000)}`);
      if (r.r) parts.push(`右${dur(r.r * 1000)}`);
      return parts.length ? `授乳　${parts.join("・")}` : "授乳";
    }
    if (r.k === "milk") return `ミルク　${r.ml}ml`;
    if (r.k === "diaper") return `おむつ　${r.d}`;
    if (r.k === "sleep") return `ねんね　${dur(r.end - r.t)}`;
    return r.label;
  }
  function renderPad() {
    const r = st.run[st.cur] || {};
    const n = r.nurse;
    const ln = lastOf("nurse"), lm = lastOf("milk"), ld = lastOf("diaper"), ls = lastOf("sleep");
    $("sNurse").textContent = n ? (n.start ? "授乳中" : "左右を選ぶ") : ln ? ago(ln.t) : "まだ";
    $("kNurse").classList.toggle("on", !!n);
    $("sMilk").textContent = lm ? `${ago(lm.t)}・${lm.ml}ml` : "まだ";
    $("sDiaper").textContent = ld ? ago(ld.t) : "まだ";
    $("sSleep").textContent = r.sleep ? "ねんね中" : ls ? `起きて${ago(ls.end).replace("前", "")}` : "まだ";
    if (ls && !r.sleep && Date.now() - ls.end < MIN) $("sSleep").textContent = "いま起きた";
    $("kSleep").classList.toggle("on", !!r.sleep);
    $("kNurse").setAttribute("aria-label", `授乳。${$("sNurse").textContent}`);
    $("kMilk").setAttribute("aria-label", `ミルク。${$("sMilk").textContent}`);
    $("kDiaper").setAttribute("aria-label", `おむつ。${$("sDiaper").textContent}`);
    $("kSleep").setAttribute("aria-label", `ねんね。${$("sSleep").textContent}`);
    [...$("moreRow").querySelectorAll(".mk")].forEach(b => { const last = lastOf("other", b.dataset.label); b.querySelector(".mk-s").textContent = last ? ago(last.t) : "まだ"; });
  }
  function renderRun() {
    const r = st.run[st.cur] || {};
    const n = r.nurse;
    $("nurseRun").hidden = !n;
    if (n) {
      const L = sideMs(n, "l"), R = sideMs(n, "r");
      $("nrL").textContent = clock(L); $("nrR").textContent = clock(R); $("nrTotal").textContent = clock(L + R);
      $("sideL").setAttribute("aria-pressed", String(n.side === "l")); $("sideR").setAttribute("aria-pressed", String(n.side === "r"));
      const ls = lastSide();
      $("nrHint").textContent = !n.start ? (ls ? `左右を押すと測りはじめます。前回の最後は${ls === "l" ? "左" : "右"}でした。` : "左右を押すと測りはじめます。") : n.side ? `${n.side === "l" ? "左" : "右"}を測っています。もう一度押すと止まります。` : "止めています。左右を押すと続きを測ります。";
      $("nrH").textContent = n.start ? `授乳中（${hm(n.start)}から）` : "授乳";
      $("nrDone").textContent = n.start ? "終わる" : "閉じる";
    }
    $("sleepRun").hidden = !r.sleep;
    if (r.sleep) {
      $("slTotal").textContent = clock(Date.now() - r.sleep.start);
      $("slSince").textContent = `${hm(r.sleep.start)}に寝ました。`;
    }
  }
  function renderDay() {
    const now = Date.now(), td = dayKey(now);
    const y = dayKey(now - DAY);
    const [yy, mm, dd] = day.split("-").map(Number);
    const wd = "日月火水木金土"[new Date(yy, mm - 1, dd).getDay()];
    $("dayLabel").textContent = day === td ? `今日 ${mm}月${dd}日（${wd}）` : day === y ? `きのう ${mm}月${dd}日（${wd}）` : `${mm}月${dd}日（${wd}）`;
    $("dNext").disabled = day >= td;
    const recs = mine().filter(r => dayKey(r.t) === day).sort((a, b) => b.t - a.t);
    // 回数のまとめ
    const sum = [];
    const by = k => recs.filter(r => r.k === k);
    const nu = by("nurse"); if (nu.length) { const s = nu.reduce((a, r) => a + r.l + r.r, 0); sum.push(["nurse", "授乳", `${nu.length}回`, s ? `計${dur(s * 1000)}` : ""]); }
    const mi = by("milk"); if (mi.length) sum.push(["milk", "ミルク", `${mi.length}回`, `計${mi.reduce((a, r) => a + r.ml, 0)}ml`]);
    const di = by("diaper"); if (di.length) { const u = di.filter(r => r.d === "うんち" || r.d === "両方").length; sum.push(["diaper", "おむつ", `${di.length}回`, u ? `うんち${u}回` : ""]); }
    const sl = by("sleep"); if (sl.length) sum.push(["sleep", "ねんね", dur(sl.reduce((a, r) => a + r.end - r.t, 0)), `${sl.length}回`]);
    const labels = [...new Set(by("other").map(r => r.label))];
    labels.forEach(l => sum.push(["other", l, `${recs.filter(r => r.k === "other" && r.label === l).length}回`, ""]));
    $("sum").replaceChildren(...sum.map(([k, a, b, c]) => { const li = el("li", "s-" + k); li.append(el("span", "s-k", a), el("b", null, b)); if (c) li.append(el("small", null, c)); return li; }));
    $("sum").hidden = !sum.length;

    const any = mine().length > 0;
    $("empty").hidden = recs.length > 0;
    $("emptyH").textContent = any ? (day === td ? "今日の記録はまだありません。" : "この日の記録はありません。") : "ボタンを押すと、時刻つきで残ります。";
    $("emptyP").textContent = any ? (day === td ? "上のボタンを押すと記録されます。" : "「あとから記録」で、この日の分を足せます。") : "授乳は左右を押して時間を測れます。ねんねは「起きた」を押すまで数えます。";
    $("emptyActs").hidden = any || st.recs.length > 0;
    $("sampleBar").hidden = !st.recs.some(r => r.sample);
    $("listHint").hidden = !recs.length;
    $("list").replaceChildren(...recs.map(r => {
      const li = el("li", "tl-i t-" + r.k);
      const b = el("button", "tl-b"); b.type = "button";
      const time = r.k === "sleep" ? `${hm(r.t)}〜${hm(r.end)}` : hm(r.t);
      b.append(el("span", "tl-t", time), el("span", "tl-dot"), el("span", "tl-x", recText(r)));
      if (r.memo) b.append(el("span", "tl-m", r.memo));
      if (r.sample) b.append(el("span", "tl-ex", "例"));
      b.setAttribute("aria-label", `${time} ${recText(r)}${r.memo ? "。" + r.memo : ""}。押すと直せます`);
      b.addEventListener("click", () => openEdit(r));
      li.append(b); return li;
    }));
    renderPicks(recs.length > 0);
  }

  // ---------- 紹介枠 ----------
  function renderPicks(show) {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["おむつ", "ミルク"]);
    const okUrl = u => { if (typeof u !== "string" || !/^https:\/\/\S+$/i.test(u)) return false; try { return new URL(u).protocol === "https:"; } catch (e) { return false; } };
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && okUrl(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    const box = $("picks");
    if (!ok.length || !show) { box.hidden = true; $("pickList").replaceChildren(); return; }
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
    renderKids(); renderMore(); renderRun(); renderPad(); renderDay();
  }
  $("dPrev").addEventListener("click", () => { const [y, m, d] = day.split("-").map(Number); day = dayKey(new Date(y, m - 1, d - 1, 12).getTime()); renderDay(); });
  $("dNext").addEventListener("click", () => { const [y, m, d] = day.split("-").map(Number); const n = dayKey(new Date(y, m - 1, d + 1, 12).getTime()); if (n <= dayKey(Date.now())) { day = n; renderDay(); } });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const n = Date.now();
    const at = h => n - h * HOUR;
    const base = { kid: st.cur, memo: "", sample: true };
    st.recs.push(
      Object.assign({}, base, { id: uid(), k: "nurse", t: at(5.2), l: 9 * 60, r: 7 * 60, last: "r" }),
      Object.assign({}, base, { id: uid(), k: "diaper", t: at(4.9), d: "うんち" }),
      Object.assign({}, base, { id: uid(), k: "sleep", t: at(4.6), end: at(3.1) }),
      Object.assign({}, base, { id: uid(), k: "milk", t: at(2.4), ml: 100, memo: "ゆっくり飲んだ" }),
      Object.assign({}, base, { id: uid(), k: "diaper", t: at(1.3), d: "おしっこ" })
    );
    save(); day = dayKey(n);
    render();
    toast("例を入れました。記録を押すと中身を見られます。");
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    st.recs = st.recs.filter(r => !r.sample); save(); render();
    toast("例を消しました。", () => { restore(snap); render(); });
  });

  // ---------- 引っ越し ----------
  const readCustom = () => { try { const o = JSON.parse(localStorage.getItem(CK) || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } };
  $("expBtn").addEventListener("click", () => {
    const today = dayKey(Date.now());
    const blob = new Blob([JSON.stringify({ app: "akachan", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `akachan-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 20e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "akachan") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    const n = data.recs.length;
    if (st.recs.length && !confirm(`今の記録を、ファイルの${n}件と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {};
      ["kind", "diaper"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    kidDraft = null; renderKidEdit(); render();
    $("moveMsg").textContent = `${n}件を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} kidDraft = null; renderKidEdit(); render(); });
  });

  // ---------- 時間の更新 ----------
  let lastToday = dayKey(Date.now());
  setInterval(() => {
    const td = dayKey(Date.now());
    if (td !== lastToday) { if (day === lastToday) day = td; lastToday = td; renderDay(); }
    renderRun(); renderPad();
  }, 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });

  renderKidEdit();
  render();
})();
