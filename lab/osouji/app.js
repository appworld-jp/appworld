// 大掃除の段取り — 場所を選ぶと、上から下・奥から手前の順に並べ、終わらせたい日までの予定にする。
// 塩素系と酸性の作業は同じ日にならないようにずらし、どうしても重なる日は注意を出す。
(function () {
  "use strict";
  const D = window.OSOUJI;
  const $ = id => document.getElementById(id);
  const KEY = "lab-osouji-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const isYmd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseYmd(s)) && ymd(parseYmd(s)) === s;
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const diffDays = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);
  const WD = "日月火水木金土";
  const md = s => { const d = parseYmd(s); return `${d.getMonth() + 1}月${d.getDate()}日`; };
  const dayLabel = s => `${md(s)}（${WD[parseYmd(s).getDay()]}）`;
  const today = ymd(new Date());
  const tidy = s => String(s).replace(/\s+/g, " ").trim();
  const str = (v, max) => typeof v === "string" ? tidy(v).slice(0, max) : "";
  const same = s => String(s).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const uniq = a => [...new Set(a)];
  const hm = m => m < 60 ? `${m}分` : `${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ""}`;
  const toInt = s => { const t = String(s || "").normalize("NFKC").replace(/[\s,分]/g, ""); return /^\d{1,4}$/.test(t) ? Number(t) : null; };
  const reduced = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } };
  function defEnd() { const y = new Date().getFullYear(); const e = `${y}-12-30`; return today > e ? `${y + 1}-12-30` : e; }

  const BUILT = new Map(D.places.map(p => [p.id, p]));
  const AG_ORDER = ["neu", "alk", "acid", "cl"];

  // ---------- 保存 ----------
  function cleanCustom(c) {
    if (!c || typeof c !== "object") return null;
    const id = typeof c.id === "string" && /^c-[a-z0-9]{2,24}$/.test(c.id) ? c.id : "";
    const name = str(c.name, 20);
    if (!id || !name) return null;
    const min = Number.isInteger(c.min) && c.min >= 5 && c.min <= 600 ? c.min : 30;
    const dirts = Array.isArray(c.dirts) ? uniq(c.dirts.map(d => str(d, 20)).filter(Boolean)).slice(0, 10) : [];
    return { id, name, min, dirts };
  }
  function dateMap(o) {
    const r = {};
    if (o && typeof o === "object" && !Array.isArray(o)) for (const [k, v] of Object.entries(o)) if (k.length <= 40 && k !== "__proto__" && isYmd(v)) r[k] = v;
    return r;
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object") return null;
    const custom = [];
    if (Array.isArray(raw.custom)) raw.custom.slice(0, 60).forEach(c => { const x = cleanCustom(c); if (x && !custom.some(y => y.id === x.id)) custom.push(x); });
    const ids = new Set([...BUILT.keys(), ...custom.map(c => c.id)]);
    const sel = Array.isArray(raw.sel) ? uniq(raw.sel.filter(x => typeof x === "string" && ids.has(x))) : [];
    const mins = {};
    if (raw.mins && typeof raw.mins === "object" && !Array.isArray(raw.mins)) for (const [k, v] of Object.entries(raw.mins)) if (k.length <= 40 && k !== "__proto__" && Number.isInteger(v) && v >= 5 && v <= 600) mins[k] = v;
    return { v: 1, sel, custom, mins, start: isYmd(raw.start) ? raw.start : today, end: isYmd(raw.end) ? raw.end : defEnd(),
      mode: raw.mode === "weekend" ? "weekend" : "all", plan: dateMap(raw.plan), done: dateMap(raw.done) };
  }
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = clean({});
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || clean({}); save(); };

  // ---------- 場所と作業 ----------
  function customPlace(c) {
    const G = D.generic;
    const agents = new Set(); let other = false;
    const dirts = c.dirts.map(d => { const b = D.dirts.find(x => x.name === d); if (b) agents.add(b.a); else other = true; return { d, a: b ? b.a : "" }; });
    const order = agents.has("alk") ? 30 : agents.has("cl") || agents.has("acid") ? 46 : 65;
    const part = (as, min, key, label) => {
      as = AG_ORDER.filter(a => as.includes(a));
      return { key, label, min, a: as, soak: as.includes("cl"),
        tools: uniq(as.flatMap(a => G.tools[a])),
        steps: [G.first, ...as.map(a => G.steps[a]), ...(other && !as.includes("cl") ? [G.other] : []), G.last], cautions: [] };
    };
    let parts;
    if (agents.has("cl") && agents.has("acid")) {
      const m1 = Math.max(5, Math.round(c.min * 0.4 / 5) * 5);
      parts = [part(["cl"], m1, "a", "カビ取り"), part([...agents].filter(a => a !== "cl"), Math.max(5, c.min - m1), "b", "そのほか")];
    } else parts = [part([...agents], c.min)];
    return { id: c.id, name: c.name, area: -1, order, dirts, parts, custom: true };
  }
  const allPlaces = () => [...D.places, ...st.custom.map(customPlace)];
  const placeById = id => BUILT.get(id) || (st.custom.find(c => c.id === id) ? customPlace(st.custom.find(c => c.id === id)) : null);
  function partsOf(p) {
    return p.parts.map(pt => {
      const id = pt.key ? `${p.id}:${pt.key}` : p.id;
      return Object.assign({}, pt, { id, place: p, base: pt.min, min: st.mins[id] || pt.min, title: pt.label ? `${p.name}（${pt.label}）` : p.name, order: p.order });
    });
  }
  function selectedParts() {
    const ps = st.sel.map(placeById).filter(Boolean).map((p, i) => ({ p, i }));
    ps.sort((x, y) => x.p.order - y.p.order || x.i - y.i);
    return ps.flatMap(x => partsOf(x.p));
  }
  const uses = (parts, a) => parts.some(p => p.a.includes(a));
  const conflict = parts => uses(parts, "cl") && uses(parts, "acid");

  // ---------- 日にち ----------
  function dayList(from, to, mode) {
    const out = []; let d = from, n = 0;
    while (d <= to && n++ < 800) { const w = parseYmd(d).getDay(); if (mode === "all" || w === 0 || w === 6) out.push(d); d = addDays(d, 1); }
    return out;
  }
  const planFrom = () => st.start > today ? st.start : today;
  function dateProblem() {
    if (st.end < st.start) return "終わらせたい日は、始める日と同じか、それより後にしてください。";
    if (st.end < today) return "終わらせたい日が過ぎています。日にちを変えてください。";
    if (diffDays(planFrom(), st.end) > 400) return "1年以内の日にちにしてください。";
    if (!dayList(planFrom(), st.end, st.mode).length) return "この期間に土日がありません。「毎日」にするか、日にちを変えてください。";
    return "";
  }

  let lastRun = null;
  function regen() {
    lastRun = null;
    if (dateProblem()) return;
    const days = dayList(planFrom(), st.end, st.mode);
    const sel = selectedParts();
    const todo = sel.filter(p => !st.done[p.id]);
    const total = todo.reduce((s, p) => s + p.min, 0);
    const T = Math.max(Math.ceil(total / days.length), 30);
    // 合計の時間を日数で割って、順番どおりに区切る（使わない日は詰めて、終わりのほうを予備の日にする）
    let cum = 0;
    const raw = todo.map(p => { const i = Math.floor((cum + p.min / 2) / T); cum += p.min; return i; });
    const rank = new Map(uniq(raw).sort((a, b) => a - b).map((v, i) => [v, i]));
    const byDay = new Map();
    sel.filter(p => st.done[p.id] === today && days[0] === today).forEach(p => { if (!byDay.has(0)) byDay.set(0, []); byDay.get(0).push(p); });
    const plan = {}; let prev = 0;
    todo.forEach((p, k) => {
      let d = Math.max(Math.min(rank.get(raw[k]), days.length - 1), prev);
      // 塩素系と酸性が同じ日にならないよう、次の日へずらす
      while (d + 1 < days.length && conflict([...(byDay.get(d) || []), p])) d++;
      if (!byDay.has(d)) byDay.set(d, []);
      byDay.get(d).push(p);
      plan[p.id] = days[d]; prev = d;
    });
    sel.filter(p => st.done[p.id]).forEach(p => { plan[p.id] = st.plan[p.id] || st.done[p.id]; });
    st.plan = plan;
    const used = todo.length ? prev + 1 : 0;
    lastRun = { days: days.length, used, last: todo.length ? days[prev] : "", per: used ? Math.round(total / used / 5) * 5 : 0 };
  }
  function changed() { regen(); save(); render(); }

  // ---------- 紹介枠（いまは空） ----------
  const httpsOk = u => { try { return /^https:\/\//i.test(u) && new URL(u).protocol === "https:"; } catch (e) { return false; } };
  const PICKS = (Array.isArray(window.PICKS) ? window.PICKS : []).filter(p => p && typeof p === "object" && typeof p.when === "string" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && httpsOk(p.url)).slice(0, 200);
  function picksBox(tools) {
    if (!PICKS.length) return null;
    const list = PICKS.filter(p => tools.includes(p.when)).slice(0, 3);
    if (!list.length) return null;
    const box = el("div", "picks");
    box.append(el("h4", "pk-h", "あると便利なもの"));
    const ul = el("ul", "pk-list");
    list.forEach(p => {
      const li = el("li");
      const a = el("a", "pick");
      a.href = p.url; a.target = "_blank"; a.rel = "sponsored nofollow noopener noreferrer";
      a.append(el("span", "pk-pr", "PR"), el("b", "pk-t", p.title.slice(0, 60)));
      if (typeof p.note === "string" && p.note.trim()) a.append(el("span", "pk-n", p.note.slice(0, 80)));
      if (typeof p.shop === "string" && p.shop.trim()) a.append(el("span", "pk-s", p.shop.slice(0, 20)));
      li.append(a); ul.append(li);
    });
    box.append(ul, el("p", "pk-fine", "リンクから買うと、運営に紹介料が入ることがあります。"));
    return box;
  }

  // ---------- 表示 ----------
  const agTag = (a, extra) => { const s = el("span", `ag ag-${a}${extra ? " " + extra : ""}`, D.agents[a].name); return s; };

  function tile(p) {
    const on = st.sel.includes(p.id);
    const b = el("button", "tile"); b.type = "button";
    b.setAttribute("aria-pressed", String(on));
    b.dataset.id = p.id;
    const total = partsOf(p).reduce((s, x) => s + x.min, 0);
    b.append(el("span", "t-check", on ? "✓" : ""), el("b", "t-name", p.name.replace(/の(?=.)/g, "の\u200B")), el("small", "t-min", `約${hm(total)}`));
    const dots = el("span", "t-dots");
    uniq(p.parts.flatMap(x => x.a)).forEach(a => { const i = el("i", `dot ag-${a}`); i.title = D.agents[a].name; dots.append(i); });
    b.append(dots);
    b.addEventListener("click", () => {
      const i = st.sel.indexOf(p.id);
      if (i >= 0) st.sel.splice(i, 1); else st.sel.push(p.id);
      changed();
      const nb = document.querySelector(`.tile[data-id="${p.id}"]`); if (nb) nb.focus();
    });
    return b;
  }
  function renderPlaces() {
    const box = $("places"); box.replaceChildren();
    D.areas.forEach((name, ai) => {
      const g = el("div", "grp");
      g.append(el("h3", "grp-h", name));
      const grid = el("div", "tiles");
      D.places.filter(p => p.area === ai).forEach(p => grid.append(tile(p)));
      g.append(grid); box.append(g);
    });
    const g = el("div", "grp");
    g.append(el("h3", "grp-h", "自分で足した場所"));
    const grid = el("div", "tiles");
    st.custom.forEach(c => {
      const w = el("div", "tile-w");
      const del = el("button", "t-del", "×"); del.type = "button";
      del.setAttribute("aria-label", `「${c.name}」を消す`);
      del.addEventListener("click", () => removeCustom(c.id));
      w.append(tile(customPlace(c)), del);
      grid.append(w);
    });
    const add = el("button", "tile add"); add.type = "button"; add.id = "addPlace";
    add.append(el("b", "t-name", "＋ 自分で入力"), el("small", "t-min", "押し入れ、本棚など"));
    add.addEventListener("click", openCustom);
    grid.append(add);
    g.append(grid); box.append(g);

    const parts = selectedParts();
    const n = st.sel.length;
    $("picked").textContent = n ? `${n}か所を選びました（約${hm(parts.reduce((s, p) => s + p.min, 0))}）` : "";
    $("first").hidden = n > 0;
  }

  function renderWhen() {
    $("dStart").value = st.start; $("dEnd").value = st.end;
    document.querySelectorAll("#modeSeg button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === st.mode)));
    const prob = dateProblem();
    $("dateErr").textContent = prob;
    $("dEnd").setAttribute("aria-invalid", String(!!prob));
    let t = "";
    if (!prob && lastRun && lastRun.used) {
      t = `1日あたり約${hm(Math.max(lastRun.per, 5))}。${dayLabel(lastRun.last)}に終わる予定です。`;
      const spare = lastRun.days - lastRun.used;
      if (spare > 0) t += `そのあと予備の日が${spare}日あります。`;
    }
    $("perDay").textContent = t;
  }

  function renderBoard(parts) {
    $("board").hidden = !parts.length;
    if (!parts.length) return;
    const total = parts.reduce((s, p) => s + p.min, 0);
    const doneP = parts.filter(p => st.done[p.id]);
    const doneM = doneP.reduce((s, p) => s + p.min, 0);
    const pct = total ? Math.round(doneM / total * 100) : 0;
    $("ringFg").setAttribute("stroke-dasharray", `${pct} 100`);
    $("bdPct").textContent = `${pct}%`;
    const left = parts.filter(p => !st.done[p.id]);
    $("board").classList.toggle("all-done", !left.length);
    if (!left.length) {
      $("bdMain").textContent = "大掃除、おつかれさまでした！";
      $("bdSub").textContent = `${parts.length}件、すべて済みました。`;
      return;
    }
    $("bdMain").textContent = `のこり${left.length}件・約${hm(left.reduce((s, p) => s + p.min, 0))}`;
    const todays = left.filter(p => st.plan[p.id] === today);
    const next = left.filter(p => st.plan[p.id] > today).sort((a, b) => st.plan[a.id] < st.plan[b.id] ? -1 : 1)[0];
    const sub = [];
    if (todays.length) sub.push(`今日：${todays.map(p => p.title).join("、")}`);
    else if (next) sub.push(`次は${dayLabel(st.plan[next.id])}：${next.title}`);
    if (st.end >= today) sub.push(st.end === today ? "終わらせたい日は今日です" : `${md(st.end)}まであと${diffDays(today, st.end)}日`);
    $("bdSub").textContent = sub.join(" ／ ");
  }

  const openHow = new Set();
  function item(p) {
    const done = !!st.done[p.id];
    const li = el("li", "item" + (done ? " done" : ""));
    li.dataset.id = p.id;
    const top = el("label", "chk");
    const cb = el("input"); cb.type = "checkbox"; cb.checked = done; cb.dataset.id = p.id;
    cb.addEventListener("change", () => {
      if (cb.checked) st.done[p.id] = today; else delete st.done[p.id];
      save(); render();
      const n = document.querySelector(`.item input[data-id="${CSS.escape(p.id)}"]`);
      if (n) { n.focus(); if (cb.checked && !reduced()) n.closest(".item").classList.add("pop"); }
    });
    const tx = el("span", "it-txt");
    tx.append(el("span", "it-t", p.title));
    const meta = el("span", "it-meta");
    meta.append(el("span", "it-min", `約${hm(p.min)}`));
    if (p.soak) meta.append(el("span", "it-soak", p.place.id === "curtain" ? "洗濯の待ち時間あり" : "置いて待つ"));
    p.a.forEach(a => meta.append(agTag(a)));
    tx.append(meta);
    top.append(cb, el("span", "box"), tx);
    li.append(top);

    const how = el("details", "how");
    if (openHow.has(p.id)) how.open = true;
    how.addEventListener("toggle", () => { if (how.open) openHow.add(p.id); else openHow.delete(p.id); });
    how.append(el("summary", null, "手順と道具"));
    const inner = el("div", "how-in");
    if (p.a.includes("cl") || p.a.includes("acid")) {
      const w = el("div", "mix-s"); w.setAttribute("role", "note");
      w.append(el("b", null, "混ぜるな危険"),
        el("span", null, p.a.includes("cl") ? "塩素系の洗剤を使います。酸性の物（クエン酸・お酢・酸性の洗剤）と一緒に使わないでください。有毒なガスが出ます。" : "酸性の物を使います。塩素系の物（カビ取り剤・塩素系の漂白剤）と一緒に使わないでください。有毒なガスが出ます。"));
      inner.append(w);
    }
    const dirt = el("p", "dirt");
    dirt.append(el("span", "lbl", "汚れ"));
    const pd = p.place.dirts.filter(d => !d.a || p.a.includes(d.a));
    (pd.length ? pd : p.place.dirts).forEach(d => { const s = el("span", "dz" + (d.a ? ` ag-${d.a}` : ""), d.a ? `${d.d} → ${D.agents[d.a].name}` : d.d); dirt.append(s); });
    if (!p.place.dirts.length) dirt.append(el("span", "dz", "汚れの種類が入っていません"));
    inner.append(dirt);
    const ol = el("ol", "steps");
    p.steps.forEach(s => ol.append(el("li", null, s)));
    inner.append(ol);
    if (p.tools.length) {
      inner.append(el("h4", "sub-h", "使う道具"));
      const ul = el("ul", "tchips");
      p.tools.forEach(t => ul.append(el("li", null, t)));
      inner.append(ul);
      const pk = picksBox(p.tools); if (pk) inner.append(pk);
    }
    const cau = [...p.cautions];
    if (p.a.some(a => a !== "neu")) cau.unshift("窓を開けるか換気扇を回して、ゴム手袋をしてください。");
    if (cau.length) {
      inner.append(el("h4", "sub-h", "気をつけること"));
      const ul = el("ul", "cau");
      cau.forEach(s => ul.append(el("li", null, s)));
      inner.append(ul);
    }
    // 時間を変える
    const f = el("div", "min-f");
    const lab = el("label", "min-l");
    const inp = el("input"); inp.type = "text"; inp.inputMode = "numeric"; inp.autocomplete = "off"; inp.value = String(p.min); inp.id = "m-" + p.id.replace(/[^a-z0-9-]/gi, "_");
    lab.append(el("span", null, "かかる時間"), inp, el("span", null, "分"));
    const ok = el("button", "btn ghost small", "変える"); ok.type = "button";
    const err = el("p", "err"); err.setAttribute("role", "alert");
    const apply = () => {
      const n = toInt(inp.value);
      if (n == null || n < 5 || n > 600) { err.textContent = "5〜600の数字で入れてください。"; inp.setAttribute("aria-invalid", "true"); inp.focus(); return; }
      if (n === p.base) delete st.mins[p.id]; else st.mins[p.id] = n;
      changed();
      toast(`${p.title}を約${hm(n)}にしました。`);
    };
    ok.addEventListener("click", apply);
    inp.addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); apply(); } });
    f.append(lab, ok);
    inner.append(f, err);
    how.append(inner);
    li.append(how);
    return li;
  }

  function renderPlan(parts) {
    const days = $("days"); days.replaceChildren();
    $("planEmpty").hidden = parts.length > 0;
    $("planEmpty").textContent = parts.length ? "" : "場所を選ぶと、ここに日ごとの予定が出ます。";
    // そろえる物
    const left = parts.filter(p => !st.done[p.id]);
    const tools = new Map();
    left.forEach(p => p.tools.forEach(t => { if (!tools.has(t)) tools.set(t, new Set()); tools.get(t).add(p.place.name); }));
    $("toolBox").hidden = !tools.size;
    $("toolCnt").textContent = tools.size ? `${tools.size}種類` : "";
    $("toolList").replaceChildren(...[...tools].map(([t, ps]) => { const li = el("li"); li.append(el("b", null, t), el("small", null, [...ps].join("、"))); return li; }));
    // やり残し
    const late = left.filter(p => st.plan[p.id] && st.plan[p.id] < today);
    $("late").hidden = !late.length || !!dateProblem();
    $("lateTxt").textContent = late.length ? `過ぎた日のやり残しが${late.length}件あります。` : "";

    const groups = new Map();
    parts.forEach(p => { const d = st.plan[p.id] || ""; if (!groups.has(d)) groups.set(d, []); groups.get(d).push(p); });
    [...groups.keys()].sort().forEach(d => {
      const ps = groups.get(d).sort((a, b) => (b.soak && !st.done[b.id] ? 1 : 0) - (a.soak && !st.done[a.id] ? 1 : 0) || a.order - b.order);
      const li = el("li", "day" + (d === today ? " today" : d && d < today ? " past" : ""));
      const head = el("div", "day-h");
      const h = el("h3", null, d ? dayLabel(d) : "日にち未定");
      if (d === today) h.append(el("span", "badge", "今日"));
      head.append(h, el("span", "day-min", `約${hm(ps.reduce((s, p) => s + p.min, 0))}`));
      li.append(head);
      if (conflict(ps)) li.append(el("p", "warn", "この日は塩素系と酸性の洗剤を両方使います。続けて使わず、前の洗剤を水でよく流して、しばらく換気してから次へ進んでください。"));
      else if (ps.length > 1 && ps.some(p => p.soak && !st.done[p.id])) li.append(el("p", "tip", "置いて待つ作業から始めると、待つ間にほかの所を進められます。"));
      const ol = el("ol", "items");
      ps.forEach(p => ol.append(item(p)));
      li.append(ol);
      days.append(li);
    });
  }

  function render() {
    renderPlaces();
    renderWhen();
    const parts = selectedParts();
    renderBoard(parts);
    renderPlan(parts);
  }

  // ---------- 場所を足す ----------
  const cChecked = new Set();
  const dirtFc = window.FreeChoice({
    key: CK, set: "dirt", label: "汚れ", max: 20, placeholder: "手あか",
    builtins: () => D.dirts.map(d => ({ value: d.name, label: d.name })),
    onPick: v => { cChecked.add(v); renderDirts(); const c = document.querySelector(`#cDirts input[value="${CSS.escape(v)}"]`); if (c) c.focus(); },
    onChange: () => renderDirts(),
    onCancel: () => { const o = $("cDirts").querySelector(".fc-open"); if (o) o.focus(); }
  });
  function dirtChip(name, a) {
    const lab = el("label", "chip");
    const cb = el("input"); cb.type = "checkbox"; cb.value = name; cb.checked = cChecked.has(name);
    cb.addEventListener("change", () => { if (cb.checked) cChecked.add(name); else cChecked.delete(name); });
    const s = el("span", a ? `ag-${a}` : "ag-none");
    s.append(el("i", "dot"), document.createTextNode(name));
    lab.append(cb, s);
    return lab;
  }
  function renderDirts() {
    const own = dirtFc.values();
    [...cChecked].forEach(v => { if (!D.dirts.some(d => d.name === v) && !own.includes(v)) cChecked.delete(v); });
    const box = $("cDirts");
    box.replaceChildren(...D.dirts.map(d => dirtChip(d.name, d.a)), ...own.map(v => dirtFc.wrap(dirtChip(v, ""), v)), dirtFc.root);
  }
  const openD = d => { if (d.showModal) d.showModal(); else d.setAttribute("open", ""); };
  const closeD = d => { if (d.close) d.close(); else d.removeAttribute("open"); };
  function openCustom() {
    $("cName").value = ""; $("cMin").value = ""; $("cErr").textContent = "";
    $("cName").removeAttribute("aria-invalid"); $("cMin").removeAttribute("aria-invalid");
    cChecked.clear(); dirtFc.close(); renderDirts();
    openD($("cDlg")); $("cName").focus();
  }
  function cFail(msg, field) { $("cErr").textContent = msg; field.setAttribute("aria-invalid", "true"); field.focus(); }
  $("cName").addEventListener("keydown", e => { if (e.key === "Enter" && (e.isComposing || e.keyCode === 229)) e.preventDefault(); });
  $("cName").addEventListener("input", () => { $("cErr").textContent = ""; $("cName").removeAttribute("aria-invalid"); });
  $("cMin").addEventListener("input", () => { $("cErr").textContent = ""; $("cMin").removeAttribute("aria-invalid"); });
  $("cForm").addEventListener("submit", e => {
    e.preventDefault();
    const name = tidy($("cName").value);
    if (!name) return cFail("場所の名前を入れてください。", $("cName"));
    if (name.length > 20) return cFail("名前は20文字までで入れてください。", $("cName"));
    const b = D.places.find(p => same(p.name) === same(name)) || st.custom.find(c => same(c.name) === same(name));
    if (b) {
      if (!st.sel.includes(b.id)) st.sel.push(b.id);
      closeD($("cDlg")); changed();
      $("placeMsg").textContent = `「${b.name}」はもうあるので、そちらを選びました。`;
      return;
    }
    let min = 30;
    if ($("cMin").value.trim()) {
      min = toInt($("cMin").value);
      if (min == null || min < 5 || min > 600) return cFail("目安の時間は、5〜600の数字（分）で入れてください。", $("cMin"));
    }
    const c = { id: "c-" + uid(), name, min, dirts: [...cChecked] };
    st.custom.push(c); st.sel.push(c.id);
    closeD($("cDlg")); changed();
    $("placeMsg").textContent = `「${name}」を足して、予定に入れました。`;
    const t = document.querySelector(`.tile[data-id="${c.id}"]`); if (t) t.focus();
  });
  $("cCancel").addEventListener("click", () => { closeD($("cDlg")); $("addPlace").focus(); });
  $("cDlg").addEventListener("click", e => { if (e.target === $("cDlg")) closeD($("cDlg")); });

  function removeCustom(id) {
    const c = st.custom.find(x => x.id === id); if (!c) return;
    const snap = snapshot();
    st.custom = st.custom.filter(x => x.id !== id);
    st.sel = st.sel.filter(x => x !== id);
    [id, id + ":a", id + ":b"].forEach(k => { delete st.plan[k]; delete st.done[k]; delete st.mins[k]; });
    changed();
    toast(`「${c.name}」を消しました。`, () => { restore(snap); regen(); save(); render(); });
    const a = $("addPlace"); if (a) a.focus();
  }

  // ---------- 日にち ----------
  function setDate(input, k) {
    const v = input.value;
    if (!isYmd(v)) { $("dateErr").textContent = "日にちを選んでください。"; input.setAttribute("aria-invalid", "true"); return; }
    input.removeAttribute("aria-invalid");
    st[k] = v; changed();
  }
  $("dStart").addEventListener("change", () => setDate($("dStart"), "start"));
  $("dEnd").addEventListener("change", () => setDate($("dEnd"), "end"));
  document.querySelectorAll("#modeSeg button").forEach(b => b.addEventListener("click", () => { st.mode = b.dataset.v; changed(); b.focus(); }));
  $("replan").addEventListener("click", () => { changed(); toast("今日からの予定に組み直しました。"); });

  $("sampleBtn").addEventListener("click", () => {
    D.sample.forEach(id => { if (!st.sel.includes(id)) st.sel.push(id); });
    changed();
    $("placeMsg").textContent = "予定は、下の「3 予定」にできています。";
  });

  // ---------- 洗剤の選び方 ----------
  $("agentList").replaceChildren(...["alk", "acid", "cl", "neu"].map(a => {
    const g = D.agents[a];
    const li = el("li", `agent ag-${a}`);
    const h = el("p", "agent-h");
    h.append(el("span", `ag ag-${a}`, g.name), el("b", null, g.dirt));
    li.append(h, el("p", null, g.items), el("p", "care", g.care));
    return li;
  }));

  // ---------- 通知 ----------
  let toastTimer = 0, undoFn = null;
  function toast(msg, undo) {
    $("toastMsg").textContent = msg; undoFn = undo || null;
    $("toastUndo").hidden = !undo; $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $("toast").hidden = true; undoFn = null; }, 6000);
  }
  $("toastUndo").addEventListener("click", () => { if (undoFn) undoFn(); undoFn = null; $("toast").hidden = true; });

  $("resetBtn").addEventListener("click", () => {
    if (!st.sel.length && !Object.keys(st.done).length) { $("moveMsg").textContent = "消す物はありません。"; return; }
    if (!confirm("選んだ場所とチェックを消しますか？")) return;
    const snap = snapshot();
    st.sel = []; st.plan = {}; st.done = {}; st.mins = {};
    changed();
    toast("選んだ場所とチェックを消しました。", () => { restore(snap); regen(); save(); render(); });
  });

  // ---------- 引っ越し ----------
  const readCustom = () => { try { const o = JSON.parse(localStorage.getItem(CK) || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } };
  $("expBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ app: "osouji", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `osouji-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 2e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "osouji") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || (!data.sel.length && !data.custom.length)) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.sel.length && !confirm(`今の予定を、ファイルの${data.sel.length}か所と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data;
    if (custom && Array.isArray(custom.dirt)) { try { localStorage.setItem(CK, JSON.stringify({ dirt: custom.dirt.filter(v => typeof v === "string").map(v => tidy(v).slice(0, 20)).filter(Boolean).slice(0, 60) })); } catch (e) {} }
    if (selectedParts().some(p => !st.plan[p.id])) regen();
    save(); dirtFc.refresh(); render();
    $("moveMsg").textContent = `${data.sel.length}か所の予定を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} regen(); save(); render(); });
  });

  // ---------- はじめ ----------
  if (selectedParts().some(p => !st.plan[p.id])) { regen(); save(); }
  else if (!dateProblem()) {
    // 予備の日の表示のために、今の予定から数える
    const days = dayList(planFrom(), st.end, st.mode);
    const left = selectedParts().filter(p => !st.done[p.id] && st.plan[p.id] >= planFrom());
    if (left.length) {
      const last = left.map(p => st.plan[p.id]).sort().pop();
      const used = days.filter(d => d <= last).length;
      lastRun = { days: days.length, used, last, per: Math.round(left.reduce((s, p) => s + p.min, 0) / Math.max(1, uniq(left.map(p => st.plan[p.id])).length) / 5) * 5 };
    }
  }
  render();
})();
