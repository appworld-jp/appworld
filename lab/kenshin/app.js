// 健診の記録 — 健康診断の数値を年ごとに書き写し、項目ごとに前回との差を出す。基準値や判定は出さない。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-kenshin-v1";
  const CK = KEY + ".custom";
  const SVGNS = "http://www.w3.org/2000/svg";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const sv = (tag, attrs) => { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const isYmd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseYmd(s)) && ymd(parseYmd(s)) === s;
  let today = ymd(new Date());
  const jdate = s => { const d = parseYmd(s); return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`; };
  const sdate = s => { const d = parseYmd(s); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`; };
  const ym = s => { const d = parseYmd(s); return `${d.getFullYear()}年${d.getMonth() + 1}月`; };
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const vstr = (v, max) => typeof v === "string" ? v.normalize("NFKC").replace(/\s+/g, " ").trim().replace(/^[ー-]$/, "−").slice(0, max) : "";
  const same = s => String(s || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();

  // よくある項目（名前と、結果の紙によく書かれている単位）。基準値は持たない。
  const SUG = [
    ["身長", "cm"], ["体重", "kg"], ["BMI", ""], ["腹囲", "cm"],
    ["血圧（上）", "mmHg"], ["血圧（下）", "mmHg"],
    ["中性脂肪", "mg/dL"], ["HDLコレステロール", "mg/dL"], ["LDLコレステロール", "mg/dL"],
    ["AST（GOT）", "U/L"], ["ALT（GPT）", "U/L"], ["γ-GTP", "U/L"],
    ["空腹時血糖", "mg/dL"], ["HbA1c", "%"], ["尿酸", "mg/dL"], ["クレアチニン", "mg/dL"],
    ["ヘモグロビン", "g/dL"], ["視力（右）", ""], ["視力（左）", ""], ["尿糖", "", 1], ["尿たんぱく", "", 1]
  ];
  const SUG_TEXT = new Set(SUG.filter(s => s[2]).map(s => s[0]));
  const KINDS = ["健康診断", "人間ドック", "特定健診", "職場の健診"];

  // ---------- 数値 ----------
  const numOf = v => { const t = String(v || "").replace(/,/g, ""); return /^[-+]?\d+(\.\d+)?$/.test(t) ? Number(t) : null; };
  const decOf = v => { const m = String(v).replace(/,/g, "").match(/\.(\d+)$/); return m ? m[1].length : 0; };
  function diffText(a, b) { // a: 新しい, b: 前回（どちらも文字）
    const x = numOf(a), y = numOf(b);
    if (x == null || y == null) return null;
    const d = Math.max(decOf(a), decOf(b));
    const v = Number((x - y).toFixed(d));
    if (v === 0) return { t: "変わらず", dir: 0 };
    return { t: (v > 0 ? "+" : "−") + Math.abs(v).toFixed(d), dir: v > 0 ? 1 : -1 };
  }

  // ---------- 保存 ----------
  function cleanItem(r) {
    if (!r || typeof r !== "object") return null;
    const name = str(r.name, 20); if (!name) return null;
    if (typeof r.id !== "string" || !/^[\w-]{1,24}$/.test(r.id)) return null;
    return { id: r.id, name, unit: str(r.unit, 14), sample: r.sample === true };
  }
  function cleanExam(r, ids) {
    if (!r || typeof r !== "object" || !isYmd(r.date)) return null;
    const vals = {};
    if (r.vals && typeof r.vals === "object") for (const k in r.vals) {
      if (!ids.has(k)) continue;
      const o = r.vals[k]; if (!o || typeof o !== "object") continue;
      const v = vstr(o.v, 12); if (!v) continue;
      vals[k] = { v, j: str(o.j, 12) };
    }
    return { id: typeof r.id === "string" && /^[\w-]{1,24}$/.test(r.id) ? r.id : uid(), date: r.date, kind: str(r.kind, 20) || "健康診断", all: str(r.all, 20), note: str(r.note, 60), vals, sample: r.sample === true };
  }
  function clean(raw) {
    const items = []; const seen = new Set();
    (Array.isArray(raw && raw.items) ? raw.items.slice(0, 200) : []).forEach(r => { const c = cleanItem(r); if (c && !seen.has(c.id)) { seen.add(c.id); items.push(c); } });
    const exams = (Array.isArray(raw && raw.exams) ? raw.exams.slice(0, 300) : []).map(r => cleanExam(r, seen)).filter(Boolean);
    return { items, exams };
  }
  let st = { items: [], exams: [] };
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast("保存できませんでした。ブラウザの設定で、サイトのデータの保存を許可してください。"); } }
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)); save(); };

  const sorted = () => st.exams.slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0); // 古い順
  const series = id => sorted().filter(e => e.vals[id]).map(e => ({ e, v: e.vals[id].v, j: e.vals[id].j }));
  const withUnit = (v, it) => it.unit && numOf(v) != null ? `${v} ${it.unit}` : v;

  // ---------- 小さなグラフ ----------
  function spark(points, w, h, big) {
    const nums = points.map(p => numOf(p.v)).filter(n => n != null);
    if (nums.length < 2) return null;
    const ps = points.filter(p => numOf(p.v) != null);
    let lo = Math.min(...nums), hi = Math.max(...nums);
    if (hi === lo) { hi += 1; lo -= 1; }
    const padY = big ? 14 : 5, padX = big ? 16 : 5;
    const x = i => padX + (ps.length === 1 ? 0 : i * (w - padX * 2) / (ps.length - 1));
    const y = n => h - padY - (n - lo) * (h - padY * 2) / (hi - lo);
    const svg = sv("svg", { viewBox: `0 0 ${w} ${h}`, class: big ? "sp sp-big" : "sp", "aria-hidden": "true", focusable: "false" });
    if (big) for (let i = 0; i < 4; i++) svg.append(sv("line", { x1: 0, x2: w, y1: 8 + i * (h - 16) / 3, y2: 8 + i * (h - 16) / 3, class: "sp-grid" }));
    svg.append(sv("polyline", { points: ps.map((p, i) => `${x(i).toFixed(1)},${y(numOf(p.v)).toFixed(1)}`).join(" "), class: "sp-line" }));
    ps.forEach((p, i) => {
      const last = i === ps.length - 1;
      svg.append(sv("circle", { cx: x(i).toFixed(1), cy: y(numOf(p.v)).toFixed(1), r: big ? (last ? 5 : 3.5) : (last ? 3 : 2), class: last ? "sp-dot last" : "sp-dot" }));
      if (big) {
        const t = sv("text", { x: x(i).toFixed(1), y: (y(numOf(p.v)) - 9).toFixed(1), class: "sp-lbl", "text-anchor": i === 0 ? "start" : last ? "end" : "middle" });
        t.textContent = p.v; svg.append(t);
      }
    });
    return svg;
  }

  // ---------- 表示 ----------
  let view = "card";
  try { if (localStorage.getItem(KEY + ".view") === "table") view = "table"; } catch (e) {}
  function renderSum() {
    const ex = sorted();
    $("sum").hidden = !ex.length;
    if (!ex.length) return;
    $("sumN").textContent = `${ex.length}回`;
    $("sumLast").textContent = sdate(ex[ex.length - 1].date);
    $("sumItems").textContent = `${st.items.filter(it => series(it.id).length).length}項目`;
  }
  function itemCard(it) {
    const s = series(it.id);
    const li = el("li", "it");
    if (it.id === flashId) li.classList.add("flash");
    const b = el("button", "it-b"); b.type = "button";
    const head = el("span", "it-h");
    head.append(el("span", "it-n", it.name));
    if (it.unit) head.append(el("span", "it-u", it.unit));
    b.append(head);
    if (!s.length) {
      b.classList.add("none");
      b.append(el("span", "it-none", "まだ数値がありません"));
      b.setAttribute("aria-label", `${it.name}。まだ数値がありません。開く`);
    } else {
      const last = s[s.length - 1], prev = s[s.length - 2];
      const val = el("span", "it-v");
      val.append(el("b", null, last.v));
      if (last.j) val.append(el("span", "jd", last.j));
      b.append(val);
      const d = prev ? diffText(last.v, prev.v) : null;
      const line = el("span", "it-d");
      let label = `${it.name}、${ym(last.e.date)}は${withUnit(last.v, it)}`;
      if (d) {
        const mark = el("span", "arrow " + (d.dir > 0 ? "up" : d.dir < 0 ? "down" : "flat"), d.dir > 0 ? "▲" : d.dir < 0 ? "▼" : "＝");
        mark.setAttribute("aria-hidden", "true");
        line.append(mark, el("b", null, d.t + (d.dir && it.unit ? " " + it.unit : "")), el("span", "nw", `（${ym(prev.e.date)}から）`));
        label += `、${ym(prev.e.date)}から${d.dir === 0 ? "変わらず" : d.t + (it.unit ? it.unit : "")}`;
      } else if (prev) {
        line.append(document.createTextNode(`前回（${ym(prev.e.date)}）は ${prev.v}`));
        label += `、前回は${prev.v}`;
      } else {
        line.append(document.createTextNode(`${ym(last.e.date)}の1回だけ`));
      }
      b.append(line);
      const g = spark(s, 96, 34, false);
      if (g) { const w = el("span", "it-g"); w.append(g); b.append(w); }
      b.setAttribute("aria-label", label + "。くわしく見る");
    }
    b.addEventListener("click", () => openItem(it.id));
    li.append(b);
    return li;
  }
  function renderCards() {
    const used = st.items.filter(it => series(it.id).length);
    const rest = st.items.filter(it => !series(it.id).length);
    $("items").replaceChildren(...used.concat(rest).map(itemCard));
  }
  function renderTable() {
    const ex = sorted().reverse(); // 新しい順に左から
    const t = $("tbl");
    const thead = el("thead"), tr = el("tr");
    const th0 = el("th", "c0", "項目"); th0.scope = "col"; tr.append(th0);
    ex.forEach(e => { const th = el("th"); th.scope = "col"; th.append(el("span", "th-d", sdate(e.date)), el("small", null, e.kind)); tr.append(th); });
    thead.append(tr);
    const tb = el("tbody");
    st.items.forEach(it => {
      if (!series(it.id).length) return;
      const r = el("tr");
      const th = el("th", "c0"); th.scope = "row"; th.append(el("span", null, it.name)); if (it.unit) th.append(el("small", null, it.unit));
      r.append(th);
      ex.forEach((e, i) => {
        const td = el("td");
        const o = e.vals[it.id];
        if (!o) { td.append(el("span", "nil", "—")); td.setAttribute("aria-label", "記録なし"); }
        else {
          td.append(el("b", null, o.v));
          if (o.j) td.append(el("span", "jd", o.j));
          const older = ex.slice(i + 1).find(x => x.vals[it.id]);
          const d = older ? diffText(o.v, older.vals[it.id].v) : null;
          if (d) td.append(el("small", "td-d", d.dir === 0 ? "＝" : d.t));
        }
        r.append(td);
      });
      tb.append(r);
    });
    if (ex.some(e => e.all)) {
      const r = el("tr", "all");
      const th = el("th", "c0", "総合判定"); th.scope = "row"; r.append(th);
      ex.forEach(e => r.append(el("td", null, e.all || "—")));
      tb.append(r);
    }
    t.replaceChildren(thead, tb);
  }
  function renderExams() {
    const ex = sorted().reverse();
    $("exList").replaceChildren(...ex.map(e => {
      const li = el("li");
      const b = el("button", "ex"); b.type = "button";
      const n = Object.keys(e.vals).length;
      b.append(el("span", "ex-d", jdate(e.date)), el("span", "ex-k", e.kind));
      const sub = [`${n}項目`]; if (e.all) sub.push(`総合判定 ${e.all}`);
      b.append(el("span", "ex-s", sub.join("・")));
      if (e.note) b.append(el("span", "ex-note", e.note));
      b.setAttribute("aria-label", `${jdate(e.date)}の${e.kind}、${sub.join("、")}。直す`);
      b.addEventListener("click", () => openEdit(e));
      li.append(b); return li;
    }));
  }
  function renderPicks() {
    const box = $("picks");
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const ok = p => { if (!p || typeof p !== "object" || typeof p.url !== "string" || typeof p.title !== "string" || !p.title.trim()) return false; if (!/^https:\/\//i.test(p.url)) return false; try { return new URL(p.url).protocol === "https:"; } catch (e) { return false; } };
    const list = st.exams.length ? raw.filter(p => ok(p) && p.when === "健康診断").slice(0, 3) : [];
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
  let flashId = "";
  function render() {
    today = ymd(new Date());
    const any = st.exams.length > 0;
    $("empty").hidden = any;
    $("sampleBar").hidden = !st.exams.some(e => e.sample);
    $("views").hidden = !any;
    $("vCard").setAttribute("aria-pressed", String(view === "card"));
    $("vTable").setAttribute("aria-pressed", String(view === "table"));
    $("cardSec").hidden = !any || view !== "card";
    $("tableSec").hidden = !any || view !== "table";
    $("examSec").hidden = !any;
    renderSum();
    if (any) { if (view === "card") renderCards(); else renderTable(); renderExams(); }
    else { $("items").replaceChildren(); $("tbl").replaceChildren(); $("exList").replaceChildren(); }
    $("copyBox").hidden = true; $("copyMsg").textContent = "";
    renderPicks();
    flashId = "";
  }
  function setView(v) { view = v; try { localStorage.setItem(KEY + ".view", v); } catch (e) {} render(); }
  $("vCard").addEventListener("click", () => setView("card"));
  $("vTable").addEventListener("click", () => setView("table"));

  // ---------- 種類（自分で入力つき） ----------
  let kindSel = "健康診断";
  const kindFc = window.FreeChoice({
    key: CK, set: "kind", label: "種類", max: 20, placeholder: "市の検診",
    builtins: () => KINDS.map(k => ({ value: k, label: k })),
    onChange: () => renderKinds(),
    onPick: v => { kindSel = v; renderKinds(); }
  });
  function renderKinds() {
    const chip = v => {
      const l = el("label"); const r = el("input"); r.type = "radio"; r.name = "kind"; r.value = v; r.checked = v === kindSel;
      r.addEventListener("change", () => { kindSel = v; });
      l.append(r, el("span", null, v)); return l;
    };
    const own = kindFc.values();
    const nodes = KINDS.map(chip);
    own.forEach(v => nodes.push(kindFc.wrap(chip(v), v)));
    if (kindSel && !KINDS.includes(kindSel) && !own.includes(kindSel)) nodes.push(chip(kindSel));
    $("kindChips").replaceChildren(...nodes, kindFc.root);
  }

  // ---------- 結果を書き写す ----------
  let editId = null;
  let rows = []; // { id, name, unit, draft, v, j }
  function rowValues() {
    rows.forEach(r => {
      const box = $("rows").querySelector(`[data-id="${r.id}"]`);
      if (!box) return;
      r.v = box.querySelector(".r-v").value; r.j = box.querySelector(".r-j").value; r.unit = box.querySelector(".r-u").value;
    });
  }
  function prevOf(itemId) {
    const date = $("fDate").value;
    const list = sorted().filter(e => e.vals[itemId] && e.id !== editId && (!isYmd(date) || e.date < date));
    return list.length ? list[list.length - 1] : null;
  }
  function renderRows(focusId) {
    const nodes = rows.map(r => {
      const box = el("div", "row"); box.dataset.id = r.id;
      const head = el("div", "r-h");
      head.append(el("span", "r-n", r.name));
      const pv = prevOf(r.id);
      if (pv) head.append(el("small", "r-p", `前回 ${pv.vals[r.id].v}`));
      if (r.draft) {
        const x = el("button", "r-x", "×"); x.type = "button";
        x.setAttribute("aria-label", `「${r.name}」を外す`);
        x.addEventListener("click", () => { rowValues(); rows = rows.filter(z => z !== r); renderRows(); renderSug(); });
        head.append(x);
      }
      const v = el("input", "r-v"); v.type = "text"; v.maxLength = 12; v.autocomplete = "off"; v.value = r.v || "";
      const textual = SUG_TEXT.has(r.name) || series(r.id).some(p => numOf(p.v) == null);
      v.inputMode = textual ? "text" : "decimal";
      v.placeholder = textual ? "（−）" : "";
      v.setAttribute("aria-label", `${r.name}の数値`);
      const u = el("input", "r-u"); u.type = "text"; u.maxLength = 14; u.autocomplete = "off"; u.value = r.unit || ""; u.placeholder = "単位";
      u.setAttribute("aria-label", `${r.name}の単位`);
      const j = el("input", "r-j"); j.type = "text"; j.maxLength = 12; j.autocomplete = "off"; j.value = r.j || ""; j.placeholder = "判定";
      j.setAttribute("aria-label", `${r.name}の判定（紙に書いてあれば）`);
      [v, u, j].forEach(i => i.addEventListener("input", () => { if ($("fErr").textContent) clearErr(); }));
      const line = el("div", "r-in"); line.append(v, u, j);
      box.append(head, line);
      return box;
    });
    if (!nodes.length) nodes.push(el("p", "rows-none", "下の候補から、結果の紙にある項目を選んでください。"));
    $("rows").replaceChildren(...nodes);
    if (focusId) { const b = $("rows").querySelector(`[data-id="${focusId}"] .r-v`); if (b) b.focus(); }
  }
  function addRow(name) {
    rowValues();
    const hit = rows.find(r => same(r.name) === same(name));
    if (hit) { renderRows(hit.id); return; }
    const exist = st.items.find(it => same(it.name) === same(name));
    const sug = SUG.find(s => same(s[0]) === same(name));
    const r = exist ? { id: exist.id, name: exist.name, unit: exist.unit, draft: true, v: "", j: "" }
      : { id: uid(), name: str(name, 20), unit: sug ? sug[1] : "", draft: true, isNew: true, v: "", j: "" };
    rows.push(r);
    renderRows(r.id); renderSug();
  }
  const itemFc = window.FreeChoice({
    key: CK, set: "item", label: "項目の名前", max: 20, placeholder: "眼圧（右）",
    builtins: () => SUG.map(s => ({ value: s[0], label: s[0] })),
    onChange: () => renderSug(),
    onPick: v => addRow(v)
  });
  function renderSug() {
    const inRows = new Set(rows.map(r => same(r.name)));
    const chip = name => { const b = el("button", "sg", "＋ " + name); b.type = "button"; b.setAttribute("aria-label", `「${name}」を足す`); b.addEventListener("click", () => addRow(name)); return b; };
    const nodes = [];
    st.items.filter(it => !inRows.has(same(it.name))).forEach(it => nodes.push(chip(it.name)));
    const shown = new Set(st.items.map(it => same(it.name)));
    SUG.forEach(s => { if (!inRows.has(same(s[0])) && !shown.has(same(s[0]))) nodes.push(chip(s[0])); });
    itemFc.values().forEach(v => { if (!inRows.has(same(v)) && !shown.has(same(v))) nodes.push(itemFc.wrap(chip(v), v)); });
    $("sugChips").replaceChildren(...nodes, itemFc.root);
  }
  function clearErr() { $("fErr").textContent = ""; $("form").querySelectorAll("[aria-invalid]").forEach(i => i.removeAttribute("aria-invalid")); }
  function openEdit(e) {
    editId = e ? e.id : null;
    $("eH").textContent = e ? `${jdate(e.date)}の結果` : "結果を書き写す";
    $("fDate").value = e ? e.date : today;
    $("fDate").max = today;
    $("fAll").value = e ? e.all : "";
    $("fNote").value = e ? e.note : "";
    kindSel = e ? e.kind : (sorted().length ? sorted()[sorted().length - 1].kind : "健康診断");
    // 前に使った項目は最初から並べる
    rows = st.items.map(it => ({ id: it.id, name: it.name, unit: it.unit, draft: false, v: e && e.vals[it.id] ? e.vals[it.id].v : "", j: e && e.vals[it.id] ? e.vals[it.id].j : "" }));
    $("eMore").hidden = !e;
    kindFc.close(); itemFc.close(); renderKinds(); renderRows(); renderSug(); clearErr();
    $("edit").showModal();
    if (!e) { const f = $("rows").querySelector(".r-v"); (f || $("fDate")).focus(); }
  }
  $("addBtn").addEventListener("click", () => openEdit(null));
  $("eCancel").addEventListener("click", () => $("edit").close());
  $("fDate").addEventListener("change", () => { rowValues(); renderRows(); clearErr(); });
  function fail(node, msg) { $("fErr").textContent = msg; node.setAttribute("aria-invalid", "true"); node.focus(); }
  $("form").addEventListener("submit", ev => {
    ev.preventDefault();
    rowValues();
    const date = $("fDate").value;
    if (!isYmd(date)) return fail($("fDate"), "健診を受けた日を入れてください。");
    if (date > today) return fail($("fDate"), "これから受ける健診は、結果が出てから書き写してください。");
    const vals = {}; const keep = [];
    for (const r of rows) {
      const v = vstr(r.v, 12);
      if (!v) continue;
      keep.push(r);
      vals[r.id] = { v, j: str(r.j, 12) };
    }
    if (!keep.length) {
      const f = $("rows").querySelector(".r-v");
      return f ? fail(f, "数値を1つ以上入れてください。") : ($("fErr").textContent = "下の候補から項目を足して、数値を入れてください。");
    }
    const snap = snapshot();
    // 項目：新しく足した物を加え、単位の書き換えを反映
    rows.forEach(r => {
      const it = st.items.find(x => x.id === r.id);
      if (it) { if (str(r.unit, 14) !== it.unit && (vals[r.id] || r.draft)) it.unit = str(r.unit, 14); }
      else if (vals[r.id]) st.items.push({ id: r.id, name: r.name, unit: str(r.unit, 14), sample: false });
    });
    const old = editId ? st.exams.find(x => x.id === editId) : null;
    const rec = { id: editId || uid(), date, kind: kindSel || "健康診断", all: str($("fAll").value, 20), note: str($("fNote").value, 60), vals, sample: old ? old.sample : false };
    if (old) Object.assign(old, rec); else st.exams.push(rec);
    save(); $("edit").close(); render();
    toast(old ? `${jdate(date)}の結果を保存しました。` : `${jdate(date)}の結果を${keep.length}項目、書き写しました。`, () => { restore(snap); render(); });
  });
  $("eDel").addEventListener("click", () => {
    const e = st.exams.find(x => x.id === editId); if (!e) return;
    const snap = snapshot();
    st.exams = st.exams.filter(x => x.id !== e.id); save(); $("edit").close(); render();
    toast(`${jdate(e.date)}の記録を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 項目の詳しい表示 ----------
  let itemId = null;
  function openItem(id) {
    const it = st.items.find(x => x.id === id); if (!it) return;
    itemId = id;
    $("iH").textContent = it.name;
    $("iName").value = it.name; $("iUnit").value = it.unit; $("iErr").textContent = "";
    $("iName").removeAttribute("aria-invalid");
    const s = series(id);
    const g = spark(s, 320, 120, true);
    $("iSpark").replaceChildren(...(g ? [g] : []));
    $("iSpark").hidden = !g;
    const list = s.slice().reverse().map((p, i, arr) => {
      const li = el("li");
      li.append(el("span", "h-d", jdate(p.e.date)));
      const v = el("span", "h-v"); v.append(el("b", null, p.v)); if (it.unit && numOf(p.v) != null) v.append(el("small", null, it.unit));
      if (p.j) v.append(el("span", "jd", p.j));
      li.append(v);
      const older = arr[i + 1];
      const d = older ? diffText(p.v, older.v) : null;
      li.append(el("span", "h-x", d ? (d.dir === 0 ? "前回と同じ" : `前回から ${d.t}`) : ""));
      return li;
    });
    if (!list.length) list.push(el("li", "h-none", "まだ数値がありません。"));
    $("iHist").replaceChildren(...list);
    const idx = st.items.indexOf(it);
    $("iUp").disabled = idx === 0; $("iDown").disabled = idx === st.items.length - 1;
    $("itemDlg").showModal();
  }
  $("iCancel").addEventListener("click", () => $("itemDlg").close());
  $("itemForm").addEventListener("submit", ev => {
    ev.preventDefault();
    const it = st.items.find(x => x.id === itemId); if (!it) return;
    const name = str($("iName").value, 20);
    if (!name) { $("iErr").textContent = "項目の名前を入れてください。"; $("iName").setAttribute("aria-invalid", "true"); $("iName").focus(); return; }
    if (st.items.some(x => x !== it && same(x.name) === same(name))) { $("iErr").textContent = "同じ名前の項目がもうあります。別の名前にしてください。"; $("iName").setAttribute("aria-invalid", "true"); $("iName").focus(); return; }
    const snap = snapshot();
    it.name = name; it.unit = str($("iUnit").value, 14);
    flashId = it.id; save(); $("itemDlg").close(); render();
    toast(`「${name}」を保存しました。`, () => { restore(snap); render(); });
  });
  function move(dir) {
    const i = st.items.findIndex(x => x.id === itemId); const j = i + dir;
    if (i < 0 || j < 0 || j >= st.items.length) return;
    [st.items[i], st.items[j]] = [st.items[j], st.items[i]];
    save(); render(); openItemRefresh();
  }
  function openItemRefresh() { const id = itemId; $("itemDlg").close(); openItem(id); }
  $("iUp").addEventListener("click", () => move(-1));
  $("iDown").addEventListener("click", () => move(1));
  $("iDel").addEventListener("click", () => {
    const it = st.items.find(x => x.id === itemId); if (!it) return;
    const n = series(it.id).length;
    if (n && !confirm(`「${it.name}」と、その${n}回分の数値を消しますか？`)) return;
    const snap = snapshot();
    st.items = st.items.filter(x => x !== it);
    st.exams.forEach(e => { delete e.vals[it.id]; });
    save(); $("itemDlg").close(); render();
    toast(`「${it.name}」を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 文字でコピー ----------
  function textOut() {
    const ex = sorted();
    const lines = [`健康診断の記録（${jdate(today)}に書き出し）`, ""];
    ex.slice().reverse().forEach(e => lines.push(`・${jdate(e.date)} ${e.kind}${e.all ? "（総合判定 " + e.all + "）" : ""}`));
    lines.push("");
    st.items.forEach(it => {
      const s = series(it.id); if (!s.length) return;
      const parts = s.map(p => `${parseYmd(p.e.date).getFullYear()}年 ${p.v}${p.j ? "（" + p.j + "）" : ""}`);
      const d = s.length > 1 ? diffText(s[s.length - 1].v, s[s.length - 2].v) : null;
      lines.push(`${it.name}${it.unit ? "（" + it.unit + "）" : ""}：${parts.join(" → ")}${d ? `　前回から ${d.t}` : ""}`);
    });
    return lines.join("\n");
  }
  $("copyBtn").addEventListener("click", async () => {
    const t = textOut();
    try { await navigator.clipboard.writeText(t); $("copyMsg").textContent = "コピーしました。メモやメールに貼り付けられます。"; $("copyBox").hidden = true; }
    catch (e) { const b = $("copyBox"); b.value = t; b.hidden = false; b.focus(); b.select(); $("copyMsg").textContent = "コピーできませんでした。下の文字を長押しして選んでください。"; }
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot();
    const y = parseYmd(today).getFullYear();
    const defs = [["身長", "cm"], ["体重", "kg"], ["腹囲", "cm"], ["血圧（上）", "mmHg"], ["血圧（下）", "mmHg"], ["LDLコレステロール", "mg/dL"], ["HbA1c", "%"], ["尿たんぱく", ""]];
    const ids = defs.map(([n, u]) => {
      const hit = st.items.find(it => same(it.name) === same(n));
      if (hit) return hit.id;
      const it = { id: uid(), name: n, unit: u, sample: true }; st.items.push(it); return it.id;
    });
    const V = [
      ["164.2", "60.8", "78.5", "118", "74", "112", "5.4", "−"],
      ["164.0", "62.1", "80.0", "124", "79", "121", "5.5", "−"],
      ["164.1", "63.4", "81.2", "121", "77", "128", "5.5", "±"]
    ];
    const J = [["", "", "", "", "", "", "", ""], ["", "", "", "", "", "", "", ""], ["", "", "", "", "", "B", "", "B"]];
    const dates = [`${y - 2}-10-14`, `${y - 1}-10-09`, `${y}-10-07`].map(d => d > today ? `${Number(d.slice(0, 4)) - 1}${d.slice(4)}` : d);
    dates.forEach((d, k) => {
      const vals = {}; ids.forEach((id, i) => { vals[id] = { v: V[k][i], j: J[k][i] }; });
      st.exams.push({ id: uid(), date: d, kind: "職場の健診", all: k === 2 ? "B" : "A", note: "", vals, sample: true });
    });
    save(); render();
    toast("例を入れました。項目ごとに前回との差が出ています。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    st.exams = st.exams.filter(e => !e.sample);
    st.items = st.items.filter(it => !it.sample || series(it.id).length);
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
    const blob = new Blob([JSON.stringify({ app: "kenshin", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `kenshin-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "kenshin") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.exams.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.exams.length && !confirm(`今の記録を、ファイルの${data.exams.length}回分と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {}; ["kind", "item"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    renderKinds(); render();
    $("moveMsg").textContent = `${data.exams.length}回分を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} renderKinds(); render(); });
  });

  document.addEventListener("visibilitychange", () => { if (!document.hidden && ymd(new Date()) !== today) render(); });
  renderKinds();
  render();
})();
