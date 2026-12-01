// おこづかい帳 — 子どもが自分でつける。もらった・つかった・のこりを大きく。毎月の額ともらう日は、おうちの人が決める。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-kozukai-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad2 = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const isYmd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(parseYmd(s)) === s;
  const today = () => ymd(new Date());
  const ymOf = s => s.slice(0, 7);
  const num = n => Math.round(n).toLocaleString("ja-JP");
  const en = n => `${num(n)}えん`;
  const yen = n => `${num(n)}円`;
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const MAXA = 999999;
  const okAmt = v => Number.isInteger(v) && v > 0 && v <= MAXA;
  function parseYen(s) {
    const t = String(s || "").normalize("NFKC").replace(/[,，、\s円¥￥えん]/g, "");
    if (!/^\d+$/.test(t)) return null;
    const n = Number(t); return n <= MAXA ? n : null;
  }

  const COLORS = [["sun", "きいろ"], ["mint", "みどり"], ["sky", "みずいろ"], ["berry", "ピンク"], ["grape", "むらさき"], ["orange", "オレンジ"]];
  const IN_KINDS = [["おこづかい", "💰"], ["おてつだい", "🧹"], ["おとしだま", "🧧"], ["おいわい", "🎁"]];
  const OUT_KINDS = [["おかし", "🍬"], ["のみもの", "🧃"], ["おもちゃ", "🧸"], ["ほん・まんが", "📚"], ["ぶんぼうぐ", "✏️"], ["ゲーム", "🎮"], ["プレゼント", "🎀"]];
  const ICON = new Map([...IN_KINDS, ...OUT_KINDS, ["はじめのおかね", "👛"]]);
  const iconOf = (t, w) => ICON.get(w) || (t === "in" ? "🪙" : "⭐");

  // ---------- 保存 ----------
  function cleanKid(k) {
    if (!k || typeof k !== "object") return null;
    const name = str(k.name, 12); if (!name) return null;
    const goalName = str(k.goalName, 20);
    return { id: str(k.id, 24) || uid(), name, color: COLORS.some(c => c[0] === k.color) ? k.color : "sun",
      monthly: Number.isInteger(k.monthly) && k.monthly >= 0 && k.monthly <= MAXA ? k.monthly : 0,
      payday: Number.isInteger(k.payday) && k.payday >= 1 && k.payday <= 31 ? k.payday : 1,
      goalName, goalPrice: goalName && okAmt(k.goalPrice) ? k.goalPrice : 0, sample: k.sample === true };
  }
  function cleanRec(r, kids) {
    if (!r || typeof r !== "object" || !kids.has(r.kid) || (r.t !== "in" && r.t !== "out") || !okAmt(r.amt) || !isYmd(r.d)) return null;
    return { id: str(r.id, 24) || uid(), kid: r.kid, t: r.t, amt: r.amt, d: r.d, what: str(r.what, 20), memo: str(r.memo, 20),
      monthly: typeof r.monthly === "string" && /^\d{4}-\d{2}$/.test(r.monthly) ? r.monthly : "",
      added: Number.isFinite(r.added) ? r.added : Date.now(), sample: r.sample === true };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.kids) || !Array.isArray(raw.recs)) return null;
    const kids = raw.kids.slice(0, 10).map(cleanKid).filter(Boolean);
    const ids = new Set(kids.map(k => k.id));
    const recs = raw.recs.slice(0, 20000).map(r => cleanRec(r, ids)).filter(Boolean);
    return { v: 1, kids, recs, cur: ids.has(raw.cur) ? raw.cur : (kids[0] ? kids[0].id : "") };
  }
  const blank = () => ({ v: 1, kids: [], recs: [], cur: "" });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = blank();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || blank(); save(); };

  let month = ymOf(today()), adding = false, flashId = null;
  const kid = () => st.kids.find(k => k.id === st.cur) || null;
  const recsOf = id => st.recs.filter(r => r.kid === id);
  const order = (a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.added - b.added;
  const balance = id => recsOf(id).reduce((s, r) => s + (r.t === "in" ? r.amt : -r.amt), 0);
  const ymLabel = ym => { const [y, m] = ym.split("-").map(Number); return `${y}ねん ${m}がつ`; };
  const shiftYm = (ym, n) => { const [y, m] = ym.split("-").map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`; };
  const lastDay = ym => { const [y, m] = ym.split("-").map(Number); return new Date(y, m, 0).getDate(); };

  // その月のおこづかいを、もう書いたか
  function payDue(k) {
    if (!k || !k.monthly) return false;
    const t = today(), ym = ymOf(t);
    if (Number(t.slice(8)) < Math.min(k.payday, lastDay(ym))) return false;
    return !recsOf(k.id).some(r => r.monthly === ym);
  }

  // ---------- 表示 ----------
  function renderKids() {
    const nav = $("kids");
    nav.hidden = st.kids.length < 2 || adding;
    nav.replaceChildren(...st.kids.map(k => {
      const b = el("button", "kid c-" + k.color, k.name); b.type = "button";
      b.setAttribute("aria-pressed", String(k.id === st.cur));
      b.addEventListener("click", () => { st.cur = k.id; save(); month = ymOf(today()); render(); });
      return b;
    }));
  }

  let lastBal = null;
  function renderMain(k) {
    document.body.className = "c-" + k.color;
    $("whoName").textContent = k.name;
    const bal = balance(k.id);
    $("bal").textContent = num(bal);
    $("bal").classList.toggle("minus", bal < 0);
    // かざりのコイン：100えんで1まい、12まいまで
    const n = Math.max(0, Math.min(12, Math.ceil(bal / 100)));
    const coins = $("coins");
    while (coins.children.length > n) coins.lastChild.remove();
    while (coins.children.length < n) { const c = el("span", "coin"); if (lastBal !== null && bal > lastBal) c.classList.add("drop"); c.style.setProperty("--i", String(coins.children.length)); coins.append(c); }
    lastBal = bal;
    // ほしいもの
    $("goal").hidden = !k.goalName;
    if (k.goalName) {
      const left = k.goalPrice - bal;
      const gt = $("goalT");
      gt.replaceChildren(el("span", "g-n", `ほしいもの：${k.goalName}` + (k.goalPrice ? `（${en(k.goalPrice)}）` : "")));
      if (k.goalPrice) gt.append(el("b", "g-l", left > 0 ? `あと ${en(left)}` : "たまったね！"));
      const p = k.goalPrice ? Math.max(0, Math.min(1, bal / k.goalPrice)) : 0;
      $("goalFill").style.width = `${Math.round(p * 100)}%`;
      $("goal").classList.toggle("done", !!k.goalPrice && left <= 0);
      $("goal").querySelector(".goal-bar").hidden = !k.goalPrice;
    }
    // 毎月のおこづかい
    const due = payDue(k);
    $("pay").hidden = !due;
    if (due) { const m = Number(today().slice(5, 7)); $("payT").textContent = `${m}がつの おこづかい ${en(k.monthly)}`; }
    // 月の記録
    $("histH").textContent = ymLabel(month);
    $("mNext").disabled = month >= ymOf(today());
    const all = recsOf(k.id).slice().sort(order);
    const after = new Map(); let run = 0;
    all.forEach(r => { run += r.t === "in" ? r.amt : -r.amt; after.set(r.id, run); });
    const list = all.filter(r => ymOf(r.d) === month).reverse();
    $("mIn").textContent = en(list.filter(r => r.t === "in").reduce((s, r) => s + r.amt, 0));
    $("mOut").textContent = en(list.filter(r => r.t === "out").reduce((s, r) => s + r.amt, 0));
    $("histEmpty").hidden = !!list.length;
    $("histEmpty").textContent = all.length ? "この月は まだ なにも ないよ。" : "「もらった」か「つかった」を おすと、ここに たまっていくよ。";
    $("rows").replaceChildren(...list.map(r => {
      const li = el("li");
      const b = el("button", "row-b " + r.t); b.type = "button";
      b.append(el("span", "r-ic", iconOf(r.t, r.what)));
      const mid = el("span", "r-mid");
      mid.append(el("b", null, r.what || (r.t === "in" ? "もらった" : "つかった")));
      const d = parseYmd(r.d);
      mid.append(el("small", null, `${d.getMonth() + 1}/${d.getDate()}` + (r.memo ? `　${r.memo}` : "")));
      const right = el("span", "r-right");
      right.append(el("b", "r-amt", (r.t === "in" ? "+" : "−") + num(r.amt)), el("small", null, `のこり ${num(after.get(r.id))}`));
      b.append(mid, right);
      b.setAttribute("aria-label", `${d.getMonth() + 1}がつ${d.getDate()}にち、${r.what || ""}、${r.t === "in" ? "もらった" : "つかった"} ${en(r.amt)}。なおす`);
      if (r.id === flashId) b.classList.add("flash");
      b.addEventListener("click", () => openEntry(r.t, r.id));
      li.append(b); return li;
    }));
  }

  function render() {
    const k = kid();
    const showStart = !k || adding;
    $("start").hidden = !showStart;
    $("main").hidden = showStart;
    $("sampleBtn").hidden = st.kids.length > 0;
    $("startCancel").hidden = !st.kids.length;
    $("startH").textContent = st.kids.length ? "きょうだいを 追加" : "なまえを いれて はじめよう";
    $("sampleBar").hidden = !st.kids.some(x => x.sample);
    renderKids();
    if (k && !showStart) renderMain(k); else document.body.className = "c-sun";
    renderSettings();
    renderPicks();
    flashId = null;
  }

  // ---------- はじめる ----------
  const cancelBtn = el("button", "link", "もどる"); cancelBtn.type = "button"; cancelBtn.id = "startCancel";
  $("start").append(cancelBtn);
  cancelBtn.addEventListener("click", () => { adding = false; render(); });
  ["sName", "sHave"].forEach(id => $(id).addEventListener("input", () => { $("sErr").textContent = ""; $(id).removeAttribute("aria-invalid"); }));
  function sFail(id, msg) { $("sErr").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); }
  $("startForm").addEventListener("submit", e => {
    e.preventDefault();
    const name = str($("sName").value, 12);
    if (!name) return sFail("sName", "なまえを いれてね（れい：ゆい）。");
    const hv = $("sHave").value.trim();
    const have = hv ? parseYen(hv) : 0;
    if (have === null) return sFail("sHave", "すうじで いれてね（れい：1200）。わからなければ からっぽで だいじょうぶ。");
    const snap = snapshot();
    const used = new Set(st.kids.map(x => x.color));
    const color = (COLORS.find(c => !used.has(c[0])) || COLORS[0])[0];
    const k = cleanKid({ id: uid(), name, color, monthly: 0, payday: 1 });
    st.kids.push(k); st.cur = k.id;
    if (have > 0) st.recs.push(cleanRec({ id: uid(), kid: k.id, t: "in", amt: have, d: today(), what: "はじめのおかね", added: Date.now() }, new Set([k.id])));
    save(); adding = false; month = ymOf(today());
    $("sName").value = ""; $("sHave").value = "";
    render();
    toast(`${name}の おこづかい帳が できたよ！`, () => { restore(snap); render(); });
  });

  // ---------- 月 ----------
  $("mPrev").addEventListener("click", () => { month = shiftYm(month, -1); render(); });
  $("mNext").addEventListener("click", () => { if (month < ymOf(today())) { month = shiftYm(month, 1); render(); } });

  // ---------- 毎月のおこづかい ----------
  $("payBtn").addEventListener("click", () => {
    const k = kid(); if (!k || !payDue(k)) return;
    const snap = snapshot(); const t = today();
    const r = cleanRec({ id: uid(), kid: k.id, t: "in", amt: k.monthly, d: t, what: "おこづかい", monthly: ymOf(t), added: Date.now() }, new Set([k.id]));
    st.recs.push(r); save(); flashId = r.id; month = ymOf(t); render();
    toast(`${en(k.monthly)} もらったよ！`, () => { restore(snap); render(); });
  });

  // ---------- 書く ----------
  let eMode = "in", eId = null, eWhat = "", eDigits = "";
  const QUICK = [10, 50, 100, 500, 1000];
  $("quick").replaceChildren(...QUICK.map(v => {
    const b = el("button", "q q" + v, `+${num(v)}`); b.type = "button";
    b.setAttribute("aria-label", `${v}えん たす`);
    b.addEventListener("click", () => { const n = Math.min(MAXA, (Number(eDigits) || 0) + v); eDigits = String(n); showAmt(); });
    return b;
  }));
  $("pad").replaceChildren(...["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "⌫"].map(k => {
    const b = el("button", "key", k); b.type = "button";
    if (k === "⌫") { b.setAttribute("aria-label", "1つ けす"); b.classList.add("bs"); }
    b.addEventListener("click", () => {
      if (k === "⌫") eDigits = eDigits.slice(0, -1);
      else { const nx = (eDigits + k).replace(/^0+/, ""); if (Number(nx) <= MAXA) eDigits = nx; }
      showAmt();
    });
    return b;
  }));
  function showAmt() { $("eAmt").textContent = num(Number(eDigits) || 0); $("eErr").textContent = ""; }
  // キーボードでも打てるように
  $("eDlg").addEventListener("keydown", e => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
    if (/^\d$/.test(e.key)) { e.preventDefault(); const nx = (eDigits + e.key).replace(/^0+/, ""); if (Number(nx) <= MAXA) eDigits = nx; showAmt(); }
    else if (e.key === "Backspace") { e.preventDefault(); eDigits = eDigits.slice(0, -1); showAmt(); }
  });

  const fcIn = window.FreeChoice({ key: CK, set: "in", label: "なにで", max: 20, placeholder: "おばあちゃんから", openText: "＋ じぶんで いれる",
    builtins: () => IN_KINDS.map(([k]) => ({ value: k, label: k })), onChange: () => renderWhat(), onPick: v => { eWhat = v; renderWhat(); } });
  const fcOut = window.FreeChoice({ key: CK, set: "out", label: "なにに", max: 20, placeholder: "ガチャガチャ", openText: "＋ じぶんで いれる",
    builtins: () => OUT_KINDS.map(([k]) => ({ value: k, label: k })), onChange: () => renderWhat(), onPick: v => { eWhat = v; renderWhat(); } });
  function whatChip(t, v, own) {
    const l = el("label", "wc"); const r = el("input"); r.type = "radio"; r.name = "what"; r.value = v; r.checked = v === eWhat;
    r.addEventListener("click", e => { if (eWhat === v) { eWhat = ""; e.target.checked = false; } else eWhat = v; });
    const s = el("span"); s.append(el("i", null, iconOf(t, v)), document.createTextNode(v));
    l.append(r, s);
    if (own) l.classList.add("own");
    return l;
  }
  function renderWhat() {
    const fc = eMode === "in" ? fcIn : fcOut, base = (eMode === "in" ? IN_KINDS : OUT_KINDS).map(x => x[0]);
    const own = fc.values();
    const nodes = base.map(v => whatChip(eMode, v));
    own.forEach(v => nodes.push(fc.wrap(whatChip(eMode, v, true), v)));
    if (eWhat && !base.includes(eWhat) && !own.includes(eWhat)) nodes.push(whatChip(eMode, eWhat, true));
    $("whatChips").replaceChildren(...nodes, fc.root);
  }
  function openEntry(mode, id) {
    const k = kid(); if (!k) return;
    const r = id ? st.recs.find(x => x.id === id) : null;
    eMode = r ? r.t : mode; eId = r ? r.id : null;
    eWhat = r ? r.what : ""; eDigits = r ? String(r.amt) : "";
    $("eDlg").className = "dlg " + eMode + " c-" + k.color;
    $("eH").textContent = (r ? "なおす：" : "") + (eMode === "in" ? "もらった" : "つかった");
    $("whatL").textContent = eMode === "in" ? "なにで？" : "なにに？";
    $("eDate").value = r ? r.d : today(); $("eDate").max = today();
    $("eMemo").value = r ? r.memo : "";
    $("eDel").hidden = !r;
    $("eSave").textContent = r ? "なおす" : "かく";
    fcIn.close(); fcOut.close(); renderWhat(); showAmt();
    $("eDlg").showModal();
  }
  $("inBtn").addEventListener("click", () => openEntry("in"));
  $("outBtn").addEventListener("click", () => openEntry("out"));
  $("eCancel").addEventListener("click", () => $("eDlg").close());
  $("eDate").addEventListener("input", () => { $("eErr").textContent = ""; });
  $("eForm").addEventListener("submit", e => {
    e.preventDefault();
    const k = kid(); if (!k) return;
    const amt = Number(eDigits) || 0;
    if (!amt) { $("eErr").textContent = "いくらか、すうじを おしてね。"; return; }
    const d = $("eDate").value;
    if (!isYmd(d)) { $("eErr").textContent = "ひにちを えらんでね。"; $("eDate").focus(); return; }
    if (d > today()) { $("eErr").textContent = "まだ きていない ひだよ。きょうか、まえの ひを えらんでね。"; $("eDate").focus(); return; }
    const old = eId ? st.recs.find(x => x.id === eId) : null;
    if (eMode === "out") {
      const have = balance(k.id) + (old ? (old.t === "in" ? -old.amt : old.amt) : 0);
      if (amt > have) { $("eErr").textContent = `のこり（${en(Math.max(0, have))}）より おおいよ。もういちど たしかめてね。`; return; }
    }
    const snap = snapshot();
    const rec = cleanRec({ id: eId || uid(), kid: k.id, t: eMode, amt, d, what: eWhat, memo: $("eMemo").value, monthly: old ? old.monthly : "", added: old ? old.added : Date.now(), sample: old ? old.sample : false }, new Set([k.id]));
    if (old) st.recs[st.recs.indexOf(old)] = rec; else st.recs.push(rec);
    save(); flashId = rec.id; month = ymOf(d); $("eDlg").close(); render();
    toast(old ? "なおしたよ。" : eMode === "in" ? `${en(amt)} もらったよ！` : `${en(amt)} つかったよ。のこり ${en(balance(k.id))}`, () => { restore(snap); render(); });
  });
  $("eDel").addEventListener("click", () => {
    const r = st.recs.find(x => x.id === eId); if (!r) return;
    const snap = snapshot(); st.recs = st.recs.filter(x => x !== r); save(); $("eDlg").close(); render();
    toast(`${en(r.amt)}の きろくを けしたよ。`, () => { restore(snap); render(); });
  });

  // ---------- おうちの人へ ----------
  function renderSettings() {
    const box = $("kidSet");
    if (!st.kids.length) { box.replaceChildren(el("p", "note", "子どもの名前を入れて始めると、ここで毎月の額やほしいものを決められます。")); $("addKid").hidden = true; return; }
    $("addKid").hidden = st.kids.length >= 10;
    box.replaceChildren(...st.kids.map((k, i) => {
      const f = el("form", "kset c-" + k.color); f.noValidate = true;
      f.append(el("h3", "p-h", k.name));
      const field = (label, input) => { const l = el("label", "field sm"); l.append(el("span", null, label), input); return l; };
      const inp = (v, ph, max, numeric) => { const x = el("input"); x.type = "text"; x.value = v; x.placeholder = ph; x.autocomplete = "off"; if (max) x.maxLength = max; if (numeric) x.inputMode = "numeric"; return x; };
      const nm = inp(k.name, "ゆい", 12); nm.id = "kName" + i;
      const mo = inp(k.monthly ? String(k.monthly) : "", "500", 0, true); mo.id = "kMon" + i;
      const pd = el("select"); pd.id = "kPay" + i;
      for (let d = 1; d <= 28; d++) { const o = el("option", null, `${d}日`); o.value = String(d); pd.append(o); }
      const o31 = el("option", null, "月末"); o31.value = "31"; pd.append(o31);
      pd.value = String(k.payday);
      const gn = inp(k.goalName, "えのぐセット", 20); gn.id = "kGn" + i;
      const gp = inp(k.goalPrice ? String(k.goalPrice) : "", "1800", 0, true); gp.id = "kGp" + i;
      const grid = el("div", "kgrid");
      grid.append(field("名前", nm), field("毎月のおこづかい（円）", mo), field("もらう日", pd), field("ほしいもの", gn), field("ほしいものの値段（円）", gp));
      const cf = el("fieldset", "colors"); cf.append(el("legend", null, "色"));
      COLORS.forEach(([c, lab]) => {
        const l = el("label", "sw c-" + c); const r = el("input"); r.type = "radio"; r.name = "col" + i; r.value = c; r.checked = c === k.color;
        l.append(r, el("span", "sr", lab)); l.title = lab; cf.append(l);
      });
      const err = el("p", "err"); err.setAttribute("role", "alert");
      const row = el("div", "row");
      const sv = el("button", "btn small", "保存"); sv.type = "submit";
      const rm = el("button", "link danger", "この子の帳面を消す"); rm.type = "button";
      row.append(sv, rm);
      f.append(grid, cf, err, row);
      f.addEventListener("input", () => { err.textContent = ""; f.querySelectorAll("[aria-invalid]").forEach(x => x.removeAttribute("aria-invalid")); });
      const bad = (x, msg) => { err.textContent = msg; x.setAttribute("aria-invalid", "true"); x.focus(); };
      f.addEventListener("submit", e => {
        e.preventDefault();
        const name = str(nm.value, 12);
        if (!name) return bad(nm, "名前を入れてください。");
        const mv = mo.value.trim(), monthly = mv ? parseYen(mv) : 0;
        if (monthly === null) return bad(mo, "毎月の額を数字で入れてください（例：500）。なしなら空にします。");
        const goalName = str(gn.value, 20), gv = gp.value.trim(), goalPrice = gv ? parseYen(gv) : 0;
        if (goalPrice === null) return bad(gp, "値段を数字で入れてください（例：1800）。");
        if (goalPrice && !goalName) return bad(gn, "ほしいものの名前も入れてください。");
        const snap = snapshot();
        const c = (f.querySelector(`input[name=col${i}]:checked`) || {}).value || k.color;
        Object.assign(k, cleanKid({ ...k, name, monthly, payday: Number(pd.value), goalName, goalPrice, color: c }));
        save(); render();
        toast(`${name}の設定を保存しました。`, () => { restore(snap); render(); });
      });
      rm.addEventListener("click", () => {
        const n = recsOf(k.id).length;
        if (!confirm(`${k.name}の帳面（記録${n}件）を消しますか？`)) return;
        const snap = snapshot();
        st.kids = st.kids.filter(x => x !== k); st.recs = st.recs.filter(r => r.kid !== k.id);
        if (st.cur === k.id) st.cur = st.kids[0] ? st.kids[0].id : "";
        save(); render();
        toast(`${k.name}の帳面を消しました。`, () => { restore(snap); render(); });
      });
      return f;
    }));
  }
  $("addKid").addEventListener("click", () => { adding = true; render(); window.scrollTo({ top: 0, behavior: "smooth" }); $("sName").focus(); });

  // ---------- 紹介枠（PICKS が空なら出さない。おうちの人の欄にだけ出す） ----------
  function renderPicks() {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["おこづかい"]);
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    const box = $("picks");
    if (!ok.length || !st.kids.length) { box.hidden = true; $("pickList").replaceChildren(); return; }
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

  // ---------- れい ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot();
    const k = cleanKid({ id: uid(), name: "ゆい", color: "sun", monthly: 500, payday: 1, goalName: "えのぐセット", goalPrice: 1800, sample: true });
    st.kids.push(k); st.cur = k.id;
    const t = new Date(); const ids = new Set([k.id]); const base = Date.now();
    const day = (mBack, d) => { const x = new Date(t.getFullYear(), t.getMonth() - mBack, 1); x.setDate(Math.min(d, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); return ymd(x) > today() ? today() : ymd(x); };
    const prev = ymOf(day(1, 1)), cur = ymOf(today());
    [
      { t: "in", amt: 800, d: day(1, 1), what: "はじめのおかね" },
      { t: "in", amt: 500, d: day(1, 1), what: "おこづかい", monthly: prev },
      { t: "out", amt: 120, d: day(1, 6), what: "おかし", memo: "えんそくの おやつ" },
      { t: "in", amt: 100, d: day(1, 14), what: "おてつだい", memo: "おふろそうじ" },
      { t: "out", amt: 330, d: day(1, 20), what: "ほん・まんが" },
      { t: "in", amt: 500, d: day(0, 1), what: "おこづかい", monthly: cur },
      { t: "out", amt: 150, d: day(0, 2), what: "ぶんぼうぐ", memo: "けしゴム" }
    ].forEach((x, i) => st.recs.push(cleanRec({ ...x, id: uid(), kid: k.id, added: base + i, sample: true }, ids)));
    save(); month = ymOf(today()); render();
    toast("れいを ひょうじしたよ。きろくを おすと なおせるよ。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    const gone = new Set(st.kids.filter(k => k.sample).map(k => k.id));
    st.kids = st.kids.filter(k => !k.sample); st.recs = st.recs.filter(r => !gone.has(r.kid) && !r.sample);
    if (gone.has(st.cur)) st.cur = st.kids[0] ? st.kids[0].id : "";
    save(); render();
    toast("れいを けしたよ。", () => { restore(snap); render(); });
  });

  // ---------- トースト ----------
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
    const blob = new Blob([JSON.stringify({ app: "kozukai", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `kozukai-${today()}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "kozukai") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.kids.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.kids.length && !confirm(`今の帳面を、ファイルの${data.kids.length}人分（記録${data.recs.length}件）と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {};
      ["in", "out"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    fcIn.refresh(); fcOut.refresh(); adding = false; month = ymOf(today()); render();
    $("moveMsg").textContent = `${data.kids.length}人分、記録${data.recs.length}件を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  render();
})();
