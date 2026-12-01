// 家族の体温メモ — 家族ごとに体温・時刻・症状・飲んだ薬を記録し、小さなグラフと、病院で見せる1画面のまとめを出す。
// 医療の判断はしない（熱があるかどうか、受診が必要かどうかは出さない）。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-taion-v1";
  const CK = KEY + ".custom";
  const SVGNS = "http://www.w3.org/2000/svg";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const sv = (tag, attrs, cls) => { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (cls) e.setAttribute("class", cls); return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const WD = "日月火水木金土";
  const COLORS = 6;
  const toAt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const parseAt = s => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(s || ""); if (!m) return null; const d = new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]); return toAt(d) === s ? d : null; };
  const isAt = s => typeof s === "string" && !!parseAt(s);
  const ms = s => parseAt(s).getTime();
  const dayKey = s => s.slice(0, 10);
  const hm = s => s.slice(11, 16).replace(/^0/, "");
  const mdw = s => { const d = parseAt(s) || new Date(s + "T00:00"); return `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`; };
  const t1 = n => n.toFixed(1);
  function when(s) {
    const d = parseAt(s), now = new Date();
    const today = toAt(now).slice(0, 10), y = new Date(now); y.setDate(y.getDate() - 1);
    if (dayKey(s) === today) return `今日 ${hm(s)}`;
    if (dayKey(s) === toAt(y).slice(0, 10)) return `昨日 ${hm(s)}`;
    return `${d.getMonth() + 1}月${d.getDate()}日 ${hm(s)}`;
  }
  function ago(s) {
    const m = Math.round((Date.now() - ms(s)) / 60000);
    if (m < 1) return "たった今";
    if (m < 60) return `${m}分前`;
    const h = Math.floor(m / 60);
    if (h < 48) return `${h}時間前`;
    return `${Math.floor(h / 24)}日前`;
  }
  // 「372」→ 37.2 のように、点を打たずに入れても読む
  function parseTemp(s) {
    let t = String(s || "").normalize("NFKC").replace(/[℃度\s]/g, "").replace(/[．。]/g, ".");
    if (!t) return { empty: true };
    if (/^\d{3}$/.test(t)) t = t.slice(0, 2) + "." + t.slice(2);
    if (!/^\d{2}(\.\d{1,2})?$/.test(t)) return { bad: true };
    const n = Math.round(Number(t) * 10) / 10;
    return n >= 34 && n <= 42.9 ? { n } : { bad: true };
  }
  const okTemp = v => typeof v === "number" && Number.isFinite(v) && v >= 34 && v <= 42.9;

  const SYMS = ["寒気", "せき", "鼻水・鼻づまり", "のどの痛み", "頭痛", "だるい", "吐き気・嘔吐", "下痢", "腹痛", "発疹", "食欲がない", "機嫌が悪い"];

  // ---------- 保存 ----------
  const strList = (a, max, n) => Array.isArray(a) ? [...new Set(a.map(v => str(v, max)).filter(Boolean))].slice(0, n) : [];
  function cleanPerson(p) {
    if (!p || typeof p !== "object") return null;
    const name = str(p.name, 12); if (!name) return null;
    return { id: str(p.id, 24) || uid(), name, color: Number.isInteger(p.color) && p.color >= 0 && p.color < COLORS ? p.color : 0, normal: okTemp(p.normal) ? Math.round(p.normal * 10) / 10 : null, note: str(p.note, 60), sample: p.sample === true };
  }
  function cleanRec(r, ids) {
    if (!r || typeof r !== "object" || !ids.has(r.who) || !isAt(r.at)) return null;
    const rec = { id: str(r.id, 24) || uid(), who: r.who, at: r.at, temp: okTemp(r.temp) ? Math.round(r.temp * 10) / 10 : null, sym: strList(r.sym, 20, 20), med: strList(r.med, 20, 10), memo: str(r.memo, 60), sample: r.sample === true };
    return rec.temp != null || rec.sym.length || rec.med.length || rec.memo ? rec : null;
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.people)) return null;
    const people = raw.people.slice(0, 20).map(cleanPerson).filter(Boolean);
    const ids = new Set(people.map(p => p.id));
    const recs = Array.isArray(raw.recs) ? raw.recs.slice(0, 5000).map(r => cleanRec(r, ids)).filter(Boolean) : [];
    return { v: 1, people, recs };
  }
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = { v: 1, people: [], recs: [] };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || { v: 1, people: [], recs: [] }; save(); };
  const person = id => st.people.find(p => p.id === id);
  const recsOf = id => st.recs.filter(r => r.who === id).sort((a, b) => b.at.localeCompare(a.at));
  const lastTemp = id => { const r = recsOf(id).find(x => x.temp != null); return r ? r.temp : null; };

  // ---------- グラフ ----------
  // recs は新しい順でも古い順でもよい。from〜to（ミリ秒）の体温だけを線にする。熱かどうかの線は引かない（平熱は使う人が入れた値）。
  function graph(box, p, recs, from, to, size) {
    const W = size === "spark" ? 240 : 340, H = size === "spark" ? 64 : size === "mid" ? 150 : 180;
    const L = size === "spark" ? 4 : 34, R = size === "spark" ? 6 : 12, T = size === "spark" ? 6 : 12, B = size === "spark" ? 6 : 22;
    const pts = recs.filter(r => r.temp != null && ms(r.at) >= from && ms(r.at) <= to).sort((a, b) => a.at.localeCompare(b.at));
    box.replaceChildren();
    if (!pts.length) { if (size !== "spark") box.append(el("p", "g-none", "この期間に体温の記録はありません。")); return pts; }
    const temps = pts.map(r => r.temp).concat(p.normal != null ? [p.normal] : []);
    let lo = Math.floor((Math.min(...temps) - 0.2) * 2) / 2, hi = Math.ceil((Math.max(...temps) + 0.2) * 2) / 2;
    while (hi - lo < 1.5) { lo -= 0.5; if (hi - lo < 1.5) hi += 0.5; }
    const x = t => L + (W - L - R) * (t - from) / Math.max(1, to - from);
    const y = v => T + (H - T - B) * (hi - v) / (hi - lo);
    const svg = sv("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", preserveAspectRatio: "none" }, `g-svg pc${p.color}`);
    const mx = pts.reduce((a, r) => r.temp > a.temp ? r : a, pts[0]), last = pts[pts.length - 1];
    svg.setAttribute("aria-label", `${p.name}の体温のグラフ。記録${pts.length}回、いちばん高いのは${t1(mx.temp)}度（${when(mx.at)}）、最新は${t1(last.temp)}度。`);
    if (size !== "spark") {
      for (let v = lo; v <= hi + 1e-9; v += 0.5) {
        const whole = Math.abs(v - Math.round(v)) < 1e-9;
        svg.append(sv("line", { x1: L, x2: W - R, y1: y(v), y2: y(v) }, whole ? "g-grid strong" : "g-grid"));
        if (whole) { const tx = sv("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end" }, "g-lab"); tx.textContent = String(v); svg.append(tx); }
      }
      // 日付の区切り
      const d = new Date(from); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 1);
      const span = to - from, step = span > 8 * 864e5 ? Math.ceil(span / 864e5 / 6) : 1;
      let i = 0;
      for (; d.getTime() < to; d.setDate(d.getDate() + 1), i++) {
        const xx = x(d.getTime());
        svg.append(sv("line", { x1: xx, x2: xx, y1: T, y2: H - B }, "g-day"));
        if (i % step === 0) { const tx = sv("text", { x: xx + 3, y: H - 6 }, "g-lab"); tx.textContent = `${d.getMonth() + 1}/${d.getDate()}`; svg.append(tx); }
      }
    }
    if (p.normal != null && p.normal >= lo && p.normal <= hi) {
      svg.append(sv("line", { x1: L, x2: W - R, y1: y(p.normal), y2: y(p.normal) }, "g-normal"));
      if (size !== "spark") { const tx = sv("text", { x: W - R, y: y(p.normal) - 4, "text-anchor": "end" }, "g-lab g-nlab"); tx.textContent = `平熱 ${t1(p.normal)}`; svg.append(tx); }
    }
    if (pts.length > 1) svg.append(sv("polyline", { points: pts.map(r => `${x(ms(r.at)).toFixed(1)},${y(r.temp).toFixed(1)}`).join(" ") }, "g-line"));
    pts.forEach(r => svg.append(sv("circle", { cx: x(ms(r.at)).toFixed(1), cy: y(r.temp).toFixed(1), r: size === "spark" ? 2.6 : 3.6 }, r === last ? "g-pt last" : "g-pt")));
    box.append(svg);
    return pts;
  }

  // ---------- 表示 ----------
  let view = { name: "home" }, filterWho = "", shown = 30, dRange = 3, sRange = 3;
  function route() {
    const m = /^#(p|show)\/(.+)$/.exec(location.hash);
    view = m && person(decodeURIComponent(m[2])) ? { name: m[1] === "p" ? "detail" : "show", id: decodeURIComponent(m[2]) } : { name: "home" };
  }
  const go = h => { if (location.hash === h) { route(); render(); } else location.hash = h; };
  window.addEventListener("hashchange", () => { route(); render(); window.scrollTo(0, 0); });

  function avatar(p) { const a = el("span", `av pc${p.color}`, [...(p.name.replace(/^例[：:]\s*/, "") || p.name)][0]); a.setAttribute("aria-hidden", "true"); return a; }
  function tags(list, cls) { const w = el("span", `tags ${cls || ""}`); list.forEach(s => w.append(el("span", "tag", s))); return w; }
  function lastMed(id) { return recsOf(id).find(r => r.med.length); }

  function renderPeople() {
    const now = Date.now();
    $("people").replaceChildren(...st.people.map(p => {
      const li = el("li", `pcard pc${p.color}`);
      const head = el("div", "pc-h");
      const nb = el("button", "pc-name"); nb.type = "button";
      nb.append(avatar(p), el("span", null, p.name), el("span", "pc-go", "くわしく ›"));
      nb.setAttribute("aria-label", `${p.name}の記録をくわしく見る`);
      nb.addEventListener("click", () => go(`#p/${encodeURIComponent(p.id)}`));
      head.append(nb); li.append(head);
      const rs = recsOf(p.id), lt = rs.find(r => r.temp != null);
      const body = el("div", "pc-b");
      if (lt) {
        const big = el("p", "pc-temp"); big.append(el("b", null, t1(lt.temp)), el("span", "u", "℃"));
        body.append(big, el("p", "pc-when", `${when(lt.at)}（${ago(lt.at)}）`));
      } else body.append(el("p", "pc-empty", rs.length ? "体温の記録はまだありません。" : "まだ記録がありません。"));
      li.append(body);
      const g = el("div", "graph spark"); const pts = graph(g, p, rs, now - 72 * 36e5, now, "spark");
      if (pts.length) { li.append(g); }
      const recent = rs.find(r => r.sym.length && now - ms(r.at) < 72 * 36e5);
      if (recent) li.append(tags(recent.sym, "pc-sym"));
      const lm = lastMed(p.id);
      if (lm && now - ms(lm.at) < 7 * 864e5) li.append(el("p", "pc-med", `最後の薬：${lm.med.join("、")}（${when(lm.at)}・${ago(lm.at)}）`));
      const rb = el("button", "btn small pc-rec", "記録する"); rb.type = "button";
      rb.setAttribute("aria-label", `${p.name}の体温を記録する`);
      rb.addEventListener("click", () => openEdit(null, p.id));
      li.append(rb);
      return li;
    }));
  }
  function recRow(r, showName) {
    const p = person(r.who);
    const li = el("li", `rec pc${p.color}`);
    const b = el("button", "rec-b"); b.type = "button";
    b.setAttribute("aria-label", `${showName ? p.name + "、" : ""}${when(r.at)}${r.temp != null ? "、" + t1(r.temp) + "度" : ""}（編集）`);
    const top = el("span", "rec-top");
    if (showName) top.append(avatar(p));
    top.append(el("span", "rec-when", showName ? when(r.at) : hm(r.at)));
    if (r.temp != null) { const t = el("span", "rec-temp"); t.append(el("b", null, t1(r.temp)), document.createTextNode("℃")); top.append(t); }
    b.append(top);
    if (r.sym.length) b.append(tags(r.sym));
    if (r.med.length) b.append(el("span", "rec-med", `薬：${r.med.join("、")}`));
    if (r.memo) b.append(el("span", "rec-memo", r.memo));
    b.addEventListener("click", () => openEdit(r.id));
    li.append(b); return li;
  }
  function renderRecent() {
    const any = st.recs.length > 0;
    $("recent").hidden = !any;
    if (!any) return;
    if (filterWho && !person(filterWho)) filterWho = "";
    const fb = (id, label) => { const b = el("button", "fl", label); b.type = "button"; b.setAttribute("aria-pressed", String(filterWho === id)); b.addEventListener("click", () => { filterWho = id; shown = 30; render(); }); return b; };
    $("filter").replaceChildren(fb("", "みんな"), ...st.people.map(p => fb(p.id, p.name)));
    $("filter").hidden = st.people.length < 2;
    const xs = st.recs.filter(r => !filterWho || r.who === filterWho).sort((a, b) => b.at.localeCompare(a.at));
    $("recentN").textContent = `${xs.length}件`;
    $("recs").replaceChildren(...xs.slice(0, shown).map(r => recRow(r, true)));
    $("moreBtn").hidden = xs.length <= shown;
  }
  function rangeBtns(box, cur, opts, onPick) {
    box.replaceChildren(...opts.map(([v, label]) => { const b = el("button", "fl", label); b.type = "button"; b.setAttribute("aria-pressed", String(v === cur)); b.addEventListener("click", () => onPick(v)); return b; }));
  }
  const RANGES = [[1, "24時間"], [3, "3日"], [7, "7日"], [30, "30日"]];
  function renderDetail() {
    const p = person(view.id);
    $("dName").replaceChildren(avatar(p), document.createTextNode(p.name));
    $("dCard").className = `d-card pc${p.color}`;
    const bits = []; if (p.normal != null) bits.push(`平熱 ${t1(p.normal)}℃`); if (p.note) bits.push(p.note);
    $("dNote").textContent = bits.join("　"); $("dNote").hidden = !bits.length;
    rangeBtns($("dRange"), dRange, RANGES, v => { dRange = v; render(); });
    const rs = recsOf(p.id), now = Date.now();
    const pts = graph($("dGraph"), p, rs, now - dRange * 864e5, now, "big");
    if (pts.length) { const mx = pts.reduce((a, r) => r.temp > a.temp ? r : a, pts[0]); $("dCap").textContent = `いちばん高い体温 ${t1(mx.temp)}℃（${when(mx.at)}）・体温の記録 ${pts.length}回`; }
    else $("dCap").textContent = "";
    const box = $("dRecs"); box.replaceChildren();
    let day = "", ul = null;
    rs.forEach(r => {
      if (dayKey(r.at) !== day) {
        day = dayKey(r.at);
        const li = el("li", "dgroup"); li.append(el("h3", null, mdw(r.at))); ul = el("ol", "recs inner"); li.append(ul); box.append(li);
      }
      ul.append(recRow(r, false));
    });
    $("dNone").hidden = !!rs.length;
  }
  function summary(p, days) {
    const now = Date.now(), from = now - days * 864e5;
    const rs = recsOf(p.id).filter(r => ms(r.at) >= from).reverse(); // 古い順
    const temps = rs.filter(r => r.temp != null);
    const sym = new Map(), med = new Map();
    rs.forEach(r => {
      r.sym.forEach(s => { if (!sym.has(s)) sym.set(s, { first: r.at, last: r.at, n: 0 }); const o = sym.get(s); o.last = r.at; o.n++; });
      r.med.forEach(s => { if (!med.has(s)) med.set(s, []); med.get(s).push(r.at); });
    });
    const mx = temps.length ? temps.reduce((a, r) => r.temp > a.temp ? r : a, temps[0]) : null;
    return { rs, temps, sym, med, mx, from, now, last: temps[temps.length - 1] || null };
  }
  function renderShow() {
    const p = person(view.id);
    rangeBtns($("sRange"), sRange, RANGES.slice(0, 3), v => { sRange = v; render(); });
    const s = summary(p, sRange);
    $("sheet").className = `sheet pc${p.color}`;
    $("sName").textContent = `${p.name}の記録`;
    $("sSpan").textContent = s.rs.length ? `${when(s.rs[0].at)} から ${when(s.rs[s.rs.length - 1].at)} まで（直近${sRange === 1 ? "24時間" : sRange + "日"}・${s.rs.length}件）` : `直近${sRange === 1 ? "24時間" : sRange + "日"}の記録はありません。`;
    const pn = [p.note, p.normal != null ? `平熱 ${t1(p.normal)}℃` : ""].filter(Boolean).join("　");
    $("sPnote").textContent = pn; $("sPnote").hidden = !pn;
    const nums = [];
    const num = (k, v, sub) => { const d = el("div", "s-num"); d.append(el("small", null, k), el("b", null, v)); if (sub) d.append(el("span", null, sub)); return d; };
    if (s.mx) nums.push(num("いちばん高い体温", `${t1(s.mx.temp)}℃`, when(s.mx.at)));
    if (s.last) nums.push(num("最新の体温", `${t1(s.last.temp)}℃`, when(s.last.at)));
    if (s.temps.length) nums.push(num("体温を測った回数", `${s.temps.length}回`));
    $("sNums").replaceChildren(...nums);
    graph($("sGraph"), p, s.rs, s.from, s.now, "mid");
    $("sSym").replaceChildren(...(s.sym.size ? [...s.sym].map(([k, o]) => { const li = el("li"); li.append(el("b", null, k), el("span", null, o.n > 1 ? `${when(o.first)} 〜 ${when(o.last)}（${o.n}回）` : when(o.first))); return li; }) : [el("li", "none", "記録はありません。")]));
    $("sMed").replaceChildren(...(s.med.size ? [...s.med].map(([k, ats]) => { const li = el("li"); li.append(el("b", null, k), el("span", null, ats.map(when).join("、"))); return li; }) : [el("li", "none", "記録はありません。")]));
    $("sRows").replaceChildren(...s.rs.slice().reverse().map(r => {
      const tr = el("tr");
      tr.append(el("td", "c-at", when(r.at)), el("td", "c-t", r.temp != null ? `${t1(r.temp)}℃` : "—"));
      tr.append(el("td", "c-n", [r.sym.join("、"), r.med.length ? `薬：${r.med.join("、")}` : "", r.memo].filter(Boolean).join(" ／ ") || "—"));
      return tr;
    }));
  }
  function showText(p) {
    const s = summary(p, sRange), L = [];
    L.push(`${p.name}の記録（直近${sRange === 1 ? "24時間" : sRange + "日"}）`);
    if (p.note) L.push(p.note);
    if (p.normal != null) L.push(`平熱 ${t1(p.normal)}℃`);
    if (s.mx) L.push(`いちばん高い体温：${t1(s.mx.temp)}℃（${when(s.mx.at)}）`);
    if (s.sym.size) L.push(`症状：${[...s.sym].map(([k, o]) => `${k}（${when(o.first)}から）`).join("、")}`);
    if (s.med.size) L.push(`薬：${[...s.med].map(([k, ats]) => `${k}（${ats.map(when).join("、")}）`).join("、")}`);
    L.push("");
    s.rs.forEach(r => L.push([when(r.at), r.temp != null ? `${t1(r.temp)}℃` : "", r.sym.join("、"), r.med.length ? `薬：${r.med.join("、")}` : "", r.memo].filter(Boolean).join("　")));
    return L.join("\n");
  }

  // ---------- 紹介枠 ----------
  function renderPicks() {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["体温計", "経口補水液"]);
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    const box = $("picks");
    if (!ok.length || !st.people.length) { box.hidden = true; $("pickList").replaceChildren(); return; }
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
    if (view.name !== "home" && !person(view.id)) view = { name: "home" };
    const any = st.people.length > 0;
    $("home").hidden = view.name !== "home"; $("detail").hidden = view.name !== "detail"; $("show").hidden = view.name !== "show";
    $("hd").classList.toggle("slim", view.name !== "home");
    $("empty").hidden = any; $("recBar").hidden = !any; $("addPersonWrap").hidden = !any;
    $("sampleBar").hidden = !st.people.some(p => p.sample);
    if (view.name === "home") { renderPeople(); renderRecent(); renderPicks(); }
    else if (view.name === "detail") renderDetail();
    else renderShow();
  }
  $("moreBtn").addEventListener("click", () => { shown += 30; render(); });
  $("dBack").addEventListener("click", () => go(""));
  $("dEdit").addEventListener("click", () => openPerson(view.id));
  $("dRec").addEventListener("click", () => openEdit(null, view.id));
  $("dShow").addEventListener("click", () => go(`#show/${encodeURIComponent(view.id)}`));
  $("sBack").addEventListener("click", () => go(`#p/${encodeURIComponent(view.id)}`));
  $("sCopy").addEventListener("click", async () => {
    const t = showText(person(view.id));
    try { await navigator.clipboard.writeText(t); $("sMsg").textContent = "コピーしました。メッセージやメモに貼り付けられます。"; }
    catch (e) { $("sMsg").textContent = "コピーできませんでした。この画面をそのまま見せるか、画面を保存してください。"; }
  });

  // ---------- はじめの1人 ----------
  function nextColor() { const used = st.people.map(p => p.color); for (let i = 0; i < COLORS; i++) if (!used.includes(i)) return i; return st.people.length % COLORS; }
  function addPerson(name) { const p = cleanPerson({ id: uid(), name, color: nextColor() }); st.people.push(p); save(); return p; }
  $("firstForm").addEventListener("submit", e => {
    e.preventDefault();
    const name = str($("firstName").value, 12);
    if (!name) { $("firstErr").textContent = "名前を入れてください（例：はると）。"; $("firstName").setAttribute("aria-invalid", "true"); $("firstName").focus(); return; }
    $("firstErr").textContent = ""; $("firstName").removeAttribute("aria-invalid"); $("firstName").value = "";
    const p = addPerson(name); render(); openEdit(null, p.id);
  });
  $("firstName").addEventListener("input", () => { $("firstErr").textContent = ""; $("firstName").removeAttribute("aria-invalid"); });

  // ---------- 記録の入力 ----------
  let editId = null, whoSel = "", symSel = new Set(), medSel = new Set();
  const symFc = window.FreeChoice({
    key: CK, set: "sym", label: "症状", max: 20, placeholder: "目のかゆみ、関節が痛い",
    builtins: () => SYMS.map(s => ({ value: s, label: s })),
    onChange: () => renderSyms(),
    onPick: v => { symSel.add(v); renderSyms(); }
  });
  const medFc = window.FreeChoice({
    key: CK, set: "med", label: "薬の名前", max: 20, placeholder: "かぜ薬（朝の分）", openText: "＋ 薬の名前を入力",
    builtins: () => [],
    onChange: () => renderMeds(),
    onPick: v => { medSel.add(v); renderMeds(); }
  });
  function check(name, v, on, onChange) {
    const l = el("label"); const c = el("input"); c.type = "checkbox"; c.name = name; c.value = v; c.checked = on;
    c.addEventListener("change", () => onChange(c.checked)); l.append(c, el("span", null, v)); return l;
  }
  function renderSyms() {
    const c = v => check("sym", v, symSel.has(v), on => { if (on) symSel.add(v); else symSel.delete(v); });
    const own = symFc.values();
    const nodes = SYMS.map(c);
    own.forEach(v => nodes.push(symFc.wrap(c(v), v)));
    [...symSel].filter(v => !SYMS.includes(v) && !own.includes(v)).forEach(v => nodes.push(c(v)));
    $("symChips").replaceChildren(...nodes, symFc.root);
  }
  function renderMeds() {
    const c = v => check("med", v, medSel.has(v), on => { if (on) medSel.add(v); else medSel.delete(v); });
    const own = medFc.values();
    const nodes = own.map(v => medFc.wrap(c(v), v));
    [...medSel].filter(v => !own.includes(v)).forEach(v => nodes.push(c(v)));
    $("medChips").replaceChildren(...nodes, medFc.root);
  }
  function renderWho() {
    const nodes = st.people.map(p => {
      const l = el("label", `pc${p.color}`); const r = el("input"); r.type = "radio"; r.name = "who"; r.value = p.id; r.checked = p.id === whoSel;
      r.addEventListener("change", () => { whoSel = p.id; clearErr(); });
      const sp = el("span"); sp.append(avatar(p), document.createTextNode(p.name));
      l.append(r, sp); return l;
    });
    const add = el("button", "fc-open", "＋ 家族を追加"); add.type = "button"; add.id = "whoAddBtn";
    add.addEventListener("click", () => { $("whoAdd").hidden = false; add.hidden = true; $("whoName").value = ""; $("whoName").focus(); });
    $("whoChips").replaceChildren(...nodes, add);
  }
  function closeWhoAdd() { $("whoAdd").hidden = true; const b = $("whoAddBtn"); if (b) b.hidden = false; $("whoName").removeAttribute("aria-invalid"); }
  function whoOk() {
    const name = str($("whoName").value, 12);
    if (!name) { $("fErr").textContent = "家族の名前を入れてください。"; $("whoName").setAttribute("aria-invalid", "true"); $("whoName").focus(); return; }
    const ex = st.people.find(p => p.name === name);
    const p = ex || addPerson(name);
    whoSel = p.id; closeWhoAdd(); clearErr(); renderWho(); render();
  }
  $("whoOk").addEventListener("click", whoOk);
  $("whoNo").addEventListener("click", () => { closeWhoAdd(); const b = $("whoAddBtn"); if (b) b.focus(); });
  $("whoName").addEventListener("keydown", e => {
    if (e.key === "Enter") { e.preventDefault(); if (e.isComposing || e.keyCode === 229) return; whoOk(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeWhoAdd(); }
  });
  function step(d) {
    const cur = parseTemp($("fTemp").value);
    const base = cur.n != null ? cur.n : (whoSel && lastTemp(whoSel)) || 36.5;
    const n = Math.min(42.9, Math.max(34, Math.round((cur.n != null ? base + d : base) * 10) / 10));
    $("fTemp").value = t1(n); clearErr();
  }
  $("tMinus").addEventListener("click", () => step(-0.1));
  $("tPlus").addEventListener("click", () => step(0.1));
  $("atNow").addEventListener("click", () => { $("fAt").value = toAt(new Date()); });
  function clearErr() { $("fErr").textContent = ""; ["fTemp", "fAt"].forEach(k => $(k).removeAttribute("aria-invalid")); }
  ["fTemp", "fAt", "fMemo"].forEach(k => $(k).addEventListener("input", clearErr));
  function openEdit(id, who) {
    editId = id || null;
    const r = id ? st.recs.find(x => x.id === id) : null;
    $("eH").textContent = r ? "記録を編集" : "体温を記録";
    whoSel = r ? r.who : who || (st.people.length === 1 ? st.people[0].id : (filterWho || ""));
    $("fTemp").value = r && r.temp != null ? t1(r.temp) : "";
    $("fAt").value = r ? r.at : toAt(new Date());
    $("fMemo").value = r ? r.memo : "";
    symSel = new Set(r ? r.sym : []); medSel = new Set(r ? r.med : []);
    symFc.close(); medFc.close(); closeWhoAdd();
    renderWho(); renderSyms(); renderMeds(); clearErr();
    $("eDel").hidden = !r;
    $("edit").showModal();
    if (!r) $("fTemp").focus();
  }
  $("recBtn").addEventListener("click", () => openEdit());
  $("eCancel").addEventListener("click", () => $("edit").close());
  function fail(id, msg) { $("fErr").textContent = msg; if (id) { $(id).setAttribute("aria-invalid", "true"); $(id).focus(); } }
  $("form").addEventListener("submit", e => {
    e.preventDefault();
    if (!whoSel || !person(whoSel)) return fail(null, "だれの記録か選んでください。");
    const t = parseTemp($("fTemp").value);
    if (t.bad) return fail("fTemp", "体温は 37.2 のように数字で入れてください（34.0〜42.9℃）。");
    const at = $("fAt").value;
    if (!isAt(at)) return fail("fAt", "日時を入れてください。");
    if (ms(at) > Date.now() + 10 * 60000) return fail("fAt", "これから先の日時になっています。測った日時を入れてください。");
    const memo = str($("fMemo").value, 60);
    if (t.empty && !symSel.size && !medSel.size && !memo) return fail("fTemp", "体温か、症状・薬・メモのどれかを入れてください。");
    const old = editId ? st.recs.find(x => x.id === editId) : null;
    const snap = snapshot();
    const rec = cleanRec({ id: editId || uid(), who: whoSel, at, temp: t.n != null ? t.n : null, sym: [...symSel], med: [...medSel], memo, sample: old ? old.sample : false }, new Set(st.people.map(p => p.id)));
    if (old) st.recs[st.recs.indexOf(old)] = rec; else st.recs.push(rec);
    save(); $("edit").close(); render();
    const p = person(rec.who);
    toast(old ? "記録を直しました。" : `${p.name}：${rec.temp != null ? t1(rec.temp) + "℃を" : ""}記録しました。`, () => { restore(snap); render(); });
  });
  $("eDel").addEventListener("click", () => {
    const r = st.recs.find(x => x.id === editId); if (!r) return;
    const snap = snapshot();
    st.recs.splice(st.recs.indexOf(r), 1); save(); $("edit").close(); render();
    toast("記録を消しました。", () => { restore(snap); render(); });
  });

  // ---------- 家族の編集 ----------
  let pId = null, pColor = 0;
  function renderPColors() {
    const nodes = [];
    for (let i = 0; i < COLORS; i++) {
      const l = el("label", `sw pc${i}`); const r = el("input"); r.type = "radio"; r.name = "pcolor"; r.value = String(i); r.checked = i === pColor;
      r.setAttribute("aria-label", `色 ${i + 1}`); r.addEventListener("change", () => { pColor = i; });
      l.append(r, el("i")); nodes.push(l);
    }
    $("pColors").replaceChildren(...nodes);
  }
  function openPerson(id) {
    pId = id || null;
    const p = id ? person(id) : null;
    $("pH").textContent = p ? "家族を編集" : "家族を追加";
    $("pName").value = p ? p.name : ""; $("pNormal").value = p && p.normal != null ? t1(p.normal) : ""; $("pNote").value = p ? p.note : "";
    pColor = p ? p.color : nextColor();
    renderPColors(); $("pErr").textContent = ""; ["pName", "pNormal"].forEach(k => $(k).removeAttribute("aria-invalid"));
    $("pDel").hidden = !p;
    $("pEdit").showModal(); if (!p) $("pName").focus();
  }
  $("addPersonBtn").addEventListener("click", () => openPerson());
  $("pCancel").addEventListener("click", () => $("pEdit").close());
  ["pName", "pNormal"].forEach(k => $(k).addEventListener("input", () => { $("pErr").textContent = ""; $(k).removeAttribute("aria-invalid"); }));
  $("pForm").addEventListener("submit", e => {
    e.preventDefault();
    const pf = (id, msg) => { $("pErr").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); };
    const name = str($("pName").value, 12);
    if (!name) return pf("pName", "名前を入れてください。");
    const t = parseTemp($("pNormal").value);
    if (t.bad) return pf("pNormal", "平熱は 36.4 のように数字で入れてください。");
    const snap = snapshot();
    const old = pId ? person(pId) : null;
    const p = cleanPerson({ id: pId || uid(), name, color: pColor, normal: t.n != null ? t.n : null, note: $("pNote").value, sample: old ? old.sample : false });
    if (old) st.people[st.people.indexOf(old)] = p; else st.people.push(p);
    save(); $("pEdit").close(); render();
    toast(old ? "保存しました。" : `${p.name}を追加しました。`, () => { restore(snap); render(); });
  });
  $("pDel").addEventListener("click", () => {
    const p = person(pId); if (!p) return;
    const n = st.recs.filter(r => r.who === p.id).length;
    if (n && !confirm(`${p.name}と、${n}件の記録を消しますか？`)) return;
    const snap = snapshot();
    st.people.splice(st.people.indexOf(p), 1); st.recs = st.recs.filter(r => r.who !== p.id); save();
    $("pEdit").close(); go("");
    toast(`${p.name}を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const now = new Date(); now.setSeconds(0, 0);
    const h = n => toAt(new Date(now.getTime() - n * 36e5));
    const a = cleanPerson({ id: uid(), name: "例：はると", color: 0, normal: 36.6, note: "5歳、体重18kg（例）", sample: true });
    const b = cleanPerson({ id: uid(), name: "例：ママ", color: 2, normal: 36.2, note: "", sample: true });
    st.people.push(a, b);
    const ids = new Set(st.people.map(p => p.id));
    [[a, 46, 37.4, ["だるい"], [], "夕方から元気がない"], [a, 42, 38.3, ["寒気", "だるい"], [], ""], [a, 38, 38.6, ["せき"], ["解熱剤（例）"], "眠れていない"],
     [a, 30, 37.9, ["せき"], [], ""], [a, 24, 37.6, ["せき", "鼻水・鼻づまり"], [], "朝ごはんは半分"], [a, 18, 38.2, ["せき"], ["解熱剤（例）"], ""],
     [a, 10, 37.5, ["せき"], [], ""], [a, 3, 37.1, ["せき", "鼻水・鼻づまり"], [], "水分はとれている"],
     [b, 20, 37.2, ["のどの痛み"], [], ""], [b, 4, 36.9, ["のどの痛み"], ["のどあめ"], ""]]
      .forEach(([p, ago, temp, sym, med, memo]) => { const r = cleanRec({ id: uid(), who: p.id, at: h(ago), temp, sym, med, memo, sample: true }, ids); if (r) st.recs.push(r); });
    save(); render();
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    const keep = new Set(st.people.filter(p => !p.sample).map(p => p.id));
    st.people = st.people.filter(p => keep.has(p.id)); st.recs = st.recs.filter(r => keep.has(r.who) && !r.sample); save(); go("");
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
    const blob = new Blob([JSON.stringify({ app: "taion", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `taion-${toAt(new Date()).slice(0, 10)}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "taion") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.people.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.people.length && !confirm(`今の記録を、ファイルの${data.people.length}人・${data.recs.length}件と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {}; ["sym", "med"].forEach(k => { if (Array.isArray(custom[k])) c[k] = strList(custom[k], 20, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    go(""); render();
    $("moveMsg").textContent = `${data.people.length}人・${data.recs.length}件を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  // ときどき「〜時間前」を直す
  setInterval(() => { if (!document.hidden && view.name === "home" && !$("edit").open) renderPeople(); }, 60000);

  route(); render();
})();
