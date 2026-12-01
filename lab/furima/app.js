// フリマ出品帳 — 出品した物、値段、売れた日、手数料（率は使う人が入れる）と送料を引いた手元の額、発送の済み。月・年ごとの売れた合計。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-furima-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = ymd(new Date());
  const yen = n => `${Math.round(n).toLocaleString("ja-JP")}円`;
  const num = n => Math.round(n).toLocaleString("ja-JP");
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const okDate = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v + "T00:00:00"));
  const dayN = s => Math.round(new Date(s + "T00:00:00").getTime() / 864e5);
  const since = s => dayN(today) - dayN(s);
  const md = s => { const d = new Date(s + "T00:00:00"); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const MAXY = 9999999;
  const okYen = v => Number.isInteger(v) && v >= 0 && v <= MAXY;
  const okRate = v => typeof v === "number" && isFinite(v) && v >= 0 && v <= 50;
  // 空 → null、だめ → NaN
  function parseYen(s, allowZero) {
    const t = String(s || "").normalize("NFKC").replace(/[,，、\s円¥￥]/g, "");
    if (!t) return null;
    if (!/^\d+$/.test(t)) return NaN;
    const n = Number(t); return (allowZero ? n >= 0 : n > 0) && n <= MAXY ? n : NaN;
  }
  function parseRate(s) {
    const t = String(s || "").normalize("NFKC").replace(/[%％\s]/g, "");
    if (!t) return null;
    if (!/^\d{1,2}(\.\d{1,2})?$/.test(t)) return NaN;
    const n = Number(t); return n <= 50 ? n : NaN;
  }

  const WHERES = ["メルカリ", "ラクマ", "Yahoo!フリマ"];
  const HOWS = ["ゆうパケット", "宅急便コンパクト", "宅急便", "ゆうパック", "定形外郵便", "手渡し"];

  // ---------- 保存 ----------
  function cleanItem(r) {
    if (!r || typeof r !== "object") return null;
    const name = str(r.name, 40);
    if (!name || !okYen(r.price) || r.price < 1) return null;
    const sold = okDate(r.sold) ? r.sold : "";
    return {
      id: str(r.id, 24) || uid(), name, where: str(r.where, 20), price: r.price, orig: okYen(r.orig) && r.orig > 0 ? r.orig : r.price,
      rate: okRate(r.rate) ? r.rate : null, ship: okYen(r.ship) ? r.ship : 0, pack: okYen(r.pack) ? r.pack : 0, how: str(r.how, 20),
      listed: okDate(r.listed) ? r.listed : today, sold, shipped: sold && okDate(r.shipped) ? r.shipped : "",
      memo: str(r.memo, 60), added: Number.isFinite(r.added) ? r.added : Date.now(), sample: r.sample === true
    };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.items)) return null;
    const rates = {};
    if (raw.rates && typeof raw.rates === "object" && !Array.isArray(raw.rates)) Object.keys(raw.rates).slice(0, 60).forEach(k => { const kk = str(k, 20); if (kk && okRate(raw.rates[k])) rates[kk] = raw.rates[k]; });
    return { v: 1, items: raw.items.slice(0, 5000).map(cleanItem).filter(Boolean), rates };
  }
  const blank = () => ({ v: 1, items: [], rates: {} });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = blank();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || blank(); save(); };

  // ---------- 計算 ----------
  const fee = (price, rate) => rate == null ? 0 : Math.floor(price * rate / 100);
  const net = x => x.price - fee(x.price, x.rate) - x.ship - x.pack;
  const status = x => !x.sold ? "on" : !x.shipped ? "ship" : "done";
  const now = new Date();
  let mode = "m", py = now.getFullYear(), pm = now.getMonth() + 1, tab = "on", flashId = null;
  const inPeriod = d => mode === "y" ? d.slice(0, 4) === String(py) : d.slice(0, 7) === `${py}-${pad(pm)}`;
  const periodLabel = () => mode === "y" ? `${py}年` : `${py}年${pm}月`;
  const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0);

  // ---------- 表示 ----------
  document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => { tab = b.dataset.tab; render(); }));
  document.querySelectorAll(".mode-b").forEach(b => b.addEventListener("click", () => { mode = b.dataset.mode; render(); }));
  function step(d) {
    if (mode === "y") py += d;
    else { pm += d; if (pm < 1) { pm = 12; py--; } if (pm > 12) { pm = 1; py++; } }
    render();
  }
  $("pPrev").addEventListener("click", () => step(-1));
  $("pNext").addEventListener("click", () => step(1));

  function renderSum() {
    const sold = st.items.filter(x => x.sold && inPeriod(x.sold));
    $("pLabel").textContent = periodLabel();
    document.querySelectorAll(".mode-b").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
    $("sCount").textContent = `${sold.length}件`;
    $("sSales").textContent = yen(sum(sold, x => x.price));
    $("sFee").textContent = yen(sum(sold, x => fee(x.price, x.rate)));
    $("sShip").textContent = yen(sum(sold, x => x.ship + x.pack));
    const n = sum(sold, x => net(x));
    $("sNet").textContent = yen(n);
    $("sNet").classList.toggle("minus", n < 0);
  }

  const EMPTY = {
    on: "出品中の物はありません。「＋ 出品を記録」から入れてください。",
    ship: "発送を待っている物はありません。売れたら、出品中の一覧で「売れた」を押してください。",
    done: "この期間に取引が済んだ物はありません。"
  };
  function renderList() {
    document.querySelectorAll(".tab").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.tab === tab)));
    const by = s => st.items.filter(x => status(x) === s);
    const on = by("on"), sh = by("ship"), dn = by("done").filter(x => inPeriod(x.sold));
    $("cOn").textContent = on.length ? ` ${on.length}` : "";
    $("cShip").textContent = sh.length ? ` ${sh.length}` : "";
    $("cDone").textContent = dn.length ? ` ${dn.length}` : "";
    $("tabs").querySelector("[data-tab=ship]").classList.toggle("alert", sh.length > 0);
    let list = tab === "on" ? on.sort((a, b) => a.listed.localeCompare(b.listed) || a.added - b.added)
      : tab === "ship" ? sh.sort((a, b) => a.sold.localeCompare(b.sold) || a.added - b.added)
      : dn.sort((a, b) => b.sold.localeCompare(a.sold) || b.added - a.added);
    const note = $("listNote");
    note.hidden = !(tab === "done" || (tab === "on" && list.length));
    note.textContent = tab === "done" ? `${periodLabel()}に売れて、発送も済んだ物` : `売れたら合計 ${yen(sum(list, x => x.price))}、手元に ${yen(sum(list, x => net(x)))}（今の値段で）`;
    $("listEmpty").hidden = !!list.length;
    $("listEmpty").textContent = EMPTY[tab];
    $("list").replaceChildren(...list.map(tagRow));
    renderPicks();
  }
  function tagRow(x) {
    const s = status(x);
    const li = el("li", "tag s-" + s);
    if (x.id === flashId) li.classList.add("flash");
    const b = el("button", "tag-main"); b.type = "button";
    b.append(el("span", "tag-hole"));
    b.append(el("span", "tag-name", x.name));
    const meta = [x.where, x.how].filter(Boolean).join("・");
    if (meta) b.append(el("span", "tag-meta", meta));
    const pr = el("span", "tag-price");
    pr.append(el("span", "tp-y", "¥"), document.createTextNode(num(x.price)));
    if (x.orig !== x.price) pr.append(el("s", "tp-o", `¥${num(x.orig)}`));
    b.append(pr);
    const f = fee(x.price, x.rate);
    const nl = el("span", "tag-net");
    nl.append(el("b", null, `${s === "on" ? "手元に" : "手元"} ${yen(net(x))}`));
    nl.append(document.createTextNode(` 手数料${x.rate == null ? "（率が未入力）" : num(f)}・送料${num(x.ship)}${x.pack ? `・梱包${num(x.pack)}` : ""}`));
    b.append(nl);
    const when = el("span", "tag-when");
    if (s === "on") when.textContent = `${md(x.listed)} 出品${since(x.listed) > 0 ? `・${since(x.listed)}日目` : "・今日"}`;
    else if (s === "ship") { const d = since(x.sold); when.textContent = `${md(x.sold)} 売れた・${d > 0 ? `${d}日たちました` : "今日"}`; if (d >= 2) when.classList.add("late"); }
    else when.textContent = `${md(x.sold)} 売れた・${md(x.shipped)} 発送`;
    b.append(when);
    if (x.memo) b.append(el("span", "tag-memo", x.memo));
    b.setAttribute("aria-label", `${x.name}、${yen(x.price)}、手元に${yen(net(x))}。直す`);
    b.addEventListener("click", () => openEdit(x.id));
    li.append(b);
    if (s === "on") {
      const a = el("button", "act sold-b", "売れた"); a.type = "button";
      a.setAttribute("aria-label", `${x.name}が売れた`);
      a.addEventListener("click", () => openSold(x.id));
      li.append(a);
    } else if (s === "ship") {
      const a = el("button", "act ship-b", "発送した"); a.type = "button";
      a.setAttribute("aria-label", `${x.name}を発送した`);
      a.addEventListener("click", () => {
        const snap = snapshot(); x.shipped = today < x.sold ? x.sold : today; save(); render();
        const left = st.items.filter(i => status(i) === "ship").length;
        toast(left ? `${x.name}を発送済みにしました。あと${left}件。` : `${x.name}を発送済みにしました。発送待ちはもうありません。`, () => { restore(snap); render(); });
      });
      li.append(a);
    } else li.append(el("span", "stamp", "済"));
    return li;
  }

  // ---------- 紹介枠（発送の下） ----------
  function renderPicks() {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["梱包材", "発送", "フリマ", ...st.items.map(x => x.how).filter(Boolean)]);
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    const box = $("picks");
    if (!ok.length || tab !== "ship" || !st.items.length) { box.hidden = true; $("pickList").replaceChildren(); return; }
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
    $("start").hidden = st.items.length > 0;
    $("sampleBar").hidden = !st.items.some(x => x.sample);
    renderSum(); renderList();
    flashId = null;
  }

  // ---------- 選択肢 ----------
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
  let whereSel = "", howSel = "", rateTouched = false;
  const whereFc = window.FreeChoice({
    key: CK, set: "where", label: "出品先", max: 20, placeholder: "ジモティー",
    builtins: () => WHERES.map(k => ({ value: k, label: k })),
    onChange: () => renderWhere(), onPick: v => setWhere(v)
  });
  const howFc = window.FreeChoice({
    key: CK, set: "how", label: "送り方", max: 20, placeholder: "レターパックライト",
    builtins: () => HOWS.map(k => ({ value: k, label: k })),
    onChange: () => renderHow(), onPick: v => { howSel = v; renderHow(); }
  });
  function setWhere(v) {
    whereSel = v; renderWhere();
    if (!rateTouched && v && st.rates[v] != null) $("eRate").value = String(st.rates[v]);
    rateNote(); calcE();
  }
  function rateNote() {
    $("rateNote").textContent = whereSel && st.rates[whereSel] != null ? `${whereSel}で前に入れた率（${st.rates[whereSel]}%）を入れました。変わっていないか確かめてください。` : "率は出品先の案内で確かめてください。";
  }
  function renderWhere() { chipSet($("whereChips"), whereFc, WHERES, () => whereSel, "where", setWhere); }
  function renderHow() { chipSet($("howChips"), howFc, HOWS, () => howSel, "how", v => { howSel = v; }); }

  function clearErr(p) { $(p + "Err").textContent = ""; document.querySelectorAll(`#${p}Form [aria-invalid]`).forEach(x => x.removeAttribute("aria-invalid")); }
  function fail(p, id, msg) { $(p + "Err").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); return false; }
  function calcText(box, price, rate, ship, pack, soldMode) {
    box.replaceChildren();
    if (!(price > 0)) { box.hidden = true; return; }
    const r = Number.isNaN(rate) ? null : rate, sp = Number.isNaN(ship) || ship == null ? 0 : ship, pk = Number.isNaN(pack) || pack == null ? 0 : pack;
    const f = fee(price, r), n = price - f - sp - pk;
    box.hidden = false;
    box.append(el("span", "c-l", soldMode ? "手元に残る額" : "売れたら手元に"), el("b", n < 0 ? "minus" : null, yen(n)));
    box.append(el("span", "c-s", `${yen(price)} − 手数料 ${r == null ? "（率を入れてください）" : yen(f)} − 送料 ${yen(sp)}${pk ? ` − 梱包材など ${yen(pk)}` : ""}`));
  }
  const calcE = () => calcText($("eCalc"), parseYen($("ePrice").value), parseRate($("eRate").value), parseYen($("eShip").value, true), parseYen($("ePack").value, true), !!$("eSold").value);
  ["ePrice", "eRate", "eShip", "ePack", "eName"].forEach(id => $(id).addEventListener("input", () => { clearErr("e"); if (id === "eRate") rateTouched = true; calcE(); }));
  $("eSold").addEventListener("change", calcE);

  // ---------- 追加・直す ----------
  let eId = null;
  function openEdit(id) {
    const r = id ? st.items.find(x => x.id === id) : null;
    eId = r ? r.id : null;
    $("eH").textContent = r ? "直す" : "出品を記録";
    $("eName").value = r ? r.name : "";
    $("ePrice").value = r ? String(r.price) : "";
    $("eRate").value = r && r.rate != null ? String(r.rate) : "";
    $("eShip").value = r ? String(r.ship) : "";
    $("ePack").value = r && r.pack ? String(r.pack) : "";
    $("eListed").value = r ? r.listed : today;
    $("eSold").value = r ? r.sold : ""; $("eShipped").value = r ? r.shipped : "";
    $("soldF").hidden = !(r && r.sold);
    $("eMemo").value = r ? r.memo : "";
    rateTouched = !!r;
    whereSel = r ? r.where : ""; howSel = r ? r.how : "";
    if (!r) { const last = st.items.slice().sort((a, b) => b.added - a.added)[0]; if (last && last.where) setWhere(last.where); }
    whereFc.close(); howFc.close(); renderWhere(); renderHow(); rateNote();
    $("eDel").hidden = !r; clearErr("e"); calcE();
    $("eDlg").showModal(); if (!r) $("eName").focus();
  }
  $("addBtn").addEventListener("click", () => openEdit());
  $("eCancel").addEventListener("click", () => $("eDlg").close());
  $("eForm").addEventListener("submit", e => {
    e.preventDefault();
    const name = str($("eName").value, 40);
    if (!name) return fail("e", "eName", "品名を入れてください（例：ニット）。");
    const price = parseYen($("ePrice").value);
    if (!price) return fail("e", "ePrice", "値段を数字で入れてください（例：2500）。");
    const rate = parseRate($("eRate").value);
    if (Number.isNaN(rate)) return fail("e", "eRate", "率は0〜50の数字で入れてください（例：10）。空でもかまいません。");
    const ship = parseYen($("eShip").value, true);
    if (Number.isNaN(ship)) return fail("e", "eShip", "送料を数字で入れてください。買う人もちなら0か空に。");
    const pack = parseYen($("ePack").value, true);
    if (Number.isNaN(pack)) return fail("e", "ePack", "梱包材などの額を数字で入れてください。なければ空に。");
    const listed = $("eListed").value || today;
    if (!okDate(listed)) return fail("e", "eListed", "出品した日を選び直してください。");
    const old = eId ? st.items.find(x => x.id === eId) : null;
    let sold = old ? $("eSold").value : "", shipped = old ? $("eShipped").value : "";
    if (sold && !okDate(sold)) return fail("e", "eSold", "売れた日を選び直してください。");
    if (sold && sold < listed) return fail("e", "eSold", "売れた日が出品した日より前になっています。");
    if (shipped && !sold) shipped = "";
    if (shipped && shipped < sold) return fail("e", "eShipped", "発送した日が売れた日より前になっています。");
    const snap = snapshot();
    const rec = cleanItem({ id: old ? old.id : uid(), name, where: whereSel, price, orig: old ? old.orig : price, rate, ship: ship || 0, pack: pack || 0, how: howSel, listed, sold, shipped, memo: $("eMemo").value, added: old ? old.added : Date.now(), sample: old ? old.sample : false });
    if (old) st.items[st.items.indexOf(old)] = rec; else st.items.push(rec);
    if (whereSel && rate != null) st.rates[whereSel] = rate;
    save(); flashId = rec.id; $("eDlg").close();
    tab = status(rec) === "done" && !inPeriod(rec.sold) ? tab : status(rec);
    render();
    toast(old ? "直しました。" : `${name}を記録しました。売れたら「売れた」を押してください。`, () => { restore(snap); render(); });
  });
  $("eDel").addEventListener("click", () => {
    const r = st.items.find(x => x.id === eId); if (!r) return;
    const snap = snapshot(); st.items = st.items.filter(x => x !== r); save(); $("eDlg").close(); render();
    toast(`${r.name}を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 売れた ----------
  let sId = null;
  const calcS = () => calcText($("sCalc"), parseYen($("sPrice").value), parseRate($("sRate").value), parseYen($("sShip").value, true), (st.items.find(x => x.id === sId) || {}).pack || 0, true);
  ["sPrice", "sRate", "sShip"].forEach(id => $(id).addEventListener("input", () => { clearErr("s"); calcS(); }));
  function openSold(id) {
    const r = st.items.find(x => x.id === id); if (!r) return;
    sId = id;
    $("sName").textContent = r.name;
    $("sPrice").value = String(r.price);
    $("sDate").value = today < r.listed ? r.listed : today;
    const rt = r.rate != null ? r.rate : r.where && st.rates[r.where] != null ? st.rates[r.where] : null;
    $("sRate").value = rt != null ? String(rt) : "";
    $("sShip").value = String(r.ship);
    clearErr("s"); calcS();
    $("sDlg").showModal();
  }
  $("sCancel").addEventListener("click", () => $("sDlg").close());
  $("sForm").addEventListener("submit", e => {
    e.preventDefault();
    const r = st.items.find(x => x.id === sId); if (!r) return;
    const price = parseYen($("sPrice").value);
    if (!price) return fail("s", "sPrice", "売れた値段を数字で入れてください。");
    const date = $("sDate").value;
    if (!okDate(date)) return fail("s", "sDate", "売れた日を選んでください。");
    if (date < r.listed) return fail("s", "sDate", "売れた日が出品した日より前になっています。");
    const rate = parseRate($("sRate").value);
    if (rate == null || Number.isNaN(rate)) return fail("s", "sRate", "手数料の率を0〜50の数字で入れてください（例：10）。手数料がなければ0に。");
    const ship = parseYen($("sShip").value, true);
    if (Number.isNaN(ship)) return fail("s", "sShip", "送料を数字で入れてください。買う人もちなら0に。");
    const snap = snapshot();
    Object.assign(r, { price, sold: date, rate, ship: ship || 0 });
    if (r.where) st.rates[r.where] = rate;
    save(); $("sDlg").close(); flashId = r.id; tab = "ship"; render();
    toast(`売れました！手元に${yen(net(r))}。発送したら「発送した」を押してください。`, () => { tab = "on"; restore(snap); render(); });
  });

  // ---------- 例 ----------
  function plus(n) { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); }
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot(); const base = Date.now();
    [
      { name: "ニット（ベージュ・M）", where: "メルカリ", price: 2500, rate: 10, ship: 210, how: "ゆうパケット", listed: plus(-12) },
      { name: "絵本 5冊セット", where: "メルカリ", price: 1800, orig: 2200, rate: 10, ship: 520, how: "宅急便コンパクト", listed: plus(-20), memo: "1冊に折れあり" },
      { name: "ベビーカー", where: "ラクマ", price: 9000, rate: 10, ship: 0, how: "手渡し", listed: plus(-3) },
      { name: "ゲームソフト", where: "メルカリ", price: 3200, rate: 10, ship: 210, how: "ゆうパケット", listed: plus(-6), sold: today },
      { name: "トレンチコート", where: "Yahoo!フリマ", price: 6800, rate: 5, ship: 850, how: "宅急便", pack: 120, listed: plus(-15), sold: today, shipped: today },
      { name: "スニーカー 24cm", where: "メルカリ", price: 4200, rate: 10, ship: 750, how: "宅急便", listed: plus(-40), sold: plus(-33), shipped: plus(-32) }
    ].forEach((x, i) => st.items.push(cleanItem({ ...x, id: uid(), added: base + i, sample: true })));
    save(); tab = "on"; mode = "m"; py = now.getFullYear(); pm = now.getMonth() + 1; render();
    toast("例を追加しました。値札を押すと直せます。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot(); st.items = st.items.filter(x => !x.sample); save(); render();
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
    const blob = new Blob([JSON.stringify({ app: "furima", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `furima-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "furima") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.items.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.items.length && !confirm(`今の記録を、ファイルの${data.items.length}件と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {};
      ["where", "how"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    whereFc.refresh(); howFc.refresh(); render();
    $("moveMsg").textContent = `${data.items.length}件を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  render();
})();
