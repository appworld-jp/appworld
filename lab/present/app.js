// プレゼント帳 — 場面（クリスマス、誕生日など）ごとに、渡す相手・予算・候補・決めた物・進み具合を記録する。前に贈った物も見られる。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-present-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const now = new Date();
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const Y = now.getFullYear(), M = now.getMonth() + 1;
  const yen = n => `${Math.round(n).toLocaleString("ja-JP")}円`;
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const MAXY = 99999999;
  const okYen = v => Number.isInteger(v) && v >= 0 && v <= MAXY;
  function parseYen(s) {
    const t = String(s || "").normalize("NFKC").replace(/[,，、\s円¥￥]/g, "");
    if (!t) return "";
    if (!/^\d+$/.test(t)) return null;
    const n = Number(t); return n <= MAXY ? n : null;
  }

  // 場面と、だいたいの月（その月がもう過ぎていたら、初めの年は翌年にする）
  const KINDS = [["クリスマス", 12], ["誕生日", 0], ["お歳暮", 12], ["お年賀", 1], ["バレンタイン", 2], ["ホワイトデー", 3], ["母の日", 5], ["父の日", 6], ["お中元", 7], ["敬老の日", 9]];
  const KIND_NAMES = KINDS.map(k => k[0]);
  const defaultYear = kind => { const k = KINDS.find(x => x[0] === kind); return k && k[1] && k[1] < M ? Y + 1 : Y; };
  const STEPS = ["決めた", "買った", "包んだ", "渡した"];

  // ---------- 保存 ----------
  function cleanEvent(r) {
    if (!r || typeof r !== "object") return null;
    const kind = str(r.kind, 20);
    if (!kind || !Number.isInteger(r.year) || r.year < 1990 || r.year > 2200) return null;
    return { id: str(r.id, 24) || uid(), kind, year: r.year, sample: r.sample === true };
  }
  function cleanGift(r) {
    if (!r || typeof r !== "object") return null;
    const person = str(r.person, 20), eventId = str(r.eventId, 24);
    if (!person || !eventId) return null;
    const ideas = [];
    (Array.isArray(r.ideas) ? r.ideas : []).forEach(x => { const v = str(x, 30); if (v && !ideas.some(y => same(y) === same(v))) ideas.push(v); });
    return {
      id: str(r.id, 24) || uid(), eventId, person,
      budget: okYen(r.budget) ? r.budget : null, ideas: ideas.slice(0, 30), gift: str(r.gift, 30),
      price: okYen(r.price) ? r.price : null, step: Number.isInteger(r.step) && r.step >= 0 && r.step <= 4 ? r.step : 0,
      memo: str(r.memo, 40), added: Number.isFinite(r.added) ? r.added : Date.now(), sample: r.sample === true
    };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.events) || !Array.isArray(raw.gifts)) return null;
    const events = raw.events.slice(0, 200).map(cleanEvent).filter(Boolean);
    const ids = new Set(events.map(e => e.id));
    const gifts = raw.gifts.slice(0, 3000).map(cleanGift).filter(g => g && ids.has(g.eventId));
    return { v: 1, events, gifts, cur: ids.has(raw.cur) ? raw.cur : (events[0] ? events[0].id : "") };
  }
  const fresh = () => ({ v: 1, events: [], gifts: [], cur: "" });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = fresh();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || fresh(); save(); };
  const ev = id => st.events.find(e => e.id === id);
  const cur = () => ev(st.cur);
  const evName = e => `${e.year}年 ${e.kind}`;
  const kindRank = k => { const i = KIND_NAMES.indexOf(k); return i < 0 ? 99 : i; };
  const evOrder = (a, b) => b.year - a.year || kindRank(a.kind) - kindRank(b.kind) || a.kind.localeCompare(b.kind, "ja");
  const giftsOf = id => st.gifts.filter(g => g.eventId === id).sort((a, b) => a.added - b.added);
  // 同じ名前の相手に、ほかの場面で贈った物（新しい順）
  function history(person, exceptEvent) {
    if (!person) return [];
    return st.gifts.filter(g => g.eventId !== exceptEvent && same(g.person) === same(person) && g.gift)
      .map(g => ({ g, e: ev(g.eventId) })).filter(x => x.e)
      .sort((a, b) => evOrder(a.e, b.e) || b.g.added - a.g.added);
  }

  // ---------- 場面のチップ ----------
  function kindChips(box, fc, sel, onPick, name) {
    const own = fc.values();
    const c = v => { const l = el("label"); const r = el("input"); r.type = "radio"; r.name = name; r.value = v; r.checked = v === sel; r.addEventListener("click", () => onPick(v)); l.append(r, el("span", null, v)); return l; };
    const nodes = KIND_NAMES.map(c);
    own.forEach(v => nodes.push(fc.wrap(c(v), v)));
    if (sel && !KIND_NAMES.includes(sel) && !own.includes(sel)) nodes.push(c(sel));
    box.replaceChildren(...nodes, fc.root);
  }
  const fcOpt = (onPick) => ({ key: CK, set: "kind", label: "場面", max: 20, placeholder: "結婚祝い", builtins: () => KIND_NAMES.map(k => ({ value: k, label: k })), onChange: () => { renderStart(); renderKinds(); }, onPick });
  const startFc = window.FreeChoice(fcOpt(v => startEvent(v)));
  let newKind = "";
  const kindFc = window.FreeChoice(fcOpt(v => { newKind = v; renderKinds(); setYearFor(v); }));
  function renderStart() { kindChips($("startChips"), startFc, "", startEvent, "skind"); }
  function renderKinds() { kindChips($("kindChips"), kindFc, newKind, v => { newKind = v; renderKinds(); setYearFor(v); }, "nkind"); }
  function setYearFor(kind) { $("evYear").value = String(defaultYear(kind)); }

  function makeEvent(kind, year) {
    let e = st.events.find(x => same(x.kind) === same(kind) && x.year === year);
    if (!e) { e = { id: uid(), kind, year, sample: false }; st.events.push(e); }
    st.cur = e.id; return e;
  }
  function startEvent(kind) {
    const snap = snapshot();
    const e = makeEvent(kind, defaultYear(kind)); save(); render();
    toast(`「${evName(e)}」を作りました。渡す相手を足していきましょう。`, () => { restore(snap); render(); });
    $("addBtn").focus();
  }

  // ---------- 進み具合のボタン ----------
  function stepper(box, value, onSet, who) {
    box.replaceChildren(...STEPS.map((s, i) => {
      const b = el("button", "st" + (i < value ? " on" : "") + (i === value - 1 ? " last" : "")); b.type = "button";
      b.append(el("span", "st-dot"), el("span", "st-t", s));
      b.setAttribute("aria-pressed", String(i < value));
      b.setAttribute("aria-label", `${who ? who + "：" : ""}${s}`);
      b.addEventListener("click", () => onSet(value === i + 1 ? i : i + 1, i));
      return b;
    }));
  }

  // ---------- 表示 ----------
  let flashId = null;
  function renderEvent(e) {
    const gs = giftsOf(e.id);
    $("evName").textContent = evName(e);
    const given = gs.filter(g => g.step === 4).length;
    $("evProg").textContent = gs.length ? (given === gs.length ? `${gs.length}人すべてに渡しました。` : `渡した ${given}／${gs.length}人` + (gs.filter(g => !g.gift).length ? `・まだ決めていない ${gs.filter(g => !g.gift).length}人` : "")) : "渡す相手を足すと、ここに進み具合が出ます。";
    $("ribbon").replaceChildren(...gs.map(g => el("i", "s" + g.step)));
    $("ribbon").hidden = !gs.length;
    const bud = gs.reduce((a, g) => a + (g.budget || 0), 0), hasBud = gs.some(g => g.budget != null);
    const use = gs.reduce((a, g) => a + (g.gift && g.price != null ? g.price : 0), 0);
    $("mBud").textContent = hasBud ? yen(bud) : "—";
    $("mUse").textContent = yen(use);
    const left = bud - use;
    $("mLeftH").textContent = hasBud && left < 0 ? "予算より" : "残り";
    $("mLeft").textContent = hasBud ? (left < 0 ? `${yen(-left)}オーバー` : yen(left)) : "—";
    $("mLeft").classList.toggle("bad", hasBud && left < 0);
    $("money").hidden = !gs.length;
  }
  function tagNode(g, e) {
    const li = el("li", "tag s" + g.step);
    const b = el("button", "tag-main"); b.type = "button";
    if (g.id === flashId) b.classList.add("flash");
    const top = el("span", "t-top");
    top.append(el("span", "t-name", g.person));
    if (g.step === 4) top.append(el("span", "stamp", "渡した"));
    b.append(top);
    b.append(el("span", g.gift ? "t-gift" : "t-gift empty", g.gift || (g.ideas.length ? `候補${g.ideas.length}つ・まだ決めていません` : "まだ決めていません")));
    const money = el("span", "t-money");
    if (g.gift && g.price != null) money.append(el("b", null, yen(g.price)));
    if (g.budget != null) money.append(el("span", null, `予算 ${yen(g.budget)}`));
    if (g.budget != null && g.gift && g.price != null && g.price > g.budget) money.append(el("span", "over", `${yen(g.price - g.budget)}オーバー`));
    if (money.childNodes.length) b.append(money);
    const h = history(g.person, e.id).filter(x => x.e.year <= e.year)[0];
    if (h) b.append(el("span", "t-past", `前回：${h.g.gift}（${evName(h.e)}）`));
    if (g.memo) b.append(el("span", "t-memo", g.memo));
    b.setAttribute("aria-label", `${g.person}、${g.gift || "まだ決めていません"}${g.price != null && g.gift ? "、" + yen(g.price) : ""}${g.budget != null ? "、予算" + yen(g.budget) : ""}、${g.step ? STEPS[g.step - 1] : "これから"}。開いて編集`);
    b.addEventListener("click", () => openGift(g.id));
    const steps = el("div", "steps");
    stepper(steps, g.step, (v, i) => {
      const snap = snapshot(), was = g.step;
      g.step = v; save(); render();
      const n = document.querySelector(`.tag[data-id="${g.id}"] .steps .st:nth-child(${i + 1})`); if (n) n.focus();
      if (v === 4 && was < 4) toast(`${g.person}に渡しました。`, () => { restore(snap); render(); });
    }, g.person);
    li.dataset.id = g.id;
    li.append(b, steps);
    return li;
  }
  function render() {
    const e = cur();
    $("start").hidden = !!e; $("evBox").hidden = !e; $("giftBox").hidden = !e;
    $("sampleBar").hidden = !st.events.some(x => x.sample);
    if (!e) { renderStart(); flashId = null; return; }
    renderEvent(e);
    const gs = giftsOf(e.id);
    $("tags").replaceChildren(...gs.map(g => tagNode(g, e)));
    $("giftNone").hidden = !!gs.length;
    const seen = new Set();
    $("people").replaceChildren(...st.gifts.slice().reverse().map(g => g.person).filter(p => !seen.has(same(p)) && seen.add(same(p))).slice(0, 40).map(p => { const o = el("option"); o.value = p; return o; }));
    flashId = null;
  }

  // ---------- 場面の切りかえ ----------
  function renderEvList() {
    const ul = $("evList"); ul.replaceChildren();
    st.events.slice().sort(evOrder).forEach(e => {
      const gs = giftsOf(e.id);
      const li = el("li", e.id === st.cur ? "cur" : "");
      const b = el("button", "ev-pick"); b.type = "button";
      b.append(el("b", null, evName(e)), el("span", null, gs.length ? `${gs.length}人・渡した${gs.filter(g => g.step === 4).length}人` : "まだ誰もいません"));
      if (e.id === st.cur) b.setAttribute("aria-current", "true");
      b.addEventListener("click", () => { st.cur = e.id; save(); $("evDlg").close(); render(); });
      const x = el("button", "x", "×"); x.type = "button"; x.setAttribute("aria-label", `「${evName(e)}」を消す`);
      x.addEventListener("click", () => {
        const snap = snapshot();
        st.events = st.events.filter(y => y !== e); st.gifts = st.gifts.filter(g => g.eventId !== e.id);
        if (st.cur === e.id) st.cur = st.events.slice().sort(evOrder)[0] ? st.events.slice().sort(evOrder)[0].id : "";
        save(); render(); renderEvList();
        toast(`「${evName(e)}」を消しました（${gs.length}人分）。`, () => { restore(snap); render(); if ($("evDlg").open) renderEvList(); });
        if (!st.events.length) $("evDlg").close();
      });
      li.append(b, x); ul.append(li);
    });
  }
  $("evBtn").addEventListener("click", () => {
    newKind = ""; kindFc.close(); renderKinds(); renderEvList();
    $("evYear").replaceChildren(...[Y - 1, Y, Y + 1].map(y => { const o = el("option", null, `${y}年`); o.value = String(y); return o; }));
    $("evYear").value = String(Y); $("evErr").textContent = "";
    $("evDlg").showModal();
    const c = $("evList").querySelector(".cur .ev-pick"); if (c) c.focus();
  });
  $("evClose").addEventListener("click", () => $("evDlg").close());
  $("evForm").addEventListener("submit", e => {
    e.preventDefault();
    if (!newKind) { $("evErr").textContent = "場面を選ぶか、「＋ 自分で入力」で入れてください。"; const f = $("kindChips").querySelector("input"); if (f) f.focus(); return; }
    const snap = snapshot();
    const ex = st.events.find(x => same(x.kind) === same(newKind) && x.year === Number($("evYear").value));
    const ne = makeEvent(newKind, Number($("evYear").value)); save(); $("evDlg").close(); render();
    toast(ex ? `「${evName(ne)}」に切りかえました。` : `「${evName(ne)}」を作りました。`, () => { restore(snap); render(); });
  });

  // ---------- 相手の入力 ----------
  let editId = null, ideasW = [], stepW = 0;
  function renderIdeas() {
    const chosen = same($("fGift").value);
    $("ideas").replaceChildren(...ideasW.map((v, i) => {
      const li = el("li", "idea" + (chosen && same(v) === chosen ? " on" : ""));
      const b = el("button", "idea-b", v); b.type = "button";
      b.setAttribute("aria-label", `「${v}」に決める`);
      b.addEventListener("click", () => { $("fGift").value = v; if (stepW < 1) stepW = 1; renderIdeas(); renderSteps(); $("fPrice").focus(); });
      const x = el("button", "x", "×"); x.type = "button"; x.setAttribute("aria-label", `候補「${v}」を外す`);
      x.addEventListener("click", () => { ideasW.splice(i, 1); renderIdeas(); $("ideaIn").focus(); });
      li.append(b, x); return li;
    }));
  }
  function addIdea() {
    const v = str($("ideaIn").value, 30);
    if (!v) { $("ideaErr").textContent = "候補を入れてください（例：ハンドクリーム）。"; $("ideaIn").setAttribute("aria-invalid", "true"); $("ideaIn").focus(); return; }
    if (ideasW.some(x => same(x) === same(v))) { $("ideaErr").textContent = `「${v}」はもう候補にあります。`; $("ideaIn").focus(); return; }
    if (ideasW.length >= 30) { $("ideaErr").textContent = "候補は30個までです。"; return; }
    ideasW.push(v); $("ideaIn").value = ""; renderIdeas(); $("ideaIn").focus();
  }
  $("ideaBtn").addEventListener("click", addIdea);
  $("ideaIn").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); if (e.isComposing || e.keyCode === 229) return; addIdea(); } });
  $("ideaIn").addEventListener("input", () => { $("ideaErr").textContent = ""; $("ideaIn").removeAttribute("aria-invalid"); });
  $("fGift").addEventListener("input", renderIdeas);
  function renderSteps() { stepper($("fSteps"), stepW, (v, i) => { stepW = v; renderSteps(); const n = $("fSteps").children[i]; if (n) n.focus(); }); }
  function renderHist() {
    const e = cur(), h = history(str($("fName").value, 20), e ? e.id : "").slice(0, 6);
    $("hist").hidden = !h.length;
    $("histList").replaceChildren(...h.map(x => {
      const li = el("li");
      li.append(el("span", "h-e", evName(x.e)), el("b", null, x.g.gift), el("span", "h-p", x.g.price != null ? yen(x.g.price) : ""));
      return li;
    }));
  }
  $("fName").addEventListener("input", () => { renderHist(); clearErr(); });
  ["fBud", "fPrice"].forEach(k => $(k).addEventListener("input", clearErr));
  function clearErr() { $("gErr").textContent = ""; ["fName", "fBud", "fPrice"].forEach(k => $(k).removeAttribute("aria-invalid")); }
  function renderPicks() {
    const e = cur(), raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["ラッピング", e ? e.kind : ""]);
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    if (!ok.length) { $("picks").hidden = true; $("pickList").replaceChildren(); return; }
    $("pickList").replaceChildren(...ok.map(p => {
      const li = el("li", "pk");
      const a = el("a"); a.href = p.url; a.target = "_blank"; a.rel = "sponsored nofollow noopener noreferrer";
      a.append(el("span", "pk-pr", "PR"), el("span", "pk-t", str(p.title, 60)));
      if (typeof p.note === "string" && p.note.trim()) a.append(el("span", "pk-n", str(p.note, 80)));
      if (typeof p.shop === "string" && p.shop.trim()) a.append(el("span", "pk-s", str(p.shop, 20)));
      li.append(a); return li;
    }));
    $("picks").hidden = false;
  }
  function openGift(id) {
    editId = id || null;
    const g = id ? st.gifts.find(x => x.id === id) : null;
    $("gH").textContent = g ? g.person : "渡す相手を足す";
    $("fName").value = g ? g.person : ""; $("fBud").value = g && g.budget != null ? String(g.budget) : "";
    $("fGift").value = g ? g.gift : ""; $("fPrice").value = g && g.price != null ? String(g.price) : "";
    $("fMemo").value = g ? g.memo : "";
    ideasW = g ? g.ideas.slice() : []; stepW = g ? g.step : 0;
    $("ideaIn").value = ""; $("ideaErr").textContent = ""; clearErr();
    renderIdeas(); renderSteps(); renderHist(); renderPicks();
    $("gDel").hidden = !g;
    $("gDlg").showModal();
    (g ? $("ideaIn") : $("fName")).focus();
    if (g) $("gDlg").querySelector(".d-in").scrollTop = 0;
  }
  $("addBtn").addEventListener("click", () => openGift());
  $("gCancel").addEventListener("click", () => $("gDlg").close());
  $("gForm").addEventListener("submit", e => {
    e.preventDefault();
    const fail = (id, m) => { $("gErr").textContent = m; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); };
    const person = str($("fName").value, 20);
    if (!person) return fail("fName", "相手の名前を入れてください（例：母）。");
    const budget = parseYen($("fBud").value);
    if (budget === null) return fail("fBud", "予算は数字で入れてください（例：5000）。空でもかまいません。");
    const price = parseYen($("fPrice").value);
    if (price === null) return fail("fPrice", "値段は数字で入れてください（例：3980）。空でもかまいません。");
    const pending = str($("ideaIn").value, 30);
    if (pending && !ideasW.some(x => same(x) === same(pending))) ideasW.push(pending);
    const gift = str($("fGift").value, 30);
    if (gift && stepW < 1) stepW = 1;
    const old = editId ? st.gifts.find(x => x.id === editId) : null;
    const snap = snapshot();
    const rec = cleanGift({ id: editId || uid(), eventId: old ? old.eventId : st.cur, person, budget: budget === "" ? null : budget, ideas: ideasW, gift, price: price === "" ? null : price, step: stepW, memo: $("fMemo").value, added: old ? old.added : Date.now(), sample: old ? old.sample : false });
    if (old) st.gifts[st.gifts.indexOf(old)] = rec; else st.gifts.push(rec);
    save(); flashId = rec.id; $("gDlg").close(); render();
    toast(old ? `${person}の記録を更新しました。` : `${person}を足しました。`, () => { restore(snap); render(); });
  });
  $("gDel").addEventListener("click", () => {
    const g = st.gifts.find(x => x.id === editId); if (!g) return;
    const snap = snapshot(); st.gifts = st.gifts.filter(x => x !== g); save();
    $("gDlg").close(); render();
    toast(`${g.person}を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot();
    const mkE = (kind, year) => { const e = { id: uid(), kind, year, sample: true }; st.events.push(e); return e; };
    const past = mkE("クリスマス", Y - 1), now_ = mkE("クリスマス", Y);
    const base = Date.now();
    const add = (e, i, g) => st.gifts.push(cleanGift({ ...g, id: uid(), eventId: e.id, added: base + i, sample: true }));
    add(past, 0, { person: "さくら", budget: 4000, gift: "ぬいぐるみ", price: 3500, step: 4 });
    add(past, 1, { person: "夫", budget: 8000, gift: "マフラー", price: 6600, step: 4 });
    add(past, 2, { person: "母", budget: 5000, gift: "手袋", price: 4200, step: 4 });
    add(now_, 3, { person: "さくら", budget: 5000, ideas: ["絵の具セット", "パズル", "動物の図鑑"], gift: "絵の具セット", price: 4400, step: 2, memo: "サンタから。24日の夜に枕元へ" });
    add(now_, 4, { person: "夫", budget: 8000, ideas: ["手袋", "コーヒー豆", "電気ケトル"], step: 0 });
    add(now_, 5, { person: "母", budget: 5000, ideas: ["ひざ掛け", "ハンドクリーム"], gift: "ひざ掛け", price: 5980, step: 3 });
    add(now_, 6, { person: "ゆかさん", budget: 2000, gift: "入浴剤のセット", price: 1650, step: 4, memo: "職場の交換会" });
    st.cur = now_.id; save(); render();
    toast("例を入れました。去年のクリスマスの記録もあります。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    const ids = new Set(st.events.filter(e => e.sample).map(e => e.id));
    st.events = st.events.filter(e => !e.sample);
    st.gifts = st.gifts.filter(g => !g.sample && !ids.has(g.eventId));
    if (!ev(st.cur)) st.cur = st.events.slice().sort(evOrder)[0] ? st.events.slice().sort(evOrder)[0].id : "";
    save(); render();
    toast("例を消しました。", () => { restore(snap); render(); });
  });

  // ---------- お知らせ ----------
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
    const blob = new Blob([JSON.stringify({ app: "present", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `present-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "present") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.events.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.events.length && !confirm(`今の記録を、ファイルの${data.events.length}場面・${data.gifts.length}人分と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && Array.isArray(custom.kind)) { try { localStorage.setItem(CK, JSON.stringify({ kind: custom.kind.filter(v => typeof v === "string").slice(0, 60) })); } catch (e) {} }
    render();
    $("moveMsg").textContent = `${data.events.length}場面・${data.gifts.length}人分を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  render();
})();
