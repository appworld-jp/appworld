// 検針メモ — 電気・ガス・水道の毎月の使用量と請求額を記録し、去年の同じ月とくらべる。単価の計算はしない。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-meter-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const isYm = s => typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s) && +s.slice(0, 4) >= 1990 && +s.slice(0, 4) <= 2100;
  const ymOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const addM = (ym, n) => { const [y, m] = ym.split("-").map(Number); return ymOf(new Date(y, m - 1 + n, 1)); };
  const Y = ym => +ym.slice(0, 4), M = ym => +ym.slice(5, 7);
  const ymText = ym => `${Y(ym)}年${M(ym)}月分`;
  let thisYm = ymOf(new Date());
  const fmt = (n, d) => n.toLocaleString("ja-JP", { maximumFractionDigits: d == null ? 2 : d });

  const KINDS = [["電気", "kWh", "#D99A00"], ["ガス", "m³", "#2F6FDE"], ["水道", "m³", "#1597AC"]];
  const BUILT = KINDS.map(k => k[0]);
  const UNIT_OF = Object.fromEntries(KINDS.map(k => [k[0], k[1]]));
  const COLOR_OF = Object.fromEntries(KINDS.map(k => [k[0], k[2]]));
  const UNITS = ["kWh", "m³", "L", "kg", ""];
  const unitLabel = u => u || "（単位なし）";
  const colorOf = k => COLOR_OF[k] || "#7C8790";
  const WHEN = { "電気": ["節電", "電気"], "水道": ["節水", "水道"], "ガス": ["ガス", "節約"] };

  // ---------- 保存 ----------
  const num = (v, max) => typeof v === "number" && isFinite(v) && v >= 0 && v <= max ? Math.round(v * 100) / 100 : null;
  function cleanRec(r) {
    if (!r || typeof r !== "object") return null;
    const kind = str(r.kind, 20);
    if (!kind || !isYm(r.ym)) return null;
    const use = num(r.use, 9999999), bill = num(r.bill, 99999999);
    if (use == null && bill == null) return null;
    const unit = UNIT_OF[kind] || (UNITS.includes(r.unit) ? r.unit : "");
    return { id: str(r.id, 24) || uid(), kind, ym: r.ym, use, bill: bill == null ? null : Math.round(bill), unit, two: r.two === true, note: str(r.note, 30), sample: r.sample === true };
  }
  function clean(raw) {
    const seen = new Set();
    const recs = (Array.isArray(raw && raw.recs) ? raw.recs.slice(0, 3000) : []).map(cleanRec).filter(r => r && !seen.has(r.kind + "|" + r.ym) && seen.add(r.kind + "|" + r.ym));
    return { recs, sel: str(raw && raw.sel, 20) || "電気", metric: raw && raw.metric === "bill" ? "bill" : "use" };
  }
  let st = { recs: [], sel: "電気", metric: "use" };
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast("保存できませんでした。ブラウザの設定で、サイトのデータの保存を許可してください。"); } }
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)); save(); };

  // ---------- 種類（自分で入力つき） ----------
  let kindSel = "電気";
  const kindFc = window.FreeChoice({
    key: CK, set: "kind", label: "種類", max: 12, placeholder: "灯油",
    builtins: () => BUILT.map(k => ({ value: k, label: k })),
    onChange: () => { renderKinds(); renderTabs(); },
    onPick: v => { pickKind(v); renderKinds(); }
  });
  const kindsAll = () => {
    const out = BUILT.slice();
    kindFc.values().forEach(v => { if (!out.includes(v)) out.push(v); });
    st.recs.forEach(r => { if (!out.includes(r.kind)) out.push(r.kind); });
    return out;
  };
  const recsOf = k => st.recs.filter(r => r.kind === k).sort((a, b) => a.ym < b.ym ? -1 : a.ym > b.ym ? 1 : 0);
  const find = (k, ym) => st.recs.find(r => r.kind === k && r.ym === ym);
  const unitFor = k => { if (UNIT_OF[k]) return UNIT_OF[k]; const l = recsOf(k); return l.length ? l[l.length - 1].unit : "L"; };

  // ---------- 表示 ----------
  let viewYear = 0;
  function renderTabs() {
    const ks = kindsAll();
    if (!ks.includes(st.sel)) st.sel = "電気";
    $("kindTabs").replaceChildren(...ks.map(k => {
      const b = el("button", "tab"); b.type = "button";
      b.setAttribute("aria-pressed", String(k === st.sel));
      b.style.setProperty("--c", colorOf(k));
      const n = recsOf(k).length;
      b.append(el("i", "tdot"), document.createTextNode(k));
      if (n) b.append(el("small", null, String(n)));
      b.setAttribute("aria-label", `${k}${n ? "、" + n + "件" : ""}`);
      b.addEventListener("click", () => { if (st.sel !== k) { st.sel = k; viewYear = 0; save(); render(); } });
      return b;
    }));
  }
  function diffText(a, b, unit, d) {
    const x = a - b;
    const u = unit === "円" ? "円" : unit;
    if (Math.abs(x) < 0.005) return { t: "同じ", cls: "eq" };
    const pct = b > 0 ? `（${x > 0 ? "+" : "−"}${fmt(Math.abs(x) / b * 100, 1)}%）` : "";
    return { t: `${fmt(Math.abs(x), d)}${u}${x > 0 ? "多い" : "少ない"}${pct}`, cls: x > 0 ? "up" : "down" };
  }
  function cmpRow(label, r, p) {
    const row = el("div", "cmp-r");
    row.append(el("p", "cmp-l", label));
    const vals = el("div", "cmp-v");
    [["使用量", "use", r.unit, 2], ["請求額", "bill", "円", 0]].forEach(([n, f, u, d]) => {
      if (r[f] == null || p[f] == null) { vals.append(el("span", "na", `${n}：くらべられません`)); return; }
      const dt = diffText(r[f], p[f], u, d);
      const s = el("span", "dv " + dt.cls);
      s.append(el("small", null, n), el("b", null, dt.t));
      vals.append(s);
    });
    row.append(vals);
    if (r.two !== p.two) row.append(el("p", "cmp-w", `${p.two ? "くらべる月は2か月分" : "くらべる月は1か月分"}の記録です。`));
    return row;
  }
  function renderNow(list) {
    const r = list[list.length - 1];
    $("now").hidden = !r;
    if (!r) return;
    $("now").style.setProperty("--c", colorOf(r.kind));
    $("nowM").textContent = `${st.sel}・${ymText(r.ym)}${r.two ? "（2か月分）" : ""}`;
    $("nowUse").textContent = r.use == null ? "—" : fmt(r.use);
    $("nowUnit").textContent = r.use == null ? "" : r.unit;
    $("nowBill").textContent = r.bill == null ? "—" : fmt(r.bill, 0);
    $("nowEdit").onclick = () => openEdit(r);
    $("nowEdit").setAttribute("aria-label", `${ymText(r.ym)}の記録を直す`);
    const ly = find(r.kind, addM(r.ym, -12));
    const nodes = [];
    if (ly) nodes.push(cmpRow(`去年の${M(r.ym)}月分より`, r, ly));
    else nodes.push(el("p", "cmp-none", `去年の${M(r.ym)}月分の記録はまだありません。記録があれば、ここでくらべます。`));
    const step = r.two ? 2 : 1;
    const pm = find(r.kind, addM(r.ym, -step));
    if (pm) { const row = cmpRow(`${step === 2 ? "前の回" : "先月"}（${M(pm.ym)}月分）より`, r, pm); row.classList.add("sub"); nodes.push(row); }
    $("cmp").replaceChildren(...nodes);
  }

  const SVGNS = "http://www.w3.org/2000/svg";
  const sv = (tag, attrs, text) => { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; };
  function renderChart(list) {
    $("chart").hidden = !list.length;
    if (!list.length) return;
    document.querySelector(`input[name=metric][value=${st.metric}]`).checked = true;
    const f = st.metric;
    $("chart").style.setProperty("--c", colorOf(st.sel));
    const last = list[list.length - 1].ym;
    const end = last > thisYm ? last : (list.some(r => r.ym > addM(thisYm, -12)) ? thisYm : last);
    const months = Array.from({ length: 12 }, (_, i) => addM(end, i - 11));
    const cur = months.map(ym => { const r = find(st.sel, ym); return r && r[f] != null ? r[f] : null; });
    const prev = months.map(ym => { const r = find(st.sel, addM(ym, -12)); return r && r[f] != null ? r[f] : null; });
    const all = cur.concat(prev).filter(v => v != null);
    const unit = f === "bill" ? "円" : unitFor(st.sel);
    const W = 360, H = 200, L = 34, R = 6, T = 22, B = 30;
    const svg = sv("svg", { viewBox: `0 0 ${W} ${H}`, class: "bars", role: "img" });
    if (!all.length) {
      svg.append(sv("text", { x: W / 2, y: H / 2, class: "nodata", "text-anchor": "middle" }, f === "bill" ? "請求額の記録がありません" : "使用量の記録がありません"));
    } else {
      const maxV = Math.max(...all) || 1;
      const step = niceStep(maxV / 3);
      const top = Math.ceil(maxV / step) * step || step;
      const y = v => T + (H - T - B) * (1 - v / top);
      for (let v = 0; v <= top + 1e-9; v += step) {
        svg.append(sv("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v === 0 ? "axis" : "grid" }));
        svg.append(sv("text", { x: L - 4, y: y(v) + 4, class: "yl", "text-anchor": "end" }, short(v)));
      }
      const cw = (W - L - R) / 12;
      const bw = Math.min(11, cw * 0.36);
      months.forEach((ym, i) => {
        const cx = L + cw * i + cw / 2;
        if (prev[i] != null) svg.append(sv("rect", { x: cx - bw - 1, y: y(prev[i]), width: bw, height: Math.max(0, y(0) - y(prev[i])), rx: 2, class: "b-prev" }));
        if (cur[i] != null) {
          const r = sv("rect", { x: cx + 1, y: y(cur[i]), width: bw, height: Math.max(0, y(0) - y(cur[i])), rx: 2, class: "b-now" });
          r.style.fill = colorOf(st.sel);
          svg.append(r);
        }
        svg.append(sv("text", { x: cx, y: H - B + 15, class: "xl" + (ym === last ? " on" : ""), "text-anchor": "middle" }, String(M(ym))));
        if (M(ym) === 1 || i === 0) svg.append(sv("text", { x: cx, y: H - B + 27, class: "xy", "text-anchor": "middle" }, `${Y(ym)}`));
      });
      const li = months.indexOf(last);
      if (li >= 0 && cur[li] != null) {
        const cx = L + cw * li + cw / 2 + 1 + bw / 2;
        svg.append(sv("text", { x: Math.min(W - 16, Math.max(L + 16, cx)), y: y(cur[li]) - 5, class: "vl", "text-anchor": "middle" }, short(cur[li])));
      }
      svg.setAttribute("aria-label", `${st.sel}の${f === "bill" ? "請求額" : "使用量"}、${M(months[0])}月から${M(end)}月まで。` +
        months.map((ym, i) => cur[i] != null ? `${M(ym)}月 ${fmt(cur[i])}${unit}${prev[i] != null ? `（去年 ${fmt(prev[i])}${unit}）` : ""}` : "").filter(Boolean).join("、"));
    }
    $("svgBox").replaceChildren(svg);
    $("chartNote").textContent = `単位：${f === "bill" ? "円" : unitLabel(unit)}。棒のない月は、記録がない月です。`;
  }
  function niceStep(x) { const p = Math.pow(10, Math.floor(Math.log10(x || 1))); const m = x / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; }
  function short(v) { return v >= 10000 ? fmt(v / 10000, 1) + "万" : fmt(v, v < 10 ? 1 : 0); }

  function renderYear(list) {
    if (!list.length) { $("yearSec").hidden = true; return; }
    const yr = Y(list[list.length - 1].ym);
    const mine = list.filter(r => Y(r.ym) === yr);
    const bills = mine.filter(r => r.bill != null);
    const box = $("yearSum");
    $("yearSec").hidden = !bills.length;
    if (!bills.length) return;
    const total = bills.reduce((a, r) => a + r.bill, 0);
    const pairs = bills.map(r => [r, find(r.kind, addM(r.ym, -12))]).filter(([, p]) => p && p.bill != null);
    const nodes = [];
    const a = el("div", "ys");
    a.append(el("small", null, `${yr}年の請求額の合計（${bills.length}件）`), el("b", null, `${fmt(total, 0)}円`));
    nodes.push(a);
    if (pairs.length) {
      const t1 = pairs.reduce((s, [r]) => s + r.bill, 0), t0 = pairs.reduce((s, [, p]) => s + p.bill, 0);
      const dt = diffText(t1, t0, "円", 0);
      const b = el("div", "ys sub");
      b.append(el("small", null, `去年と同じ月だけでくらべると（${pairs.length}件）`));
      const p = el("p");
      p.append(document.createTextNode(`今年 ${fmt(t1, 0)}円・去年 ${fmt(t0, 0)}円　`), el("span", "dv " + dt.cls, dt.t === "同じ" ? "同じ" : dt.t));
      b.append(p);
      nodes.push(b);
    }
    box.replaceChildren(...nodes);
  }
  function renderTable(list) {
    $("tableSec").hidden = !list.length;
    if (!list.length) return;
    const years = [...new Set(list.map(r => Y(r.ym)))].sort((a, b) => a - b);
    if (!years.includes(viewYear)) viewYear = years[years.length - 1];
    $("yLabel").textContent = `${viewYear}年`;
    $("yPrev").disabled = viewYear <= years[0];
    $("yNext").disabled = viewYear >= years[years.length - 1];
    const rows = list.filter(r => Y(r.ym) === viewYear).reverse();
    $("rows").replaceChildren(...rows.map(r => {
      const li = el("li");
      if (r.id === flashId) li.classList.add("flash");
      const b = el("button", "row"); b.type = "button";
      const ly = find(r.kind, addM(r.ym, -12));
      b.setAttribute("aria-label", `${ymText(r.ym)}${r.two ? "、2か月分" : ""}、使用量 ${r.use == null ? "なし" : fmt(r.use) + r.unit}、請求額 ${r.bill == null ? "なし" : fmt(r.bill, 0) + "円"}。直す`);
      const m = el("span", "r-m"); m.append(el("b", null, String(M(r.ym))), el("small", null, r.two ? "月分・2か月" : "月分"));
      const v = el("span", "r-v");
      v.append(el("span", "r-use", r.use == null ? "—" : `${fmt(r.use)}${r.unit}`), el("span", "r-bill", r.bill == null ? "—" : `${fmt(r.bill, 0)}円`));
      b.append(m, v);
      const sub = el("span", "r-sub");
      if (ly) {
        if (r.use != null && ly.use != null) { const d = diffText(r.use, ly.use, r.unit, 2); sub.append(el("span", "dv " + d.cls, (d.t === "同じ" ? "去年と同じ" : "去年より " + d.t.replace(/（.+）$/, "")))); }
        else if (r.bill != null && ly.bill != null) { const d = diffText(r.bill, ly.bill, "円", 0); sub.append(el("span", "dv " + d.cls, (d.t === "同じ" ? "去年と同じ" : "去年より " + d.t.replace(/（.+）$/, "")))); }
      }
      if (r.note) sub.append(el("span", "r-note", r.note));
      if (sub.childNodes.length) b.append(sub);
      b.addEventListener("click", () => openEdit(r));
      li.append(b); return li;
    }));
  }
  function renderPicks(list) {
    const box = $("picks");
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const ok = p => { if (!p || typeof p !== "object" || typeof p.url !== "string" || typeof p.title !== "string" || !p.title.trim()) return false; if (!/^https:\/\//i.test(p.url)) return false; try { return new URL(p.url).protocol === "https:"; } catch (e) { return false; } };
    const keys = WHEN[st.sel] || [st.sel];
    const picks = list.length ? raw.filter(p => ok(p) && keys.includes(p.when)).slice(0, 3) : [];
    if (!picks.length) { box.hidden = true; box.replaceChildren(); return; }
    const ul = el("ul", "pk-list");
    picks.forEach(p => {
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
    thisYm = ymOf(new Date());
    renderTabs();
    const list = recsOf(st.sel);
    $("empty").hidden = !!list.length;
    if (!list.length) {
      const any = st.recs.length > 0;
      $("emptyH").textContent = any ? `${st.sel}の記録はまだありません。` : "検針票や明細の数字を、月ごとに写してください。";
      $("emptyP").textContent = any ? "上の「記録する」から、使用量と請求額を入れます。" : "1年たつと、去年の同じ月とくらべられます。";
      $("sampleBtn").hidden = any;
    }
    $("sampleBar").hidden = !st.recs.some(r => r.sample);
    renderNow(list); renderChart(list); renderPicks(list); renderYear(list); renderTable(list);
    flashId = "";
  }
  document.querySelectorAll("input[name=metric]").forEach(r => r.addEventListener("change", () => { st.metric = r.value; save(); renderChart(recsOf(st.sel)); }));
  $("yPrev").addEventListener("click", () => { viewYear--; renderTable(recsOf(st.sel)); });
  $("yNext").addEventListener("click", () => { viewYear++; renderTable(recsOf(st.sel)); });

  // ---------- 編集 ----------
  let editId = null;
  function pickKind(v) {
    kindSel = v;
    const custom = !UNIT_OF[v];
    $("unitF").hidden = !custom;
    if (custom) fillUnits(unitFor(v));
    syncUnit();
    if (!editId) { const l = recsOf(v); $("fTwo").checked = l.length ? l[l.length - 1].two : false; }
  }
  function fillUnits(u) {
    $("fUnit").replaceChildren(...UNITS.map(x => { const o = el("option", null, unitLabel(x)); o.value = x; return o; }));
    $("fUnit").value = UNITS.includes(u) ? u : "L";
  }
  function syncUnit() { $("fUnitTxt").textContent = UNIT_OF[kindSel] || $("fUnit").value; $("fUse").classList.toggle("nounit", !(UNIT_OF[kindSel] || $("fUnit").value)); }
  $("fUnit").addEventListener("change", syncUnit);
  function renderKinds() {
    const chip = v => {
      const l = el("label"); const r = el("input"); r.type = "radio"; r.name = "kind"; r.value = v; r.checked = v === kindSel;
      r.addEventListener("change", () => pickKind(v));
      const s = el("span"); const d = el("i", "dot"); d.style.background = colorOf(v);
      s.append(d, document.createTextNode(v));
      l.append(r, s); return l;
    };
    const own = kindFc.values();
    const nodes = BUILT.map(chip);
    own.forEach(v => { if (!BUILT.includes(v)) nodes.push(kindFc.wrap(chip(v), v)); });
    if (kindSel && !BUILT.includes(kindSel) && !own.includes(kindSel)) nodes.push(chip(kindSel));
    $("kindChips").replaceChildren(...nodes, kindFc.root);
  }
  function fillYm(ym) {
    const ys = st.recs.map(r => Y(r.ym)).concat([Y(thisYm), Y(ym)]);
    const lo = Math.min(Y(thisYm) - 5, ...ys), hi = Math.max(Y(thisYm), ...ys);
    const opts = []; for (let y = hi; y >= lo; y--) { const o = el("option", null, `${y}年`); o.value = String(y); opts.push(o); }
    $("fY").replaceChildren(...opts);
    $("fM").replaceChildren(...Array.from({ length: 12 }, (_, i) => { const o = el("option", null, `${i + 1}月`); o.value = pad(i + 1); return o; }));
    $("fY").value = String(Y(ym)); $("fM").value = pad(M(ym));
  }
  function renderYmChips() {
    const opts = [["先月分", addM(thisYm, -1)], ["今月分", thisYm]];
    const l = recsOf(kindSel); const nx = l.length ? addM(l[l.length - 1].ym, l[l.length - 1].two ? 2 : 1) : "";
    if (nx && nx <= thisYm && !opts.some(o => o[1] === nx)) opts.unshift([`${M(nx)}月分（前の記録の次）`, nx]);
    $("ymChips").replaceChildren(...opts.map(([t, v]) => {
      const b = el("button", "q", t); b.type = "button";
      b.addEventListener("click", () => { $("fY").value = String(Y(v)); $("fM").value = pad(M(v)); clearErr(); });
      return b;
    }));
  }
  const curYm = () => `${$("fY").value}-${$("fM").value}`;
  function clearErr() { $("fErr").textContent = ""; ["fUse", "fBill", "fY"].forEach(id => $(id).removeAttribute("aria-invalid")); }
  function openEdit(r) {
    editId = r ? r.id : null;
    $("eH").textContent = r ? `${ymText(r.ym)}を直す` : "記録する";
    kindSel = r ? r.kind : st.sel;
    kindFc.close(); renderKinds(); pickKind(kindSel);
    if (r && !UNIT_OF[r.kind]) { fillUnits(r.unit); syncUnit(); }
    let ym = addM(thisYm, -1);
    if (r) ym = r.ym;
    else { const l = recsOf(kindSel); if (l.length) { const nx = addM(l[l.length - 1].ym, l[l.length - 1].two ? 2 : 1); if (nx <= thisYm) ym = nx; } }
    fillYm(ym); renderYmChips();
    $("fTwo").checked = r ? r.two : $("fTwo").checked;
    $("fUse").value = r && r.use != null ? String(r.use) : "";
    $("fBill").value = r && r.bill != null ? fmt(r.bill, 0) : "";
    $("fNote").value = r ? r.note : "";
    $("eMore").hidden = !r;
    clearErr();
    $("edit").showModal();
    if (!r) $("fUse").focus();
  }
  $("addBtn").addEventListener("click", () => openEdit(null));
  $("eCancel").addEventListener("click", () => $("edit").close());
  ["fUse", "fBill"].forEach(id => $(id).addEventListener("input", () => { if ($("fErr").textContent) clearErr(); }));
  ["fY", "fM"].forEach(id => $(id).addEventListener("change", () => { if ($("fErr").textContent) clearErr(); }));
  function fail(id, msg) { $("fErr").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); }
  function parseNum(s, dec) {
    const t = String(s || "").normalize("NFKC").replace(/[,，、\s]/g, "").replace(/(円|kwh|m3|m³|l|kg)$/i, "");
    if (!t) return { empty: true };
    if (!(dec ? /^\d+(\.\d{1,2})?$/ : /^\d+$/).test(t)) return { bad: true };
    return { v: Number(t) };
  }
  $("form").addEventListener("submit", e => {
    e.preventDefault();
    const u = parseNum($("fUse").value, true), b = parseNum($("fBill").value, false);
    if (u.empty && b.empty) return fail("fUse", "使用量か請求額の、どちらかを入れてください。");
    if (u.bad || (u.v != null && u.v > 9999999)) return fail("fUse", "使用量は数字で入れてください（例：286、32.5）。");
    if (b.bad || (b.v != null && b.v > 99999999)) return fail("fBill", "請求額は円の数字で入れてください（例：8420）。");
    const ym = curYm();
    if (!isYm(ym)) return fail("fY", "何月分かを選んでください。");
    const dup = find(kindSel, ym);
    if (dup && dup.id !== editId) return fail("fY", `${kindSel}の${ymText(ym)}は、もう記録があります。下の一覧から開いて直してください。`);
    const snap = snapshot();
    const old = editId ? st.recs.find(x => x.id === editId) : null;
    const rec = cleanRec({ id: editId || uid(), kind: kindSel, ym, use: u.v == null ? null : u.v, bill: b.v == null ? null : b.v,
      unit: UNIT_OF[kindSel] || $("fUnit").value, two: $("fTwo").checked, note: $("fNote").value, sample: old ? old.sample : false });
    if (old) Object.assign(old, rec); else st.recs.push(rec);
    st.sel = rec.kind; viewYear = Y(rec.ym); flashId = rec.id;
    save(); $("edit").close(); render();
    const ly = find(rec.kind, addM(rec.ym, -12));
    let extra = "";
    if (ly && rec.bill != null && ly.bill != null) { const d = diffText(rec.bill, ly.bill, "円", 0); extra = d.t === "同じ" ? "請求額は去年と同じです。" : `請求額は去年より${d.t.replace(/（.+）$/, "")}です。`; }
    toast(`${rec.kind}の${ymText(rec.ym)}を${old ? "保存" : "記録"}しました。${extra}`, () => { restore(snap); render(); });
  });
  $("eDel").addEventListener("click", () => {
    const r = st.recs.find(x => x.id === editId); $("edit").close(); if (!r) return;
    const snap = snapshot();
    st.recs = st.recs.filter(x => x.id !== r.id); save(); render();
    toast(`${r.kind}の${ymText(r.ym)}を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot();
    // 例の数字は作り物（実際の料金の目安ではありません）
    const elec = [312, 268, 251, 214, 198, 236, 341, 372, 290, 222, 241, 298];
    const gas = [48, 52, 44, 33, 24, 17, 13, 12, 14, 19, 28, 39];
    const out = [];
    for (let i = 23; i >= 1; i--) {
      const ym = addM(thisYm, -i), m = M(ym) - 1, k = i > 12 ? 1 + ((m * 7) % 5 - 2) * 0.04 : 1;
      out.push({ id: uid(), kind: "電気", ym, use: Math.round(elec[m] * k), bill: Math.round(elec[m] * k * 30.5 / 10) * 10, unit: "kWh", two: false, note: "", sample: true });
      out.push({ id: uid(), kind: "ガス", ym, use: Math.round(gas[m] * k), bill: Math.round((gas[m] * k * 190 + 1000) / 10) * 10, unit: "m³", two: false, note: "", sample: true });
      if (M(ym) % 2 === 0) out.push({ id: uid(), kind: "水道", ym, use: Math.round(38 * (m >= 5 && m <= 8 ? 1.2 : 1) * k), bill: Math.round(38 * (m >= 5 && m <= 8 ? 1.2 : 1) * k * 250 / 10) * 10, unit: "m³", two: true, note: "", sample: true });
    }
    out.forEach(r => { if (!find(r.kind, r.ym)) st.recs.push(cleanRec(r)); });
    const last = st.recs.filter(r => r.sample && r.kind === "電気").pop();
    if (last && M(last.ym) >= 7 && M(last.ym) <= 9) last.note = "エアコンをよく使った";
    st.sel = "電気"; viewYear = 0;
    save(); render();
    toast("例を入れました（数字は作り物です）。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    st.recs = st.recs.filter(r => !r.sample); save(); render();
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
    const blob = new Blob([JSON.stringify({ app: "meter", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `meter-${thisYm}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "meter") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.recs.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.recs.length && !confirm(`今の記録を、ファイルの${data.recs.length}件と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; viewYear = 0; save();
    if (custom && Array.isArray(custom.kind)) { try { localStorage.setItem(CK, JSON.stringify({ kind: custom.kind.filter(v => typeof v === "string").slice(0, 60) })); } catch (e) {} }
    kindFc.refresh(); render();
    $("moveMsg").textContent = `${data.recs.length}件を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  document.addEventListener("visibilitychange", () => { if (!document.hidden && ymOf(new Date()) !== thisYm) render(); });
  renderKinds();
  render();
})();
