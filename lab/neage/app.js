// 値上げ帳 — いつも買う物の値段を記録して、いつ・いくら上がったかを見る。容量あたりの値段で、内容量が減った値上げもわかる。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-neage-v1";
  const CK = KEY + ".custom";
  const SVGNS = "http://www.w3.org/2000/svg";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const sv = (tag, attrs, cls) => { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (cls) e.setAttribute("class", cls); return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const isYmd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseYmd(s));
  const today = ymd(new Date());
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const md = s => { const d = parseYmd(s); return `${d.getMonth() + 1}月${d.getDate()}日`; };
  const full = s => { const d = parseYmd(s); return (d.getFullYear() !== new Date().getFullYear() ? `${d.getFullYear()}年` : "") + md(s); };
  const ym = s => { const d = parseYmd(s); return `${d.getFullYear()}年${d.getMonth() + 1}月`; };
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const nkey = s => String(s || "").normalize("NFKC").toLowerCase().replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/\s+/g, "");
  const yen = n => `${Math.round(n).toLocaleString("ja-JP")}円`;
  const yenU = n => n >= 100 ? yen(n) : `${(Math.round(n * 10) / 10).toLocaleString("ja-JP", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}円`;
  const sign = n => n > 0 ? "＋" : n < 0 ? "−" : "±";
  const pctTxt = p => { const a = Math.abs(p * 100); return `${sign(p)}${a >= 100 ? Math.round(a) : (Math.round(a * 10) / 10).toFixed(1)}%`; };
  const num = s => String(s || "").normalize("NFKC").replace(/[,，、\s円¥￥]/g, "");
  function parsePrice(s) { const t = num(s); if (!/^\d+$/.test(t)) return null; const n = Number(t); return n > 0 && n <= 9999999 ? n : null; }
  function parseSize(s) { const t = num(s); if (!/^\d+(\.\d+)?$/.test(t)) return null; const n = Number(t); return n > 0 && n <= 100000 ? Math.round(n * 1000) / 1000 : null; }

  // ---------- 単位と、よく買う物 ----------
  const UNITS = ["g", "kg", "ml", "L", "個", "枚", "本", "袋", "箱", "ロール", "パック", "玉", "丁"];
  const DIM = { kg: ["g", 1000], L: ["ml", 1000] };
  const dimOf = r => (DIM[r.unit] || [r.unit, 1])[0];
  const qtyOf = r => r.size * (DIM[r.unit] || [r.unit, 1])[1];
  const perLabel = dim => dim === "g" ? "100gあたり" : dim === "ml" ? "100mlあたり" : `1${dim}あたり`;
  const unitPrice = r => { const d = dimOf(r); return r.price / qtyOf(r) * (d === "g" || d === "ml" ? 100 : 1); };
  const sizeTxt = r => `${r.size.toLocaleString("ja-JP", { maximumFractionDigits: 3 })}${r.unit}`;
  const COMMON = [
    ["お米", 5, "kg"], ["卵", 10, "個"], ["牛乳", 1000, "ml"], ["食パン", 6, "枚"], ["マヨネーズ", 450, "g"],
    ["納豆", 3, "パック"], ["豆腐", 300, "g"], ["バター", 200, "g"], ["しょうゆ", 1, "L"], ["サラダ油", 1000, "g"],
    ["ヨーグルト", 400, "g"], ["コーヒー豆", 200, "g"], ["キャベツ", 1, "玉"], ["トイレットペーパー", 12, "ロール"], ["ティッシュ", 5, "箱"]
  ];
  const COMMON_NAMES = COMMON.map(c => c[0]);

  // ---------- 保存 ----------
  function cleanRec(r) {
    if (!r || typeof r !== "object") return null;
    const name = str(r.name, 20);
    const price = Number.isInteger(r.price) && r.price > 0 && r.price <= 9999999 ? r.price : 0;
    const size = typeof r.size === "number" && isFinite(r.size) && r.size > 0 && r.size <= 100000 ? r.size : 0;
    const unit = UNITS.includes(r.unit) ? r.unit : "";
    if (!name || !price || !size || !unit) return null;
    return { id: str(r.id, 24) || uid(), name, store: str(r.store, 20), price, size, unit,
      date: isYmd(r.date) ? r.date : today, at: Number.isFinite(r.at) ? r.at : Date.now(), sample: r.sample === true };
  }
  function clean(raw) {
    if (!raw || !Array.isArray(raw.recs)) return null;
    return { v: 1, recs: raw.recs.slice(0, 5000).map(cleanRec).filter(Boolean) };
  }
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = { v: 1, recs: [] };
  let ui = { sort: "up" };
  try { const u = JSON.parse(localStorage.getItem(KEY + ".ui") || "null"); if (u && ["up", "new", "name"].includes(u.sort)) ui.sort = u.sort; } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const saveUi = () => { try { localStorage.setItem(KEY + ".ui", JSON.stringify(ui)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)); save(); };

  // ---------- 計算 ----------
  const byDate = (a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.at - b.at;
  function groups() {
    const map = new Map();
    st.recs.forEach(r => { const k = nkey(r.name); if (!map.has(k)) map.set(k, { key: k, recs: [] }); map.get(k).recs.push(r); });
    return [...map.values()].map(g => { g.recs.sort(byDate); g.name = g.recs[g.recs.length - 1].name; return summarize(g); });
  }
  // a（前）と b（後）を比べる。量が同じなら値段で、違えば容量あたりで。
  function compare(a, b) {
    const da = dimOf(a), db = dimOf(b);
    let mode, from, to;
    if (da !== db) { mode = "mixed"; from = a.price; to = b.price; }
    else if (Math.abs(qtyOf(a) - qtyOf(b)) < 1e-9) { mode = "price"; from = a.price; to = b.price; }
    else { mode = "unit"; from = unitPrice(a); to = unitPrice(b); }
    const diff = to - from, pct = from ? diff / from : 0;
    const dir = Math.abs(pct) < 1e-9 ? 0 : pct > 0 ? 1 : -1;
    return { mode, from, to, diff, pct, dir, a, b, per: perLabel(db), shrink: mode === "unit" && qtyOf(b) < qtyOf(a) };
  }
  function summarize(g) {
    const recs = g.recs, first = recs[0], last = recs[recs.length - 1];
    g.first = first; g.last = last;
    g.cmp = recs.length > 1 ? compare(first, last) : null;
    g.lastUp = null;
    for (let i = recs.length - 1; i > 0; i--) { if (compare(recs[i - 1], recs[i]).dir > 0) { g.lastUp = recs[i]; break; } }
    return g;
  }
  const diffTxt = c => c.mode === "unit" ? `${c.per} ${sign(c.diff)}${yenU(Math.abs(c.diff))}` : `${sign(c.diff)}${yen(Math.abs(c.diff))}`;
  const fromToTxt = c => c.mode === "unit" ? `${c.per} ${yenU(c.from)} → ${yenU(c.to)}` : `${yen(c.from)} → ${yen(c.to)}`;
  const metaTxt = r => [sizeTxt(r), r.store, full(r.date)].filter(Boolean).join("・");

  // ---------- 一覧 ----------
  let flashKey = null;
  function sticker(node, c, count) {
    node.className = "sticker";
    if (!c) { node.classList.add("first"); node.textContent = count ? "1回目" : ""; return; }
    node.classList.add(c.dir > 0 ? "up" : c.dir < 0 ? "down" : "same");
    node.textContent = c.dir === 0 ? "変わらず" : pctTxt(c.pct);
  }
  function tagCard(g) {
    const li = el("li");
    const b = el("button", "tag"); b.type = "button"; b.dataset.key = g.key;
    const top = el("span", "t-name", g.name);
    const meta = el("span", "t-meta", metaTxt(g.last));
    const price = el("span", "t-price", yen(g.last.price));
    const unit = el("span", "t-unit", `${perLabel(dimOf(g.last))} ${yenU(unitPrice(g.last))}`);
    const s = el("span"); sticker(s, g.cmp, g.recs.length);
    b.append(top, meta, price, unit, s);
    b.setAttribute("aria-label", `${g.name}、${yen(g.last.price)}、${g.cmp ? (g.cmp.dir ? `最初の記録から${diffTxt(g.cmp)}、${pctTxt(g.cmp.pct)}` : "最初の記録から変わらず") : "記録1回"}`);
    if (g.key === flashKey) b.classList.add("flash");
    b.addEventListener("click", () => openDetail(g.key));
    li.append(b);
    return li;
  }
  function upRow(g) {
    const c = g.cmp;
    const li = el("li");
    const b = el("button", "up-row"); b.type = "button";
    b.append(el("span", "u-name", g.name));
    b.append(el("span", "u-ft", fromToTxt(c)));
    const badge = el("span", "u-badge");
    badge.append(el("b", null, `${sign(c.diff)}${c.mode === "unit" ? yenU(Math.abs(c.diff)) : yen(Math.abs(c.diff))}`), el("small", null, pctTxt(c.pct)));
    b.append(badge);
    const when = [`${ym(g.first.date)}から`];
    if (g.lastUp) when.push(`最後に上がったのは${full(g.lastUp.date)}`);
    if (c.shrink) when.push(`内容量 ${sizeTxt(c.a)}→${sizeTxt(c.b)}`);
    b.append(el("span", "u-when", when.join("・")));
    b.addEventListener("click", () => openDetail(g.key));
    li.append(b);
    return li;
  }
  function render() {
    const gs = groups();
    const any = gs.length > 0;
    $("empty").hidden = any; $("sum").hidden = !any; $("allSec").hidden = !any; $("addBtn").hidden = !any || !$("detail").hidden;
    $("sampleBar").hidden = !st.recs.some(r => r.sample);
    const ups = gs.filter(g => g.cmp && g.cmp.dir > 0).sort((a, b) => b.cmp.pct - a.cmp.pct);
    const downs = gs.filter(g => g.cmp && g.cmp.dir < 0);
    $("sAll").textContent = `${gs.length}品`; $("sUp").textContent = `${ups.length}品`; $("sDown").textContent = `${downs.length}品`;
    const comparable = gs.filter(g => g.cmp).length;
    $("sumLine").textContent = !comparable ? "同じ物を2回以上記録すると、上がったかどうかがわかります。"
      : ups.length ? `いちばん上がったのは「${ups[0].name}」（${pctTxt(ups[0].cmp.pct)}）です。` : "記録した物の中に、上がった物はありません。";
    $("upSec").hidden = !ups.length;
    $("upList").replaceChildren(...ups.map(upRow));
    // すべて
    $("allCnt").textContent = `${gs.length}品`;
    const q = nkey($("q").value);
    $("q").hidden = gs.length < 8 && !q;
    let list = q ? gs.filter(g => g.key.includes(q)) : gs.slice();
    const rank = g => g.cmp ? g.cmp.pct : -Infinity;
    if (ui.sort === "up") list.sort((a, b) => rank(b) - rank(a) || a.name.localeCompare(b.name, "ja"));
    else if (ui.sort === "new") list.sort((a, b) => -byDate(a.last, b.last));
    else list.sort((a, b) => a.name.localeCompare(b.name, "ja"));
    $("shelf").replaceChildren(...list.map(tagCard));
    $("qNone").hidden = !q || !!list.length;
    document.querySelectorAll("#sortSeg button").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.v === ui.sort)));
    flashKey = null;
    if (!$("detail").hidden) renderDetail();
  }
  $("sortSeg").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; ui.sort = b.dataset.v; saveUi(); render(); });
  $("q").addEventListener("input", render);

  // ---------- 品の詳細 ----------
  let curKey = null, storeSel = "";
  let lastScroll = 0;
  function openDetail(key) {
    curKey = key; storeSel = "";
    lastScroll = window.scrollY;
    $("home").hidden = true; $("detail").hidden = false; $("addBtn").hidden = true;
    renderDetail();
    window.scrollTo(0, 0);
    $("dBack").focus();
  }
  function closeDetail() {
    const k = curKey;
    curKey = null; $("detail").hidden = true; $("home").hidden = false;
    render();
    window.scrollTo(0, lastScroll);
    const t = [...document.querySelectorAll("#shelf .tag")].find(b => b.dataset.key === k);
    if (t) t.focus(); else $("addBtn").focus();
  }
  $("dBack").addEventListener("click", closeDetail);
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("detail").hidden && !$("edit").open) closeDetail(); });

  function renderDetail() {
    const g0 = groups().find(g => g.key === curKey);
    if (!g0) { closeDetail(); return; }
    const stores = [...new Set(g0.recs.map(r => r.store || ""))];
    if (storeSel && !stores.includes(storeSel)) storeSel = "";
    const recs = storeSel ? g0.recs.filter(r => (r.store || "") === storeSel) : g0.recs;
    const g = summarize({ key: g0.key, name: g0.name, recs });
    $("dName").textContent = g.name;
    $("dMeta").textContent = metaTxt(g.last);
    $("dPrice").textContent = yen(g.last.price);
    $("dUnit").textContent = `${perLabel(dimOf(g.last))} ${yenU(unitPrice(g.last))}`;
    const stk = $("dSticker"); stk.hidden = !g.cmp; if (g.cmp) sticker(stk, g.cmp, recs.length);
    // 上がり幅
    const d = $("dDelta"); d.replaceChildren(); d.className = "delta";
    if (!g.cmp) {
      d.classList.add("none");
      d.append(el("p", null, "記録はまだ1回です。次に買ったときに記録すると、上がったかどうかがわかります。"));
    } else {
      const c = g.cmp;
      d.classList.add(c.dir > 0 ? "up" : c.dir < 0 ? "down" : "same");
      d.append(el("p", "d-h", `最初の記録（${full(c.a.date)}）から${c.mode === "unit" ? `、${c.per}の値段で` : ""}`));
      const big = el("p", "d-big");
      if (c.dir === 0) big.textContent = "変わっていません";
      else big.append(el("b", null, `${sign(c.diff)}${c.mode === "unit" ? yenU(Math.abs(c.diff)) : yen(Math.abs(c.diff))}`), el("span", null, `（${pctTxt(c.pct)}）`));
      d.append(big);
      d.append(el("p", "d-ft", fromToTxt(c)));
      if (c.mode === "unit") d.append(el("p", "d-note", c.shrink ? `内容量が ${sizeTxt(c.a)} から ${sizeTxt(c.b)} に減っています。値段が同じでも、量が減ると実質の値上げです。` : `内容量が ${sizeTxt(c.a)} から ${sizeTxt(c.b)} に変わったので、${c.per}の値段で比べています。`));
      if (c.mode === "mixed") d.append(el("p", "d-note", "単位がちがう記録があるので、値段そのもので比べています。"));
      if (g.lastUp) d.append(el("p", "d-note", `最後に上がったのは${full(g.lastUp.date)}${g.lastUp.store ? `（${g.lastUp.store}）` : ""}です。`));
    }
    // 店
    const sb = $("dStores");
    sb.hidden = stores.length < 2;
    if (stores.length > 1) {
      const mk = (v, label) => { const b = el("button", null, label); b.type = "button"; b.setAttribute("aria-pressed", String(storeSel === v)); b.addEventListener("click", () => { storeSel = v; renderDetail(); }); return b; };
      sb.replaceChildren(mk("", "すべての店"), ...stores.map(s => mk(s, s || "店の記録なし")));
    }
    drawChart(recs);
    // 記録
    const desc = recs.slice().reverse();
    $("dRecs").replaceChildren(...desc.map((r, i) => {
      const prev = desc[i + 1];
      const li = el("li");
      const b = el("button", "rec"); b.type = "button";
      b.append(el("span", "r-date", full(r.date)));
      b.append(el("span", "r-price", yen(r.price)));
      b.append(el("span", "r-meta", [sizeTxt(r), r.store, `${perLabel(dimOf(r))} ${yenU(unitPrice(r))}`].filter(Boolean).join("・")));
      const ch = el("span", "r-ch");
      if (prev) { const c = compare(prev, r); ch.classList.add(c.dir > 0 ? "up" : c.dir < 0 ? "down" : "same"); ch.textContent = c.dir === 0 ? "前回と同じ" : `前回から ${diffTxt(c)}`; }
      else { ch.classList.add("same"); ch.textContent = "最初の記録"; }
      b.append(ch);
      b.setAttribute("aria-label", `${full(r.date)}、${yen(r.price)}、${ch.textContent}。押すと直せます。`);
      b.addEventListener("click", () => openEdit({ id: r.id }));
      li.append(b);
      return li;
    }));
    renderPicks($("dPicks"), [nkey(g.name), ...(g0.cmp && g0.cmp.dir > 0 ? [nkey("まとめ買い")] : [])]);
  }
  $("dAdd").addEventListener("click", () => { const g = groups().find(x => x.key === curKey); if (g) openEdit({ name: g.name, store: storeSel }); });
  $("dDelAll").addEventListener("click", () => {
    const g = groups().find(x => x.key === curKey); if (!g) return;
    if (!confirm(`「${g.name}」の記録${g.recs.length}件をすべて消しますか？`)) return;
    const snap = snapshot();
    st.recs = st.recs.filter(r => nkey(r.name) !== curKey); save();
    curKey = null; $("detail").hidden = true; $("home").hidden = false; render();
    toast(`「${g.name}」の記録を消しました。`, () => { restore(snap); render(); });
    $("toastUndo").focus();
  });

  // ---------- グラフ ----------
  function drawChart(recs) {
    const box = $("dChart"); box.replaceChildren();
    if (recs.length < 2) { $("dChartBox").hidden = true; return; }
    $("dChartBox").hidden = false;
    const sameQty = recs.every(r => dimOf(r) === dimOf(recs[0]) && Math.abs(qtyOf(r) - qtyOf(recs[0])) < 1e-9);
    const sameDim = recs.every(r => dimOf(r) === dimOf(recs[0]));
    const useUnit = !sameQty && sameDim;
    const val = r => useUnit ? unitPrice(r) : r.price;
    const fmt = v => useUnit ? yenU(v) : yen(v);
    const W = 340, H = 190, L = 52, R = 16, T = 18, B = 30;
    const ts = recs.map(r => parseYmd(r.date).getTime());
    const t0 = ts[0], t1 = ts[ts.length - 1];
    const vs = recs.map(val);
    let lo = Math.min(...vs), hi = Math.max(...vs);
    if (hi - lo < 1e-9) { lo = lo * 0.9; hi = hi * 1.1 || 1; }
    const padV = (hi - lo) * 0.15; lo = Math.max(0, lo - padV); hi += padV;
    const x = i => t1 === t0 ? L + (W - L - R) * (recs.length === 1 ? 0.5 : i / (recs.length - 1)) : L + (W - L - R) * (ts[i] - t0) / (t1 - t0);
    const y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    const svg = sv("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" }, "chart");
    const c0 = compare(recs[0], recs[recs.length - 1]);
    svg.setAttribute("aria-label", `${useUnit ? perLabel(dimOf(recs[0])) + "の値段" : "値段"}のグラフ。${full(recs[0].date)}の${fmt(vs[0])}から、${full(recs[recs.length - 1].date)}の${fmt(vs[vs.length - 1])}まで。`);
    // 目盛り
    [lo + (hi - lo) * 0.15 / 1.3, hi - (hi - lo) * 0.15 / 1.3].forEach(v => {
      svg.append(sv("line", { x1: L, x2: W - R, y1: y(v), y2: y(v) }, "grid"));
      const t = sv("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end" }, "ax"); t.textContent = fmt(v); svg.append(t);
    });
    svg.append(sv("line", { x1: L, x2: W - R, y1: H - B, y2: H - B }, "base"));
    const d0 = sv("text", { x: L, y: H - 10, "text-anchor": "start" }, "ax"); d0.textContent = full(recs[0].date);
    const d1 = sv("text", { x: W - R, y: H - 10, "text-anchor": "end" }, "ax"); d1.textContent = full(recs[recs.length - 1].date);
    svg.append(d0, d1);
    // 面と線（階段：次の記録まで同じ値段）
    let path = "";
    recs.forEach((r, i) => { const px = x(i), py = y(vs[i]); path += i === 0 ? `M${px} ${py}` : `H${px}V${py}`; });
    svg.append(sv("path", { d: `${path}V${H - B}H${x(0)}Z` }, "area " + (c0.dir > 0 ? "up" : c0.dir < 0 ? "down" : "same")));
    svg.append(sv("path", { d: path }, "line " + (c0.dir > 0 ? "up" : c0.dir < 0 ? "down" : "same")));
    recs.forEach((r, i) => {
      const prev = i ? compare(recs[i - 1], r).dir : 0;
      const dot = sv("circle", { cx: x(i), cy: y(vs[i]), r: 4.5 }, "dot " + (prev > 0 ? "up" : prev < 0 ? "down" : "same"));
      const tt = sv("title"); tt.textContent = `${full(r.date)}${r.store ? " " + r.store : ""} ${fmt(vs[i])}`; dot.append(tt);
      svg.append(dot);
    });
    const lastI = recs.length - 1;
    const lab = sv("text", { x: Math.min(x(lastI), W - R), y: Math.max(12, y(vs[lastI]) - 9), "text-anchor": "end" }, "val"); lab.textContent = fmt(vs[lastI]);
    svg.append(lab);
    box.append(svg);
    box.append(el("p", "chart-note", useUnit ? `内容量がちがう記録があるので、${perLabel(dimOf(recs[0]))}の値段で描いています。` : "次に記録するまで、同じ値段だったとして描いています。"));
  }

  // ---------- 紹介枠 ----------
  function renderPicks(box, keys) {
    const all = Array.isArray(window.PICKS) ? window.PICKS : [];
    box.replaceChildren();
    const ok = all.filter(p => {
      if (!p || typeof p !== "object" || typeof p.title !== "string" || !p.title.trim() || typeof p.url !== "string" || typeof p.when !== "string") return false;
      if (!/^https:\/\//i.test(p.url)) return false;
      try { if (new URL(p.url).protocol !== "https:") return false; } catch (e) { return false; }
      return keys.includes(nkey(p.when));
    }).slice(0, 3);
    box.hidden = !ok.length;
    if (!ok.length) return;
    box.append(el("h3", null, "あると便利なもの"));
    const ul = el("ul", "pick-list");
    ok.forEach(p => {
      const li = el("li");
      const a = el("a", "pick"); a.href = p.url; a.rel = "sponsored nofollow noopener noreferrer"; a.target = "_blank";
      a.append(el("span", "pr", "PR"), el("b", null, str(p.title, 60)));
      if (typeof p.note === "string" && p.note.trim()) a.append(el("span", "p-note", str(p.note, 80)));
      if (typeof p.shop === "string" && p.shop.trim()) a.append(el("span", "p-shop", str(p.shop, 20)));
      li.append(a); ul.append(li);
    });
    box.append(ul, el("p", "pick-foot", "リンクから買うと、運営に紹介料が入ることがあります。"));
  }

  // ---------- 記録する ----------
  let editId = null, nameSel = "";
  $("fUnit").replaceChildren(...UNITS.map(u => { const o = el("option", null, u); o.value = u; return o; }));
  const itemFc = window.FreeChoice({
    key: CK, set: "item", label: "品名", max: 20, placeholder: "冷凍うどん",
    builtins: () => COMMON_NAMES.map(n => ({ value: n, label: n })),
    onChange: () => renderChips(),
    onPick: v => pickName(v)
  });
  const recorded = () => { const m = new Map(); st.recs.slice().sort(byDate).forEach(r => m.set(nkey(r.name), r.name)); return m; };
  function renderChips() {
    const rec = recorded();
    const own = itemFc.values();
    const known = new Set([...COMMON_NAMES, ...own].map(nkey));
    const chip = v => {
      const l = el("label"); const r = el("input"); r.type = "radio"; r.name = "item"; r.value = v; r.checked = nkey(v) === nkey(nameSel);
      r.addEventListener("change", () => pickName(v));
      const s = el("span", null, v);
      if (rec.has(nkey(v))) { s.classList.add("has"); s.title = "記録あり"; }
      l.append(r, s); return l;
    };
    const nodes = COMMON_NAMES.map(chip);
    own.forEach(v => nodes.push(itemFc.wrap(chip(v), v)));
    $("itemChips").replaceChildren(...nodes, itemFc.root);
    // 候補にない、記録している品（外した候補や、読み込んだ記録）
    const others = [...rec.values()].filter(n => !known.has(nkey(n)));
    if (nameSel && !known.has(nkey(nameSel)) && !others.some(n => nkey(n) === nkey(nameSel))) others.push(nameSel);
    $("otherChips").hidden = !others.length;
    $("otherChips").replaceChildren(...(others.length ? [el("small", "chips-h", "ほかに記録している品"), ...others.map(chip)] : []));
  }
  function lastOf(name) { const k = nkey(name); const xs = st.recs.filter(r => nkey(r.name) === k && r.id !== editId).sort(byDate); return xs[xs.length - 1] || null; }
  function pickName(v, keepFields) {
    nameSel = v; clearErr();
    renderChips();
    if (!keepFields && !editId) {
      const last = lastOf(v);
      const c = COMMON.find(x => x[0] === v);
      if (last) { $("fSize").value = String(last.size); $("fUnit").value = last.unit; if (!$("fStore").value) $("fStore").value = last.store; }
      else if (c) { $("fSize").value = String(c[1]); $("fUnit").value = c[2]; }
      $("fPrice").focus();
    }
    calc();
  }
  function recentStores() { const seen = new Set(), out = []; st.recs.slice().sort(byDate).reverse().forEach(r => { if (r.store && !seen.has(r.store)) { seen.add(r.store); out.push(r.store); } }); return out; }
  function renderStores() {
    const ss = recentStores();
    $("storeList").replaceChildren(...ss.map(s => { const o = el("option"); o.value = s; return o; }));
    $("storeChips").replaceChildren(...ss.slice(0, 6).map(s => { const b = el("button", null, s); b.type = "button"; b.addEventListener("click", () => { $("fStore").value = s; calc(); }); return b; }));
  }
  function draft() {
    const price = parsePrice($("fPrice").value), size = parseSize($("fSize").value);
    return { name: nameSel, store: str($("fStore").value, 20), price, size, unit: $("fUnit").value, date: isYmd($("fDate").value) ? $("fDate").value : today, at: Date.now() };
  }
  function calc() {
    const d = draft(), out = $("fCalc"); out.replaceChildren();
    if (!d.price || !d.size) { out.textContent = ""; return; }
    out.append(el("span", "c-u", `${perLabel(dimOf(d))} ${yenU(unitPrice(d))}`));
    if (!d.name) return;
    const k = nkey(d.name);
    const prev = st.recs.filter(r => nkey(r.name) === k && r.id !== editId && r.date <= d.date).sort(byDate).pop();
    if (prev) {
      const c = compare(prev, d);
      out.append(el("span", "c-ch " + (c.dir > 0 ? "up" : c.dir < 0 ? "down" : "same"), c.dir === 0 ? `前回（${full(prev.date)}）と同じ` : `前回（${full(prev.date)}）から ${diffTxt(c)}（${pctTxt(c.pct)}）`));
    }
  }
  ["fPrice", "fSize", "fStore", "fDate"].forEach(k => $(k).addEventListener("input", () => { clearErr(); calc(); }));
  $("fUnit").addEventListener("change", calc);
  function clearErr() { $("fErr").textContent = ""; ["fPrice", "fSize", "fDate"].forEach(k => $(k).removeAttribute("aria-invalid")); $("nameF").classList.remove("bad"); }
  function openEdit(o) {
    editId = o.id || null;
    const r = editId ? st.recs.find(x => x.id === editId) : null;
    nameSel = r ? r.name : o.name || "";
    $("eH").textContent = r ? "記録を直す" : "値段を記録";
    $("fPrice").value = r ? String(r.price) : "";
    $("fSize").value = r ? String(r.size) : ""; $("fUnit").value = r ? r.unit : "g";
    $("fStore").value = r ? r.store : o.store != null && o.store !== "" ? o.store : (recentStores()[0] || "");
    $("fDate").value = r ? r.date : today; $("fDate").max = today;
    $("eMore").hidden = !r;
    itemFc.close(); clearErr(); renderStores();
    if (!r && nameSel) { const last = lastOf(nameSel); const c = COMMON.find(x => x[0] === nameSel); if (last) { $("fSize").value = String(last.size); $("fUnit").value = last.unit; } else if (c) { $("fSize").value = String(c[1]); $("fUnit").value = c[2]; } }
    renderChips(); calc();
    $("edit").showModal();
    if (nameSel) $("fPrice").focus(); else { const f = $("itemChips").querySelector("input"); if (f) f.focus(); }
  }
  $("firstAdd").addEventListener("click", () => openEdit({}));
  $("addBtn").addEventListener("click", () => openEdit({}));
  $("eCancel").addEventListener("click", () => $("edit").close());
  function fail(id, msg) {
    $("fErr").textContent = msg;
    if (id === "name") { $("nameF").classList.add("bad"); const f = $("itemChips").querySelector("input"); if (f) f.focus(); }
    else { $(id).setAttribute("aria-invalid", "true"); $(id).focus(); }
  }
  $("form").addEventListener("submit", e => {
    e.preventDefault();
    const d = draft();
    if (!d.name) return fail("name", "品名を選ぶか、「＋ 自分で入力」で入れてください。");
    if (!d.price) return fail("fPrice", "値段を数字で入れてください（例：298）。");
    if (!d.size) return fail("fSize", "内容量を数字で入れてください（例：450）。わからなければ「1」と「個」でも大丈夫です。");
    if ($("fDate").value && !isYmd($("fDate").value)) return fail("fDate", "買った日を選んでください。");
    if (d.date > today) return fail("fDate", "買った日は今日以前にしてください。");
    const snap = snapshot();
    const old = editId ? st.recs.find(x => x.id === editId) : null;
    const rec = cleanRec({ ...d, id: editId || uid(), at: old ? old.at : Date.now(), sample: false });
    if (old) st.recs[st.recs.indexOf(old)] = rec; else st.recs.push(rec);
    save();
    const k = nkey(rec.name);
    const g = groups().find(x => x.key === k);
    const prev = g.recs.filter(r => r.id !== rec.id && byDate(r, rec) < 0).pop();
    $("edit").close();
    flashKey = k;
    if (!$("detail").hidden) { curKey = k; storeSel = ""; }
    render();
    let msg = old ? "記録を直しました。" : `「${rec.name}」${yen(rec.price)}を記録しました。`;
    if (!old && prev) {
      const c = compare(prev, rec), amt = c.mode === "unit" ? `${c.per}で${yenU(Math.abs(c.diff))}` : yen(Math.abs(c.diff));
      msg += c.dir === 0 ? "前回と同じ値段です。" : `前回より${amt}${c.dir > 0 ? "上がりました" : "下がりました"}。`;
    }
    toast(msg, () => { restore(snap); render(); });
  });
  $("eDel").addEventListener("click", () => {
    const r = st.recs.find(x => x.id === editId); if (!r) return;
    const snap = snapshot();
    st.recs = st.recs.filter(x => x !== r); save();
    $("edit").close(); render();
    toast(`${full(r.date)}の「${r.name}」の記録を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot();
    const b = n => addDays(today, -n);
    const S1 = "近所のスーパー", S2 = "駅前のスーパー", S3 = "ドラッグストア";
    let at = Date.now() - 1e6;
    [
      ["卵", 10, "個", [[360, 228, S1], [210, 248, S1], [95, 268, S1], [12, 298, S1]]],
      ["マヨネーズ", 450, "g", [[330, 398, S1], [150, 428, S1]]],
      ["マヨネーズ", 400, "g", [[25, 428, S1]]],
      ["お米", 5, "kg", [[350, 2480, S2], [190, 3980, S2], [40, 4280, S2]]],
      ["食パン", 6, "枚", [[300, 168, S1], [120, 178, S1], [8, 178, S1]]],
      ["牛乳", 1000, "ml", [[280, 238, S1], [100, 215, S3], [15, 258, S1]]],
      ["しょうゆ", 1, "L", [[200, 298, S2], [20, 298, S2]]],
      ["バター", 200, "g", [[250, 458, S1], [30, 438, S1]]],
      ["トイレットペーパー", 12, "ロール", [[60, 548, S3]]]
    ].forEach(([name, size, unit, rows]) => rows.forEach(([ago, price, store]) => st.recs.push(cleanRec({ id: uid(), name, size, unit, price, store, date: b(ago), at: at++, sample: true }))));
    save(); render();
    toast("例を追加しました。「マヨネーズ」を開くと、量が減った値上げも見られます。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot(); st.recs = st.recs.filter(r => !r.sample); save(); render();
    toast("例を消しました。", () => { restore(snap); render(); });
  });

  let toastTimer = 0, undoFn = null;
  function toast(msg, undo) {
    $("toastMsg").textContent = msg; undoFn = undo || null;
    $("toastUndo").hidden = !undo; $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $("toast").hidden = true; undoFn = null; }, 7000);
  }
  $("toastUndo").addEventListener("click", () => { if (undoFn) undoFn(); undoFn = null; $("toast").hidden = true; });

  // ---------- 引っ越し ----------
  const readCustom = () => { try { const o = JSON.parse(localStorage.getItem(CK) || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } };
  $("expBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ app: "neage", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `neage-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "neage") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.recs.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.recs.length && !confirm(`今の記録を、ファイルの${data.recs.length}件と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && Array.isArray(custom.item)) { try { localStorage.setItem(CK, JSON.stringify({ item: custom.item.filter(v => typeof v === "string").map(v => str(v, 20)).filter(Boolean).slice(0, 60) })); } catch (e) {} }
    itemFc.refresh(); render();
    $("moveMsg").textContent = `${data.recs.length}件を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  render();
})();
