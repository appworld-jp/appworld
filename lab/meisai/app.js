// 給与明細メモ — 毎月の総支給・控除・手取りを写して、年の合計と移り変わりを見る。税や社会保険の計算・判断はしない。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-meisai-v1";
  const CK = KEY + ".custom";
  const SVG = "http://www.w3.org/2000/svg";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const sv = (tag, attrs) => { const e = document.createElementNS(SVG, tag); Object.keys(attrs || {}).forEach(k => e.setAttribute(k, attrs[k])); return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const now = new Date();
  const thisYm = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const MAXY = 99999999;
  const yen = n => `${n < 0 ? "−" : ""}${Math.abs(Math.round(n)).toLocaleString("ja-JP")}円`;
  const signed = n => n === 0 ? "±0円" : `${n > 0 ? "+" : "−"}${Math.abs(n).toLocaleString("ja-JP")}円`;
  const man = n => { const m = n / 10000; return `${m >= 100 ? Math.round(m) : Math.round(m * 10) / 10}万`; };
  // 「285,000」「28万5000」は不可。数字とカンマ、円だけ。控除は「▲1,200」「-1200」でマイナス。
  function parseYen(s, allowNeg) {
    let t = String(s == null ? "" : s).normalize("NFKC").replace(/[,，、\s円¥￥]/g, "");
    if (t === "") return "";
    let neg = false;
    if (allowNeg && /^[-−▲△ー]/.test(t)) { neg = true; t = t.slice(1); }
    if (!/^\d+$/.test(t)) return null;
    const n = Number(t); if (n > MAXY) return null;
    return neg ? -n : n;
  }
  const okInt = (v, neg) => Number.isInteger(v) && v <= MAXY && v >= (neg ? -MAXY : 0);
  const okYm = v => typeof v === "string" && /^(19|20|21|22)\d{2}-(0[1-9]|1[0-2])$/.test(v) && v >= "1990-01" && v <= "2200-12";

  const KINDS = ["給与", "賞与"];
  const DEDS = ["健康保険", "介護保険", "厚生年金", "雇用保険", "所得税", "住民税"];

  // ---------- 保存 ----------
  function cleanRec(r) {
    if (!r || typeof r !== "object" || !okYm(r.ym) || !okInt(r.gross) || r.gross <= 0 || !okInt(r.net)) return null;
    const kind = str(r.kind, 20) || "給与";
    const ded = Array.isArray(r.ded) ? r.ded.slice(0, 30).map(d => d && typeof d === "object" && str(d.name, 20) && okInt(d.amt, true) ? { name: str(d.name, 20), amt: d.amt } : null).filter(Boolean) : [];
    return { id: str(r.id, 24) || uid(), ym: r.ym, kind, gross: r.gross, net: r.net, ded, memo: str(r.memo, 60), sample: r.sample === true };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.recs)) return null;
    return { v: 1, recs: raw.recs.slice(0, 5000).map(cleanRec).filter(Boolean) };
  }
  const blank = () => ({ v: 1, recs: [] });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = blank();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || blank(); save(); };

  const dedSum = r => r.ded.reduce((a, d) => a + d.amt, 0);
  const yOf = y => st.recs.filter(r => r.ym.slice(0, 4) === String(y));
  const kindRank = k => { const i = KINDS.indexOf(k); return i < 0 ? 9 : i; };
  const sortRecs = a => a.slice().sort((x, y) => (y.ym > x.ym ? 1 : y.ym < x.ym ? -1 : kindRank(x.kind) - kindRank(y.kind)));
  const latestYear = () => st.recs.reduce((m, r) => Math.max(m, Number(r.ym.slice(0, 4))), 0);
  let year = latestYear() || now.getFullYear();

  // ---------- トースト ----------
  let undoFn = null, toastTimer = 0;
  function toast(msg, undo) {
    $("toastMsg").textContent = msg; undoFn = undo || null;
    $("toastUndo").hidden = !undo; $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $("toast").hidden = true; undoFn = null; }, 6000);
  }
  $("toastUndo").addEventListener("click", () => { if (undoFn) undoFn(); undoFn = null; $("toast").hidden = true; });

  // ---------- 表示 ----------
  function renderTotals(recs) {
    const g = recs.reduce((a, r) => a + r.gross, 0), d = recs.reduce((a, r) => a + dedSum(r), 0), n = recs.reduce((a, r) => a + r.net, 0);
    $("totYear").textContent = `${year}年`;
    $("tGross").textContent = yen(g); $("tDed").textContent = yen(d); $("tNet").textContent = yen(n);
    // 去年の同じ時期（今年いちばん遅い月まで）と比べる
    const ids = ["dGross", "dDed", "dNet"];
    ids.forEach(i => { $(i).textContent = ""; });
    if (!recs.length) { $("totN").textContent = "まだ明細がありません。"; return; }
    const maxM = recs.reduce((m, r) => Math.max(m, Number(r.ym.slice(5))), 1);
    const prev = yOf(year - 1).filter(r => Number(r.ym.slice(5)) <= maxM);
    const months = new Set(recs.map(r => r.ym)).size;
    const bonus = recs.filter(r => r.kind !== "給与").length;
    let note = `${months}か月分${bonus ? `（給与以外${bonus}件をふくむ）` : ""}`;
    if (prev.length) {
      const pg = prev.reduce((a, r) => a + r.gross, 0), pd = prev.reduce((a, r) => a + dedSum(r), 0), pn = prev.reduce((a, r) => a + r.net, 0);
      $("dGross").textContent = signed(g - pg); $("dDed").textContent = signed(d - pd); $("dNet").textContent = signed(n - pn);
      note += `。小さい数字は、去年の${maxM === 12 ? "1年" : maxM === 1 ? "1月" : `1〜${maxM}月`}との差です。`;
    } else note += "。";
    $("totN").textContent = note;
  }

  function renderChart(recs) {
    $("chartBox").hidden = !recs.length;
    if (!recs.length) return;
    const svg = $("chart");
    const by = Array.from({ length: 12 }, () => ({ g: 0, d: 0, n: 0, k: 0 }));
    recs.forEach(r => { const m = by[Number(r.ym.slice(5)) - 1]; m.g += r.gross; m.d += dedSum(r); m.n += r.net; m.k++; });
    const top = Math.max(1, ...by.map(m => Math.max(m.n + Math.max(0, m.d), m.g)));
    const H = 140, Y0 = 20, W = 30;
    const kids = [svg.querySelector("desc")];
    kids.push(sv("line", { x1: 0, x2: 360, y1: Y0 + H, y2: Y0 + H, class: "ax" }));
    kids.push(sv("line", { x1: 0, x2: 360, y1: Y0, y2: Y0, class: "grid" }));
    const lab = sv("text", { x: 2, y: Y0 - 6, class: "yl" }); lab.textContent = `${man(top)}円`; kids.push(lab);
    by.forEach((m, i) => {
      const x = i * W + 6;
      const g = sv("g", { class: "col" });
      if (m.k) {
        const hn = Math.max(0, m.n) / top * H, hd = Math.max(0, m.d) / top * H;
        g.append(sv("rect", { x, y: Y0 + H - hn, width: W - 12, height: hn, class: "b-net", rx: 2 }));
        if (hd > 0) g.append(sv("rect", { x, y: Y0 + H - hn - hd, width: W - 12, height: hd, class: "b-ded", rx: 2 }));
        const t = sv("title"); t.textContent = `${i + 1}月：総支給${yen(m.g)}、控除${yen(m.d)}、手取り${yen(m.n)}`; g.append(t);
      }
      const tx = sv("text", { x: x + (W - 12) / 2, y: Y0 + H + 16, class: m.k ? "xl on" : "xl" }); tx.textContent = String(i + 1);
      g.append(tx);
      kids.push(g);
    });
    svg.replaceChildren(...kids);
    $("chDesc").textContent = "月ごとの手取りと控除。" + by.map((m, i) => m.k ? `${i + 1}月 手取り${yen(m.n)} 控除${yen(m.d)}` : "").filter(Boolean).join("、");
  }

  function renderDed(recs) {
    const map = new Map();
    recs.forEach(r => r.ded.forEach(d => map.set(d.name, (map.get(d.name) || 0) + d.amt)));
    const list = [...map.entries()].sort((a, b) => b[1] - a[1]);
    $("dedBox").hidden = !list.length;
    const max = Math.max(1, ...list.map(x => Math.abs(x[1])));
    $("dedList").replaceChildren(...list.map(([name, amt]) => {
      const li = el("li");
      const bar = el("span", "dbar"); bar.style.width = `${Math.max(2, Math.abs(amt) / max * 100)}%`;
      if (amt < 0) bar.classList.add("neg");
      li.append(el("span", "dn", name), el("span", "dv", yen(amt)), bar);
      return li;
    }));
  }

  function renderList(recs) {
    const any = st.recs.length > 0;
    $("empty").hidden = recs.length > 0;
    $("emptyH").textContent = any ? `${year}年の明細はまだありません。` : "給与明細の数字を、1か月分入れてみてください。";
    $("emptyP").textContent = any ? "「明細を追加」から入れられます。年は上の ‹ › で切り替えます。" : "総支給と手取り、控除を写すと、年の合計と月ごとの移り変わりがここに出ます。";
    $("sampleBtn").hidden = any;
    $("sampleBar").hidden = !st.recs.some(r => r.sample);
    $("mHint").hidden = !recs.length;
    $("addBtn").hidden = !recs.length;
    $("mlist").replaceChildren(...sortRecs(recs).map(r => {
      const li = el("li");
      const b = el("button", "slipb"); b.type = "button";
      const head = el("span", "sb-hd");
      head.append(el("b", "sb-m", `${Number(r.ym.slice(5))}月`), el("span", "sb-k" + (KINDS.includes(r.kind) ? " k" + KINDS.indexOf(r.kind) : ""), r.kind));
      if (r.sample) head.append(el("span", "sb-ex", "例"));
      const rows = el("span", "sb-rows");
      const row = (k, v, cls) => { const x = el("span", "sb-r " + cls); x.append(el("span", "sb-l", k), el("span", "sb-v", v)); return x; };
      rows.append(row("総支給", yen(r.gross), "g"), row("控除", yen(dedSum(r)), "d"), row("手取り", yen(r.net), "n"));
      b.append(head, rows);
      const py = `${Number(r.ym.slice(0, 4)) - 1}${r.ym.slice(4)}`;
      const p = st.recs.find(x => x.ym === py && x.kind === r.kind);
      if (p) b.append(el("span", "sb-cmp", `去年の${Number(r.ym.slice(5))}月より手取り ${signed(r.net - p.net)}`));
      if (r.memo) b.append(el("span", "sb-memo", r.memo));
      b.setAttribute("aria-label", `${r.ym.slice(0, 4)}年${Number(r.ym.slice(5))}月の${r.kind}。総支給${yen(r.gross)}、控除${yen(dedSum(r))}、手取り${yen(r.net)}。押すと直せます`);
      b.addEventListener("click", () => openForm(r));
      li.append(b); return li;
    }));
  }

  function renderPicks(show) {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const okUrl = u => { if (typeof u !== "string" || !/^https:\/\/\S+$/i.test(u)) return false; try { return new URL(u).protocol === "https:"; } catch (e) { return false; } };
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && okUrl(p.url) && p.when === "給与").slice(0, 3);
    const box = $("picks");
    if (!ok.length || !show) { box.hidden = true; $("pickList").replaceChildren(); return; }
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
    const recs = yOf(year);
    $("yLabel").textContent = `${year}年`;
    $("yNext").disabled = year >= Math.max(now.getFullYear(), latestYear());
    $("yPrev").disabled = year <= 1990;
    renderTotals(recs); renderChart(recs); renderDed(recs); renderList(recs); renderPicks(recs.length > 0);
  }
  $("yPrev").addEventListener("click", () => { year--; render(); });
  $("yNext").addEventListener("click", () => { year++; render(); });

  // ---------- 入力 ----------
  let draft = null; // { id, kind, ded:[{name, v}] }
  function chip(name, label, checked, onClick) {
    const l = el("label"); const r = el("input"); r.type = "radio"; r.name = name; r.checked = checked;
    r.addEventListener("change", onClick);
    l.append(r, el("span", null, label)); return l;
  }
  const kindFc = window.FreeChoice({
    key: CK, set: "kind", label: "種類", max: 20, placeholder: "副業の給与",
    builtins: () => KINDS.map(v => ({ value: v, label: v })),
    onChange: () => renderKinds(), onPick: v => { draft.kind = v; renderKinds(); }
  });
  function renderKinds() {
    if (!draft) return;
    const own = kindFc.values();
    const nodes = KINDS.map(v => chip("kind", v, draft.kind === v, () => { draft.kind = v; }));
    own.forEach(v => nodes.push(kindFc.wrap(chip("kind", v, draft.kind === v, () => { draft.kind = v; }), v)));
    if (draft.kind && !KINDS.includes(draft.kind) && !own.includes(draft.kind)) nodes.push(chip("kind", draft.kind, true, () => {}));
    $("kindChips").replaceChildren(...nodes, kindFc.root);
  }
  const dedFc = window.FreeChoice({
    key: CK, set: "ded", label: "控除の項目", max: 20, placeholder: "組合費",
    builtins: () => DEDS.map(v => ({ value: v, label: v })),
    onChange: () => renderDedChips(), onPick: v => addRow(v)
  });
  function renderDedChips() {
    if (!draft) return;
    const mk = v => {
      const has = draft.ded.some(d => d.name === v);
      const b = el("button", "dc", (has ? "✓ " : "＋ ") + v); b.type = "button";
      b.setAttribute("aria-pressed", String(has));
      b.setAttribute("aria-label", has ? `${v}（入れてあります）` : `${v}を足す`);
      b.addEventListener("click", () => addRow(v));
      return b;
    };
    $("dedChips").replaceChildren(...DEDS.map(mk), ...dedFc.values().map(v => dedFc.wrap(mk(v), v)), dedFc.root);
  }
  function syncRows() { [...$("drows").querySelectorAll("input")].forEach((inp, i) => { if (draft.ded[i]) draft.ded[i].v = inp.value; }); }
  function addRow(name) {
    syncRows();
    let i = draft.ded.findIndex(d => d.name === name);
    if (i < 0) { draft.ded.push({ name, v: "" }); i = draft.ded.length - 1; renderRows(); renderDedChips(); }
    const inp = $("drows").querySelectorAll("input")[i]; if (inp) inp.focus();
  }
  function renderRows() {
    $("drows").replaceChildren(...draft.ded.map((d, i) => {
      const li = el("li");
      const lab = el("label", "dr");
      lab.append(el("span", "dr-n", d.name));
      const inp = el("input"); inp.type = "text"; inp.inputMode = "numeric"; inp.autocomplete = "off"; inp.value = d.v; inp.placeholder = "0";
      inp.addEventListener("input", () => { d.v = inp.value; inp.removeAttribute("aria-invalid"); calc(); });
      lab.append(inp, el("span", "dr-u", "円"));
      const x = el("button", "dr-x", "×"); x.type = "button"; x.setAttribute("aria-label", `${d.name}を外す`);
      x.addEventListener("click", () => { syncRows(); draft.ded.splice(i, 1); renderRows(); renderDedChips(); calc(); });
      li.append(lab, x); return li;
    }));
    calc();
  }
  function calc() {
    const g = parseYen($("fGross").value);
    const ds = draft.ded.map(d => parseYen(d.v, true));
    const n = parseYen($("fNet").value);
    if (!g || ds.some(v => v === null)) { $("calc").textContent = ""; $("fillNet").hidden = true; return; }
    const sum = ds.reduce((a, v) => a + (v || 0), 0);
    const diff = g - sum;
    let t = `控除の合計 ${yen(sum)}　総支給 − 控除 ＝ ${yen(diff)}`;
    if (typeof n === "number" && n !== diff && draft.ded.length) t += `。手取りの欄と ${yen(Math.abs(n - diff))} ちがいます。明細と見くらべてください。`;
    $("calc").textContent = t;
    $("fillNet").hidden = !(diff >= 0 && n !== diff);
  }
  $("form").addEventListener("input", () => { $("fErr").textContent = ""; });
  $("fGross").addEventListener("input", () => { $("fGross").removeAttribute("aria-invalid"); calc(); });
  $("fNet").addEventListener("input", () => { $("fNet").removeAttribute("aria-invalid"); calc(); });
  $("fillNet").addEventListener("click", () => {
    const g = parseYen($("fGross").value); const sum = draft.ded.reduce((a, d) => a + (parseYen(d.v, true) || 0), 0);
    if (g && g - sum >= 0) { $("fNet").value = (g - sum).toLocaleString("ja-JP"); calc(); }
  });
  const latestRec = exceptId => sortRecs(st.recs.filter(r => r.id !== exceptId && !r.sample && r.ded.length))[0] || sortRecs(st.recs.filter(r => r.id !== exceptId && r.ded.length))[0];
  $("copyDed").addEventListener("click", () => {
    const src = latestRec(draft.id); if (!src) return;
    syncRows();
    src.ded.forEach(d => { const e = draft.ded.find(x => x.name === d.name); if (e) e.v = d.amt.toLocaleString("ja-JP"); else draft.ded.push({ name: d.name, v: d.amt.toLocaleString("ja-JP") }); });
    renderRows(); renderDedChips();
    $("copyDed").hidden = true;
  });
  function nextYm() {
    // 今年の給与がまだない月のうち、今月までで最も新しい月。なければ今月。
    const has = new Set(st.recs.filter(r => r.kind === "給与" && !r.sample).map(r => r.ym));
    if (!has.has(thisYm)) return thisYm;
    const d = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  }
  function openForm(r) {
    draft = { id: r ? r.id : null, kind: r ? r.kind : "給与", ded: r ? r.ded.map(d => ({ name: d.name, v: d.amt.toLocaleString("ja-JP") })) : [] };
    $("fH").textContent = r ? (r.sample ? "例の明細" : "明細を直す") : "明細を追加";
    $("fYm").value = r ? r.ym : (year === now.getFullYear() ? nextYm() : `${year}-12`);
    $("fGross").value = r ? r.gross.toLocaleString("ja-JP") : "";
    $("fNet").value = r ? r.net.toLocaleString("ja-JP") : "";
    $("fMemo").value = r ? r.memo : "";
    $("fDel").hidden = !r; $("fErr").textContent = "";
    [...$("form").querySelectorAll("input")].forEach(i => i.removeAttribute("aria-invalid"));
    kindFc.close(); dedFc.close();
    $("copyDed").hidden = !!r || !latestRec(null);
    const src = latestRec(null);
    if (!r && src) $("copyDed").textContent = `前回（${Number(src.ym.slice(5))}月の${src.kind}）の控除を写す`;
    if (!r && !src) DEDS.filter(v => v !== "介護保険").forEach(v => draft.ded.push({ name: v, v: "" }));
    renderKinds(); renderRows(); renderDedChips();
    $("dlg").showModal();
    if (!r) $("fGross").focus();
  }
  $("addBtn").addEventListener("click", () => openForm(null));
  $("firstBtn").addEventListener("click", () => openForm(null));
  $("fCancel").addEventListener("click", () => $("dlg").close());
  function bad(node, msg) { $("fErr").textContent = msg; node.setAttribute("aria-invalid", "true"); node.focus(); }
  $("form").addEventListener("submit", e => {
    e.preventDefault();
    syncRows();
    [...$("form").querySelectorAll("input")].forEach(i => i.removeAttribute("aria-invalid"));
    const ym = $("fYm").value;
    if (!okYm(ym)) return bad($("fYm"), "支給された月を選んでください。");
    if (!draft.kind) { $("fErr").textContent = "種類を選んでください。"; return; }
    const dup = st.recs.find(x => x.ym === ym && x.kind === draft.kind && x.id !== draft.id);
    if (dup) return bad($("fYm"), `${Number(ym.slice(0, 4))}年${Number(ym.slice(5))}月の${draft.kind}は、もう入っています。一覧から直してください。`);
    const g = parseYen($("fGross").value);
    if (!g) return bad($("fGross"), "総支給額を数字で入れてください（例：285000）。");
    const ins = $("drows").querySelectorAll("input");
    const ded = [];
    for (let i = 0; i < draft.ded.length; i++) {
      const v = parseYen(draft.ded[i].v, true);
      if (v === "") continue; // 空の項目は入れない
      if (v === null) return bad(ins[i], `${draft.ded[i].name}の金額を数字で入れてください（マイナスは「▲1200」）。`);
      ded.push({ name: draft.ded[i].name, amt: v });
    }
    let n = parseYen($("fNet").value);
    if (n === null || n < 0) return bad($("fNet"), "手取りを数字で入れてください（例：228000）。");
    if (n === "") {
      const c = g - ded.reduce((a, d) => a + d.amt, 0);
      if (c < 0) return bad($("fNet"), "手取りを入れてください。");
      n = c;
    }
    const snap = snapshot();
    const rec = { id: draft.id || uid(), ym, kind: draft.kind, gross: g, net: n, ded, memo: str($("fMemo").value, 60), sample: false };
    const i = st.recs.findIndex(x => x.id === draft.id);
    if (i >= 0) st.recs[i] = rec; else st.recs.push(rec);
    save(); $("dlg").close();
    year = Number(ym.slice(0, 4)); render();
    toast(i >= 0 ? "直しました。" : `${Number(ym.slice(5))}月の${draft.kind}を保存しました。`, () => { restore(snap); render(); });
  });
  $("fDel").addEventListener("click", () => {
    if (!draft || !draft.id) return;
    const snap = snapshot();
    st.recs = st.recs.filter(x => x.id !== draft.id); save();
    $("dlg").close(); render();
    toast("明細を消しました。", () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    const ded = (h, p, k, s, j) => [{ name: "健康保険", amt: h }, { name: "厚生年金", amt: p }, { name: "雇用保険", amt: k }, { name: "所得税", amt: s }, { name: "住民税", amt: j }];
    const mk = (mm, kind, gross, d, memo) => { const dd = ded(...d); return { id: uid(), ym: `${y}-${pad(mm)}`, kind, gross, net: gross - dd.reduce((a, x) => a + x.amt, 0), ded: dd, memo: memo || "", sample: true }; };
    const ms = [Math.max(1, m - 2), Math.max(1, m - 1), m].filter((v, i, a) => a.indexOf(v) === i);
    ms.forEach((mm, i) => st.recs.push(mk(mm, "給与", [280000, 296000, 284000][i], [14000, 26000, 1700, 6500, 12000], i === 1 ? "残業が多かった月" : "")));
    st.recs.push(mk(ms[ms.length - 1], "賞与", 400000, [20000, 37000, 2400, 16000, 0]));
    save(); year = y; render();
    toast("例を入れました。明細を押すと中身を見られます。");
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    st.recs = st.recs.filter(r => !r.sample); save(); render();
    toast("例を消しました。", () => { restore(snap); render(); });
  });

  // ---------- 引っ越し ----------
  const readCustom = () => { try { const o = JSON.parse(localStorage.getItem(CK) || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } };
  const todayS = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  function download(blob, name) {
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
  }
  $("expBtn").addEventListener("click", () => {
    download(new Blob([JSON.stringify({ app: "meisai", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" }), `meisai-${todayS()}.json`);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("csvBtn").addEventListener("click", () => {
    const recs = sortRecs(st.recs.filter(r => !r.sample)).reverse();
    if (!recs.length) { $("moveMsg").textContent = "書き出す明細がまだありません。"; return; }
    const names = [];
    recs.forEach(r => r.ded.forEach(d => { if (!names.includes(d.name)) names.push(d.name); }));
    const cell = v => { if (typeof v === "number") return String(v); let s = String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const rows = [["支給月", "種類", "総支給", ...names, "控除の合計", "手取り", "メモ"].map(cell).join(",")];
    recs.forEach(r => rows.push([r.ym, r.kind, r.gross, ...names.map(n => { const d = r.ded.find(x => x.name === n); return d ? d.amt : ""; }), dedSum(r), r.net, r.memo].map(v => v === "" ? "" : cell(v)).join(",")));
    download(new Blob(["﻿" + rows.join("\r\n") + "\r\n"], { type: "text/csv" }), `meisai-${todayS()}.csv`);
    $("moveMsg").textContent = `CSV に${recs.length}件を書き出しました。CSV からは読み込めないので、引っ越しにはファイル（JSON）を使ってください。`;
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "meisai") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    const n = data.recs.length;
    if (st.recs.length && !confirm(`今の明細を、ファイルの${n}件と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {};
      ["kind", "ded"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    year = latestYear() || now.getFullYear(); render();
    $("moveMsg").textContent = `${n}件を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} year = latestYear() || now.getFullYear(); render(); });
  });

  render();
})();
