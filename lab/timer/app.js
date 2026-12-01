// 台所のタイマー — 名前つきのタイマーをいくつでも同時に。終わったら Web Audio の音と画面の色で知らせる。Wake Lock が使えれば画面を消さない。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-timer-v1";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const pad2 = n => String(n).padStart(2, "0");
  const MAXS = 599 * 60 + 59;
  const MAXRUNS = 12;
  const okSec = v => Number.isInteger(v) && v > 0 && v <= MAXS;
  function clock(sec) {
    sec = Math.max(0, Math.ceil(sec));
    const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    return h ? `${h}:${pad2(m)}:${pad2(s)}` : `${m}:${pad2(s)}`;
  }
  function words(sec) {
    const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    return [h ? `${h}時間` : "", m ? `${m}分` : "", s ? `${s}秒` : ""].join("") || "0秒";
  }
  const SOUNDS = ["pipi", "chime", "soft", "none"];
  const DEFAULTS = [["パスタ", 480], ["ゆで卵（半熟）", 420], ["ゆで卵（固ゆで）", 660], ["カップ麺", 180], ["ご飯の蒸らし", 600], ["煮物", 900]];
  const COLORS = ["c1", "c2", "c3", "c4", "c5", "c6"];

  // ---------- 保存 ----------
  function cleanPreset(p) {
    if (!p || typeof p !== "object") return null;
    const name = str(p.name, 20); if (!name || !okSec(p.sec)) return null;
    return { id: str(p.id, 24) || uid(), name, sec: p.sec };
  }
  function cleanRun(r) {
    if (!r || typeof r !== "object" || !okSec(r.sec) || !["run", "pause", "done"].includes(r.state)) return null;
    const out = { id: str(r.id, 24) || uid(), name: str(r.name, 20) || "タイマー", sec: r.sec, state: r.state, end: 0, left: 0, doneAt: 0, color: COLORS.includes(r.color) ? r.color : "c1", heard: r.heard === true };
    if (r.state === "run") { if (!Number.isFinite(r.end)) return null; out.end = r.end; }
    if (r.state === "pause") { if (!Number.isFinite(r.left) || r.left <= 0) return null; out.left = Math.min(r.left, MAXS * 1000); }
    if (r.state === "done") out.doneAt = Number.isFinite(r.doneAt) ? r.doneAt : Date.now();
    return out;
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.presets)) return null;
    const seen = new Set();
    const presets = raw.presets.slice(0, 60).map(cleanPreset).filter(p => p && !seen.has(same(p.name)) && seen.add(same(p.name)));
    const runs = Array.isArray(raw.runs) ? raw.runs.slice(0, MAXRUNS).map(cleanRun).filter(Boolean) : [];
    return { v: 1, presets, runs, sound: SOUNDS.includes(raw.sound) ? raw.sound : "pipi", wake: raw.wake !== false };
  }
  const fresh = () => ({ v: 1, presets: DEFAULTS.map(([name, sec]) => ({ id: uid(), name, sec })), runs: [], sound: "pipi", wake: true });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = fresh();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapP = () => JSON.stringify(st.presets);
  const restoreP = s => { const p = clean({ presets: JSON.parse(s) }); if (p) { st.presets = p.presets; save(); } };

  // ---------- 音 ----------
  let ctx = null;
  function audio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { if (!ctx) ctx = new AC(); if (ctx.state === "suspended") ctx.resume(); } catch (e) { ctx = null; }
    return ctx;
  }
  // 最初に触ったときに音の準備をする（ブラウザは操作の前に音を出せないため）
  document.addEventListener("pointerdown", audio, { capture: true, passive: true });
  document.addEventListener("keydown", audio, { capture: true });
  function tone(c, t, freq, dur, type, vol) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function play(kind) {
    if (kind === "none") return;
    const c = audio(); if (!c) return;
    const t = c.currentTime + 0.02;
    if (kind === "pipi") [0, 0.16, 0.32].forEach(d => tone(c, t + d, 2000, 0.11, "square", 0.12));
    else if (kind === "chime") { tone(c, t, 880, 0.9, "triangle", 0.35); tone(c, t + 0.45, 660, 1.1, "triangle", 0.35); }
    else { [523.25, 659.25, 783.99].forEach((f, i) => tone(c, t + i * 0.18, f, 0.7, "sine", 0.3)); }
  }

  // ---------- 画面を消さない ----------
  const canWake = "wakeLock" in navigator;
  let lock = null, asking = false;
  async function syncWake() {
    const want = canWake && st.wake && st.runs.some(r => r.state !== "pause") && document.visibilityState === "visible";
    if (want && !lock && !asking) {
      asking = true;
      try { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; wakeNote(); }); } catch (e) { lock = null; }
      asking = false;
    } else if (!want && lock) { try { await lock.release(); } catch (e) {} lock = null; }
    wakeNote();
  }
  function wakeNote() {
    $("wakeRow").hidden = !canWake;
    $("wakeChk").checked = st.wake;
    $("wakeNote").textContent = !canWake ? "画面が消えると、音が遅れたり鳴らなかったりすることがあります。タイマーを使う間は、画面をつけたままにしてください。"
      : lock ? "いまは画面を消さないようにしています。" : st.wake ? "タイマーが動きはじめると、画面を消さないようにします。" : "画面が消えると、音が遅れたり鳴らなかったりすることがあります。";
  }
  $("wakeChk").addEventListener("change", () => { st.wake = $("wakeChk").checked; save(); syncWake(); });
  document.addEventListener("visibilitychange", () => { tick(); syncWake(); });

  // ---------- タイマー ----------
  const leftMs = (r, now) => r.state === "run" ? r.end - now : r.state === "pause" ? r.left : 0;
  function nextColor() {
    const used = st.runs.map(r => r.color);
    return COLORS.find(c => !used.includes(c)) || COLORS[st.runs.length % COLORS.length];
  }
  function start(name, sec) {
    if (st.runs.length >= MAXRUNS) { toast(`同時に動かせるのは${MAXRUNS}本までです。終わったタイマーを止めてください。`); return false; }
    audio();
    const r = { id: uid(), name, sec, state: "run", end: Date.now() + sec * 1000, left: 0, doneAt: 0, color: nextColor(), heard: false };
    st.runs.push(r); save(); build(); syncWake();
    return true;
  }
  function act(id, what) {
    const r = st.runs.find(x => x.id === id); if (!r) return;
    const now = Date.now();
    if (what === "pause" && r.state === "run") { r.left = Math.max(1000, r.end - now); r.state = "pause"; }
    else if (what === "resume" && r.state === "pause") { r.end = now + r.left; r.left = 0; r.state = "run"; }
    else if (what === "plus") {
      if (r.state === "run") { r.end += 60000; r.sec = Math.min(MAXS, r.sec + 60); }
      else if (r.state === "pause") { r.left += 60000; r.sec = Math.min(MAXS, r.sec + 60); }
      else { r.state = "run"; r.end = now + 60000; r.sec = 60; r.doneAt = 0; r.heard = false; }
    }
    else if (what === "again") { r.state = "run"; r.end = now + r.sec * 1000; r.doneAt = 0; r.heard = false; }
    else if (what === "stop") {
      const i = st.runs.indexOf(r), keep = JSON.parse(JSON.stringify(r)), wasDone = r.state === "done";
      if (r.state === "run") { keep.state = "pause"; keep.left = Math.max(1000, r.end - now); keep.end = 0; }
      st.runs = st.runs.filter(x => x !== r);
      save(); build(); syncWake();
      if (!wasDone) toast(`「${r.name}」を止めました。`, () => {
        const back = cleanRun(keep); if (!back || st.runs.length >= MAXRUNS) return;
        if (back.state === "pause") { back.state = "run"; back.end = Date.now() + back.left; back.left = 0; }
        st.runs.splice(Math.min(i, st.runs.length), 0, back); save(); build(); syncWake();
      });
      return;
    }
    save(); build(); syncWake();
  }
  $("stopAll").addEventListener("click", () => {
    st.runs = st.runs.filter(r => r.state !== "done"); save(); build(); syncWake();
  });

  // カードの表示
  const R = 52, CIRC = 2 * Math.PI * R;
  const NS = "http://www.w3.org/2000/svg";
  const svg = (tag, attrs) => { const e = document.createElementNS(NS, tag); Object.keys(attrs).forEach(k => e.setAttribute(k, attrs[k])); return e; };
  const cards = new Map();
  function btn(cls, text, label, fn) { const b = el("button", cls, text); b.type = "button"; if (label) b.setAttribute("aria-label", label); b.addEventListener("click", fn); return b; }
  function build() {
    const list = st.runs;
    cards.clear();
    $("runEmpty").hidden = !!list.length;
    $("runs").replaceChildren(...list.map(r => {
      const li = el("li", `burner ${r.color} ${r.state}`);
      const ring = svg("svg", { viewBox: "0 0 120 120", class: "ring", "aria-hidden": "true" });
      ring.append(svg("circle", { cx: 60, cy: 60, r: R, class: "ring-bg" }));
      const arc = svg("circle", { cx: 60, cy: 60, r: R, class: "ring-fg", "stroke-dasharray": CIRC.toFixed(2), transform: "rotate(-90 60 60)" });
      ring.append(arc);
      const face = el("div", "face");
      const nm = el("p", "b-name", r.name);
      const tm = el("p", "b-time");
      const sub = el("p", "b-sub");
      face.append(nm, tm, sub);
      const dial = el("div", "dial"); dial.append(ring, face);
      const ctl = el("div", "ctl");
      if (r.state === "done") {
        ctl.append(btn("c-btn main", "止める", `「${r.name}」の音を止める`, () => act(r.id, "stop")),
          btn("c-btn", "もう一度", `「${r.name}」をもう一度`, () => act(r.id, "again")),
          btn("c-btn", "+1分", `「${r.name}」をあと1分`, () => act(r.id, "plus")));
      } else {
        ctl.append(r.state === "run" ? btn("c-btn main", "一時停止", `「${r.name}」を一時停止`, () => act(r.id, "pause")) : btn("c-btn main", "再開", `「${r.name}」を再開`, () => act(r.id, "resume")),
          btn("c-btn", "+1分", `「${r.name}」に1分足す`, () => act(r.id, "plus")),
          btn("c-btn x", "×", `「${r.name}」を止める`, () => act(r.id, "stop")));
      }
      li.append(dial, ctl);
      cards.set(r.id, { li, arc, tm, sub });
      return li;
    }));
    tick();
  }

  let lastBeep = 0;
  function tick() {
    const now = Date.now();
    let changed = false;
    st.runs.forEach(r => { if (r.state === "run" && r.end <= now) { r.state = "done"; r.doneAt = r.end; r.heard = false; changed = true; } });
    if (changed) { save(); build(); return; }
    let soonest = null;
    st.runs.forEach(r => {
      const c = cards.get(r.id); if (!c) return;
      const ms = leftMs(r, now);
      if (r.state === "done") {
        c.tm.textContent = "時間です";
        c.sub.textContent = `${clock((now - r.doneAt) / 1000)} 過ぎ`;
        c.arc.setAttribute("stroke-dashoffset", "0");
      } else {
        c.tm.textContent = clock(ms / 1000);
        c.sub.textContent = r.state === "pause" ? "一時停止中" : `${words(r.sec)}のうち`;
        const frac = Math.max(0, Math.min(1, ms / (r.sec * 1000)));
        c.arc.setAttribute("stroke-dashoffset", (CIRC * (1 - frac)).toFixed(2));
        if (r.state === "run" && (!soonest || ms < soonest.ms)) soonest = { ms, name: r.name };
      }
    });
    const ringing = st.runs.filter(r => r.state === "done");
    document.body.classList.toggle("ringing", ringing.length > 0);
    $("alarmBar").hidden = !ringing.length;
    if (ringing.length) $("alarmTxt").textContent = `${ringing.map(r => `「${r.name}」`).join("")}の時間です。`;
    // 鳴らすのは終わってから3分まで。そのあとは色だけで知らせる
    const loud = ringing.filter(r => now - r.doneAt < 180000);
    if (loud.length && now - lastBeep > 1800) {
      lastBeep = now; play(st.sound);
      if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) { try { navigator.vibrate([200, 100, 200]); } catch (e) {} }
    }
    document.title = ringing.length ? `時間です！ ${ringing[0].name}｜台所のタイマー` : soonest ? `${clock(soonest.ms / 1000)} ${soonest.name}｜台所のタイマー` : "台所のタイマー";
  }
  setInterval(tick, 250);

  // ---------- よく使う時間 ----------
  let editMode = false, editId = null;
  function renderPresets() {
    $("preEmpty").hidden = !!st.presets.length;
    $("editT").hidden = !st.presets.length;
    if (!st.presets.length) editMode = false;
    $("editT").setAttribute("aria-pressed", String(editMode));
    $("editT").textContent = editMode ? "直し終わる" : "直す";
    $("editHint").hidden = !editMode;
    $("preList").classList.toggle("editing", editMode);
    $("preList").replaceChildren(...st.presets.map(p => {
      const li = el("li");
      const b = el("button", "pre"); b.type = "button";
      b.append(el("span", "pre-n", p.name), el("span", "pre-t", clock(p.sec)));
      if (editMode) b.append(el("span", "pre-e", "直す"));
      b.setAttribute("aria-label", editMode ? `「${p.name}」${words(p.sec)}を直す` : `「${p.name}」${words(p.sec)}をスタート`);
      b.addEventListener("click", () => {
        if (editMode) openForm(p.id);
        else if (start(p.name, p.sec)) { b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop"); }
      });
      li.append(b); return li;
    }));
    renderPicks();
  }
  $("editT").addEventListener("click", () => { editMode = !editMode; closeForm(); renderPresets(); });

  // 登録フォーム
  const secsOf = () => {
    const m = String($("nMin").value).normalize("NFKC").trim(), s = String($("nSec").value).normalize("NFKC").trim();
    return { m, s };
  };
  function setFields(total) {
    total = Math.max(0, Math.min(MAXS, total));
    $("nMin").value = total ? String(Math.floor(total / 60)) : "";
    $("nSec").value = total % 60 ? String(total % 60) : (total ? "0" : "");
  }
  function readTotal() {
    const { m, s } = secsOf();
    if (m && !/^\d+$/.test(m)) return { err: "分を数字で入れてください（例：5）。", at: "nMin" };
    if (s && !/^\d+$/.test(s)) return { err: "秒を数字で入れてください（例：30）。", at: "nSec" };
    const mm = Number(m || 0), ss = Number(s || 0);
    if (ss > 59) return { err: "秒は0〜59で入れてください。", at: "nSec" };
    if (mm > 599) return { err: "599分までで入れてください。", at: "nMin" };
    const t = mm * 60 + ss;
    if (!t) return { err: "時間を入れてください（例：5分30秒）。", at: "nMin" };
    return { t };
  }
  document.querySelectorAll(".steps button").forEach(b => b.addEventListener("click", () => {
    const n = Number(b.dataset.add);
    if (!n) setFields(0);
    else { const { m, s } = secsOf(); const cur = (/^\d+$/.test(m) ? Number(m) : 0) * 60 + (/^\d+$/.test(s) ? Math.min(59, Number(s)) : 0); setFields(cur + n); }
    clearErr();
  }));
  function clearErr() { $("nErr").textContent = ""; ["nName", "nMin", "nSec"].forEach(id => $(id).removeAttribute("aria-invalid")); }
  function fail(id, msg) { $("nErr").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); }
  ["nName", "nMin", "nSec"].forEach(id => $(id).addEventListener("input", clearErr));
  function openForm(id) {
    editId = id || null;
    const p = id ? st.presets.find(x => x.id === id) : null;
    $("newH").textContent = p ? `「${p.name}」を直す` : "新しいタイマー";
    $("nName").value = p ? p.name : "";
    setFields(p ? p.sec : 0);
    $("nSave").textContent = p ? "保存" : "登録";
    $("nOnce").hidden = !!p; $("nDel").hidden = !p;
    clearErr();
    $("newForm").hidden = false; $("newOpen").hidden = true; $("newOpen").setAttribute("aria-expanded", "true");
    $("nName").focus();
  }
  function closeForm() { $("newForm").hidden = true; $("newOpen").hidden = false; $("newOpen").setAttribute("aria-expanded", "false"); editId = null; }
  $("newOpen").addEventListener("click", () => openForm());
  $("nCancel").addEventListener("click", () => { closeForm(); $("newOpen").focus(); });
  $("newForm").addEventListener("keydown", e => {
    if (e.key === "Escape") { e.preventDefault(); closeForm(); $("newOpen").focus(); }
    else if (e.key === "Enter" && (e.isComposing || e.keyCode === 229)) e.preventDefault();
  });
  $("newForm").addEventListener("submit", e => {
    e.preventDefault();
    const name = str($("nName").value, 20);
    if (!name) return fail("nName", "名前を入れてください（例：そばをゆでる）。");
    const t = readTotal(); if (t.err) return fail(t.at, t.err);
    const dup = st.presets.find(p => same(p.name) === same(name) && p.id !== editId);
    if (dup) return fail("nName", `「${dup.name}」はもう登録されています。別の名前にするか、「直す」から時間を変えてください。`);
    const snap = snapP();
    if (editId) { const p = st.presets.find(x => x.id === editId); if (p) { p.name = name; p.sec = t.t; } }
    else { if (st.presets.length >= 60) return fail("nName", "登録できるのは60個までです。使わない時間を消してください。"); st.presets.push({ id: uid(), name, sec: t.t }); }
    const wasEdit = !!editId;
    save(); closeForm(); renderPresets();
    toast(wasEdit ? `「${name}」を${words(t.t)}に直しました。` : `「${name}」${words(t.t)}を登録しました。押すとスタートします。`, () => { restoreP(snap); renderPresets(); });
  });
  $("nOnce").addEventListener("click", () => {
    const t = readTotal(); if (t.err) return fail(t.at, t.err);
    const name = str($("nName").value, 20) || "タイマー";
    if (start(name, t.t)) { closeForm(); window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
  });
  $("nDel").addEventListener("click", () => {
    const p = st.presets.find(x => x.id === editId); if (!p) return;
    const snap = snapP();
    st.presets = st.presets.filter(x => x !== p); save(); closeForm(); renderPresets();
    toast(`「${p.name}」を消しました。`, () => { restoreP(snap); renderPresets(); });
  });

  // ---------- 紹介枠（PICKS が空なら出さない） ----------
  function renderPicks() {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["キッチン用品"]);
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    const box = $("picks");
    if (!ok.length || !st.presets.length) { box.hidden = true; $("pickList").replaceChildren(); return; }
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

  // ---------- 音の設定 ----------
  document.querySelectorAll("input[name=snd]").forEach(r => {
    r.checked = r.value === st.sound;
    r.addEventListener("change", () => { st.sound = r.value; save(); play(st.sound); });
  });
  $("tryBtn").addEventListener("click", () => { if (st.sound === "none") toast("「鳴らさない」になっています。"); else play(st.sound); });

  // ---------- トースト ----------
  let toastTimer = 0, undoFn = null;
  function toast(msg, undo) {
    $("toastMsg").textContent = msg; undoFn = undo || null;
    $("toastUndo").hidden = !undo; $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $("toast").hidden = true; undoFn = null; }, 6000);
  }
  $("toastUndo").addEventListener("click", () => { if (undoFn) undoFn(); undoFn = null; $("toast").hidden = true; });

  // ---------- 引っ越し ----------
  $("expBtn").addEventListener("click", () => {
    const data = { v: 1, presets: st.presets, sound: st.sound, wake: st.wake };
    const blob = new Blob([JSON.stringify({ app: "timer", version: 1, exportedAt: new Date().toISOString(), data }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const d = new Date();
    const a = el("a"); a.href = u; a.download = `timer-${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null;
    try { if (f.size > 1e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "timer") data = clean(j.data); } catch (e) { data = null; }
    if (!data || !data.presets.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (!confirm(`よく使う時間を、ファイルの${data.presets.length}個と置き換えますか？`)) return;
    const snap = { p: snapP(), sound: st.sound, wake: st.wake };
    st.presets = data.presets; st.sound = data.sound; st.wake = data.wake; save();
    document.querySelectorAll("input[name=snd]").forEach(r => { r.checked = r.value === st.sound; });
    editMode = false; closeForm(); renderPresets(); syncWake();
    $("moveMsg").textContent = `${data.presets.length}個を読み込みました。`;
    toast("読み込みました。", () => { restoreP(snap.p); st.sound = snap.sound; st.wake = snap.wake; save(); document.querySelectorAll("input[name=snd]").forEach(r => { r.checked = r.value === st.sound; }); renderPresets(); syncWake(); });
  });

  renderPresets();
  build();
  syncWake();
})();
