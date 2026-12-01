// 記念日カレンダー — 誕生日・結婚記念日・命日などの、あと何日と何歳・何周年。毎年くり返し、準備のメモは記念日ごとに毎年使い回す。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-kinenbi-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const line = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const now = new Date();
  const T = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const TY = T.getFullYear();
  const todayStr = `${TY}-${pad(T.getMonth() + 1)}-${pad(T.getDate())}`;
  const WD = "日月火水木金土";
  const leap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const dim = m => [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];

  const KINDS = ["誕生日", "結婚記念日", "付き合った日", "命日", "うちに来た日"];
  const LONGEVITY = { 60: "還暦", 70: "古希", 77: "喜寿", 80: "傘寿", 88: "米寿", 90: "卒寿", 99: "白寿", 100: "百寿" };
  const WEDDING = { 25: "銀婚式", 30: "真珠婚式", 40: "ルビー婚式", 50: "金婚式", 60: "ダイヤモンド婚式" };
  const KAIKI = { 3: "三回忌", 7: "七回忌", 13: "十三回忌", 17: "十七回忌", 23: "二十三回忌", 27: "二十七回忌", 33: "三十三回忌", 50: "五十回忌" };

  // ---------- 保存 ----------
  function cleanTodo(t) {
    if (!t || typeof t !== "object") return null;
    const s = line(t.t, 30); if (!s) return null;
    return { id: line(t.id, 24) || uid(), t: s, done: Number.isInteger(t.done) && t.done >= 1900 && t.done <= 2300 ? t.done : 0 };
  }
  function cleanItem(r) {
    if (!r || typeof r !== "object") return null;
    const kind = line(r.kind, 20);
    const m = r.m, d = r.d;
    if (!kind || !Number.isInteger(m) || m < 1 || m > 12 || !Number.isInteger(d) || d < 1 || d > dim(m)) return null;
    let y = Number.isInteger(r.y) && r.y >= 1800 && r.y <= TY + 10 ? r.y : null;
    if (y && m === 2 && d === 29 && !leap(y)) y = null;
    return {
      id: line(r.id, 24) || uid(), kind, name: line(r.name, 20), m, d, y,
      todos: Array.isArray(r.todos) ? r.todos.slice(0, 20).map(cleanTodo).filter(Boolean) : [],
      memo: line(r.memo, 60), added: Number.isFinite(r.added) ? r.added : Date.now(), sample: r.sample === true
    };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.items)) return null;
    return { v: 1, items: raw.items.slice(0, 1000).map(cleanItem).filter(Boolean) };
  }
  const blank = () => ({ v: 1, items: [] });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = blank();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || blank(); save(); };

  let tab = "near", flashId = null;
  try { if (localStorage.getItem(KEY + ".tab") === "year") tab = "year"; } catch (e) {}

  // ---------- 計算 ----------
  const title = x => x.name ? `${x.name}の${x.kind}` : x.kind;
  // その年の日付。うるう年でない年の2月29日は2月28日として数える。
  const dateIn = (x, y) => new Date(y, x.m - 1, x.m === 2 && x.d === 29 && !leap(y) ? 28 : x.d);
  function occ(x) {
    let y = TY, dt = dateIn(x, y);
    if (dt < T) { y++; dt = dateIn(x, y); }
    return { y, dt, left: Math.round((dt - T) / 864e5) };
  }
  // 何歳・何周年など。年がないときは空。
  function countText(x, y) {
    if (!x.y) return "";
    const n = y - x.y;
    if (n <= 0) return "";
    if (x.kind === "誕生日") return `${n}歳の誕生日${LONGEVITY[n] ? `（${LONGEVITY[n]}）` : ""}`;
    if (x.kind === "結婚記念日") return `${n}周年${WEDDING[n] ? `（${WEDDING[n]}）` : ""}`;
    if (x.kind === "命日") return n === 1 ? "一周忌" : `亡くなって${n}年${KAIKI[n + 1] ? `（${KAIKI[n + 1]}）` : ""}`;
    if (x.kind === "うちに来た日") return `うちに来て${n}年`;
    return `${n}周年`;
  }
  const leftText = n => n === 0 ? "今日" : n === 1 ? "明日" : `あと${n}日`;
  const md = x => `${x.m}月${x.d}日`;
  const mdw = dt => `${dt.getMonth() + 1}月${dt.getDate()}日（${WD[dt.getDay()]}）`;
  const sorted = () => st.items.map(x => ({ x, o: occ(x) })).sort((a, b) => a.o.left - b.o.left || a.x.added - b.x.added);

  // ---------- 表示 ----------
  document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => {
    tab = b.dataset.tab; try { localStorage.setItem(KEY + ".tab", tab); } catch (e) {} render();
  }));

  function renderNext(rows) {
    $("next").hidden = !rows.length;
    if (!rows.length) return;
    const { x, o } = rows[0];
    const card = $("nextCard");
    card.classList.toggle("today", o.left === 0);
    $("nextDate").textContent = mdw(o.dt);
    $("nextNum").textContent = o.left === 0 ? "今日" : String(o.left);
    $("nextUnit").textContent = o.left === 0 ? "" : "日後";
    $("nextTitle").textContent = title(x);
    $("nextSub").textContent = [countText(x, o.y), x.todos.length ? todoText(x, o.y) : ""].filter(Boolean).join("　");
    card.setAttribute("aria-label", `次は${title(x)}、${mdw(o.dt)}、${o.left === 0 ? "今日です" : `${o.left}日後`}。直す`);
    card.dataset.id = x.id;
    const same = rows.filter(r => r.o.left === o.left).length - 1;
    const after = rows.find(r => r.o.left > o.left);
    $("nextAlso").textContent = same ? `同じ日にほか${same}件あります。` : after ? `その次は${title(after.x)}（${leftText(after.o.left)}）` : "";
  }
  $("nextCard").addEventListener("click", () => { if ($("nextCard").dataset.id) openForm($("nextCard").dataset.id); });

  function todoText(x, y) {
    const done = x.todos.filter(t => t.done === y).length;
    return done === x.todos.length ? "準備はすべて済み" : `準備 ${done}/${x.todos.length}`;
  }

  function row(x, o) {
    const li = el("li", "rw k-" + kindClass(x.kind) + (o.left <= 7 ? " soon" : "") + (o.left === 0 ? " today" : ""));
    const b = el("button", "rw-b"); b.type = "button";
    const cal = el("span", "cal");
    cal.append(el("span", "cal-m", `${o.dt.getMonth() + 1}月`), el("span", "cal-d", String(o.dt.getDate())), el("span", "cal-w", WD[o.dt.getDay()]));
    const mid = el("span", "rw-mid");
    mid.append(el("span", "rw-t", title(x)));
    const sub = [countText(x, o.y), x.memo].filter(Boolean).join("　");
    if (sub) mid.append(el("span", "rw-s", sub));
    const left = el("span", "rw-left");
    if (o.left <= 1) left.append(el("b", null, leftText(o.left)));
    else { left.append(el("small", null, "あと"), el("b", null, String(o.left)), el("small", null, "日")); }
    b.append(cal, mid, left);
    b.setAttribute("aria-label", `${title(x)}、${mdw(o.dt)}、${leftText(o.left)}${countText(x, o.y) ? "、" + countText(x, o.y) : ""}。直す`);
    if (x.id === flashId) b.classList.add("flash");
    b.addEventListener("click", () => openForm(x.id));
    li.append(b);
    if (x.todos.length) {
      const ul = el("ul", "todos");
      ul.setAttribute("aria-label", `${title(x)}の準備`);
      x.todos.forEach(t => {
        const tl = el("li");
        const lab = el("label", "td");
        const cb = el("input"); cb.type = "checkbox"; cb.checked = t.done === o.y;
        cb.addEventListener("change", () => {
          t.done = cb.checked ? o.y : 0; save();
          lab.classList.toggle("done", cb.checked);
          const p = li.querySelector(".td-p"); if (p) p.textContent = todoText(x, o.y);
          if ($("nextCard").dataset.id === x.id) renderNext(sorted());
        });
        lab.classList.toggle("done", cb.checked);
        lab.append(cb, el("span", null, t.t));
        tl.append(lab); ul.append(tl);
      });
      li.append(ul, el("p", "td-p", todoText(x, o.y)));
    }
    return li;
  }
  const kindClass = k => ({ "誕生日": "bd", "結婚記念日": "wd", "付き合った日": "lv", "命日": "mm", "うちに来た日": "pt" })[k] || "own";

  function renderYear() {
    const nodes = [];
    for (let m = 1; m <= 12; m++) {
      const xs = st.items.filter(x => x.m === m).sort((a, b) => a.d - b.d || a.added - b.added);
      const box = el("section", "mo" + (m === T.getMonth() + 1 ? " cur" : "") + (xs.length ? "" : " none"));
      box.setAttribute("aria-label", `${m}月`);
      box.append(el("h3", "mo-h", `${m}月`));
      if (!xs.length) box.append(el("p", "mo-0", "—"));
      else {
        const ul = el("ul");
        xs.forEach(x => {
          const li = el("li");
          const b = el("button", "mo-b k-" + kindClass(x.kind)); b.type = "button";
          b.append(el("span", "mo-d", `${x.d}日`), el("span", "mo-t", title(x)));
          b.setAttribute("aria-label", `${md(x)}、${title(x)}。直す`);
          b.addEventListener("click", () => openForm(x.id));
          li.append(b); ul.append(li);
        });
        box.append(ul);
      }
      nodes.push(box);
    }
    $("months").replaceChildren(...nodes);
  }

  function renderNotes() {
    const n = [];
    const has = k => st.items.some(x => x.kind === k && x.y);
    if (st.items.some(x => x.m === 2 && x.d === 29)) n.push("2月29日の記念日は、うるう年でない年は2月28日として数えています。");
    if (has("誕生日")) n.push("年齢は満年齢です。長寿のお祝いは数え年で祝う家もあります。");
    if (has("命日")) n.push("一周忌は亡くなって1年後、三回忌は2年後として出しています。法要の時期は宗派や地域で違うことがあります。");
    $("notes").hidden = !n.length;
    $("notes").textContent = n.join("\n");
  }

  function renderPicks(rows) {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["ギフト", "花"]);
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    const box = $("picks");
    if (!ok.length || !rows.length) { box.hidden = true; $("pickList").replaceChildren(); return; }
    $("pickList").replaceChildren(...ok.map(p => {
      const li = el("li", "pk");
      const a = el("a"); a.href = p.url; a.target = "_blank"; a.rel = "sponsored nofollow noopener noreferrer";
      a.append(el("span", "pk-pr", "PR"), el("span", "pk-t", line(p.title, 60)));
      if (typeof p.note === "string" && p.note.trim()) a.append(el("span", "pk-n", line(p.note, 80)));
      if (typeof p.shop === "string" && p.shop.trim()) a.append(el("span", "pk-s", line(p.shop, 20)));
      li.append(a); return li;
    }));
    box.hidden = false;
  }

  function render() {
    const rows = sorted();
    renderNext(rows);
    renderPicks(rows);
    const any = !!rows.length;
    $("empty").hidden = any;
    $("tabs").hidden = !any;
    $("addBtn").hidden = !any;
    $("sampleBar").hidden = !st.items.some(x => x.sample);
    document.querySelectorAll(".tab").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.tab === tab)));
    $("nearView").hidden = !any || tab !== "near";
    $("yearView").hidden = !any || tab !== "year";
    if (tab === "near") $("list").replaceChildren(...rows.map(r => row(r.x, r.o)));
    else renderYear();
    renderNotes();
    flashId = null;
  }

  // ---------- 追加・直す ----------
  let editId = null, kindSel = "誕生日", draft = [];
  const kindFc = window.FreeChoice({
    key: CK, set: "kind", label: "何の日", max: 20, placeholder: "入籍日、退院した日",
    builtins: () => KINDS.map(k => ({ value: k, label: k })),
    onChange: () => renderKinds(), onPick: v => { kindSel = v; renderKinds(); preview(); }
  });
  function chip(v, checked) {
    const l = el("label"); const r = el("input"); r.type = "radio"; r.name = "kind"; r.value = v; r.checked = checked;
    r.addEventListener("change", () => { kindSel = v; preview(); });
    l.append(r, el("span", null, v)); return l;
  }
  function renderKinds() {
    const own = kindFc.values();
    const nodes = KINDS.map(v => chip(v, v === kindSel));
    own.forEach(v => nodes.push(kindFc.wrap(chip(v, v === kindSel), v)));
    if (kindSel && !KINDS.includes(kindSel) && !own.includes(kindSel)) nodes.push(chip(kindSel, true));
    $("kindChips").replaceChildren(...nodes, kindFc.root);
  }
  $("fMonth").replaceChildren(...Array.from({ length: 12 }, (_, i) => { const o = el("option", null, String(i + 1)); o.value = String(i + 1); return o; }));
  function fillDays(keep) {
    const m = Number($("fMonth").value) || 1;
    const cur = keep || Number($("fDay").value) || 1;
    $("fDay").replaceChildren(...Array.from({ length: dim(m) }, (_, i) => { const o = el("option", null, String(i + 1)); o.value = String(i + 1); return o; }));
    $("fDay").value = String(Math.min(cur, dim(m)));
  }
  $("fMonth").addEventListener("change", () => { fillDays(); clearErr(); preview(); });
  $("fDay").addEventListener("change", () => { clearErr(); preview(); });
  $("fYear").addEventListener("input", () => { clearErr(); preview(); });
  $("fName").addEventListener("input", preview);
  function readYear() {
    const t = $("fYear").value.normalize("NFKC").trim();
    if (!t) return { y: null };
    if (!/^\d{4}$/.test(t)) return { bad: "年は4けたの西暦で入れてください（例：1965）。わからなければ空のままでかまいません。" };
    const y = Number(t);
    if (y < 1800 || y > TY + 10) return { bad: `年は1800〜${TY + 10}の間で入れてください。` };
    if (Number($("fMonth").value) === 2 && Number($("fDay").value) === 29 && !leap(y)) return { bad: `${y}年に2月29日はありません。年か日付を確かめてください。` };
    return { y };
  }
  function preview() {
    const x = { kind: kindSel || "記念日", name: line($("fName").value, 20), m: Number($("fMonth").value), d: Number($("fDay").value), y: readYear().y || null };
    if (!x.m || !x.d) { $("preview").textContent = ""; return; }
    const o = occ(x);
    $("preview").textContent = `${title(x)}は${mdw(o.dt)}、${leftText(o.left)}${countText(x, o.y) ? "。" + countText(x, o.y) : ""}`;
  }
  function clearErr() { $("err").textContent = ""; $("fYear").removeAttribute("aria-invalid"); }

  function renderDraft() {
    $("todoEdit").replaceChildren(...draft.map((t, i) => {
      const li = el("li");
      li.append(el("span", null, t.t));
      const x = el("button", "td-del", "×"); x.type = "button"; x.setAttribute("aria-label", `「${t.t}」を消す`);
      x.addEventListener("click", () => { draft.splice(i, 1); renderDraft(); $("todoIn").focus(); });
      li.append(x); return li;
    }));
  }
  function addTodo() {
    const t = line($("todoIn").value, 30);
    if (!t) { $("todoIn").focus(); return; }
    if (draft.length >= 20) return;
    draft.push({ id: uid(), t, done: 0 }); $("todoIn").value = ""; renderDraft(); $("todoIn").focus();
  }
  $("todoAddBtn").addEventListener("click", addTodo);
  $("todoIn").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); if (e.isComposing || e.keyCode === 229) return; addTodo(); } });

  function openForm(id) {
    editId = id || null;
    const r = id ? st.items.find(x => x.id === id) : null;
    $("dH").textContent = r ? "記念日を直す" : "記念日を追加";
    kindSel = r ? r.kind : "誕生日";
    $("fName").value = r ? r.name : "";
    $("fMonth").value = String(r ? r.m : T.getMonth() + 1); fillDays(r ? r.d : T.getDate());
    $("fYear").value = r && r.y ? String(r.y) : "";
    $("fMemo").value = r ? r.memo : "";
    draft = r ? r.todos.map(t => ({ ...t })) : []; $("todoIn").value = "";
    kindFc.close(); renderKinds(); renderDraft(); clearErr(); preview();
    $("delBtn").hidden = !r;
    $("dlg").showModal(); $("dlg").scrollTop = 0;
  }
  $("addBtn").addEventListener("click", () => openForm());
  $("firstAdd").addEventListener("click", () => openForm());
  $("cancelBtn").addEventListener("click", () => $("dlg").close());
  $("form").addEventListener("submit", e => {
    e.preventDefault();
    const yr = readYear();
    if (yr.bad) { $("err").textContent = yr.bad; $("fYear").setAttribute("aria-invalid", "true"); $("fYear").focus(); return; }
    if ($("todoIn").value.trim()) addTodo();
    const old = editId ? st.items.find(x => x.id === editId) : null;
    const snap = snapshot();
    const rec = cleanItem({ id: editId || uid(), kind: kindSel || "記念日", name: $("fName").value, m: Number($("fMonth").value), d: Number($("fDay").value), y: yr.y, todos: draft, memo: $("fMemo").value, added: old ? old.added : Date.now(), sample: old ? old.sample : false });
    if (!rec) return;
    if (old) st.items[st.items.indexOf(old)] = rec; else st.items.push(rec);
    save(); flashId = rec.id; $("dlg").close(); render();
    const o = occ(rec);
    toast(old ? "直しました。" : `${title(rec)}を追加しました。${leftText(o.left)}です。`, () => { restore(snap); render(); });
  });
  $("delBtn").addEventListener("click", () => {
    const r = st.items.find(x => x.id === editId); if (!r) return;
    const snap = snapshot(); st.items = st.items.filter(x => x !== r); save(); $("dlg").close(); render();
    toast(`${title(r)}を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot(); const base = Date.now();
    const plus = (n, age) => { const d = new Date(T); d.setDate(d.getDate() + n); return { m: d.getMonth() + 1, d: d.getDate(), y: d.getFullYear() - age }; };
    const a = plus(9, 70), b = plus(40, 10), c = plus(95, 6), d = plus(160, 8), e = plus(250, 4);
    [
      { kind: "誕生日", name: "母", ...a, todos: [{ t: "花屋に予約する" }, { t: "電話する" }], memo: "去年はカーネーションとお菓子" },
      { kind: "結婚記念日", name: "", ...b, todos: [{ t: "お店を予約する" }] },
      { kind: "命日", name: "祖父", ...c },
      { kind: "誕生日", name: "ゆい", ...d },
      { kind: "うちに来た日", name: "ねこのむぎ", ...e }
    ].forEach((x, i) => st.items.push(cleanItem({ ...x, y: x.m === 2 && x.d === 29 ? null : x.y, id: uid(), added: base + i, sample: true })));
    save(); render();
    toast("例を追加しました。押すと直せます。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot(); st.items = st.items.filter(x => !x.sample); save(); render();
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

  // ---------- ファイル ----------
  function download(text, type, name) {
    const u = URL.createObjectURL(new Blob([text], { type }));
    const a = el("a"); a.href = u; a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
  }
  const readCustom = () => { try { const o = JSON.parse(localStorage.getItem(CK) || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } };
  $("expBtn").addEventListener("click", () => {
    download(JSON.stringify({ app: "kinenbi", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1), "application/json", `kinenbi-${todayStr}.json`);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "kinenbi") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.items.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    const n = data.items.length;
    if (st.items.length && !confirm(`今の${st.items.length}件を、ファイルの${n}件と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object" && Array.isArray(custom.kind)) {
      try { localStorage.setItem(CK, JSON.stringify({ kind: custom.kind.filter(v => typeof v === "string").slice(0, 60) })); } catch (e) {}
    }
    kindFc.refresh(); render();
    $("moveMsg").textContent = `${n}件を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  // カレンダー用（iCalendar）。毎年くり返す終日の予定。2月29日は「2月の最後の日」としてくり返す。
  const icsEsc = s => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
  function fold(s) {
    const enc = new TextEncoder(); const out = []; let cur = "", n = 0, lim = 75;
    for (const ch of s) { const b = enc.encode(ch).length; if (n + b > lim) { out.push(cur); cur = " "; n = 1; lim = 75; } cur += ch; n += b; }
    out.push(cur); return out.join("\r\n");
  }
  $("icsBtn").addEventListener("click", () => {
    if (!st.items.length) { $("moveMsg").textContent = "記念日がまだありません。"; return; }
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//UBUGOE Lab//kinenbi//JA", "CALSCALE:GREGORIAN"];
    st.items.forEach(x => {
      const feb29 = x.m === 2 && x.d === 29;
      const sy = x.y || TY;
      const sd = feb29 ? (leap(sy) ? 29 : 28) : x.d;
      const end = new Date(sy, x.m - 1, sd + 1);
      L.push("BEGIN:VEVENT", `UID:${x.id}@kinenbi.lab.ubugoe.jp`, `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${sy}${pad(x.m)}${pad(sd)}`, `DTEND;VALUE=DATE:${end.getFullYear()}${pad(end.getMonth() + 1)}${pad(end.getDate())}`,
        feb29 ? "RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1" : "RRULE:FREQ=YEARLY",
        fold("SUMMARY:" + icsEsc(title(x))));
      if (x.memo) L.push(fold("DESCRIPTION:" + icsEsc(x.memo)));
      L.push("TRANSP:TRANSPARENT", "END:VEVENT");
    });
    L.push("END:VCALENDAR");
    download(L.join("\r\n") + "\r\n", "text/calendar", `kinenbi-${todayStr}.ics`);
    $("moveMsg").textContent = `${st.items.length}件の記念日をカレンダー用のファイルにしました。カレンダーのアプリで開くと取り込めます。`;
  });

  render();
})();
