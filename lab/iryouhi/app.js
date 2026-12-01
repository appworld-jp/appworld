// 医療費メモ — 医療費（日付・人・病院や薬局・区分・金額・補てん・交通費）を記録し、年と家族ごとに合計する。控除の額は計算しない。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-iryouhi-v1";
  const CK = KEY + ".custom";
  const LINE = 100000;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const isYmd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(parseYmd(s)) === s;
  const today = ymd(new Date());
  const thisYear = Number(today.slice(0, 4));
  const WD = "日月火水木金土";
  const md = s => { const d = parseYmd(s); return `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`; };
  const yen = n => `${n.toLocaleString("ja-JP")}円`;
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const norm = s => String(s || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const yearOf = r => Number(r.date.slice(0, 4));
  const int = (v, max) => Number.isInteger(v) && v >= 0 && v <= max ? v : 0;
  function parseYen(s, allowZero) {
    const t = String(s || "").normalize("NFKC").replace(/[,，、\s円¥￥]/g, "");
    if (!/^\d+$/.test(t)) return null;
    const n = Number(t); return (allowZero ? n >= 0 : n > 0) && n <= 99999999 ? n : null;
  }
  const WHO = ["自分", "配偶者", "子ども", "父", "母"];
  const KINDS = ["診療・治療", "医薬品購入", "介護保険サービス", "その他の医療費"];
  const TAGS = ["内科", "小児科", "歯科", "眼科", "整形外科", "処方薬", "市販薬", "入院"];
  const PALETTE = ["#0F6E66", "#D9822B", "#5468B8", "#B5487A", "#6B8E23", "#8B6BB8", "#C0504D", "#2E8BA8"];

  // ---------- 保存 ----------
  function cleanRec(r) {
    if (!r || typeof r !== "object" || !isYmd(r.date)) return null;
    const who = str(r.who, 20), place = str(r.place, 40);
    const amt = int(r.amt, 99999999);
    if (!who || !place || !amt) return null;
    return { id: str(r.id, 24) || uid(), date: r.date, who, place, kind: KINDS.includes(r.kind) ? r.kind : KINDS[0], tag: str(r.tag, 20),
      amt, hoten: int(r.hoten, 99999999), trans: int(r.trans, 9999999), note: str(r.note, 60), sample: r.sample === true };
  }
  function clean(raw) {
    if (!raw || !Array.isArray(raw.recs)) return null;
    return { v: 1, recs: raw.recs.slice(0, 5000).map(cleanRec).filter(Boolean) };
  }
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = { v: 1, recs: [] };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)); save(); };

  // 補てんは、その記録の医療費（交通費は含めない）を上限に引く。
  const hotenOf = r => Math.min(r.hoten, r.amt);
  const paidOf = r => r.amt + r.trans;
  const netOf = r => paidOf(r) - hotenOf(r);

  let year = thisYear, whoView = "";
  const yearsList = () => [...new Set([thisYear, ...st.recs.map(yearOf)])].sort((a, b) => b - a);
  const recsOf = y => st.recs.filter(r => yearOf(r) === y).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
  function summary(y) {
    const recs = recsOf(y);
    const s = { recs, paid: 0, trans: 0, hoten: 0, net: 0, people: new Map() };
    recs.forEach(r => {
      s.paid += paidOf(r); s.trans += r.trans; s.hoten += hotenOf(r); s.net += netOf(r);
      const p = s.people.get(r.who) || { net: 0, n: 0 }; p.net += netOf(r); p.n++; s.people.set(r.who, p);
    });
    return s;
  }
  // 人ごとの色：決まった順（自分・配偶者…→自分で入れた人）
  function colorOf(who) {
    const order = [...WHO, ...whoFc.values()];
    let i = order.indexOf(who);
    if (i < 0) { i = 0; for (const c of who) i = (i * 31 + c.charCodeAt(0)) % 997; }
    return PALETTE[i % PALETTE.length];
  }

  // ---------- 表示 ----------
  function renderYears() {
    const ys = yearsList();
    const nav = $("years");
    nav.hidden = ys.length < 2;
    nav.replaceChildren(...ys.map(y => {
      const b = el("button", "yr", `${y}年`); b.type = "button"; b.setAttribute("aria-pressed", String(y === year));
      b.addEventListener("click", () => { year = y; whoView = ""; render(); });
      return b;
    }));
  }
  function renderBoard(s) {
    $("rYear").textContent = `${year}年（1月1日〜12月31日に支払った分）・${s.recs.length}件`;
    $("rPaid").textContent = yen(s.paid);
    $("rTrans").textContent = yen(s.trans); $("rTransRow").hidden = !s.trans;
    $("rHoten").textContent = s.hoten ? `−${yen(s.hoten)}` : "0円";
    $("rNet").textContent = yen(s.net);
    $("gaugeIn").style.width = `${Math.min(100, s.net / LINE * 100)}%`;
    $("gaugeIn").classList.toggle("over", s.net > LINE);
    $("gText").textContent = s.net > LINE ? `補てんを引いた合計は、10万円を${yen(s.net - LINE)}上回っています。`
      : s.net === LINE ? "補てんを引いた合計は、ちょうど10万円です。" : `補てんを引いた合計は、10万円まであと${yen(LINE - s.net)}です。`;
    const ppl = [...s.people.entries()].sort((a, b) => b[1].net - a[1].net);
    const max = Math.max(1, ...ppl.map(p => p[1].net));
    const box = $("people");
    if (ppl.length < 1) { box.replaceChildren(); return; }
    box.replaceChildren(el("h2", null, "人ごと（補てんを引いた額）"), ...ppl.map(([who, p]) => {
      const b = el("button", "person" + (whoView === who ? " on" : "")); b.type = "button";
      b.setAttribute("aria-pressed", String(whoView === who));
      b.setAttribute("aria-label", `${who}：${yen(p.net)}、${p.n}件。押すとこの人の記録だけ表示`);
      const bar = el("span", "p-bar"); const i = el("i"); i.style.width = `${Math.max(3, p.net / max * 100)}%`; i.style.background = colorOf(who); bar.append(i);
      b.append(el("span", "p-name", who), bar, el("span", "p-sum", yen(p.net)));
      b.addEventListener("click", () => { whoView = whoView === who ? "" : who; render(); });
      return b;
    }));
  }
  function renderList(s) {
    const sel = $("whoFilter");
    const names = [...s.people.keys()];
    if (whoView && !names.includes(whoView)) whoView = "";
    const opts = [el("option", null, "全員")]; opts[0].value = "";
    names.forEach(n => { const o = el("option", null, n); o.value = n; opts.push(o); });
    sel.replaceChildren(...opts); sel.value = whoView;
    $("listSec").hidden = !s.recs.length;
    const recs = s.recs.filter(r => !whoView || r.who === whoView);
    $("listH").textContent = whoView ? `${whoView}の記録（${recs.length}件）` : `記録（${recs.length}件）`;
    const months = new Map();
    recs.forEach(r => { const m = Number(r.date.slice(5, 7)); if (!months.has(m)) months.set(m, []); months.get(m).push(r); });
    const out = [];
    months.forEach((rs, m) => {
      const sec = el("section", "month");
      const h = el("h3"); h.append(el("span", null, `${m}月`), el("small", null, yen(rs.reduce((a, r) => a + netOf(r), 0))));
      const ul = el("ul", "recs");
      rs.forEach(r => {
        const li = el("li");
        const b = el("button", "rec" + (r.id === flashId ? " flash" : "")); b.type = "button";
        b.setAttribute("aria-label", `${md(r.date)}、${r.who}、${r.place}、${yen(paidOf(r))}。押すと直せます`);
        const dot = el("span", "who-dot", r.who.slice(0, 1)); dot.style.background = colorOf(r.who);
        const mid = el("span", "rec-mid");
        mid.append(el("b", "rec-place", r.place));
        const sub = [md(r.date).replace(/^\d+月/, ""), r.who, r.tag || r.kind].filter(Boolean).join("・");
        mid.append(el("span", "rec-sub", sub));
        const extra = [];
        if (r.trans) extra.push(`交通費 ${yen(r.trans)}`);
        if (r.hoten) extra.push(`補てん −${yen(hotenOf(r))}`);
        if (r.note) extra.push(r.note);
        if (extra.length) mid.append(el("span", "rec-extra", extra.join("　")));
        b.append(dot, mid, el("span", "rec-amt", yen(r.amt)));
        b.addEventListener("click", () => openEdit(r.id));
        li.append(b); ul.append(li);
      });
      sec.append(h, ul); out.push(sec);
    });
    $("list").replaceChildren(...out);
  }
  $("whoFilter").addEventListener("change", () => { whoView = $("whoFilter").value; render(); });

  function renderPicks() {
    const box = $("picks");
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const ok = p => { if (!p || typeof p !== "object" || typeof p.url !== "string" || typeof p.title !== "string" || !p.title.trim()) return false; if (!/^https:\/\//i.test(p.url)) return false; try { return new URL(p.url).protocol === "https:"; } catch (e) { return false; } };
    const list = st.recs.length ? raw.filter(p => ok(p) && p.when === "確定申告").slice(0, 3) : [];
    if (!list.length) { box.hidden = true; box.replaceChildren(); return; }
    const ul = el("ul", "pk-list");
    list.forEach(p => {
      const li = el("li"), a = el("a", "pk");
      a.href = p.url; a.target = "_blank"; a.rel = "sponsored nofollow noopener noreferrer";
      a.append(el("span", "pk-pr", "PR"), el("b", "pk-t", str(p.title, 60)));
      if (typeof p.note === "string" && p.note.trim()) a.append(el("span", "pk-note", str(p.note, 80)));
      if (typeof p.shop === "string" && p.shop.trim()) a.append(el("small", "pk-shop", str(p.shop, 20)));
      li.append(a); ul.append(li);
    });
    box.replaceChildren(el("h2", null, "あると便利なもの"), ul, el("p", "pk-fine", "リンクから買うと、運営に紹介料が入ることがあります。"));
    box.hidden = false;
  }

  let flashId = null;
  function render() {
    const any = st.recs.length > 0;
    if (!yearsList().includes(year)) year = thisYear;
    const s = summary(year);
    $("empty").hidden = any; $("board").hidden = !any;
    $("sampleBar").hidden = !st.recs.some(r => r.sample);
    renderYears();
    if (any) { renderBoard(s); renderList(s); } else $("listSec").hidden = true;
    if (any && !s.recs.length) { $("listSec").hidden = false; $("list").replaceChildren(el("p", "hint", `${year}年の記録はまだありません。`)); $("listH").textContent = "記録（0件）"; }
    renderPicks();
    flashId = null;
  }

  // ---------- 記録 ----------
  let editId = null, whoSel = "", kindSel = KINDS[0], tagSel = "";
  const whoFc = window.FreeChoice({
    key: CK, set: "who", label: "名前", max: 20, placeholder: "はると、祖母",
    builtins: () => WHO.map(k => ({ value: k, label: k })),
    onChange: () => renderWho(),
    onPick: v => { whoSel = v; renderWho(); clearErr(); }
  });
  const tagFc = window.FreeChoice({
    key: CK, set: "tag", label: "内容", max: 20, placeholder: "耳鼻科、メガネ",
    builtins: () => TAGS.map(k => ({ value: k, label: k })),
    onChange: () => renderTags(),
    onPick: v => { tagSel = v; renderTags(); }
  });
  function chipsFor(box, name, builtins, fc, sel, setSel, toggle) {
    const chip = v => {
      const l = el("label"); const r = el("input"); r.type = "radio"; r.name = name; r.value = v; r.checked = v === sel();
      r.addEventListener("click", () => { if (toggle && sel() === v) { setSel(""); r.checked = false; } else setSel(v); clearErr(); });
      l.append(r, el("span", null, v)); return l;
    };
    const nodes = builtins.map(chip);
    if (fc) {
      const own = fc.values();
      own.forEach(v => nodes.push(fc.wrap(chip(v), v)));
      if (sel() && !builtins.includes(sel()) && !own.includes(sel())) nodes.push(chip(sel())); // 外した候補でも、この記録の値は出す
      nodes.push(fc.root);
    }
    box.replaceChildren(...nodes);
  }
  const renderWho = () => chipsFor($("whoChips"), "who", WHO, whoFc, () => whoSel, v => { whoSel = v; }, false);
  const renderKinds = () => chipsFor($("kindChips"), "kind", KINDS, null, () => kindSel, v => { kindSel = v; }, false);
  const renderTags = () => chipsFor($("tagChips"), "tag", TAGS, tagFc, () => tagSel, v => { tagSel = v; }, true);
  function renderPlaceChips() {
    const seen = new Set(), list = [];
    st.recs.slice().sort((a, b) => a.date < b.date ? 1 : -1).forEach(r => { const k = norm(r.place); if (!seen.has(k)) { seen.add(k); list.push(r); } });
    const box = $("placeChips");
    if (!list.length) { box.hidden = true; box.replaceChildren(); return; }
    box.hidden = false;
    box.replaceChildren(el("small", null, "前に行ったところ"), ...list.slice(0, 8).map(r => {
      const b = el("button", "q", r.place); b.type = "button";
      b.addEventListener("click", () => {
        $("fPlace").value = r.place; clearErr();
        if (!editId) { kindSel = r.kind; renderKinds(); if (!tagSel && r.tag) { tagSel = r.tag; renderTags(); } }
      });
      return b;
    }));
  }
  function clearErr() { $("fErr").textContent = ""; ["fDate", "fPlace", "fAmt", "fHoten", "fTrans"].forEach(id => $(id).removeAttribute("aria-invalid")); }
  ["fDate", "fPlace", "fAmt", "fHoten", "fTrans"].forEach(id => $(id).addEventListener("input", clearErr));
  function openEdit(id) {
    const r = id ? st.recs.find(x => x.id === id) : null;
    editId = r ? r.id : null;
    $("eH").textContent = r ? "記録を直す" : "医療費を記録";
    $("fDate").value = r ? r.date : today;
    const last = st.recs.slice().sort((a, b) => a.date < b.date ? 1 : -1)[0];
    whoSel = r ? r.who : (last ? last.who : WHO[0]);
    kindSel = r ? r.kind : KINDS[0];
    tagSel = r ? r.tag : "";
    $("fPlace").value = r ? r.place : "";
    $("fAmt").value = r ? String(r.amt) : "";
    $("fHoten").value = r && r.hoten ? String(r.hoten) : "";
    $("fTrans").value = r && r.trans ? String(r.trans) : "";
    $("fNote").value = r ? r.note : "";
    $("eDel").hidden = !r;
    whoFc.close(); tagFc.close();
    renderWho(); renderKinds(); renderTags(); renderPlaceChips(); clearErr();
    $("edit").showModal();
    if (!r) $("fPlace").focus();
  }
  function bad(id, msg) { $("fErr").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); }
  $("addBtn").addEventListener("click", () => openEdit(null));
  $("eCancel").addEventListener("click", () => $("edit").close());
  $("form").addEventListener("submit", e => {
    e.preventDefault();
    const date = $("fDate").value;
    if (!isYmd(date)) return bad("fDate", "支払った日を選んでください。");
    if (!whoSel) { $("fErr").textContent = "医療を受けた人を選んでください。"; return; }
    const place = str($("fPlace").value, 40);
    if (!place) return bad("fPlace", "病院や薬局の名前を入れてください（例：さくら内科クリニック）。");
    const amt = parseYen($("fAmt").value, false);
    if (!amt) return bad("fAmt", "支払った金額を数字で入れてください（例：3200）。");
    const hv = $("fHoten").value.trim(), tv = $("fTrans").value.trim();
    const hoten = hv ? parseYen(hv, true) : 0;
    if (hoten === null) return bad("fHoten", "補てんされる額は数字で入れてください。ないときは空けておきます。");
    if (hoten > amt) return bad("fHoten", "補てんされる額は、支払った金額までで入れてください。引ききれない分は、ほかの医療費から引きません。");
    const trans = tv ? parseYen(tv, true) : 0;
    if (trans === null || trans > 9999999) return bad("fTrans", "交通費は数字で入れてください。ないときは空けておきます。");
    const snap = snapshot();
    const rec = cleanRec({ id: editId || uid(), date, who: whoSel, place, kind: kindSel, tag: tagSel, amt, hoten, trans, note: $("fNote").value });
    if (editId) { const i = st.recs.findIndex(x => x.id === editId); if (i >= 0) st.recs[i] = rec; } else st.recs.push(rec);
    save(); $("edit").close();
    year = yearOf(rec); flashId = rec.id; render();
    toast(editId ? "記録を直しました。" : `${yen(amt)}を記録しました。`, () => { restore(snap); render(); });
  });
  $("eDel").addEventListener("click", () => {
    const r = st.recs.find(x => x.id === editId); if (!r) return;
    const snap = snapshot();
    st.recs = st.recs.filter(x => x.id !== r.id); save(); $("edit").close(); render();
    toast(`${r.place}の記録を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- CSV ----------
  const cell = v => { let s = String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  $("csvBtn").addEventListener("click", () => {
    const recs = recsOf(year).slice().reverse();
    const rows = [["医療を受けた人", "病院・薬局などの名称", "医療費の区分", "支払った医療費の額", "左のうち、補てんされる金額", "支払年月日", "内容・メモ"]];
    recs.forEach(r => {
      rows.push([r.who, r.place, r.kind, r.amt, hotenOf(r), r.date.replace(/-/g, "/"), [r.tag, r.note].filter(Boolean).join(" ")]);
      if (r.trans) rows.push([r.who, `${r.place}（通院の交通費）`, "その他の医療費", r.trans, 0, r.date.replace(/-/g, "/"), "通院の交通費"]);
    });
    const csv = "﻿" + rows.map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
    const u = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = el("a"); a.href = u; a.download = `iryouhi-${year}.csv`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    toast(`${year}年の${recs.length}件を CSV に書き出しました。`);
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const y = thisYear;
    const mk = (m, d, who, place, kind, tag, amt, extra) => Object.assign({ id: uid(), date: `${y}-${pad(m)}-${pad(d)}`, who, place, kind, tag, amt, hoten: 0, trans: 0, note: "", sample: true }, extra || {});
    const ex = [
      mk(1, 18, "子ども", "みどり小児科", "診療・治療", "小児科", 1200, { trans: 420, note: "バス往復" }),
      mk(1, 18, "子ども", "ひかり薬局", "医薬品購入", "処方薬", 680),
      mk(3, 4, "自分", "あおば歯科", "診療・治療", "歯科", 4800),
      mk(5, 22, "配偶者", "市立中央病院", "診療・治療", "入院", 86000, { hoten: 50000, note: "入院給付金" }),
      mk(9, 9, "自分", "さくら内科クリニック", "診療・治療", "内科", 2300, { trans: 340 }),
      mk(11, 2, "母", "ひかり薬局", "医薬品購入", "市販薬", 1580)
    ].filter(r => r.date <= today);
    st.recs.push(...ex.map(cleanRec)); save(); year = y; render();
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    st.recs = st.recs.filter(r => !r.sample); save(); render();
    toast("例の記録を消しました。", () => { restore(snap); render(); });
  });

  // ---------- 元に戻す ----------
  let undoFn = null, toastTimer = 0;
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
    const blob = new Blob([JSON.stringify({ app: "iryouhi", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `iryouhi-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "iryouhi") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.recs.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.recs.length && !confirm(`今の記録を、ファイルの${data.recs.length}件と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {}; ["who", "tag"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    render();
    $("moveMsg").textContent = `${data.recs.length}件を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  render();
})();
