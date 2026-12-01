// 受験の予定帳 — 学校ごとの出願・試験・合格発表・入学手続きの日付を、1本の予定とカレンダーに並べる。
// 締め切りが近い物、同じ日に重なる予定、第一志望の発表より前に来る手続きの締め切りを知らせる。学校の日程は持たない。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-juken-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const isYmd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(parseYmd(s)) === s;
  const isTime = s => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const WD = "日月火水木金土";
  const md = s => { const d = parseYmd(s); return `${d.getMonth() + 1}月${d.getDate()}日`; };
  const mdw = s => `${md(s)}（${WD[parseYmd(s).getDay()]}）`;
  const dayNum = s => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  let today = ymd(new Date());
  const left = s => dayNum(s) - dayNum(today);
  const leftText = n => n === 0 ? "今日" : n === 1 ? "明日" : `あと${n}日`;
  const COLORS = 8;

  // 日程の種類。自分で入れた種類は "c:名前" で持つ。
  const TYPES = {
    apply: { label: "出願", main: "締め切り", from: "受付開始", entry: "出願の締め切り", fromEntry: "出願の受付開始", done: "出願した", deadline: true },
    exam: { label: "試験", main: "試験日", entry: "試験", done: "受けた" },
    result: { label: "合格発表", main: "発表日", entry: "合格発表", done: "確かめた" },
    pay: { label: "入学手続き（入学金）", main: "締め切り", from: "開始", entry: "入学手続きの締め切り", fromEntry: "入学手続きの開始", done: "手続きした", deadline: true }
  };
  const TYPE_KEYS = Object.keys(TYPES);
  function typeInfo(t) {
    if (TYPES[t]) return TYPES[t];
    const name = t.slice(2);
    return { label: name, main: "日付", from: "はじまり（期間のとき）", entry: name, fromEntry: `${name}（はじまり）`, done: "済み", custom: true };
  }
  const isType = t => typeof t === "string" && (TYPES[t] || (/^c:/.test(t) && str(t.slice(2), 20)));
  const RANKS = ["第一志望", "第二志望", "第三志望", "併願"];
  const rankIdx = r => { const i = RANKS.indexOf(r); return i < 0 ? 99 : i; };

  // ---------- 保存 ----------
  function cleanEv(e) {
    if (!e || typeof e !== "object" || !isType(e.type) || !isYmd(e.date)) return null;
    const type = TYPES[e.type] ? e.type : "c:" + str(e.type.slice(2), 20);
    const info = typeInfo(type);
    let from = info.from && isYmd(e.from) && e.from < e.date ? e.from : "";
    return { id: str(e.id, 24) || uid(), type, date: e.date, from, time: isTime(e.time) ? e.time : "", memo: str(e.memo, 40), done: e.done === true };
  }
  function cleanSchool(s) {
    if (!s || typeof s !== "object") return null;
    const name = str(s.name, 24); if (!name) return null;
    const evs = Array.isArray(s.events) ? s.events.slice(0, 40).map(cleanEv).filter(Boolean) : [];
    return { id: str(s.id, 24) || uid(), name, rank: str(s.rank, 20), color: Number.isInteger(s.color) && s.color >= 0 && s.color < COLORS ? s.color : 0, memo: str(s.memo, 60), events: evs, sample: s.sample === true };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.schools)) return null;
    return { v: 1, schools: raw.schools.slice(0, 60).map(cleanSchool).filter(Boolean) };
  }
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = { v: 1, schools: [] };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || { v: 1, schools: [] }; save(); };
  const findSchool = id => st.schools.find(x => x.id === id);

  // ---------- 計算 ----------
  // 予定の1行：日程の本体（締め切り・試験日など）と、期間のはじまり
  function entries() {
    const out = [];
    st.schools.forEach(s => s.events.forEach(ev => {
      const info = typeInfo(ev.type);
      out.push({ date: ev.date, s, ev, info, main: true, label: info.entry });
      if (ev.from) out.push({ date: ev.from, s, ev, info, main: false, label: info.fromEntry });
    }));
    return out.sort((a, b) => a.date.localeCompare(b.date) || (b.main - a.main) || (a.ev.time || "99").localeCompare(b.ev.time || "99") || rankIdx(a.s.rank) - rankIdx(b.s.rank));
  }
  // 同じ日に2校以上の予定がある日。試験どうしが重なると clash。
  function overlaps(list) {
    const by = new Map();
    list.filter(x => x.main).forEach(x => { if (!by.has(x.date)) by.set(x.date, []); by.get(x.date).push(x); });
    const res = new Map();
    by.forEach((xs, d) => {
      const schools = [...new Set(xs.map(x => x.s))];
      if (schools.length < 2) return;
      const examSchools = [...new Set(xs.filter(x => x.ev.type === "exam").map(x => x.s))];
      res.set(d, { schools, clash: examSchools.length >= 2, examSchools });
    });
    return res;
  }
  function alerts(list, ov) {
    const out = [];
    list.forEach(x => {
      if (!x.main || !x.info.deadline || x.ev.done) return;
      const n = left(x.date);
      const when = `${mdw(x.date)}${x.ev.time ? " " + x.ev.time : ""}`;
      if (n < 0 && n >= -30) out.push({ lv: "bad", sort: n, t: `${x.s.name}：${x.label}を過ぎています`, d: `${when}。済んでいたら「${x.info.done}」を押してください。`, x });
      else if (n >= 0 && n <= 7) out.push({ lv: n <= 2 ? "bad" : "warn", sort: n, t: `${x.s.name}：${x.label}まで${n === 0 ? "、今日です" : n === 1 ? "、明日です" : n + "日"}`, d: when + (x.ev.memo ? `　${x.ev.memo}` : ""), x });
    });
    ov.forEach((o, d) => {
      if (d < today) return;
      const names = o.schools.map(s => s.name).join("、");
      if (o.clash) out.push({ lv: "bad", sort: 100 + left(d), t: `${mdw(d)}は試験が重なっています`, d: `${o.examSchools.map(s => s.name).join("と")}。どちらを受けるか決めておきましょう。`, date: d });
      else out.push({ lv: "info", sort: 200 + left(d), t: `${mdw(d)}は予定が重なっています`, d: names, date: d });
    });
    // 志望の高い学校の合格発表より前に、ほかの学校の入学手続きの締め切りが来る
    const results = list.filter(x => x.main && x.ev.type === "result").sort((a, b) => rankIdx(a.s.rank) - rankIdx(b.s.rank));
    list.forEach(x => {
      if (!x.main || x.ev.type !== "pay" || x.ev.done || x.date < today) return;
      results.filter(r => r.s !== x.s && rankIdx(r.s.rank) < rankIdx(x.s.rank) && r.date > x.date).slice(0, 1).forEach(r => {
        out.push({ lv: "warn", sort: 300 + left(x.date), t: `${x.s.name}の手続きの締め切りは、${r.s.name}の発表より前です`, d: `手続きの締め切り ${mdw(x.date)}、${r.s.rank}の発表 ${mdw(r.date)}。入学金を払うかどうか、前もって家族で決めておくと安心です。`, x });
      });
    });
    return out.sort((a, b) => a.sort - b.sort).slice(0, 12);
  }

  // ---------- 表示 ----------
  let tab = "list", calY = 0, calM = 0, selDate = "", calSet = false;
  function dot(s) { const i = el("i", `dot c${s.color}`); i.setAttribute("aria-hidden", "true"); return i; }
  function entryRow(x, ov, opts) {
    const li = el("li", `ent c${x.s.color}${x.main ? "" : " from"}${x.ev.done && x.main ? " done" : ""}`);
    if (x.main && x.info.deadline && !x.ev.done) { const n = left(x.date); if (n >= 0 && n <= 7) li.classList.add("soon"); else if (n < 0) li.classList.add("over"); }
    if (x.main && x.ev.type === "exam") li.classList.add("exam");
    const body = el("div", "ent-b");
    const top = el("p", "ent-t");
    top.append(el("span", "ent-l", x.label));
    if (x.ev.time && x.main) top.append(el("span", "ent-time", x.info.deadline ? `${x.ev.time}まで` : x.ev.time));
    if (opts && opts.showDate) top.prepend(el("span", "ent-date", mdw(x.date)));
    const nm = el("button", "ent-s", x.s.name); nm.type = "button";
    nm.setAttribute("aria-label", `${x.s.name}（編集）`);
    nm.addEventListener("click", () => openEdit(x.s.id));
    const sub = el("p", "ent-sub"); sub.append(dot(x.s), nm);
    if (x.s.rank) sub.append(el("span", "rank", x.s.rank));
    body.append(top, sub);
    if (x.ev.memo && x.main) body.append(el("p", "ent-memo", x.ev.memo));
    if (x.main && x.info.deadline && !x.ev.done) { const n = left(x.date); if (n >= 0 && n <= 7) body.append(el("p", "ent-left", leftText(n))); }
    li.append(body);
    if (x.main) {
      const b = el("button", "done-b", x.ev.done ? `✓ ${x.info.done}` : x.info.done); b.type = "button";
      b.setAttribute("aria-pressed", String(x.ev.done));
      b.setAttribute("aria-label", `${x.s.name}の${x.label}：${x.info.done}`);
      b.addEventListener("click", () => { x.ev.done = !x.ev.done; save(); render(); });
      li.append(b);
    }
    return li;
  }
  function renderNext(list) {
    const up = list.filter(x => x.main && x.date >= today && !x.ev.done);
    const pick = up.find(x => x.ev.type === "exam") || up.find(x => x.info.deadline) || up[0];
    if (!pick) { $("next").hidden = true; return; }
    const n = left(pick.date);
    $("nextK").textContent = pick.ev.type === "exam" ? "次の試験" : `次の${pick.info.deadline ? "締め切り" : "予定"}`;
    $("nextN").textContent = n === 0 ? "今日" : n === 1 ? "明日" : String(n);
    $("nextU").textContent = n > 1 ? "日" : "";
    $("nextN").parentElement.classList.toggle("word", n <= 1);
    $("nextN").parentElement.setAttribute("aria-label", leftText(n));
    $("nextS").textContent = `${mdw(pick.date)}　${pick.s.name}${pick.ev.type === "exam" ? "" : "　" + pick.label}`;
    $("next").hidden = false;
  }
  function renderAlerts(list, ov) {
    const a = alerts(list, ov);
    $("alertList").replaceChildren(...a.map(x => {
      const li = el("li", `al ${x.lv}`);
      li.append(el("p", "al-t", x.t), el("p", "al-d", x.d));
      if (x.date) {
        const b = el("button", "al-go", "カレンダーで見る"); b.type = "button";
        b.addEventListener("click", () => { const d = parseYmd(x.date); calY = d.getFullYear(); calM = d.getMonth(); selDate = x.date; calSet = true; setTab("cal"); });
        li.append(b);
      }
      return li;
    }));
    $("alerts").hidden = !a.length;
  }
  function renderList(list, ov) {
    const past = $("showPast").checked;
    const xs = list.filter(x => past || x.date >= today);
    const box = $("timeline"); box.replaceChildren();
    $("listNone").hidden = !!xs.length;
    if (!xs.length) { $("listNone").textContent = list.length ? "これからの予定はありません。過ぎた予定は「過ぎた予定も見る」で見られます。" : "まだ日程がありません。「学校」から日程を入れてください。"; return; }
    let month = "", ol = null, dayLi = null, dayUl = null, curDay = "", todayShown = false;
    const marker = () => { const m = el("li", "today-mark"); m.append(el("span", null, `今日 ${mdw(today)}`)); ol.append(m); todayShown = true; };
    xs.forEach(x => {
      const m = x.date.slice(0, 7);
      if (m !== month) {
        month = m;
        const [y, mm] = m.split("-").map(Number);
        const sec = el("section", "month");
        sec.append(el("h3", "month-h", `${y}年${mm}月`));
        ol = el("ol", "days"); sec.append(ol); box.append(sec); curDay = "";
      }
      if (!todayShown && past && x.date > today && month === today.slice(0, 7)) marker();
      if (x.date !== curDay) {
        curDay = x.date;
        const d = parseYmd(x.date), o = ov.get(x.date);
        dayLi = el("li", `day${x.date === today ? " is-today" : ""}${x.date < today ? " past" : ""}${o ? (o.clash ? " clash" : " both") : ""}`);
        const dd = el("div", "day-d");
        dd.append(el("b", null, String(d.getDate())), el("span", `wd w${d.getDay()}`, WD[d.getDay()]));
        if (x.date === today) dd.append(el("small", "tag-today", "今日"));
        dayUl = el("ul", "ents");
        const right = el("div", "day-r");
        if (o) right.append(el("p", "ov-tag", o.clash ? "試験が重なっています" : "予定が重なっています"));
        right.append(dayUl);
        dayLi.append(dd, right); ol.append(dayLi);
      }
      dayUl.append(entryRow(x, ov));
    });
  }
  function renderCal(list, ov) {
    if (!calSet) {
      const up = list.find(x => x.date >= today);
      const d = up ? parseYmd(up.date) : new Date();
      calY = d.getFullYear(); calM = d.getMonth(); calSet = true;
    }
    $("calTitle").textContent = `${calY}年${calM + 1}月`;
    const byDate = new Map();
    list.forEach(x => { if (!byDate.has(x.date)) byDate.set(x.date, []); byDate.get(x.date).push(x); });
    const cells = [];
    WD.split("").forEach((w, i) => { const h = el("div", `cal-wd w${i}`, w); h.setAttribute("role", "columnheader"); cells.push(h); });
    const first = new Date(calY, calM, 1), days = new Date(calY, calM + 1, 0).getDate();
    for (let i = 0; i < first.getDay(); i++) cells.push(el("div", "cal-x"));
    for (let n = 1; n <= days; n++) {
      const ds = `${calY}-${pad(calM + 1)}-${pad(n)}`, xs = byDate.get(ds) || [], o = ov.get(ds);
      const b = el("button", `cal-d w${new Date(calY, calM, n).getDay()}${xs.length ? " has" : ""}${ds === today ? " today" : ""}${ds === selDate ? " sel" : ""}${o ? (o.clash ? " clash" : " both") : ""}`);
      b.type = "button"; b.setAttribute("role", "gridcell");
      b.append(el("span", "cal-n", String(n)));
      const dots = el("span", "cal-dots");
      xs.slice(0, 4).forEach(x => dots.append(el("i", `cd c${x.s.color}${x.main ? "" : " from"}${x.ev.type === "exam" && x.main ? " ex" : ""}`)));
      b.append(dots);
      const desc = xs.length ? `${n}日、予定${xs.length}件${o ? (o.clash ? "、試験が重なっています" : "、重なりあり") : ""}` : `${n}日`;
      b.setAttribute("aria-label", desc); b.setAttribute("aria-selected", String(ds === selDate));
      b.addEventListener("click", () => { selDate = ds; renderCal(entries(), overlaps(entries())); });
      cells.push(b);
    }
    $("cal").replaceChildren(...cells);
    $("legend").replaceChildren(...st.schools.map(s => { const sp = el("span", "lg"); sp.append(dot(s), document.createTextNode(s.name)); return sp; }));
    const box = $("dayBox"); box.replaceChildren();
    if (selDate && selDate.slice(0, 7) === `${calY}-${pad(calM + 1)}`) {
      const xs = byDate.get(selDate) || [], o = ov.get(selDate);
      box.append(el("h3", "day-h", mdw(selDate)));
      if (o) box.append(el("p", "ov-tag", o.clash ? "試験が重なっています" : "予定が重なっています"));
      if (xs.length) { const ul = el("ul", "ents"); xs.forEach(x => ul.append(entryRow(x, ov))); box.append(ul); }
      else box.append(el("p", "none", "この日の予定はありません。"));
    } else box.append(el("p", "none", "日付を押すと、その日の予定が出ます。"));
  }
  function renderSchools() {
    $("schools").replaceChildren(...st.schools.slice().sort((a, b) => rankIdx(a.rank) - rankIdx(b.rank)).map(s => {
      const li = el("li", `sc c${s.color}`);
      const h = el("div", "sc-h");
      const t = el("h3", null); t.append(dot(s), document.createTextNode(s.name));
      h.append(t);
      if (s.rank) h.append(el("span", "rank", s.rank));
      li.append(h);
      const evs = s.events.slice().sort((a, b) => a.date.localeCompare(b.date));
      if (evs.length) {
        const dl = el("ul", "sc-evs");
        evs.forEach(ev => {
          const info = typeInfo(ev.type);
          const r = el("li", ev.done ? "done" : "");
          r.append(el("span", "sc-k", info.label));
          r.append(el("span", "sc-v", `${ev.from ? md(ev.from) + "〜" : ""}${mdw(ev.date)}${ev.time ? " " + ev.time : ""}${ev.done ? "　✓" + info.done : ""}`));
          dl.append(r);
        });
        li.append(dl);
      } else li.append(el("p", "none", "日程がまだありません。"));
      if (s.memo) li.append(el("p", "sc-memo", s.memo));
      const b = el("button", "btn ghost small", "編集"); b.type = "button";
      b.setAttribute("aria-label", `${s.name}を編集`);
      b.addEventListener("click", () => openEdit(s.id));
      li.append(b);
      return li;
    }));
    $("cSchool").textContent = st.schools.length ? ` ${st.schools.length}` : "";
  }

  // ---------- 紹介枠 ----------
  function renderPicks() {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["受験"]);
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    const box = $("picks");
    if (!ok.length || !st.schools.length) { box.hidden = true; $("pickList").replaceChildren(); return; }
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
    today = ymd(new Date());
    const any = st.schools.length > 0;
    $("empty").hidden = any; $("bar").hidden = !any;
    $("sampleBar").hidden = !st.schools.some(s => s.sample);
    const list = entries(), ov = overlaps(list);
    renderNext(list); renderAlerts(list, ov); renderSchools();
    if (!any) $("alerts").hidden = true;
    $("listView").hidden = !any || tab !== "list"; $("calView").hidden = !any || tab !== "cal"; $("schoolView").hidden = !any || tab !== "school";
    if (tab === "list") renderList(list, ov); else if (tab === "cal") renderCal(list, ov);
    renderPicks();
  }
  const TABS = { list: "tList", cal: "tCal", school: "tSchool" };
  function setTab(t) {
    tab = t;
    Object.entries(TABS).forEach(([k, id]) => { $(id).setAttribute("aria-selected", String(k === t)); $(id).tabIndex = k === t ? 0 : -1; });
    render();
  }
  Object.entries(TABS).forEach(([k, id]) => $(id).addEventListener("click", () => setTab(k)));
  $("bar").querySelector("[role=tablist]").addEventListener("keydown", e => {
    const ks = Object.keys(TABS), i = ks.indexOf(tab);
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault(); const n = ks[(i + (e.key === "ArrowRight" ? 1 : ks.length - 1)) % ks.length]; setTab(n); $(TABS[n]).focus();
  });
  $("showPast").addEventListener("change", render);
  $("calPrev").addEventListener("click", () => { calM--; if (calM < 0) { calM = 11; calY--; } render(); });
  $("calNext").addEventListener("click", () => { calM++; if (calM > 11) { calM = 0; calY++; } render(); });

  // ---------- 編集 ----------
  let editId = null, rankSel = "", colorSel = 0, draft = [], freeRow = null;
  const rankFc = window.FreeChoice({
    key: CK, set: "rank", label: "志望", max: 20, placeholder: "推薦、記念受験",
    builtins: () => RANKS.map(r => ({ value: r, label: r })),
    onChange: () => renderRanks(),
    onPick: v => { rankSel = v; renderRanks(); }
  });
  function chip(name, v, checked, onClick, text) {
    const l = el("label"); const r = el("input"); r.type = "radio"; r.name = name; r.value = v; r.checked = checked;
    r.addEventListener("click", onClick);
    l.append(r, el("span", null, text || v)); return l;
  }
  function renderRanks() {
    const c = v => chip("rank", v, v === rankSel, e => { if (rankSel === v) { rankSel = ""; e.target.checked = false; } else rankSel = v; });
    const own = rankFc.values();
    const nodes = RANKS.map(c);
    own.forEach(v => nodes.push(rankFc.wrap(c(v), v)));
    if (rankSel && !RANKS.includes(rankSel) && !own.includes(rankSel)) nodes.push(c(rankSel));
    $("rankChips").replaceChildren(...nodes, rankFc.root);
  }
  function renderSwatches() {
    const nodes = [];
    for (let i = 0; i < COLORS; i++) {
      const l = el("label", `sw c${i}`); const r = el("input"); r.type = "radio"; r.name = "color"; r.value = String(i); r.checked = i === colorSel;
      r.setAttribute("aria-label", `色 ${i + 1}`);
      r.addEventListener("change", () => { colorSel = i; });
      l.append(r, el("i")); nodes.push(l);
    }
    $("swatches").replaceChildren(...nodes);
  }
  const typeFc = window.FreeChoice({
    key: CK, set: "type", label: "日程の種類", max: 20, placeholder: "面接、書類の郵送", list: "open", noOpenButton: true,
    builtins: () => TYPE_KEYS.map(k => ({ value: k, label: TYPES[k].label })),
    onChange: () => renderEvs(),
    onPick: v => { const r = draft.find(x => x.id === freeRow); if (r) r.type = TYPES[v] ? v : "c:" + v; freeRow = null; renderEvs(); },
    onCancel: () => { const r = draft.find(x => x.id === freeRow); freeRow = null; renderEvs(); if (r) { const s = document.querySelector(`[data-row="${r.id}"] select`); if (s) s.focus(); } }
  });
  $("typeFcSlot").append(typeFc.root);
  function syncDraft() {
    draft.forEach(r => {
      const row = document.querySelector(`[data-row="${r.id}"]`); if (!row) return;
      const q = n => row.querySelector(`[data-k="${n}"]`);
      r.date = q("date").value; r.from = q("from") ? q("from").value : r.from; r.time = q("time").value; r.memo = q("memo").value; r.done = q("done").checked;
    });
  }
  function field(label, input, cls) { const l = el("label", `mini${cls ? " " + cls : ""}`); l.append(el("span", null, label), input); return l; }
  function inp(type, k, v, extra) { const i = el("input"); i.type = type; i.dataset.k = k; i.value = v || ""; if (extra) Object.assign(i, extra); return i; }
  function renderEvs() {
    const own = typeFc.values();
    $("evs").replaceChildren(...draft.map((r, idx) => {
      const info = typeInfo(r.type);
      const li = el("li", "ev"); li.dataset.row = r.id;
      const head = el("div", "ev-h");
      const sel = el("select"); sel.setAttribute("aria-label", `日程${idx + 1}の種類`);
      const extra = TYPES[r.type] ? null : r.type.slice(2);
      typeFc.fillSelect(sel, TYPES[r.type] ? r.type : r.type, "c:", extra && !own.includes(extra) ? extra : null);
      sel.addEventListener("change", () => {
        syncDraft();
        if (sel.value === "__free") { freeRow = r.id; typeFc.open(); sel.value = TYPES[r.type] ? r.type : r.type; return; }
        r.type = sel.value; renderEvs();
      });
      const del = el("button", "ev-del", "×"); del.type = "button"; del.setAttribute("aria-label", `日程${idx + 1}を消す`);
      del.addEventListener("click", () => { syncDraft(); draft.splice(draft.indexOf(r), 1); renderEvs(); $("addEv").focus(); });
      head.append(sel, del);
      if (freeRow === r.id) head.classList.add("picking");
      const grid = el("div", "ev-g");
      if (info.from) grid.append(field(info.from, inp("date", "from", r.from), "f-from"));
      grid.append(field(info.main, inp("date", "date", r.date), "f-date"));
      grid.append(field(info.deadline ? "時刻（何時まで）" : "時刻", inp("time", "time", r.time), "f-time"));
      grid.append(field("メモ", inp("text", "memo", r.memo, { maxLength: 40, autocomplete: "off", placeholder: r.type === "apply" ? "郵送は消印有効" : r.type === "pay" ? "銀行振込で入学金" : r.type === "exam" ? "8時40分までに集合" : "" }), "f-memo"));
      const dl = el("label", "ev-done"); const cb = inp("checkbox", "done"); cb.checked = r.done; dl.append(cb, el("span", null, info.done));
      grid.append(dl);
      li.append(head, grid);
      return li;
    }));
  }
  function blankRow(type) { return { id: uid(), type, date: "", from: "", time: "", memo: "", done: false }; }
  function openEdit(id) {
    editId = id || null;
    const s = id ? findSchool(id) : null;
    $("eH").textContent = s ? "学校を編集" : "学校を追加";
    $("fName").value = s ? s.name : ""; $("fMemo").value = s ? s.memo : "";
    rankSel = s ? s.rank : "";
    if (s) colorSel = s.color; else { const used = st.schools.map(x => x.color); colorSel = 0; for (let i = 0; i < COLORS; i++) if (!used.includes(i)) { colorSel = i; break; } if (used.length >= COLORS) colorSel = st.schools.length % COLORS; }
    draft = s ? s.events.slice().sort((a, b) => a.date.localeCompare(b.date)).map(e => ({ ...e })) : TYPE_KEYS.map(blankRow);
    freeRow = null; rankFc.close(); typeFc.close();
    renderRanks(); renderSwatches(); renderEvs(); clearErr();
    $("eDel").hidden = !s;
    $("edit").showModal(); if (!s) $("fName").focus();
  }
  $("addEv").addEventListener("click", () => {
    syncDraft();
    const has = new Set(draft.map(r => r.type));
    const next = TYPE_KEYS.find(k => !has.has(k)) || "exam";
    draft.push(blankRow(next)); renderEvs();
    const last = $("evs").lastElementChild; if (last) last.querySelector("select").focus();
  });
  $("addBtn").addEventListener("click", () => openEdit());
  $("firstAdd").addEventListener("click", () => openEdit());
  $("eCancel").addEventListener("click", () => $("edit").close());
  function clearErr() { $("fErr").textContent = ""; document.querySelectorAll("#form [aria-invalid]").forEach(x => x.removeAttribute("aria-invalid")); }
  $("form").addEventListener("input", e => { if (e.target.closest(".fc")) return; if ($("fErr").textContent) clearErr(); });
  function fail(node, msg) { $("fErr").textContent = msg; if (node) { node.setAttribute("aria-invalid", "true"); node.focus(); } }
  $("form").addEventListener("submit", e => {
    e.preventDefault(); clearErr(); syncDraft();
    const name = str($("fName").value, 24);
    if (!name) return fail($("fName"), "学校の名前を入れてください（例：県立みなみ高校）。");
    const evs = [];
    for (let i = 0; i < draft.length; i++) {
      const r = draft[i], info = typeInfo(r.type), row = document.querySelector(`[data-row="${r.id}"]`);
      const q = n => row && row.querySelector(`[data-k="${n}"]`);
      const memo = str(r.memo, 40);
      if (!r.date && !r.from && !memo && !r.time) continue;
      if (!isYmd(r.date)) return fail(q("date"), `${info.label}の「${info.main}」の日付を入れてください。`);
      if (r.from && !isYmd(r.from)) return fail(q("from"), `${info.label}の「${info.from}」の日付を確かめてください。`);
      if (r.from && r.from > r.date) return fail(q("from"), `${info.label}の「${info.from}」が「${info.main}」より後になっています。`);
      evs.push(cleanEv({ ...r, memo }));
    }
    const old = editId ? findSchool(editId) : null;
    const snap = snapshot();
    const rec = cleanSchool({ id: editId || uid(), name, rank: rankSel, color: colorSel, memo: $("fMemo").value, events: evs, sample: old ? old.sample : false });
    if (old) st.schools[st.schools.indexOf(old)] = rec; else st.schools.push(rec);
    save(); $("edit").close(); render();
    toast(old ? `「${rec.name}」を保存しました。` : `「${rec.name}」を追加しました。日程${evs.length}件。`, () => { restore(snap); render(); });
  });
  $("eDel").addEventListener("click", () => {
    const s = findSchool(editId); if (!s) return;
    const snap = snapshot();
    st.schools.splice(st.schools.indexOf(s), 1); save(); $("edit").close(); render();
    toast(`「${s.name}」を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const d = n => addDays(today, n);
    const mk = (name, rank, color, list, memo) => cleanSchool({ name, rank, color, memo, sample: true, events: list.map(([type, date, from, time, m]) => ({ type, date, from, time, memo: m })) });
    st.schools = [
      mk("例：あおば大学 文学部", "第一志望", 0, [["apply", d(20), d(-5), "", "郵送。必着"], ["exam", d(40), "", "09:30", "8時50分までに集合"], ["result", d(49), "", "10:00", ""], ["pay", d(56), "", "15:00", ""]], ""),
      mk("例：ひかり大学 人文学部", "第二志望", 1, [["apply", d(18), "", "", "ネット出願"], ["exam", d(40), "", "", ""], ["result", d(47), "", "", ""], ["pay", d(60), "", "", ""]], ""),
      mk("例：みなと大学 国際学部", "併願", 2, [["apply", d(5), d(-10), "15:00", "ネット出願。支払いも締め切りまで"], ["exam", d(30), "", "", ""], ["result", d(37), "", "", ""], ["pay", d(44), "", "", "入学金を振り込む"]], "")
    ];
    save(); calSet = false; selDate = ""; render();
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    st.schools = st.schools.filter(s => !s.sample); save(); render();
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
  function download(name, text, type) {
    const u = URL.createObjectURL(new Blob([text], { type }));
    const a = el("a"); a.href = u; a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
  }
  $("expBtn").addEventListener("click", () => {
    download(`juken-${today}.json`, JSON.stringify({ app: "juken", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1), "application/json");
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "juken") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.schools.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.schools.length && !confirm(`今の予定を、ファイルの${data.schools.length}校と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {}; ["rank", "type"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").map(v => str(v, 20)).filter(Boolean).slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    calSet = false; render();
    $("moveMsg").textContent = `${data.schools.length}校を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });
  // カレンダーアプリ用（終日の予定）
  function icsText(s) { return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n"); }
  function fold(line) {
    const out = []; let cur = "", bytes = 0;
    for (const ch of line) {
      const b = new TextEncoder().encode(ch).length;
      if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ""; bytes = 0; }
      cur += ch; bytes += b;
    }
    out.push(cur); return out.join("\r\n ");
  }
  $("icsBtn").addEventListener("click", () => {
    const list = entries();
    if (!list.length) { $("moveMsg").textContent = "日程がまだありません。学校に日程を入れてから作ってください。"; return; }
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//UBUGOE Lab//juken//JA", "CALSCALE:GREGORIAN"];
    list.forEach(x => {
      const time = x.main && x.ev.time ? ` ${x.ev.time}${x.info.deadline ? "まで" : ""}` : "";
      lines.push("BEGIN:VEVENT", `UID:${x.ev.id}-${x.main ? "m" : "f"}@juken.lab.ubugoe.jp`, `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${x.date.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${addDays(x.date, 1).replace(/-/g, "")}`,
        fold(`SUMMARY:${icsText(`${x.s.name} ${x.label}${time}`)}`));
      if (x.main && x.ev.memo) lines.push(fold(`DESCRIPTION:${icsText(x.ev.memo)}`));
      lines.push("END:VEVENT");
    });
    lines.push("END:VCALENDAR");
    download(`juken-${today}.ics`, lines.join("\r\n") + "\r\n", "text/calendar");
    $("moveMsg").textContent = `${list.length}件の予定を .ics ファイルにしました。ファイルを開くと、カレンダーアプリに追加できます。`;
  });

  // 日付が変わったら表示を直す
  document.addEventListener("visibilitychange", () => { if (!document.hidden && ymd(new Date()) !== today) render(); });

  setTab("list");
})();
