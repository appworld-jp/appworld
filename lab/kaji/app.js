// 家事の分担表 — 家事と担当、頻度を決めて、やった日に押す。今週やった・まだを家族ごとに。回数と時間で偏りを見る。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-kaji-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
  const diffDays = (a, b) => Math.round((parse(a) - parse(b)) / 864e5);
  const isDate = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(parse(s)) === s;
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const today = ymd(new Date());
  const monday = s => { const d = parse(s); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return ymd(d); };
  const THIS = monday(today);
  const DOW = ["月", "火", "水", "木", "金", "土", "日"];
  const md = s => { const d = parse(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const hm = m => m >= 60 ? `${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ""}` : `${m}分`;

  // 家族の色（マグネット）。黄色だけ文字を濃くする。
  const MAG = ["#D9485F", "#2F7FC1", "#E0A21B", "#3A9A5B", "#8A5CC2", "#E06F2C", "#1F9AA0", "#7A6A5A"];
  const NONE = "#B8B2AA";
  const CHORES = ["料理", "皿洗い", "洗濯", "洗濯物をたたむ", "掃除機", "風呂掃除", "トイレ掃除", "ゴミ出し", "買い物", "布団・シーツ", "保育園の送り迎え", "植物の水やり"];
  const FREQS = [["毎日", 7], ["平日", 5], ["週3回", 3], ["週2回", 2], ["週1回", 1], ["2週に1回", 0.5], ["月1回", 12 / 52]];
  function parseFreq(label) {
    const t = String(label).normalize("NFKC").replace(/\s+/g, "");
    const b = FREQS.find(([k]) => k === t); if (b) return b[1];
    let m;
    if (t === "週末") return 2;
    if ((m = t.match(/^週(\d)回?$/)) && +m[1] >= 1 && +m[1] <= 7) return +m[1];
    if ((m = t.match(/^月(\d{1,2})回?$/)) && +m[1] >= 1 && +m[1] <= 30) return Math.min(7, +m[1] * 12 / 52);
    if ((m = t.match(/^(\d{1,2})日に1回$/)) && +m[1] >= 1 && +m[1] <= 60) return 7 / +m[1];
    if ((m = t.match(/^(\d)週に1回$/)) && +m[1] >= 1 && +m[1] <= 8) return 1 / +m[1];
    return null;
  }
  const normFreq = v => { const t = String(v).normalize("NFKC").replace(/\s+/g, ""); return /^(週\d|月\d{1,2})$/.test(t) ? t + "回" : t; };

  // ---------- 保存 ----------
  function cleanPerson(r) {
    if (!r || typeof r !== "object") return null;
    const name = str(r.name, 10); if (!name) return null;
    return { id: str(r.id, 24) || uid(), name, color: Number.isInteger(r.color) && r.color >= 0 && r.color < MAG.length ? r.color : 0, sample: r.sample === true };
  }
  function cleanChore(r) {
    if (!r || typeof r !== "object") return null;
    const name = str(r.name, 20), freq = str(r.freq, 20);
    const per = typeof r.per === "number" && r.per > 0 && r.per <= 7 ? r.per : parseFreq(freq);
    if (!name || !freq || !per) return null;
    return { id: str(r.id, 24) || uid(), name, who: str(r.who, 24), freq, per, min: Number.isInteger(r.min) && r.min > 0 && r.min <= 600 ? r.min : 0, added: Number.isFinite(r.added) ? r.added : Date.now(), sample: r.sample === true };
  }
  function cleanLog(r) {
    if (!r || typeof r !== "object" || !isDate(r.d)) return null;
    const c = str(r.c, 24), p = str(r.p, 24); if (!c || !p) return null;
    return { c, p, d: r.d, cn: str(r.cn, 20), pn: str(r.pn, 10), m: Number.isInteger(r.m) && r.m > 0 && r.m <= 600 ? r.m : 0, sample: r.sample === true };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.people) || !Array.isArray(raw.chores) || !Array.isArray(raw.log)) return null;
    const people = raw.people.slice(0, 12).map(cleanPerson).filter(Boolean);
    const chores = raw.chores.slice(0, 80).map(cleanChore).filter(Boolean);
    const seen = new Set();
    const log = raw.log.slice(-20000).map(cleanLog).filter(x => { if (!x) return false; const k = x.c + "|" + x.d; if (seen.has(k)) return false; seen.add(k); return true; });
    return { v: 1, people, chores, log, cur: str(raw.cur, 24), mode: raw.mode === "time" ? "time" : "count" };
  }
  const blank = () => ({ v: 1, people: [], chores: [], log: [], cur: "", mode: "count" });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = blank();
  const save = () => {
    const cut = addDays(today, -400);
    st.log = st.log.filter(x => x.d >= cut);
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {}
  };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || blank(); save(); };

  let wk = THIS, tab = "week";
  const person = id => st.people.find(p => p.id === id) || null;
  const chore = id => st.chores.find(c => c.id === id) || null;
  const colorOf = id => { const p = person(id); return p ? MAG[p.color] : NONE; };
  const nameOfP = (id, fallback) => { const p = person(id); return p ? p.name : fallback || "（外した人）"; };
  const initial = s => [...String(s || "?")][0];
  const inWeek = (x, w) => x.d >= w && x.d <= addDays(w, 6);
  const weekLog = w => st.log.filter(x => inWeek(x, w));
  const minOf = x => { const c = chore(x.c); return c ? c.min : x.m; };
  const target = c => c.per >= 1 ? Math.round(c.per) : 0;

  // ---------- 最初 ----------
  function nextColor() { const used = new Set(st.people.map(p => p.color)); for (let i = 0; i < MAG.length; i++) if (!used.has(i)) return i; return st.people.length % MAG.length; }
  function addPerson(input, errId) {
    const name = str($(input).value, 10);
    const fail = m => { $(errId).textContent = m; $(input).setAttribute("aria-invalid", "true"); $(input).focus(); };
    if (!name) return fail("名前を入れてください（例：ゆう）。");
    if (st.people.some(p => same(p.name) === same(name))) return fail(`「${name}」はもういます。`);
    if (st.people.length >= 12) return fail("家族は12人までです。");
    const snap = snapshot();
    const p = cleanPerson({ id: uid(), name, color: nextColor() });
    st.people.push(p); if (!st.cur) st.cur = p.id;
    save(); $(input).value = ""; $(errId).textContent = ""; $(input).removeAttribute("aria-invalid"); render();
    toast(`${name}を追加しました。`, () => { restore(snap); render(); });
    $(input).focus();
  }
  $("firstForm").addEventListener("submit", e => { e.preventDefault(); addPerson("firstName", "firstErr"); });
  $("pForm").addEventListener("submit", e => { e.preventDefault(); addPerson("pName", "pErr"); });
  ["firstName", "pName"].forEach(id => $(id).addEventListener("input", () => { $(id === "firstName" ? "firstErr" : "pErr").textContent = ""; $(id).removeAttribute("aria-invalid"); }));
  $("firstNext").addEventListener("click", () => { started = true; setTab("plan"); openChore(); });
  $("toPlan").addEventListener("click", () => { setTab("plan"); openChore(); });
  let started = false;

  // ---------- 表示 ----------
  document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => setTab(b.dataset.tab)));
  function setTab(t) { tab = t; document.querySelectorAll(".tab").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.tab === t))); render(); }
  $("wPrev").addEventListener("click", () => { wk = addDays(wk, -7); render(); });
  $("wNext").addEventListener("click", () => { wk = addDays(wk, 7); render(); });
  document.querySelectorAll(".seg-b").forEach(b => b.addEventListener("click", () => { st.mode = b.dataset.mode; save(); render(); }));

  function magnet(id, fallbackName, cls) {
    const m = el("span", "mag" + (cls ? " " + cls : ""), initial(nameOfP(id, fallbackName)));
    const c = colorOf(id); m.style.background = c; if (c === MAG[2]) m.classList.add("dark-ink");
    m.setAttribute("aria-hidden", "true");
    return m;
  }

  function shares(items, valueOf) {
    const m = new Map();
    items.forEach(x => { const v = valueOf(x); if (v > 0) m.set(x.key, (m.get(x.key) || 0) + v); });
    const total = [...m.values()].reduce((a, b) => a + b, 0);
    return { m, total };
  }
  function drawBar(bar, legend, sh, unit, names) {
    bar.replaceChildren(); legend.replaceChildren();
    if (!sh.total) { bar.append(el("span", "bar-empty")); return; }
    const order = [...sh.m.entries()].sort((a, b) => b[1] - a[1]);
    order.forEach(([k, v]) => {
      const s = el("span", "seg-p"); s.style.width = `${(v / sh.total) * 100}%`; s.style.background = k ? colorOf(k) : NONE;
      bar.append(s);
      const li = el("li");
      const sw = el("i", "sw"); sw.style.background = k ? colorOf(k) : NONE; sw.setAttribute("aria-hidden", "true");
      li.append(sw, el("span", null, `${k ? names(k) : "決めていない"} ${Math.round((v / sh.total) * 100)}%`), el("small", null, unit(v)));
      legend.append(li);
    });
  }

  function renderWeek() {
    const tag = wk === THIS ? "今週" : wk === addDays(THIS, -7) ? "先週" : wk === addDays(THIS, 7) ? "来週" : "";
    $("wLabel").replaceChildren();
    if (tag) $("wLabel").append(el("b", "wk-tag", tag));
    $("wLabel").append(document.createTextNode(`${md(wk)}（月）〜${md(addDays(wk, 6))}（日）`));
    $("wNext").disabled = wk >= THIS;
    $("biasH").textContent = wk === THIS ? "今週やった割合" : "この週にやった割合";

    const logs = weekLog(wk);
    const mode = st.mode;
    document.querySelectorAll(".seg-b").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
    const done = shares(logs.map(x => ({ key: x.p, x })), o => mode === "time" ? minOf(o.x) : 1);
    const pn = {}; logs.forEach(x => { pn[x.p] = x.pn; });
    const nm = k => nameOfP(k, pn[k]);
    drawBar($("doneBar"), $("doneLegend"), done, v => mode === "time" ? hm(v) : `${v}回`, nm);
    let say;
    if (!logs.length) say = wk === THIS ? "今週の記録はまだありません。下のマスを押してみてください。" : "この週の記録はありません。";
    else if (!done.total) say = "時間を入れた家事の記録がまだありません。「分担」で家事ごとに時間を入れると、時間でも比べられます。";
    else {
      const top = [...done.m.entries()].sort((a, b) => b[1] - a[1])[0];
      const pct = Math.round(top[1] / done.total * 100);
      const amount = mode === "time" ? hm(top[1]) : `${top[1]}回`;
      say = done.m.size === 1 ? `${tag || "この週"}は、${nm(top[0])}だけが記録しています（${amount}）。` : `${tag || "この週"}は、${nm(top[0])}が全体の${pct}%（${amount}）をやっています。`;
      const noMin = logs.filter(x => !minOf(x)).length;
      if (mode === "time" && noMin) say += `時間を入れていない家事（${noMin}回）は数えていません。`;
    }
    $("biasSay").textContent = say;
    const plan = shares(st.chores.map(c => ({ key: person(c.who) ? c.who : "", c })), o => o.c.per * (mode === "time" ? o.c.min : 1));
    drawBar($("planBar"), $("planLegend"), plan, v => mode === "time" ? `週${hm(Math.round(v))}` : `週${Math.round(v * 10) / 10}回`, k => nameOfP(k));

    // 押す人
    $("whoBox").hidden = !st.chores.length;
    if (!person(st.cur) && st.people.length) st.cur = st.people[0].id;
    $("whoList").replaceChildren(...st.people.map(p => {
      const b = el("button", "who-b"); b.type = "button";
      b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(p.id === st.cur));
      b.append(magnet(p.id), el("span", null, p.name));
      b.addEventListener("click", () => { st.cur = p.id; save(); render(); });
      return b;
    }));

    // 家事ごとの行
    $("choreEmpty").hidden = !!st.chores.length;
    $("gridHint").hidden = !st.chores.length;
    const byKey = new Map(logs.map(x => [x.c + "|" + x.d, x]));
    const rows = st.chores.slice().sort((a, b) => b.per - a.per || a.added - b.added).map(c => {
      const li = el("li", "rowc");
      const top = el("div", "rc-top");
      const t = el("span", "rc-name"); t.append(el("b", null, c.name));
      const sub = el("small", null, `${c.freq}・${person(c.who) ? person(c.who).name : "担当なし"}`);
      t.append(sub);
      const n = logs.filter(x => x.c === c.id).length;
      const goal = target(c);
      let prog;
      if (goal) prog = el("span", "rc-prog" + (n >= goal ? " ok" : ""), `${n}/${goal}`);
      else {
        const last = st.log.filter(x => x.c === c.id && x.d <= addDays(wk, 6)).map(x => x.d).sort().pop();
        prog = el("span", "rc-prog" + (n ? " ok" : ""), n ? "済" : last ? `前回${diffDays(today, last)}日前` : "まだ");
      }
      prog.setAttribute("aria-label", goal ? `今週${n}回、目安${goal}回` : n ? "この週はやった" : prog.textContent);
      if (person(c.who)) top.append(magnet(c.who, "", "small"));
      top.append(t, prog);
      const days = el("div", "rc-days");
      for (let i = 0; i < 7; i++) {
        const d = addDays(wk, i);
        const x = byKey.get(c.id + "|" + d);
        const b = el("button", "day" + (d === today ? " today" : "") + (x ? " on" : "")); b.type = "button";
        if (x) { b.append(magnet(x.p, x.pn)); }
        else b.append(el("span", "dw", DOW[i]));
        if (d > today) { b.disabled = true; }
        b.setAttribute("aria-label", `${DOW[i]}曜日（${md(d)}）、${c.name}：${x ? nameOfP(x.p, x.pn) + "がやった" : "まだ"}`);
        b.setAttribute("aria-pressed", String(!!x));
        b.addEventListener("click", () => tapCell(c, d, x));
        days.append(b);
      }
      li.append(top, days);
      return li;
    });
    $("board").replaceChildren(...rows);
    renderPicks();
  }

  function tapCell(c, d, x) {
    if (!st.people.length) return;
    if (!person(st.cur)) st.cur = st.people[0].id;
    const snap = snapshot();
    const me = person(st.cur);
    const day = `${DOW[(parse(d).getDay() + 6) % 7]}曜日`;
    if (x && x.p === st.cur) {
      st.log = st.log.filter(y => y !== x); save(); render();
      toast(`${day}の${c.name}の記録を消しました。`, () => { restore(snap); render(); });
      return;
    }
    if (x) st.log = st.log.filter(y => y !== x);
    st.log.push(cleanLog({ c: c.id, p: me.id, d, cn: c.name, pn: me.name, m: c.min }));
    save(); render();
    toast(x ? `${day}の${c.name}を、${me.name}がやったことにしました。` : `${me.name}が${day}に${c.name}をやりました。`, () => { restore(snap); render(); });
  }

  function renderPeople() {
    const logs = weekLog(wk === THIS ? THIS : wk);
    $("peopleNote").textContent = `${wk === THIS ? "今週" : `${md(wk)}からの週`}の、担当の家事と、やった回数です。`;
    const cards = st.people.map(p => {
      const sec = el("section", "card");
      const mine = logs.filter(x => x.p === p.id);
      const mins = mine.reduce((a, x) => a + minOf(x), 0);
      const h = el("h2", "card-h"); h.append(magnet(p.id), el("span", null, p.name));
      const stat = el("p", "card-stat", `${mine.length}回${mins ? `・${hm(mins)}` : ""}`);
      sec.append(h, stat);
      const own = st.chores.filter(c => c.who === p.id);
      const ul = el("ul", "todo");
      const items = own.map(c => {
        const n = logs.filter(x => x.c === c.id).length;
        const byMe = mine.filter(x => x.c === c.id).length;
        const goal = target(c);
        const left = goal ? Math.max(0, goal - n) : (n ? 0 : 1);
        return { c, n, byMe, goal, left };
      }).sort((a, b) => b.left - a.left);
      items.forEach(o => {
        const li = el("li", o.left ? "left" : "done");
        li.append(el("span", "td-mark", o.left ? "まだ" : "済"), el("span", "td-n", o.c.name));
        const others = o.n - o.byMe;
        const t = o.goal ? `${o.n}/${o.goal}${others ? `（ほかの人${others}回）` : ""}` : o.n ? (others && !o.byMe ? "ほかの人がやった" : "やった") : o.c.freq;
        li.append(el("small", null, t));
        ul.append(li);
      });
      if (!items.length) ul.append(el("li", "none", "担当の家事はありません。"));
      sec.append(ul);
      const help = new Map();
      mine.forEach(x => { const c = chore(x.c); if (!c || c.who !== p.id) { const k = c ? c.name : x.cn; help.set(k, (help.get(k) || 0) + 1); } });
      if (help.size) sec.append(el("p", "card-help", `担当のほかに：${[...help.entries()].map(([k, v]) => `${k} ${v}回`).join("、")}`));
      return sec;
    });
    const free = st.chores.filter(c => !person(c.who));
    if (free.length) {
      const sec = el("section", "card none-card");
      const h = el("h2", "card-h"); const m = el("span", "mag", "？"); m.style.background = NONE; m.setAttribute("aria-hidden", "true");
      h.append(m, el("span", null, "担当を決めていない家事"));
      const ul = el("ul", "todo");
      free.forEach(c => {
        const ls = logs.filter(x => x.c === c.id);
        const goal = target(c);
        const left = goal ? ls.length < goal : !ls.length;
        const li = el("li", left ? "left" : "done");
        const by = [...new Set(ls.map(x => nameOfP(x.p, x.pn)))].join("・");
        li.append(el("span", "td-mark", left ? "まだ" : "済"), el("span", "td-n", c.name), el("small", null, goal ? `${ls.length}/${goal}${by ? `（${by}）` : ""}` : by || c.freq));
        ul.append(li);
      });
      sec.append(h, ul);
      cards.push(sec);
    }
    $("cards").replaceChildren(...cards);
  }

  function renderPlan() {
    $("pplList").replaceChildren(...st.people.map(p => {
      const li = el("li");
      const b = el("button", "ppl-b"); b.type = "button";
      const n = st.chores.filter(c => c.who === p.id).length;
      b.append(magnet(p.id), el("span", "ppl-n", p.name), el("small", null, `担当${n}`));
      b.setAttribute("aria-label", `${p.name}、担当${n}件。名前を直す`);
      b.addEventListener("click", () => openPerson(p.id));
      li.append(b); return li;
    }));
    $("choreList").replaceChildren(...st.chores.slice().sort((a, b) => b.per - a.per || a.added - b.added).map(c => {
      const li = el("li");
      const b = el("button", "ch-b"); b.type = "button";
      const p = person(c.who);
      if (p) b.append(magnet(p.id)); else { const m = el("span", "mag", "？"); m.style.background = NONE; m.setAttribute("aria-hidden", "true"); b.append(m); }
      const t = el("span", "ch-t"); t.append(el("b", null, c.name), el("small", null, `${c.freq}${c.min ? `・1回${c.min}分` : ""}・${p ? p.name : "担当なし"}`));
      b.append(t);
      b.setAttribute("aria-label", `${c.name}、${c.freq}、${p ? p.name : "担当なし"}。直す`);
      b.addEventListener("click", () => openChore(c.id));
      li.append(b); return li;
    }));
    $("choreNote").textContent = st.chores.length ? "家事を押すと、担当や頻度を直せます。" : "「家事を追加」から、料理や洗濯などを登録してください。";
    $("copyBtn").hidden = !st.chores.length;
  }

  // ---------- 紹介枠 ----------
  function renderPicks() {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["家事", "掃除", "洗濯"]);
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    const box = $("picks");
    if (!ok.length || !st.chores.length) { box.hidden = true; $("pickList").replaceChildren(); return; }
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
    const first = !st.people.length || (!st.chores.length && !started && tab === "week" && !st.log.length);
    $("firstRun").hidden = !first;
    $("expBtn").hidden = !st.people.length;
    $("app").hidden = first;
    if (first) {
      $("firstPeople").replaceChildren(...st.people.map(p => { const li = el("li"); li.append(magnet(p.id), el("span", null, p.name)); return li; }));
      $("firstNext").hidden = !st.people.length;
      $("sampleBtn").hidden = st.people.length > 0;
      return;
    }
    $("sampleBar").hidden = !st.people.some(p => p.sample) && !st.chores.some(c => c.sample);
    $("weekView").hidden = tab !== "week"; $("peopleView").hidden = tab !== "people"; $("planView").hidden = tab !== "plan";
    if (tab === "week") renderWeek(); else if (tab === "people") renderPeople(); else renderPlan();
  }

  // ---------- 家事の登録 ----------
  let cId = null, nameSel = "", whoSel = "", freqSel = "";
  const nameFc = window.FreeChoice({
    key: CK, set: "chore", label: "家事", max: 20, placeholder: "アイロンがけ",
    builtins: () => CHORES.map(k => ({ value: k, label: k })),
    onChange: () => renderNames(), onPick: v => { nameSel = v; renderNames(); clearErr(); }
  });
  const freqFc = window.FreeChoice({
    key: CK, set: "freq", label: "頻度", max: 10, placeholder: "週4回、3日に1回",
    builtins: () => FREQS.map(([k]) => ({ value: k, label: k })),
    validate: v => parseFreq(v) ? "" : "「週4回」「月2回」「3日に1回」のように入れてください。",
    transform: normFreq,
    onChange: () => renderFreq(), onPick: v => { freqSel = v; renderFreq(); clearErr(); }
  });
  function chip(name, v, label, checked, onClick, pre) {
    const l = el("label"); const r = el("input"); r.type = "radio"; r.name = name; r.value = v; r.checked = checked;
    r.addEventListener("click", onClick);
    const sp = el("span"); if (pre) sp.append(pre); sp.append(document.createTextNode(label));
    l.append(r, sp); return l;
  }
  function chipSet(box, fc, builtins, sel, name, set) {
    const c = v => chip(name, v, v, v === sel(), () => set(v));
    const own = fc.values();
    const nodes = builtins.map(c);
    own.forEach(v => { if (!builtins.includes(v)) nodes.push(fc.wrap(c(v), v)); });
    if (sel() && !builtins.includes(sel()) && !own.includes(sel())) nodes.push(c(sel()));
    box.replaceChildren(...nodes, fc.root);
  }
  function renderNames() { chipSet($("nameChips"), nameFc, CHORES, () => nameSel, "cname", v => { nameSel = v; clearErr(); }); }
  function renderFreq() { chipSet($("freqChips"), freqFc, FREQS.map(([k]) => k), () => freqSel, "freq", v => { freqSel = v; clearErr(); }); }
  function renderWho() {
    const nodes = st.people.map(p => chip("who", p.id, p.name, whoSel === p.id, () => { whoSel = p.id; }, magnet(p.id)));
    nodes.push(chip("who", "", "決めていない", whoSel === "", () => { whoSel = ""; }));
    $("whoChips").replaceChildren(...nodes);
  }
  function clearErr() { $("cErr").textContent = ""; $("cMin").removeAttribute("aria-invalid"); }
  function openChore(id) {
    cId = id || null;
    const r = id ? chore(id) : null;
    $("cH").textContent = r ? "家事を直す" : "家事を追加";
    nameSel = r ? r.name : ""; freqSel = r ? r.freq : "毎日";
    whoSel = r ? (person(r.who) ? r.who : "") : (st.people[0] ? st.people[0].id : "");
    $("cMin").value = r && r.min ? String(r.min) : "";
    nameFc.close(); freqFc.close(); renderNames(); renderFreq(); renderWho();
    $("cDel").hidden = !r; clearErr();
    $("cDlg").showModal();
  }
  $("addChore").addEventListener("click", () => openChore());
  $("cCancel").addEventListener("click", () => $("cDlg").close());
  $("cMin").addEventListener("input", clearErr);
  $("cForm").addEventListener("submit", e => {
    e.preventDefault();
    if (!nameSel) { $("cErr").textContent = "家事を選ぶか、「＋ 自分で入力」で入れてください。"; return; }
    const old = cId ? chore(cId) : null;
    if (st.chores.some(c => c !== old && same(c.name) === same(nameSel))) { $("cErr").textContent = `「${nameSel}」はもうあります。直すときは一覧から押してください。`; return; }
    const per = parseFreq(freqSel);
    if (!per) { $("cErr").textContent = "頻度を選んでください。"; return; }
    const mt = $("cMin").value.normalize("NFKC").trim();
    let min = 0;
    if (mt) { if (!/^\d{1,3}$/.test(mt) || +mt < 1 || +mt > 600) { $("cErr").textContent = "時間は1〜600の数字で入れてください（例：15）。空でもかまいません。"; $("cMin").setAttribute("aria-invalid", "true"); $("cMin").focus(); return; } min = +mt; }
    const snap = snapshot();
    const rec = cleanChore({ id: cId || uid(), name: nameSel, who: whoSel, freq: freqSel, per, min, added: old ? old.added : Date.now(), sample: old ? old.sample : false });
    if (old) st.chores[st.chores.indexOf(old)] = rec; else st.chores.push(rec);
    save(); $("cDlg").close(); render();
    toast(old ? "直しました。" : `「${rec.name}」を追加しました。`, () => { restore(snap); render(); });
  });
  $("cDel").addEventListener("click", () => {
    const r = chore(cId); if (!r) return;
    const snap = snapshot(); st.chores = st.chores.filter(c => c !== r); st.log = st.log.filter(x => x.c !== r.id); save(); $("cDlg").close(); render();
    toast(`「${r.name}」と、その記録を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 家族の名前 ----------
  let eId = null;
  function openPerson(id) {
    eId = id; const p = person(id); if (!p) return;
    $("eName").value = p.name; $("eErr").textContent = ""; $("eName").removeAttribute("aria-invalid");
    $("eDlg").showModal();
  }
  $("eCancel").addEventListener("click", () => $("eDlg").close());
  $("eName").addEventListener("input", () => { $("eErr").textContent = ""; $("eName").removeAttribute("aria-invalid"); });
  $("eForm").addEventListener("submit", e => {
    e.preventDefault();
    const p = person(eId); if (!p) return;
    const name = str($("eName").value, 10);
    const fail = m => { $("eErr").textContent = m; $("eName").setAttribute("aria-invalid", "true"); $("eName").focus(); };
    if (!name) return fail("名前を入れてください。");
    if (st.people.some(x => x !== p && same(x.name) === same(name))) return fail(`「${name}」はもういます。`);
    const snap = snapshot(); p.name = name; st.log.forEach(x => { if (x.p === p.id) x.pn = name; }); save(); $("eDlg").close(); render();
    toast("名前を直しました。", () => { restore(snap); render(); });
  });
  $("eDel").addEventListener("click", () => {
    const p = person(eId); if (!p) return;
    const snap = snapshot();
    st.people = st.people.filter(x => x !== p);
    st.chores.forEach(c => { if (c.who === p.id) c.who = ""; });
    if (st.cur === p.id) st.cur = st.people[0] ? st.people[0].id : "";
    save(); $("eDlg").close(); render();
    toast(`${p.name}を外しました。担当していた家事は「決めていない」になり、記録は残ります。`, () => { restore(snap); render(); });
  });

  // ---------- コピー ----------
  function planText() {
    const lines = ["家事の分担表"];
    const line = (label, cs) => { if (cs.length) lines.push(`【${label}】${cs.map(c => `${c.name}（${c.freq}）`).join("、")}`); };
    st.people.forEach(p => line(p.name, st.chores.filter(c => c.who === p.id)));
    line("決めていない", st.chores.filter(c => !person(c.who)));
    return lines.join("\n");
  }
  $("copyBtn").addEventListener("click", async () => {
    const t = planText();
    $("copyText").value = t;
    try { await navigator.clipboard.writeText(t); $("copyText").hidden = true; $("copyMsg").textContent = "コピーしました。家族のグループなどに貼り付けてください。"; }
    catch (e) { $("copyText").hidden = false; $("copyText").focus(); $("copyText").select(); $("copyMsg").textContent = "コピーできませんでした。下の文を長押しして選んでください。"; }
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot(); const base = Date.now();
    const a = cleanPerson({ id: uid(), name: "ゆう", color: 0, sample: true });
    const b = cleanPerson({ id: uid(), name: "まなみ", color: 1, sample: true });
    st.people.push(a, b); st.cur = a.id;
    const cs = [
      ["料理", b.id, "毎日", 40], ["皿洗い", a.id, "毎日", 15], ["洗濯", b.id, "毎日", 20], ["洗濯物をたたむ", a.id, "毎日", 10],
      ["ゴミ出し", a.id, "週3回", 5], ["風呂掃除", "", "週2回", 15], ["掃除機", b.id, "週2回", 20], ["トイレ掃除", b.id, "週1回", 10]
    ].map(([name, who, freq, min], i) => cleanChore({ id: uid(), name, who, freq, min, added: base + i, sample: true }));
    st.chores.push(...cs);
    const days = Math.min(6, diffDays(today, THIS));
    for (let d = 0; d <= days; d++) {
      const date = addDays(THIS, d);
      cs.forEach((c, i) => {
        const go = c.per >= 7 ? true : c.per >= 3 ? d % 2 === 0 : c.per >= 2 ? d === 1 || d === 4 : d === 5;
        if (!go) return;
        let p = person(c.who) || (d % 2 ? a : b);
        if (c.name === "皿洗い" && d % 3 === 2) p = b;
        if (c.name === "洗濯物をたたむ" && d % 2 === 1) p = b;
        st.log.push(cleanLog({ c: c.id, p: p.id, d: date, cn: c.name, pn: p.name, m: c.min, sample: true }));
      });
    }
    started = true; save(); setTab("week");
    toast("例を表示しました。マスを押すと記録が変わります。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    const ids = new Set(st.chores.filter(c => c.sample).map(c => c.id));
    const pids = new Set(st.people.filter(p => p.sample).map(p => p.id));
    st.chores = st.chores.filter(c => !c.sample);
    st.people = st.people.filter(p => !p.sample);
    st.chores.forEach(c => { if (pids.has(c.who)) c.who = ""; });
    st.log = st.log.filter(x => !x.sample && !ids.has(x.c));
    if (!person(st.cur)) st.cur = st.people[0] ? st.people[0].id : "";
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
    const blob = new Blob([JSON.stringify({ app: "kaji", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `kaji-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "kaji") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.people.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if ((st.chores.length || st.log.length) && !confirm(`今の分担と記録を、ファイルの内容（家事${data.chores.length}件、記録${data.log.length}回）と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {};
      ["chore", "freq"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    nameFc.refresh(); freqFc.refresh(); started = true; render();
    $("moveMsg").textContent = `家族${data.people.length}人、家事${data.chores.length}件、記録${data.log.length}回を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  render();
})();
