// お年玉帳 — あげた相手と金額、もらった分を年ごとに記録する。合計、去年との比べ、ポチ袋とお札の枚数。学年ごとの金額は家の決まりとして保存。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-otoshidama-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const now = new Date();
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const yen = n => `${Math.round(n).toLocaleString("ja-JP")}円`;
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const MAXY = 9999999;
  function parseYen(s) {
    const t = String(s || "").normalize("NFKC").replace(/[,，、\s円¥￥]/g, "");
    if (!/^\d+$/.test(t)) return null;
    const n = Number(t); return n > 0 && n <= MAXY ? n : null;
  }
  const okInt = v => Number.isInteger(v) && v > 0 && v <= MAXY;
  const okYear = v => Number.isInteger(v) && v >= 1990 && v <= 2200;

  // 今のお正月：7月以降なら翌年
  const NY = now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear();

  const RELS = ["子ども", "孫", "甥", "姪", "いとこの子", "友人の子"];
  const STAGES = ["0〜2歳", "3〜5歳", "小1", "小2", "小3", "小4", "小5", "小6", "中1", "中2", "中3", "高1", "高2", "高3", "大学生", "社会人"];
  // 1年たったときの学年。小1〜高2だけ1つ上げる。ほかはそのまま。
  const nextStage = s => { const i = STAGES.indexOf(s); return i >= 2 && i <= 12 ? STAGES[i + 1] : s; };

  // ---------- 保存 ----------
  function cleanGive(r) {
    if (!r || typeof r !== "object") return null;
    const name = str(r.name, 20);
    if (!name || !okInt(r.amount) || !okYear(r.y)) return null;
    return { id: str(r.id, 24) || uid(), y: r.y, name, rel: str(r.rel, 20), stage: str(r.stage, 20), amount: r.amount, given: r.given === true, memo: str(r.memo, 40), added: Number.isFinite(r.added) ? r.added : Date.now(), sample: r.sample === true };
  }
  function cleanRecv(r) {
    if (!r || typeof r !== "object") return null;
    const from = str(r.from, 20);
    if (!from || !okInt(r.amount) || !okYear(r.y)) return null;
    return { id: str(r.id, 24) || uid(), y: r.y, from, to: str(r.to, 20), amount: r.amount, memo: str(r.memo, 40), added: Number.isFinite(r.added) ? r.added : Date.now(), sample: r.sample === true };
  }
  function cleanRules(o) {
    const out = {};
    if (o && typeof o === "object" && !Array.isArray(o)) Object.keys(o).slice(0, 80).forEach(k => { const kk = str(k, 20); if (kk && okInt(o[k])) out[kk] = o[k]; });
    return out;
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.give) || !Array.isArray(raw.recv)) return null;
    return { v: 1, give: raw.give.slice(0, 3000).map(cleanGive).filter(Boolean), recv: raw.recv.slice(0, 3000).map(cleanRecv).filter(Boolean), rules: cleanRules(raw.rules) };
  }
  const blank = () => ({ v: 1, give: [], recv: [], rules: {} });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = blank();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || blank(); save(); };

  let year = NY, tab = "give", flashId = null;

  // ---------- 計算 ----------
  const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0);
  const gOf = y => st.give.filter(x => x.y === y);
  const rOf = y => st.recv.filter(x => x.y === y);
  const BILLS = [[10000, "一万円札"], [5000, "五千円札"], [1000, "千円札"], [500, "500円玉"], [100, "100円玉"], [50, "50円玉"], [10, "10円玉"], [5, "5円玉"], [1, "1円玉"]];
  function breakdown(xs) {
    const cnt = new Map();
    xs.forEach(x => { let a = x.amount; BILLS.forEach(([v, n]) => { const k = Math.floor(a / v); if (k) { cnt.set(n, (cnt.get(n) || 0) + k); a -= k * v; } }); });
    return BILLS.filter(([, n]) => cnt.has(n)).map(([, n]) => `${n} ${cnt.get(n)}枚`);
  }
  function bags(xs) {
    const m = new Map();
    xs.forEach(x => m.set(x.amount, (m.get(x.amount) || 0) + 1));
    return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([a, n]) => `${yen(a)}×${n}`);
  }
  const lastFor = name => st.give.filter(x => x.y === year - 1 && same(x.name) === same(name))[0] || null;
  const tone = a => a <= 1000 ? "t1" : a <= 3000 ? "t2" : a <= 5000 ? "t3" : "t4";
  const diffText = (a, b) => a === b ? "去年と同じ" : a > b ? `去年より${yen(a - b)}多い` : `去年より${yen(b - a)}少ない`;

  // ---------- 表示 ----------
  document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => setTab(b.dataset.tab)));
  function setTab(t) { tab = t; document.querySelectorAll(".tab").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.tab === t))); render(); }
  $("yPrev").addEventListener("click", () => { year--; render(); });
  $("yNext").addEventListener("click", () => { year++; render(); });

  function renderSum() {
    const g = gOf(year), r = rOf(year), lg = gOf(year - 1), lr = rOf(year - 1);
    const gt = sum(g, x => x.amount), rt = sum(r, x => x.amount);
    $("sGive").textContent = yen(gt);
    $("sRecv").textContent = yen(rt);
    const gs = [];
    if (g.length) gs.push(`${g.length}人` + (g.some(x => x.given) ? `（渡した${g.filter(x => x.given).length}人）` : ""));
    if (lg.length) gs.push(g.length ? diffText(gt, sum(lg, x => x.amount)) : `去年は${yen(sum(lg, x => x.amount))}`);
    $("sGiveSub").textContent = gs.join("\n") || "まだありません";
    const rs = [];
    if (r.length) rs.push(`${r.length}件`);
    if (lr.length) rs.push(r.length ? diffText(rt, sum(lr, x => x.amount)) : `去年は${yen(sum(lr, x => x.amount))}`);
    $("sRecvSub").textContent = rs.join("\n") || "まだありません";
    const left = g.filter(x => !x.given);
    $("prep").hidden = !left.length;
    if (left.length) {
      $("prepBags").textContent = `ポチ袋 ${left.length}枚：` + bags(left).join("、");
      $("prepBills").textContent = "お金：" + breakdown(left).join("、");
    }
  }

  function renderGive() {
    const g = gOf(year).slice().sort((a, b) => Number(a.given) - Number(b.given) || a.added - b.added);
    const lg = gOf(year - 1);
    $("giveEmpty").hidden = !!g.length;
    $("copyLast").hidden = !!g.length || !lg.length;
    $("firstGive").classList.toggle("ghost", !$("copyLast").hidden);
    $("sampleBtn").hidden = !$("copyLast").hidden || st.give.length > 0;
    if (!g.length) {
      $("giveEmptyH").textContent = lg.length ? `${year - 1}年は${lg.length}人にあげました。` : "お年玉をあげる相手を入れてみてください。";
      $("giveEmptyP").textContent = lg.length ? "去年の相手を写すと、学年を1つ上げて今年の分を作ります。金額は家の決まりか去年の額が入ります。" : "名前と学年、金額を入れると、合計とポチ袋の枚数がわかります。";
    }
    $("giveHint").hidden = !g.length || g.some(x => x.given);
    $("giveList").replaceChildren(...g.map(x => {
      const li = el("li", "bag " + tone(x.amount) + (x.given ? " given" : ""));
      const b = el("button", "bag-b"); b.type = "button";
      b.append(el("span", "flap"));
      b.append(el("span", "bag-name", x.name));
      b.append(el("span", "bag-meta", [x.rel, x.stage].filter(Boolean).join("・") || "　"));
      b.append(el("span", "bag-amt", yen(x.amount)));
      const last = lastFor(x.name);
      if (last) b.append(el("span", "bag-last", `去年 ${yen(last.amount)}`));
      if (x.memo) b.append(el("span", "bag-memo", x.memo));
      b.setAttribute("aria-label", `${x.name}、${[x.rel, x.stage].filter(Boolean).join("、")}、${yen(x.amount)}${last ? `、去年は${yen(last.amount)}` : ""}${x.given ? "、渡した" : ""}。直す`);
      if (x.id === flashId) b.classList.add("flash");
      b.addEventListener("click", () => openGive(x.id));
      const t = el("button", "given-b", x.given ? "渡した" : "渡す前"); t.type = "button";
      t.setAttribute("aria-pressed", String(x.given));
      t.setAttribute("aria-label", `${x.name}に渡した`);
      t.addEventListener("click", () => {
        const snap = snapshot(); x.given = !x.given; save(); flashId = null; render();
        toast(x.given ? `${x.name}に渡しました。` : `${x.name}を渡す前に戻しました。`, () => { restore(snap); render(); });
      });
      li.append(b, t);
      if (x.given) li.append(el("span", "stamp", "済"));
      return li;
    }));
    renderPicks(g);
  }

  function renderRecv() {
    const r = rOf(year).slice().sort((a, b) => a.added - b.added);
    $("recvEmpty").hidden = !!r.length;
    $("recvList").replaceChildren(...r.map(x => {
      const li = el("li");
      const b = el("button", "r-it"); b.type = "button";
      const who = el("span", "r-who");
      who.append(el("b", null, x.from));
      if (x.to) who.append(el("span", "r-to", `→ ${x.to}`));
      b.append(who, el("span", "r-amt", yen(x.amount)));
      if (x.memo) b.append(el("span", "r-memo", x.memo));
      b.setAttribute("aria-label", `${x.from}から${x.to ? x.to + "に" : ""}${yen(x.amount)}。直す`);
      if (x.id === flashId) b.classList.add("flash");
      b.addEventListener("click", () => openRecv(x.id));
      li.append(b); return li;
    }));
    const m = new Map();
    r.forEach(x => { const k = x.from; m.set(k, (m.get(k) || 0) + x.amount); });
    $("byFrom").hidden = m.size < 2 || m.size === r.length;
    if (!$("byFrom").hidden) $("byFromList").replaceChildren(...[...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => { const li = el("li", "bf"); li.append(el("span", null, k), el("span", "r-amt", yen(v))); return li; }));
  }

  function stageList() {
    const own = stageFc.values();
    const used = new Set(Object.keys(st.rules));
    const extra = [...used].filter(k => !STAGES.includes(k) && !own.includes(k));
    return STAGES.map(s => ({ s, own: false })).concat(own.map(s => ({ s, own: true })), extra.map(s => ({ s, own: false })));
  }
  function renderRules() {
    const rows = stageList().map(({ s }, i) => {
      const lab = el("label", "rule");
      lab.append(el("span", "rule-s", s));
      const inp = el("input"); inp.type = "text"; inp.inputMode = "numeric"; inp.autocomplete = "off"; inp.dataset.stage = s;
      inp.id = "rule" + i;
      inp.value = st.rules[s] ? String(st.rules[s]) : "";
      inp.placeholder = "—";
      inp.setAttribute("aria-label", `${s}の金額（円）`);
      inp.addEventListener("input", () => { $("ruleErr").textContent = ""; inp.removeAttribute("aria-invalid"); });
      lab.append(inp, el("span", "rule-u", "円"));
      return lab;
    });
    $("ruleRows").replaceChildren(...rows);
    const p = el("p", "rule-add");
    p.textContent = "「専門学校」など、ほかの学年や年齢は、相手を追加するときの「＋ 自分で入力」で足すと、ここにも出ます。";
    $("ruleRows").append(p);
  }
  $("ruleForm").addEventListener("submit", e => {
    e.preventDefault();
    const next = {};
    let bad = null;
    $("ruleRows").querySelectorAll("input").forEach(inp => {
      const v = inp.value.trim();
      if (!v) return;
      const n = parseYen(v);
      if (!n) { if (!bad) bad = inp; inp.setAttribute("aria-invalid", "true"); return; }
      next[inp.dataset.stage] = n;
    });
    if (bad) { $("ruleErr").textContent = `${bad.dataset.stage}の金額を数字で入れてください（例：3000）。空にすると決まりなしになります。`; bad.focus(); return; }
    const snap = snapshot();
    st.rules = next; save(); render();
    const n = Object.keys(next).length;
    toast(n ? `家の決まりを保存しました（${n}件）。` : "家の決まりを空にしました。", () => { restore(snap); render(); });
  });

  // ---------- 紹介枠 ----------
  function renderPicks(g) {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["ポチ袋", "新札", "お年玉"]);
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    const box = $("picks");
    if (!ok.length || !g.length) { box.hidden = true; $("pickList").replaceChildren(); return; }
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
    $("yLabel").textContent = `${year}年のお正月`;
    $("yLabel").classList.toggle("now", year === NY);
    $("cGive").textContent = gOf(year).length ? ` ${gOf(year).length}` : "";
    $("cRecv").textContent = rOf(year).length ? ` ${rOf(year).length}` : "";
    $("sampleBar").hidden = !st.give.some(x => x.sample) && !st.recv.some(x => x.sample);
    renderSum();
    $("giveView").hidden = tab !== "give"; $("recvView").hidden = tab !== "recv"; $("ruleView").hidden = tab !== "rule";
    if (tab === "give") renderGive(); else { $("picks").hidden = true; if (tab === "recv") renderRecv(); else renderRules(); }
    $("addBtn").hidden = tab === "rule" || (tab === "give" && !gOf(year).length) || (tab === "recv" && !rOf(year).length);
    $("addTxt").textContent = tab === "recv" ? "もらった" : "相手";
    flashId = null;
  }

  // ---------- あげる：追加・編集 ----------
  let gId = null, relSel = "", stageSel = "", amtTouched = false;
  const relFc = window.FreeChoice({
    key: CK, set: "rel", label: "続柄", max: 20, placeholder: "近所の子",
    builtins: () => RELS.map(k => ({ value: k, label: k })),
    onChange: () => renderRel(), onPick: v => { relSel = v; renderRel(); }
  });
  const stageFc = window.FreeChoice({
    key: CK, set: "stage", label: "学年や年齢", max: 20, placeholder: "専門学校、8歳",
    builtins: () => STAGES.map(k => ({ value: k, label: k })),
    onChange: () => { renderStage(); if (tab === "rule") renderRules(); }, onPick: v => { stageSel = v; renderStage(); autoAmount(); }
  });
  function chip(name, v, checked, onClick) {
    const l = el("label"); const r = el("input"); r.type = "radio"; r.name = name; r.value = v; r.checked = checked;
    r.addEventListener("click", onClick);
    l.append(r, el("span", null, v)); return l;
  }
  function chipSet(box, fc, builtins, sel, name, set) {
    const c = v => chip(name, v, v === sel(), e => { if (sel() === v) { set(""); e.target.checked = false; } else set(v); });
    const own = fc.values();
    const nodes = builtins.map(c);
    own.forEach(v => nodes.push(fc.wrap(c(v), v)));
    if (sel() && !builtins.includes(sel()) && !own.includes(sel())) nodes.push(c(sel()));
    box.replaceChildren(...nodes, fc.root);
  }
  function renderRel() { chipSet($("relChips"), relFc, RELS, () => relSel, "rel", v => { relSel = v; }); }
  function renderStage() { chipSet($("stageChips"), stageFc, STAGES, () => stageSel, "stage", v => { stageSel = v; autoAmount(); }); }
  function amtHint() {
    const parts = [];
    if (stageSel && st.rules[stageSel]) parts.push(`家の決まり（${stageSel}）：${yen(st.rules[stageSel])}`);
    const name = str($("gName").value, 20);
    const last = name ? lastFor(name) : null;
    if (last) parts.push(`去年：${yen(last.amount)}${last.stage ? `（${last.stage}）` : ""}`);
    $("gAmtHint").textContent = parts.join("　");
  }
  function autoAmount() {
    if (!amtTouched && stageSel && st.rules[stageSel]) $("gAmt").value = String(st.rules[stageSel]);
    amtHint();
  }
  $("gAmt").addEventListener("input", () => { amtTouched = true; clearErr("g"); });
  $("gName").addEventListener("input", () => { clearErr("g"); amtHint(); });
  $("gName").addEventListener("change", () => {
    if (gId) return;
    const last = lastFor(str($("gName").value, 20));
    if (!last) { $("gFillNote").textContent = ""; return; }
    if (!relSel) relSel = last.rel;
    if (!stageSel) stageSel = nextStage(last.stage);
    if (!amtTouched) $("gAmt").value = String(stageSel && st.rules[stageSel] ? st.rules[stageSel] : last.amount);
    renderRel(); renderStage(); amtHint();
    $("gFillNote").textContent = `去年の記録から入れました${last.stage && nextStage(last.stage) !== last.stage ? `（学年を${last.stage}から${stageSel}に）` : ""}。`;
  });
  function names() {
    const seen = new Set(gOf(year).map(x => same(x.name)));
    const out = [];
    st.give.slice().sort((a, b) => b.y - a.y || b.added - a.added).forEach(x => { const k = same(x.name); if (!seen.has(k)) { seen.add(k); out.push(x.name); } });
    return out.slice(0, 40);
  }
  function fillList(id, vals) { $(id).replaceChildren(...vals.map(s => { const o = el("option"); o.value = s; return o; })); }
  function clearErr(p) { $(p + "Err").textContent = ""; document.querySelectorAll(`#${p}Form [aria-invalid]`).forEach(x => x.removeAttribute("aria-invalid")); }
  function fail(p, id, msg) { $(p + "Err").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); }
  function openGive(id) {
    gId = id || null;
    const r = id ? st.give.find(x => x.id === id) : null;
    $("gH").textContent = r ? "直す" : "あげる相手を追加";
    $("gName").value = r ? r.name : ""; $("gAmt").value = r ? String(r.amount) : ""; $("gMemo").value = r ? r.memo : "";
    $("gGiven").checked = r ? r.given : false;
    relSel = r ? r.rel : ""; stageSel = r ? r.stage : ""; amtTouched = !!r;
    relFc.close(); stageFc.close(); renderRel(); renderStage(); amtHint();
    $("gFillNote").textContent = "";
    $("gDel").hidden = !r;
    fillList("names", names());
    clearErr("g");
    $("gDlg").showModal(); if (!r) $("gName").focus();
  }
  $("addBtn").addEventListener("click", () => tab === "recv" ? openRecv() : openGive());
  $("firstGive").addEventListener("click", () => openGive());
  $("gCancel").addEventListener("click", () => $("gDlg").close());
  $("gForm").addEventListener("submit", e => {
    e.preventDefault();
    const name = str($("gName").value, 20);
    if (!name) return fail("g", "gName", "名前を入れてください（例：はると）。");
    const amount = parseYen($("gAmt").value);
    if (!amount) return fail("g", "gAmt", "金額を数字で入れてください（例：3000）。");
    const old = gId ? st.give.find(x => x.id === gId) : null;
    const dup = !old && gOf(year).find(x => same(x.name) === same(name));
    const snap = snapshot();
    const rec = cleanGive({ id: gId || uid(), y: old ? old.y : year, name, rel: relSel, stage: stageSel, amount, given: $("gGiven").checked, memo: $("gMemo").value, added: old ? old.added : Date.now(), sample: old ? old.sample : false });
    if (old) st.give[st.give.indexOf(old)] = rec; else st.give.push(rec);
    save(); flashId = rec.id; $("gDlg").close(); render();
    toast(old ? "直しました。" : `${name}に${yen(amount)}を追加しました。${dup ? "同じ名前がもう1人います。" : ""}`, () => { restore(snap); render(); });
  });
  $("gDel").addEventListener("click", () => {
    const r = st.give.find(x => x.id === gId); if (!r) return;
    const snap = snapshot(); st.give = st.give.filter(x => x !== r); save(); $("gDlg").close(); render();
    toast(`${r.name}の分を消しました。`, () => { restore(snap); render(); });
  });

  $("copyLast").addEventListener("click", () => {
    const lg = gOf(year - 1); if (!lg.length) return;
    const snap = snapshot(); const base = Date.now();
    const seen = new Set();
    lg.slice().sort((a, b) => a.added - b.added).forEach((x, i) => {
      if (seen.has(same(x.name))) return; seen.add(same(x.name));
      const stage = nextStage(x.stage);
      const amount = stage && st.rules[stage] ? st.rules[stage] : x.amount;
      st.give.push(cleanGive({ id: uid(), y: year, name: x.name, rel: x.rel, stage, amount, given: false, memo: "", added: base + i, sample: x.sample }));
    });
    save(); render();
    toast(`${seen.size}人を写しました。学年と金額を確かめてください。`, () => { restore(snap); render(); });
  });

  // ---------- もらった ----------
  let rId = null;
  function openRecv(id) {
    rId = id || null;
    const r = id ? st.recv.find(x => x.id === id) : null;
    $("rH").textContent = r ? "直す" : "もらった分を追加";
    $("rFrom").value = r ? r.from : ""; $("rTo").value = r ? r.to : ""; $("rAmt").value = r ? String(r.amount) : ""; $("rMemo").value = r ? r.memo : "";
    $("rDel").hidden = !r;
    const uniq = arr => [...new Set(arr.filter(Boolean))].slice(0, 40);
    fillList("froms", uniq(st.recv.slice().reverse().map(x => x.from)));
    fillList("tos", uniq(st.recv.slice().reverse().map(x => x.to)));
    clearErr("r");
    $("rDlg").showModal(); if (!r) $("rFrom").focus();
  }
  ["rFrom", "rAmt"].forEach(k => $(k).addEventListener("input", () => clearErr("r")));
  $("firstRecv").addEventListener("click", () => openRecv());
  $("rCancel").addEventListener("click", () => $("rDlg").close());
  $("rForm").addEventListener("submit", e => {
    e.preventDefault();
    const from = str($("rFrom").value, 20);
    if (!from) return fail("r", "rFrom", "誰からもらったかを入れてください（例：山形のおばあちゃん）。");
    const amount = parseYen($("rAmt").value);
    if (!amount) return fail("r", "rAmt", "金額を数字で入れてください（例：5000）。");
    const old = rId ? st.recv.find(x => x.id === rId) : null;
    const snap = snapshot();
    const rec = cleanRecv({ id: rId || uid(), y: old ? old.y : year, from, to: $("rTo").value, amount, memo: $("rMemo").value, added: old ? old.added : Date.now(), sample: old ? old.sample : false });
    if (old) st.recv[st.recv.indexOf(old)] = rec; else st.recv.push(rec);
    save(); flashId = rec.id; $("rDlg").close(); render();
    toast(old ? "直しました。" : `${from}からの${yen(amount)}を追加しました。`, () => { restore(snap); render(); });
  });
  $("rDel").addEventListener("click", () => {
    const r = st.recv.find(x => x.id === rId); if (!r) return;
    const snap = snapshot(); st.recv = st.recv.filter(x => x !== r); save(); $("rDlg").close(); render();
    toast(`${r.from}からの分を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot(); const base = Date.now(); const y = year;
    [
      { y: y - 1, name: "はると", rel: "甥", stage: "小3", amount: 3000 },
      { y: y - 1, name: "ゆい", rel: "姪", stage: "3〜5歳", amount: 1000 },
      { y: y - 1, name: "そうた", rel: "孫", stage: "中2", amount: 5000 },
      { y, name: "はると", rel: "甥", stage: "小4", amount: 3000 },
      { y, name: "ゆい", rel: "姪", stage: "3〜5歳", amount: 1000, given: true },
      { y, name: "そうた", rel: "孫", stage: "中3", amount: 5000 },
      { y, name: "みお", rel: "友人の子", stage: "小1", amount: 2000, memo: "1月3日に会う" }
    ].forEach((x, i) => st.give.push(cleanGive({ ...x, id: uid(), added: base + i, sample: true })));
    [
      { y, from: "山形のおばあちゃん", to: "長男", amount: 5000 },
      { y, from: "山形のおばあちゃん", to: "長女", amount: 3000 },
      { y, from: "おじさん", to: "長男", amount: 3000 }
    ].forEach((x, i) => st.recv.push(cleanRecv({ ...x, id: uid(), added: base + 10 + i, sample: true })));
    save(); render();
    toast("例を追加しました。袋を押すと直せます。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot(); st.give = st.give.filter(x => !x.sample); st.recv = st.recv.filter(x => !x.sample); save(); render();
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
    const blob = new Blob([JSON.stringify({ app: "otoshidama", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `otoshidama-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "otoshidama") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || (!data.give.length && !data.recv.length && !Object.keys(data.rules).length)) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    const n = data.give.length + data.recv.length;
    if ((st.give.length || st.recv.length) && !confirm(`今の記録を、ファイルの${n}件と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {};
      ["rel", "stage"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    relFc.refresh(); stageFc.refresh(); render();
    $("moveMsg").textContent = `${n}件を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  render();
})();
