// 飲み薬のチェック — 毎日の薬を朝・昼・夜・寝る前でチェックし、この7日の飲み忘れを見せる。量や飲み方の助言はしない。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-kusuri-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const isYmd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseYmd(s)) && ymd(parseYmd(s)) === s;
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const days = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);
  let today = ymd(new Date());
  const WD = "日月火水木金土";
  const md = s => { const d = parseYmd(s); return `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`; };
  const str = (v, max) => typeof v === "string" ? v.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const isId = s => typeof s === "string" && /^[\w-]{1,24}$/.test(s);
  const nowHM = () => { const d = new Date(); return `${d.getHours()}:${pad(d.getMinutes())}`; };

  const SLOTS = ["朝", "昼", "夜", "寝る前"];
  const SLOT_CLS = { "朝": "s-asa", "昼": "s-hiru", "夜": "s-yoru", "寝る前": "s-ne" };
  const COLORS = 6;

  // ---------- 保存 ----------
  function cleanMed(r, i) {
    if (!r || typeof r !== "object" || !isId(r.id)) return null;
    const name = str(r.name, 20); if (!name) return null;
    const slots = Array.isArray(r.slots) ? [...new Set(r.slots.map(s => str(s, 20)).filter(Boolean))].slice(0, 12) : [];
    if (!slots.length) return null;
    const start = isYmd(r.start) ? r.start : today;
    const end = isYmd(r.end) && r.end >= start ? r.end : "";
    const color = Number.isInteger(r.color) && r.color >= 0 && r.color < COLORS ? r.color : i % COLORS;
    return { id: r.id, name, slots, note: str(r.note, 30), start, end, color, sample: r.sample === true };
  }
  function clean(raw) {
    const meds = []; const ids = new Set();
    (Array.isArray(raw && raw.meds) ? raw.meds.slice(0, 100) : []).forEach((r, i) => { const m = cleanMed(r, i); if (m && !ids.has(m.id)) { ids.add(m.id); meds.push(m); } });
    const log = {};
    const src = raw && raw.log && typeof raw.log === "object" ? raw.log : {};
    const keys = Object.keys(src).filter(isYmd).sort().slice(-800);
    keys.forEach(d => {
      const day = src[d]; if (!day || typeof day !== "object") return;
      const out = {};
      Object.keys(day).forEach(id => {
        if (!ids.has(id) || !day[id] || typeof day[id] !== "object") return;
        const o = {};
        Object.keys(day[id]).slice(0, 12).forEach(s => { const v = day[id][s]; const k = str(s, 20); if (k && typeof v === "string" && (v === "あとで" || /^\d{1,2}:\d{2}$/.test(v))) o[k] = v; });
        if (Object.keys(o).length) out[id] = o;
      });
      if (Object.keys(out).length) log[d] = out;
    });
    return { meds, log };
  }
  let st = { meds: [], log: {} };
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast("保存できませんでした。ブラウザの設定で、サイトのデータの保存を許可してください。"); } }
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)); save(); };

  // ---------- 予定と記録 ----------
  const onDay = (m, d) => m.start <= d && (!m.end || d <= m.end);
  const taken = (d, id, s) => (st.log[d] && st.log[d][id] && st.log[d][id][s]) || "";
  function slotOrder(list) {
    const own = slotFc.values();
    const rank = s => { const i = SLOTS.indexOf(s); if (i >= 0) return i; const j = own.indexOf(s); return j >= 0 ? 10 + j : 100; };
    return [...new Set(list)].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
  }
  function plan(d) { // [{slot, meds:[m]}]
    const meds = st.meds.filter(m => onDay(m, d));
    return slotOrder(meds.flatMap(m => m.slots)).map(s => ({ slot: s, meds: meds.filter(m => m.slots.includes(s)) }));
  }
  function counts(d) { let n = 0, t = 0; plan(d).forEach(p => p.meds.forEach(m => { n++; if (taken(d, m.id, p.slot)) t++; })); return { n, t }; }
  function setTaken(d, id, s, v) {
    if (v) { st.log[d] = st.log[d] || {}; st.log[d][id] = st.log[d][id] || {}; st.log[d][id][s] = v; }
    else if (st.log[d] && st.log[d][id]) { delete st.log[d][id][s]; if (!Object.keys(st.log[d][id]).length) delete st.log[d][id]; if (!Object.keys(st.log[d]).length) delete st.log[d]; }
  }

  // ---------- 表示 ----------
  let day = today;
  let flash = "";
  const slotCls = s => SLOT_CLS[s] || "s-own";
  function renderDay() {
    $("dayH").textContent = day === today ? `今日・${md(day)}` : day === addDays(today, -1) ? `きのう・${md(day)}` : md(day);
    $("toToday").hidden = day === today;
    $("nextDay").disabled = day >= today;
    $("prevDay").disabled = days(day, today) >= 60;
    $("pastNote").hidden = day === today;
    const p = plan(day);
    const c = counts(day);
    const bar = $("progBar"); bar.replaceChildren();
    if (!c.n) {
      $("progT").textContent = "この日に飲む薬はありません。";
      $("prog").className = "prog none";
    } else {
      const left = c.n - c.t;
      $("progT").replaceChildren();
      $("progT").append(el("b", null, `${c.t}`), document.createTextNode(` / ${c.n}`), el("span", null, left ? `あと${left}回分` : (day === today ? "今日の分は、すべてチェックしました" : "すべてチェック済み")));
      $("prog").className = "prog" + (left ? "" : " done");
      p.forEach(x => x.meds.forEach(m => { const i = el("i", taken(day, m.id, x.slot) ? "on " + slotCls(x.slot) : slotCls(x.slot)); bar.append(i); }));
    }
    $("slots").replaceChildren(...p.map(x => {
      const sec = el("section", "slot " + slotCls(x.slot));
      const head = el("div", "slot-h");
      const done = x.meds.filter(m => taken(day, m.id, x.slot)).length;
      head.append(el("h3", null, x.slot), el("span", "slot-c", `${done}/${x.meds.length}`));
      const rest = x.meds.filter(m => !taken(day, m.id, x.slot));
      if (rest.length >= 2) {
        const all = el("button", "all", "まとめてチェック"); all.type = "button";
        all.setAttribute("aria-label", `${x.slot}の${rest.length}つをまとめてチェック`);
        all.addEventListener("click", () => {
          const snap = snapshot(); const v = day === today ? nowHM() : "あとで";
          rest.forEach(m => setTaken(day, m.id, x.slot, v));
          flash = x.slot; save(); render();
          toast(`${x.slot}の${rest.length}つをチェックしました。`, () => { restore(snap); render(); });
        });
        head.append(all);
      }
      sec.append(head);
      const ul = el("ul", "pills");
      x.meds.forEach(m => {
        const v = taken(day, m.id, x.slot);
        const li = el("li");
        const b = el("button", "pill" + (v ? " on" : "")); b.type = "button";
        b.setAttribute("aria-pressed", String(!!v));
        if (flash === x.slot + "|" + m.id || (flash === x.slot && v)) b.classList.add("pop");
        const cap = el("span", "cap c" + m.color); cap.setAttribute("aria-hidden", "true");
        const t = el("span", "pill-t");
        t.append(el("b", null, m.name));
        if (m.note) t.append(el("small", null, m.note));
        const stt = el("span", "pill-s", v ? (v === "あとで" ? "✓ あとで記録" : `✓ ${v}`) : "まだ");
        b.append(cap, t, stt);
        b.setAttribute("aria-label", `${x.slot}、${m.name}${m.note ? "（" + m.note + "）" : ""}、${v ? (v === "あとで" ? "飲んだ（あとで記録）" : v + "に飲んだ") : "まだ"}`);
        b.addEventListener("click", () => {
          const snap = snapshot();
          if (v) { setTaken(day, m.id, x.slot, ""); save(); render(); toast(`${x.slot}の「${m.name}」のチェックを外しました。`, () => { restore(snap); render(); }); }
          else { setTaken(day, m.id, x.slot, day === today ? nowHM() : "あとで"); flash = x.slot + "|" + m.id; save(); render(); }
        });
        li.append(b); ul.append(li);
      });
      sec.append(ul);
      return sec;
    }));
  }
  function renderWeek() {
    const cols = []; const miss = [];
    for (let k = 6; k >= 0; k--) {
      const d = addDays(today, -k);
      const p = plan(d);
      const col = el("button", "wk-d" + (d === day ? " cur" : "") + (d === today ? " today" : "")); col.type = "button";
      const dt = parseYmd(d);
      col.append(el("span", "wk-w", d === today ? "今日" : WD[dt.getDay()]), el("span", "wk-n", String(dt.getDate())));
      const dots = el("span", "wk-dots");
      let lab = [];
      p.forEach(x => {
        const t = x.meds.filter(m => taken(d, m.id, x.slot)).length;
        const state = t === x.meds.length ? "k-done" : t ? "k-part" : d < today ? "k-miss" : "k-wait";
        const i = el("i", state + " " + slotCls(x.slot)); dots.append(i);
        lab.push(`${x.slot}${state === "k-done" ? "飲んだ" : state === "k-part" ? "一部" : state === "k-miss" ? "チェックなし" : "これから"}`);
        if (d < today) x.meds.forEach(m => { if (!taken(d, m.id, x.slot)) miss.push({ d, slot: x.slot, m }); });
      });
      if (!p.length) { dots.append(el("i", "k-none")); lab = ["予定なし"]; }
      col.append(dots);
      col.setAttribute("aria-label", `${md(d)}：${lab.join("、")}`);
      col.setAttribute("aria-current", d === day ? "date" : "false");
      col.addEventListener("click", () => { day = d; render(); $("daySec").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); });
      cols.push(col);
    }
    $("wk").replaceChildren(...cols);
    $("missH").textContent = miss.length ? `きのうまでの6日で、チェックがないのは${miss.length}回分です。` : "きのうまでの6日で、チェックがない分はありません。";
    $("missH").className = "miss-h" + (miss.length ? " has" : "");
    const list = miss.reverse();
    const items = list.slice(0, 8).map(x => {
      const li = el("li");
      const b = el("button", "miss-b"); b.type = "button";
      b.append(el("span", "miss-d", md(x.d)), el("span", "miss-s " + slotCls(x.slot), x.slot), el("span", "miss-n", x.m.name));
      b.setAttribute("aria-label", `${md(x.d)}、${x.slot}、${x.m.name}。その日を表示`);
      b.addEventListener("click", () => { day = x.d; render(); $("daySec").scrollIntoView({ block: "start" }); });
      li.append(b); return li;
    });
    if (list.length > 8) items.push(el("li", "miss-more", `ほか${list.length - 8}回分`));
    $("missList").replaceChildren(...items);
  }
  function medRow(m) {
    const li = el("li");
    const b = el("button", "med"); b.type = "button";
    const cap = el("span", "cap c" + m.color); cap.setAttribute("aria-hidden", "true");
    const t = el("span", "med-t");
    t.append(el("b", null, m.name));
    const tags = el("span", "med-slots"); slotOrder(m.slots).forEach(s => tags.append(el("span", "tag " + slotCls(s), s)));
    t.append(tags);
    const sub = [];
    if (m.note) sub.push(m.note);
    if (m.start > today) sub.push(`${md(m.start)}から`);
    if (m.end) sub.push(m.end < today ? `${md(m.end)}で終わり` : `${md(m.end)}まで`);
    if (sub.length) t.append(el("small", null, sub.join("・")));
    b.append(cap, t);
    b.setAttribute("aria-label", `${m.name}、${slotOrder(m.slots).join("・")}${sub.length ? "、" + sub.join("、") : ""}。直す`);
    b.addEventListener("click", () => openEdit(m));
    li.append(b); return li;
  }
  function renderMeds() {
    const now = st.meds.filter(m => !m.end || m.end >= today);
    const ended = st.meds.filter(m => m.end && m.end < today);
    $("medList").replaceChildren(...(now.length ? now.map(medRow) : [el("li", "none", "いま飲んでいる薬はありません。")]));
    $("endedBox").hidden = !ended.length;
    $("endedSum").textContent = `飲み終わった薬（${ended.length}）`;
    $("endedList").replaceChildren(...ended.map(medRow));
  }
  function renderPicks() {
    const box = $("picks");
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const ok = p => { if (!p || typeof p !== "object" || typeof p.url !== "string" || typeof p.title !== "string" || !p.title.trim()) return false; if (!/^https:\/\//i.test(p.url)) return false; try { return new URL(p.url).protocol === "https:"; } catch (e) { return false; } };
    const list = st.meds.length ? raw.filter(p => ok(p) && p.when === "お薬").slice(0, 3) : [];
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
  function render() {
    today = ymd(new Date());
    if (day > today) day = today;
    const any = st.meds.length > 0;
    $("first").hidden = any;
    $("sampleBar").hidden = !st.meds.some(m => m.sample);
    $("daySec").hidden = !any; $("weekSec").hidden = !any; $("medSec").hidden = !any;
    if (any) { renderDay(); renderWeek(); renderMeds(); }
    renderPicks();
    flash = "";
  }
  $("prevDay").addEventListener("click", () => { day = addDays(day, -1); render(); });
  $("nextDay").addEventListener("click", () => { if (day < today) { day = addDays(day, 1); render(); } });
  $("toToday").addEventListener("click", () => { day = today; render(); });

  // ---------- タイミング（自分で入力つき） ----------
  let slotSel = new Set();
  const slotFc = window.FreeChoice({
    key: CK, set: "slot", label: "タイミング", max: 12, placeholder: "15時",
    builtins: () => SLOTS.map(s => ({ value: s, label: s })),
    onChange: () => renderSlots(),
    onPick: v => { slotSel.add(v); renderSlots(); clearErr(); }
  });
  function renderSlots() {
    const chip = v => {
      const l = el("label", slotCls(v)); const c = el("input"); c.type = "checkbox"; c.value = v; c.checked = slotSel.has(v);
      c.addEventListener("change", () => { if (c.checked) slotSel.add(v); else slotSel.delete(v); clearErr(); });
      l.append(c, el("span", null, v)); return l;
    };
    const own = slotFc.values();
    const nodes = SLOTS.map(chip);
    own.forEach(v => nodes.push(slotFc.wrap(chip(v), v)));
    [...slotSel].filter(v => !SLOTS.includes(v) && !own.includes(v)).forEach(v => nodes.push(chip(v)));
    $("slotChips").replaceChildren(...nodes, slotFc.root);
  }

  // ---------- 登録・編集 ----------
  let editId = null;
  function renderEndChips() {
    const base = isYmd($("fStart").value) ? $("fStart").value : today;
    const q = (t, fn) => { const b = el("button", "q", t); b.type = "button"; b.addEventListener("click", () => { fn(); clearErr(); }); return b; };
    $("endChips").replaceChildren(
      ...[3, 5, 7, 14].map(n => q(`${n}日分`, () => { $("fEnd").value = addDays(base, n - 1); })),
      q("決めない", () => { $("fEnd").value = ""; })
    );
  }
  function clearErr() { $("fErr").textContent = ""; ["fName", "fStart", "fEnd"].forEach(id => $(id).removeAttribute("aria-invalid")); }
  function openEdit(m) {
    editId = m ? m.id : null;
    $("eH").textContent = m ? "薬を直す" : "薬を登録";
    $("fName").value = m ? m.name : "";
    $("fNote").value = m ? m.note : "";
    $("fStart").value = m ? m.start : today;
    $("fEnd").value = m ? m.end : "";
    slotSel = new Set(m ? m.slots : []);
    $("eMore").hidden = !m;
    $("eStop").hidden = !m || (m.end && m.end <= today) || m.start > today;
    slotFc.close(); renderSlots(); renderEndChips(); clearErr();
    $("edit").showModal();
    if (!m) $("fName").focus();
  }
  $("addBtn").addEventListener("click", () => openEdit(null));
  $("firstAdd").addEventListener("click", () => openEdit(null));
  $("eCancel").addEventListener("click", () => $("edit").close());
  $("fStart").addEventListener("change", () => { renderEndChips(); clearErr(); });
  ["fName", "fEnd", "fNote"].forEach(id => $(id).addEventListener("input", () => { if ($("fErr").textContent) clearErr(); }));
  function fail(id, msg) { $("fErr").textContent = msg; if (id) { $(id).setAttribute("aria-invalid", "true"); $(id).focus(); } }
  $("form").addEventListener("submit", ev => {
    ev.preventDefault();
    const name = str($("fName").value, 20);
    if (!name) return fail("fName", "薬の名前を入れてください。袋に書いてある名前や「血圧の薬」のような呼び方で大丈夫です。");
    if (!slotSel.size) { fail(null, "飲むタイミングを1つ以上選んでください。"); const f = $("slotChips").querySelector("input"); if (f) f.focus(); return; }
    const start = $("fStart").value;
    if (!isYmd(start)) return fail("fStart", "飲みはじめる日を入れてください。");
    const end = $("fEnd").value;
    if (end && !isYmd(end)) return fail("fEnd", "終わる日を正しく入れてください。決まっていなければ空けておけます。");
    if (end && end < start) return fail("fEnd", "終わる日は、飲みはじめる日より後にしてください。");
    if (st.meds.some(m => m.id !== editId && same(m.name) === same(name) && (!m.end || m.end >= today))) return fail("fName", "同じ名前の薬がもう登録されています。区別できる名前にしてください（例：胃薬（朝））。");
    const snap = snapshot();
    const old = editId ? st.meds.find(m => m.id === editId) : null;
    const used = new Set(st.meds.map(m => m.color));
    let color = old ? old.color : 0;
    if (!old) { for (let i = 0; i < COLORS; i++) { const c = (st.meds.length + i) % COLORS; if (!used.has(c)) { color = c; break; } color = st.meds.length % COLORS; } }
    const rec = { id: old ? old.id : uid(), name, slots: [...slotSel], note: str($("fNote").value, 30), start, end, color, sample: old ? old.sample : false };
    if (old) Object.assign(old, rec); else st.meds.push(rec);
    save(); $("edit").close();
    if (!old && start <= today) day = today;
    render();
    toast(old ? `「${name}」を保存しました。` : `「${name}」を登録しました。飲んだら押してください。`, () => { restore(snap); render(); });
  });
  $("eStop").addEventListener("click", () => {
    const m = st.meds.find(x => x.id === editId); if (!m) return;
    const snap = snapshot();
    m.end = today; save(); $("edit").close(); render();
    toast(`「${m.name}」は今日で終わりにしました。明日から表示されません。`, () => { restore(snap); render(); });
  });
  $("eDel").addEventListener("click", () => {
    const m = st.meds.find(x => x.id === editId); if (!m) return;
    if (!confirm(`「${m.name}」と、そのチェックの記録を消しますか？`)) return;
    const snap = snapshot();
    st.meds = st.meds.filter(x => x !== m);
    Object.keys(st.log).forEach(d => { delete st.log[d][m.id]; if (!Object.keys(st.log[d]).length) delete st.log[d]; });
    save(); $("edit").close(); render();
    toast(`「${m.name}」を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot();
    const s0 = addDays(today, -6);
    const A = { id: uid(), name: "血圧の薬", slots: ["朝"], note: "朝食後・1錠", start: s0, end: "", color: 0, sample: true };
    const B = { id: uid(), name: "胃薬", slots: ["朝", "昼", "夜"], note: "食後", start: addDays(today, -3), end: addDays(today, 3), color: 1, sample: true };
    const C = { id: uid(), name: "ビタミン剤", slots: ["寝る前"], note: "", start: s0, end: "", color: 2, sample: true };
    st.meds.push(A, B, C);
    // 過去6日のうち、いくつか抜けを作る
    for (let k = 6; k >= 1; k--) {
      const d = addDays(today, -k);
      if (k !== 2) setTaken(d, A.id, "朝", "7:4" + (k % 10));
      if (k !== 4 && k !== 1) setTaken(d, C.id, "寝る前", "22:3" + (k % 10));
      if (d >= B.start) ["朝", "昼", "夜"].forEach(s => { if (!(k === 1 && s === "昼")) setTaken(d, B.id, s, s === "朝" ? "7:45" : s === "昼" ? "12:30" : "19:20"); });
    }
    setTaken(today, A.id, "朝", "7:42");
    day = today;
    save(); render();
    toast("例を入れました。薬を押すとチェックできます。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    const ids = new Set(st.meds.filter(m => m.sample).map(m => m.id));
    st.meds = st.meds.filter(m => !m.sample);
    Object.keys(st.log).forEach(d => { ids.forEach(id => delete st.log[d][id]); if (!Object.keys(st.log[d]).length) delete st.log[d]; });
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
    const blob = new Blob([JSON.stringify({ app: "kusuri", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `kusuri-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "kusuri") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.meds.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.meds.length && !confirm(`今の記録を、ファイルの薬${data.meds.length}つと記録に置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && Array.isArray(custom.slot)) { try { localStorage.setItem(CK, JSON.stringify({ slot: custom.slot.filter(v => typeof v === "string").slice(0, 60) })); } catch (e) {} }
    renderSlots(); render();
    $("moveMsg").textContent = `薬${data.meds.length}つと記録を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} renderSlots(); render(); });
  });

  document.addEventListener("visibilitychange", () => { if (!document.hidden && ymd(new Date()) !== today) { const wasToday = day === today; today = ymd(new Date()); if (wasToday) day = today; render(); } });
  renderSlots();
  render();
})();
