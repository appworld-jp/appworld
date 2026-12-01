// 時間割 — 曜日×時限の時間割に、教室・先生・持ち物のメモ。今日と明日を大きく表示し、学期ごとに切り替える。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-jikanwari-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const WD = ["日", "月", "火", "水", "木", "金", "土"];
  const WD_ORDER = [1, 2, 3, 4, 5, 6, 0];
  const SUBJ = ["国語", "算数", "数学", "理科", "社会", "英語", "外国語", "音楽", "図工", "美術", "体育", "保健体育", "技術・家庭", "家庭科", "書写", "道徳", "総合", "学活", "生活"];
  const TONE = { 国語: 0, 書写: 0, 算数: 1, 数学: 1, 理科: 2, 社会: 3, 英語: 4, 外国語: 4, 音楽: 5, 図工: 6, 美術: 6, 体育: 7, 保健体育: 7, "技術・家庭": 8, 家庭科: 8, 道徳: 9, 総合: 9, 学活: 9, 生活: 2 };
  const NAMES = ["1学期", "2学期", "3学期", "前期", "後期"];
  const MAXP = 10;
  function tone(s) {
    if (Object.prototype.hasOwnProperty.call(TONE, s)) return "t" + TONE[s];
    let h = 0; for (const c of same(s)) h = (h * 31 + c.codePointAt(0)) >>> 0;
    return "t" + (h % 10);
  }
  const okTime = v => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : "";
  const mins = t => t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : null;
  const showTime = t => t ? t.replace(/^0/, "") : "";

  // ---------- 保存 ----------
  function cleanTerm(t) {
    if (!t || typeof t !== "object") return null;
    const name = str(t.name, 20);
    if (!name) return null;
    const days = Array.isArray(t.days) ? [...new Set(t.days.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))] : [];
    if (!days.length) return null;
    const periods = Number.isInteger(t.periods) && t.periods >= 1 && t.periods <= MAXP ? t.periods : 6;
    const times = [];
    for (let i = 0; i < MAXP; i++) { const x = Array.isArray(t.times) ? t.times[i] : null; times.push({ s: okTime(x && x.s), e: okTime(x && x.e) }); }
    const cells = {};
    if (t.cells && typeof t.cells === "object" && !Array.isArray(t.cells)) {
      Object.keys(t.cells).slice(0, 200).forEach(k => {
        const m = /^([0-6])-(\d{1,2})$/.exec(k); const c = t.cells[k];
        if (!m || Number(m[2]) < 1 || Number(m[2]) > MAXP || !c || typeof c !== "object") return;
        const subj = str(c.subj, 20); if (!subj) return;
        cells[k] = { subj, room: str(c.room, 20), teacher: str(c.teacher, 20), memo: str(c.memo, 40) };
      });
    }
    return { id: str(t.id, 24) || uid(), name, days: WD_ORDER.filter(d => days.includes(d)), periods, times, cells, sample: t.sample === true };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.terms)) return null;
    const terms = raw.terms.slice(0, 30).map(cleanTerm).filter(Boolean);
    const ids = new Set(); terms.forEach(t => { while (ids.has(t.id)) t.id = uid(); ids.add(t.id); });
    const items = {};
    if (raw.items && typeof raw.items === "object" && !Array.isArray(raw.items)) Object.keys(raw.items).slice(0, 100).forEach(k => { const kk = str(k, 20), v = str(raw.items[k], 60); if (kk && v) items[kk] = v; });
    const cur = terms.some(t => t.id === raw.cur) ? raw.cur : (terms[0] ? terms[0].id : "");
    return { v: 1, cur, terms, items };
  }
  const blank = () => ({ v: 1, cur: "", terms: [], items: {} });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = blank();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || blank(); save(); };
  const term = () => st.terms.find(t => t.id === st.cur) || null;

  let tab = "day";
  try { const t = localStorage.getItem(KEY + ".tab"); if (["day", "week", "subj", "set"].includes(t)) tab = t; } catch (e) {}

  // ---------- 持ち物 ----------
  const splitItems = s => String(s || "").split(/[、,，・\/／\s]+/).map(x => x.trim()).filter(Boolean);
  function itemsFor(t, d) {
    const out = [], seen = new Set();
    const push = (x, from) => { const k = same(x); if (!seen.has(k)) { seen.add(k); out.push({ x, from }); } };
    for (let p = 1; p <= t.periods; p++) {
      const c = t.cells[`${d}-${p}`]; if (!c) continue;
      splitItems(st.items[c.subj]).forEach(x => push(x, c.subj));
      splitItems(c.memo).forEach(x => push(x, `${p}時間目`));
    }
    return out;
  }

  // ---------- 今日・明日 ----------
  function nextSchoolDay(t, from) {
    for (let i = 1; i <= 7; i++) { const d = new Date(from); d.setDate(d.getDate() + i); if (t.days.includes(d.getDay())) return { date: d, diff: i }; }
    return null;
  }
  const dateLabel = d => `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`;
  function lessonsOf(t, d) {
    const out = [];
    for (let p = 1; p <= t.periods; p++) out.push({ p, c: t.cells[`${d}-${p}`] || null, tm: t.times[p - 1] });
    let last = out.length; while (last > 0 && !out[last - 1].c) last--;
    return out.slice(0, last);
  }
  function dayCard(t, date, title, isToday) {
    const d = date.getDay();
    const card = el("article", "day" + (isToday ? " is-today" : ""));
    const h = el("h2", "day-h");
    h.append(el("span", "day-t", title), el("span", "day-d", dateLabel(date)));
    card.append(h);
    if (!t.days.includes(d)) {
      card.append(el("p", "day-off", "今日は授業がありません。"));
      return card;
    }
    const ls = lessonsOf(t, d);
    if (!ls.length) {
      const p = el("p", "day-off", `${WD[d]}曜日はまだ空です。`);
      const b = el("button", "link", "表に入れる"); b.type = "button"; b.addEventListener("click", () => setTab("week"));
      p.append(" ", b); card.append(p);
      return card;
    }
    let nowP = 0, nextP = 0;
    if (isToday) {
      const n = new Date(); const m = n.getHours() * 60 + n.getMinutes();
      ls.forEach(l => {
        const s = mins(l.tm.s), e = mins(l.tm.e);
        if (s != null && e != null && m >= s && m < e) nowP = l.p;
        if (!nextP && s != null && m < s) nextP = l.p;
      });
      if (nowP) nextP = 0;
    }
    const ol = el("ol", "lessons");
    ls.forEach(l => {
      const li = el("li", "ls" + (l.c ? " " + tone(l.c.subj) : " free") + (l.p === nowP ? " now" : "") + (l.p === nextP ? " next" : ""));
      const num = el("span", "ls-n"); num.append(el("b", null, String(l.p)));
      if (l.tm.s) num.append(el("small", null, showTime(l.tm.s)));
      li.append(num);
      const body = el("div", "ls-b");
      body.append(el("span", "ls-s", l.c ? l.c.subj : "空き"));
      if (l.c) {
        const meta = [l.c.room, l.c.teacher].filter(Boolean).join("・");
        if (meta) body.append(el("span", "ls-m", meta));
        if (l.c.memo) body.append(el("span", "ls-memo", l.c.memo));
      }
      li.append(body);
      if (l.p === nowP) li.append(el("span", "ls-badge", "いま"));
      else if (l.p === nextP) li.append(el("span", "ls-badge", "つぎ"));
      const b = el("button", "ls-edit"); b.type = "button";
      b.setAttribute("aria-label", `${WD[d]}曜 ${l.p}時間目を直す`);
      b.addEventListener("click", () => openCell(d, l.p));
      li.append(b);
      ol.append(li);
    });
    card.append(ol);
    const its = itemsFor(t, d);
    const box = el("div", "bring");
    box.append(el("h3", "bring-h", "持ち物"));
    if (its.length) {
      const ul = el("ul", "bring-l");
      its.forEach(i => { const x = el("li"); x.append(el("span", null, i.x), el("small", null, i.from)); ul.append(x); });
      box.append(ul);
    } else box.append(el("p", "bring-e", "教科のタブで「いつもの持ち物」を入れると、ここにまとめて出ます。"));
    const cp = el("button", "btn ghost small", "時間割と持ち物をコピー"); cp.type = "button";
    cp.addEventListener("click", () => copyDay(t, date, ls, its, cp));
    box.append(cp);
    card.append(box);
    return card;
  }
  async function copyDay(t, date, ls, its, btn) {
    const lines = [`${dateLabel(date)}の時間割`];
    ls.forEach(l => lines.push(`${l.p} ${l.c ? l.c.subj + (l.c.room ? `（${l.c.room}）` : "") : "空き"}`));
    if (its.length) lines.push(`持ち物：${its.map(i => i.x).join("、")}`);
    const text = lines.join("\n");
    let ok = false;
    try { if (navigator.clipboard) { await navigator.clipboard.writeText(text); ok = true; } } catch (e) { ok = false; }
    toast(ok ? "コピーしました。" : "コピーできませんでした。表を長押しして選んでください。");
    if (ok) { btn.textContent = "コピーしました"; setTimeout(() => { btn.textContent = "時間割と持ち物をコピー"; }, 2000); }
  }
  function renderDay(t) {
    const hasAny = Object.keys(t.cells).length > 0;
    $("dayEmpty").hidden = hasAny;
    if (!hasAny) { $("days").replaceChildren(); $("picks").hidden = true; return; }
    const now = new Date(); now.setHours(0, 0, 0, 0);
    const nx = nextSchoolDay(t, now);
    const cards = [dayCard(t, now, "今日", true)];
    if (nx) cards.push(dayCard(t, nx.date, nx.diff === 1 ? "明日" : `次の授業日（${nx.diff}日後）`, false));
    $("days").replaceChildren(...cards);
    renderPicks();
  }

  // ---------- 紹介枠 ----------
  function renderPicks() {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["文房具"]);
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

  // ---------- 1週間 ----------
  function renderWeek(t) {
    const g = $("grid"); const today = new Date().getDay();
    const thead = el("thead"); const hr = el("tr");
    const corner = el("th", "g-c"); corner.append(el("span", "sr", "時限")); hr.append(corner);
    t.days.forEach(d => { const th = el("th", "g-d" + (d === today ? " is-today" : ""), WD[d]); th.scope = "col"; if (d === today) th.setAttribute("aria-label", `${WD[d]}（今日）`); hr.append(th); });
    thead.append(hr);
    const tb = el("tbody");
    for (let p = 1; p <= t.periods; p++) {
      const tr = el("tr");
      const th = el("th", "g-p"); th.scope = "row"; th.append(el("b", null, String(p)));
      const tm = t.times[p - 1]; if (tm.s) th.append(el("small", null, showTime(tm.s)));
      tr.append(th);
      t.days.forEach(d => {
        const c = t.cells[`${d}-${p}`];
        const td = el("td", d === today ? "is-today" : null);
        const b = el("button", "g-cell" + (c ? " " + tone(c.subj) : " empty")); b.type = "button";
        if (c) {
          b.append(el("span", "g-s", c.subj));
          if (c.room) b.append(el("span", "g-r", c.room));
          if (c.memo) b.append(el("span", "g-dot"));
          b.setAttribute("aria-label", `${WD[d]}曜 ${p}時間目 ${c.subj}${c.room ? "、" + c.room : ""}${c.memo ? "、メモあり" : ""}`);
        } else { b.append(el("span", "g-plus", "＋")); b.setAttribute("aria-label", `${WD[d]}曜 ${p}時間目に入れる`); }
        b.addEventListener("click", () => openCell(d, p));
        td.append(b); tr.append(td);
      });
      tb.append(tr);
    }
    g.className = "grid n" + t.days.length;
    g.replaceChildren(thead, tb);
  }

  // ---------- 教科 ----------
  function renderSubj(t) {
    const count = new Map();
    Object.values(t.cells).forEach(c => count.set(c.subj, (count.get(c.subj) || 0) + 1));
    const names = [...count.keys()];
    Object.keys(st.items).forEach(k => { if (!names.includes(k)) names.push(k); });
    const order = s => { const i = SUBJ.indexOf(s); return i < 0 ? 100 : i; };
    names.sort((a, b) => order(a) - order(b) || (count.get(b) || 0) - (count.get(a) || 0) || a.localeCompare(b, "ja"));
    $("subjEmpty").hidden = !!names.length;
    $("subjList").replaceChildren(...names.map(n => {
      const li = el("li", "sj " + tone(n));
      const top = el("div", "sj-top");
      top.append(el("span", "sj-sw"), el("span", "sj-n", n), el("span", "sj-c", count.get(n) ? `週${count.get(n)}回` : "この時間割にはなし"));
      const lab = el("label", "field");
      lab.append(el("span", null, "いつもの持ち物"));
      const inp = el("input"); inp.type = "text"; inp.maxLength = 60; inp.autocomplete = "off"; inp.value = st.items[n] || "";
      inp.placeholder = n === "体育" || n === "保健体育" ? "体操服、赤白帽" : n === "音楽" ? "リコーダー" : n === "図工" || n === "美術" ? "絵の具セット" : "ノート、教科書";
      inp.addEventListener("change", () => {
        const v = str(inp.value, 60); inp.value = v;
        if (v) st.items[n] = v; else delete st.items[n];
        save();
        $("subjMsg").textContent = v ? `${n}の持ち物を保存しました。` : `${n}の持ち物を空にしました。`;
        if (!v && !count.get(n)) renderSubj(t);
      });
      lab.append(inp);
      li.append(top, lab);
      return li;
    }));
  }

  // ---------- 設定 ----------
  function renderSet(t) {
    $("setTermH").textContent = t.name;
    $("setTermSub").textContent = `${t.days.map(d => WD[d]).join("・")}　${t.periods}時間目まで`;
    const rows = [];
    for (let p = 1; p <= t.periods; p++) {
      const tm = t.times[p - 1];
      const r = el("div", "tr");
      r.append(el("span", "tr-n", `${p}時間目`));
      const mk = (v, lbl, k) => { const i = el("input"); i.type = "time"; i.value = v; i.dataset.p = String(p); i.dataset.k = k; i.setAttribute("aria-label", `${p}時間目の${lbl}`); return i; };
      r.append(mk(tm.s, "始まり", "s"), el("span", "tr-sep", "〜"), mk(tm.e, "終わり", "e"));
      rows.push(r);
    }
    $("timeRows").replaceChildren(...rows);
    $("timeErr").textContent = "";
  }
  $("timeForm").addEventListener("submit", e => {
    e.preventDefault();
    const t = term(); if (!t) return;
    const next = t.times.map(x => ({ ...x }));
    let bad = null;
    $("timeRows").querySelectorAll("input").forEach(i => { next[Number(i.dataset.p) - 1][i.dataset.k] = okTime(i.value); i.removeAttribute("aria-invalid"); });
    for (let p = 1; p <= t.periods && !bad; p++) {
      const x = next[p - 1];
      if (x.s && x.e && mins(x.e) <= mins(x.s)) bad = [p, "e", `${p}時間目の終わりを、始まりより後にしてください。`];
    }
    if (bad) {
      $("timeErr").textContent = bad[2];
      const i = $("timeRows").querySelector(`input[data-p="${bad[0]}"][data-k="${bad[1]}"]`); if (i) { i.setAttribute("aria-invalid", "true"); i.focus(); }
      return;
    }
    const snap = snapshot();
    t.times = next; save(); render();
    toast("授業の時間を保存しました。", () => { restore(snap); render(); });
  });

  // ---------- 表示 ----------
  document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => setTab(b.dataset.tab)));
  function setTab(t) {
    tab = t; try { localStorage.setItem(KEY + ".tab", t); } catch (e) {}
    render();
  }
  $("goWeek").addEventListener("click", () => setTab("week"));

  function renderTerms() {
    $("termList").replaceChildren(...st.terms.map(t => {
      const b = el("button", "term", t.name); b.type = "button";
      b.setAttribute("aria-pressed", String(t.id === st.cur));
      b.addEventListener("click", () => {
        if (t.id === st.cur) { openTerm(t); return; }
        st.cur = t.id; save(); render(); toast(`「${t.name}」に切り替えました。`);
      });
      return b;
    }));
    const a = $("termList").querySelector('[aria-pressed="true"]');
    if (a && a.scrollIntoView) a.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function render() {
    const t = term();
    $("first").hidden = !!t; $("main").hidden = !t;
    if (!t) return;
    document.querySelectorAll(".tab").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.tab === tab)));
    $("sampleBar").hidden = !st.terms.some(x => x.sample);
    renderTerms();
    ["day", "week", "subj", "set"].forEach(k => { $(k + "View").hidden = tab !== k; });
    if (tab === "day") renderDay(t); else if (tab === "week") renderWeek(t); else if (tab === "subj") renderSubj(t); else renderSet(t);
  }
  setInterval(() => { if (tab === "day" && term() && !document.hidden && !$("cDlg").open) renderDay(term()); }, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && tab === "day" && term()) renderDay(term()); });

  // ---------- マスの入力 ----------
  let cd = 0, cp = 1, subjSel = "";
  const subjFc = window.FreeChoice({
    key: CK, set: "subj", label: "教科", max: 20, placeholder: "プログラミング",
    builtins: () => SUBJ.map(k => ({ value: k, label: k })),
    onChange: () => renderSubjChips(), onPick: v => { subjSel = v; $("cErr").textContent = ""; renderSubjChips(); itemsNote(); }
  });
  function chip(name, v, checked, onClick, cls) {
    const l = el("label", cls); const r = el("input"); r.type = "radio"; r.name = name; r.value = v; r.checked = checked;
    r.addEventListener("click", onClick);
    l.append(r, el("span", null, v)); return l;
  }
  function chipSet(box, fc, builtins, sel, name, set, toneOf) {
    const c = v => chip(name, v, v === sel(), e => { if (sel() === v) { set(""); e.target.checked = false; } else set(v); }, toneOf ? toneOf(v) : null);
    const own = fc.values();
    const nodes = builtins.map(c);
    own.forEach(v => nodes.push(fc.wrap(c(v), v)));
    if (sel() && !builtins.includes(sel()) && !own.includes(sel())) nodes.push(c(sel()));
    box.replaceChildren(...nodes, fc.root);
  }
  function renderSubjChips() { chipSet($("subjChips"), subjFc, SUBJ, () => subjSel, "subj", v => { subjSel = v; $("cErr").textContent = ""; itemsNote(); }, tone); }
  function itemsNote() { $("cItems").textContent = subjSel && st.items[subjSel] ? `${subjSel}のいつもの持ち物：${st.items[subjSel]}` : ""; }
  function openCell(d, p) {
    const t = term(); if (!t) return;
    cd = d; cp = p;
    const c = t.cells[`${d}-${p}`];
    $("cH").textContent = `${WD[d]}曜 ${p}時間目`;
    subjSel = c ? c.subj : "";
    $("cRoom").value = c ? c.room : ""; $("cTeacher").value = c ? c.teacher : ""; $("cMemo").value = c ? c.memo : "";
    $("cErr").textContent = ""; $("cClear").hidden = !c;
    $("cNext").hidden = !nextSlot(t, d, p);
    subjFc.close(); renderSubjChips(); itemsNote();
    $("cDlg").showModal();
    const first = $("subjChips").querySelector("input:checked") || $("subjChips").querySelector("input");
    if (first) first.focus();
  }
  function nextSlot(t, d, p) {
    if (p < t.periods) return [d, p + 1];
    const i = t.days.indexOf(d);
    return i >= 0 && i < t.days.length - 1 ? [t.days[i + 1], 1] : null;
  }
  function saveCell() {
    const t = term(); if (!t) return false;
    if (!subjSel) { $("cErr").textContent = "教科を選ぶか、「＋ 自分で入力」で入れてください。"; return false; }
    const k = `${cd}-${cp}`; const before = t.cells[k] ? { ...t.cells[k] } : null;
    t.cells[k] = { subj: subjSel, room: str($("cRoom").value, 20), teacher: str($("cTeacher").value, 20), memo: str($("cMemo").value, 40) };
    t.sample = false;
    save();
    return before;
  }
  $("cForm").addEventListener("submit", e => {
    e.preventDefault();
    if (saveCell() === false) return;
    $("cDlg").close(); render();
  });
  $("cNext").addEventListener("click", () => {
    if (saveCell() === false) return;
    const t = term(); const n = nextSlot(t, cd, cp);
    render();
    if (n) { $("cDlg").close(); openCell(n[0], n[1]); }
  });
  $("cCancel").addEventListener("click", () => $("cDlg").close());
  $("cClear").addEventListener("click", () => {
    const t = term(); if (!t) return;
    const snap = snapshot(); const k = `${cd}-${cp}`; const name = t.cells[k] ? t.cells[k].subj : "";
    delete t.cells[k]; save(); $("cDlg").close(); render();
    toast(`${WD[cd]}曜 ${cp}時間目（${name}）を空きにしました。`, () => { restore(snap); render(); });
  });

  // ---------- 時間割の作成・編集 ----------
  let editId = null, nameSel = "";
  const nameFc = window.FreeChoice({
    key: CK, set: "term", label: "名前", max: 20, placeholder: "はると 2学期",
    builtins: () => NAMES.map(k => ({ value: k, label: k })),
    onChange: () => renderNameChips(), onPick: v => { nameSel = v; $("tErr").textContent = ""; renderNameChips(); }
  });
  function renderNameChips() { chipSet($("nameChips"), nameFc, NAMES, () => nameSel, "tname", v => { nameSel = v; $("tErr").textContent = ""; }); }
  function guessName() {
    const m = new Date().getMonth() + 1;
    const n = m >= 4 && m <= 8 ? "1学期" : m >= 9 ? "2学期" : "3学期";
    return st.terms.some(t => same(t.name) === same(n)) ? "" : n;
  }
  function openTerm(t) {
    editId = t ? t.id : null;
    nameSel = t ? t.name : guessName();
    $("tH").textContent = t ? "時間割を直す" : "時間割を作る";
    $("tSave").textContent = t ? "保存" : "作る";
    const days = t ? t.days : [1, 2, 3, 4, 5];
    $("wdBox").replaceChildren(...WD_ORDER.map(d => {
      const l = el("label"); const c = el("input"); c.type = "checkbox"; c.value = String(d); c.checked = days.includes(d);
      l.append(c, el("span", null, WD[d])); return l;
    }));
    const per = $("tPeriods");
    per.replaceChildren(...Array.from({ length: MAXP }, (_, i) => { const o = el("option", null, `${i + 1}時間目まで`); o.value = String(i + 1); return o; }));
    per.value = String(t ? t.periods : 6);
    const others = st.terms.filter(x => !t);
    $("tCopyF").hidden = !others.length;
    const cs = $("tCopy");
    const none = el("option", null, "写さない（空の表から）"); none.value = "";
    cs.replaceChildren(none, ...others.map(x => { const o = el("option", null, `「${x.name}」の表と時間を写す`); o.value = x.id; return o; }));
    cs.value = others.length && term() ? term().id : "";
    $("tDel").hidden = !t;
    $("tErr").textContent = "";
    nameFc.close(); renderNameChips();
    $("tDlg").showModal();
  }
  $("termAdd").addEventListener("click", () => openTerm(null));
  $("startBtn").addEventListener("click", () => openTerm(null));
  $("editTerm").addEventListener("click", () => { const t = term(); if (t) openTerm(t); });
  $("tCancel").addEventListener("click", () => $("tDlg").close());
  $("tForm").addEventListener("submit", e => {
    e.preventDefault();
    const name = str(nameSel, 20);
    const days = [...$("wdBox").querySelectorAll("input:checked")].map(c => Number(c.value));
    const periods = Number($("tPeriods").value);
    if (!name) { $("tErr").textContent = "名前を選ぶか、「＋ 自分で入力」で入れてください。"; return; }
    if (st.terms.some(t => t.id !== editId && same(t.name) === same(name))) { $("tErr").textContent = `「${name}」はもうあります。ほかの名前にしてください。`; return; }
    if (!days.length) { $("tErr").textContent = "授業のある曜日を1つ以上選んでください。"; const c = $("wdBox").querySelector("input"); if (c) c.focus(); return; }
    const snap = snapshot();
    if (editId) {
      const t = st.terms.find(x => x.id === editId); if (!t) return;
      const lost = Object.keys(t.cells).filter(k => { const [d, p] = k.split("-").map(Number); return !days.includes(d) || p > periods; });
      if (lost.length && !confirm(`減らした曜日・時限にある${lost.length}コマが消えます。保存しますか？`)) return;
      lost.forEach(k => delete t.cells[k]);
      t.name = name; t.days = WD_ORDER.filter(d => days.includes(d)); t.periods = periods;
      save(); $("tDlg").close(); render();
      toast("時間割を保存しました。", () => { restore(snap); render(); });
    } else {
      const src = st.terms.find(x => x.id === $("tCopy").value);
      const t = cleanTerm({ id: uid(), name, days, periods, times: src ? src.times : [], cells: {} });
      if (src) Object.keys(src.cells).forEach(k => { const [d, p] = k.split("-").map(Number); if (days.includes(d) && p <= periods) t.cells[k] = { ...src.cells[k] }; });
      st.terms.push(t); st.cur = t.id; save(); $("tDlg").close();
      if (!Object.keys(t.cells).length) tab = "week";
      render();
      toast(`「${name}」を作りました。`, () => { restore(snap); render(); });
    }
  });
  $("tDel").addEventListener("click", () => {
    const t = st.terms.find(x => x.id === editId); if (!t) return;
    const n = Object.keys(t.cells).length;
    if (n && !confirm(`「${t.name}」（${n}コマ）を削除しますか？`)) return;
    const snap = snapshot();
    st.terms = st.terms.filter(x => x.id !== t.id);
    if (st.cur === t.id) st.cur = st.terms[0] ? st.terms[0].id : "";
    save(); $("tDlg").close(); render();
    toast(`「${t.name}」を削除しました。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  function sample() {
    const W = {
      1: ["国語", "算数", "社会", "体育", "理科", "学活"],
      2: ["算数", "国語", "音楽", "理科", "図工", "図工"],
      3: ["国語", "算数", "外国語", "社会", "体育"],
      4: ["算数", "国語", "理科", "書写", "社会", "総合"],
      5: ["国語", "算数", "音楽", "体育", "道徳", "総合"]
    };
    const ROOM = { 音楽: "音楽室", 理科: "理科室", 図工: "図工室", 体育: "体育館", 外国語: "多目的室" };
    const cells = {};
    Object.keys(W).forEach(d => W[d].forEach((s, i) => { cells[`${d}-${i + 1}`] = { subj: s, room: ROOM[s] || "", teacher: s === "外国語" ? "ブラウン先生" : "", memo: "" }; }));
    cells["2-3"].memo = "リコーダー"; cells["4-4"].memo = "習字道具"; cells["3-4"].memo = "地図帳";
    const times = [["08:45", "09:30"], ["09:35", "10:20"], ["10:40", "11:25"], ["11:30", "12:15"], ["13:35", "14:20"], ["14:25", "15:10"]].map(([s, e]) => ({ s, e }));
    return cleanTerm({ id: uid(), name: "例：4年2組", days: [1, 2, 3, 4, 5], periods: 6, times, cells, sample: true });
  }
  $("sampleBtn").addEventListener("click", () => {
    const t = sample(); st.terms.push(t); st.cur = t.id;
    if (!st.items["体育"]) st.items["体育"] = "体操服、赤白帽";
    if (!st.items["図工"]) st.items["図工"] = "絵の具セット";
    save(); tab = "day"; render();
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    st.terms = st.terms.filter(t => !t.sample);
    if (!st.terms.some(t => t.id === st.cur)) st.cur = st.terms[0] ? st.terms[0].id : "";
    if (!st.terms.length) st.items = {};
    save(); render();
    toast("例を消しました。", () => { restore(snap); render(); });
  });

  // ---------- お知らせ ----------
  let toastTimer = 0, undoFn = null;
  function toast(msg, undo) {
    undoFn = undo || null;
    $("toastMsg").textContent = msg;
    $("toastUndo").hidden = !undo; $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $("toast").hidden = true; undoFn = null; }, 6000);
  }
  $("toastUndo").addEventListener("click", () => { if (undoFn) undoFn(); undoFn = null; $("toast").hidden = true; });

  // ---------- 引っ越し ----------
  const readCustom = () => { try { const o = JSON.parse(localStorage.getItem(CK) || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } };
  $("expBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ app: "jikanwari", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `jikanwari-${ymd(new Date())}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "jikanwari") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.terms.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    const n = data.terms.length;
    if (st.terms.length && !confirm(`今の時間割を、ファイルの${n}つと置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {};
      ["subj", "term"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    subjFc.refresh(); nameFc.refresh(); render();
    $("moveMsg").textContent = `時間割${n}つを読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  render();
})();
