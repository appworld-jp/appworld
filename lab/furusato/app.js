// ふるさと納税ノート — 寄付を記録し、年ごとに寄付先の数・申請書・受領証明書・返礼品の抜けを一覧にする。控除の額は計算しない。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-furusato-v1";
  const CK = KEY + ".custom";
  const LIMIT = 5;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const isYmd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseYmd(s)) && ymd(parseYmd(s)) === s;
  const today = ymd(new Date());
  const thisYear = Number(today.slice(0, 4));
  const md = s => { const d = parseYmd(s); return `${d.getMonth() + 1}月${d.getDate()}日`; };
  const days = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const yen = n => `${n.toLocaleString("ja-JP")}円`;
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const norm = s => String(s || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const yearOf = r => Number(r.date.slice(0, 4));
  const deadline = y => `${y + 1}-01-10`;
  function parseYen(s) {
    const t = String(s || "").normalize("NFKC").replace(/[,，、\s円¥￥]/g, "");
    if (!/^\d+$/.test(t)) return null;
    const n = Number(t); return n > 0 && n <= 99999999 ? n : null;
  }

  const PREFS = ["北海道", "青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県", "茨城県", "栃木県", "群馬県", "埼玉県", "千葉県", "東京都", "神奈川県",
    "新潟県", "富山県", "石川県", "福井県", "山梨県", "長野県", "岐阜県", "静岡県", "愛知県", "三重県", "滋賀県", "京都府", "大阪府", "兵庫県", "奈良県", "和歌山県",
    "鳥取県", "島根県", "岡山県", "広島県", "山口県", "徳島県", "香川県", "愛媛県", "高知県", "福岡県", "佐賀県", "長崎県", "熊本県", "大分県", "宮崎県", "鹿児島県", "沖縄県"];
  const KINDS = ["お肉", "お米", "魚介", "果物", "野菜", "お酒", "スイーツ", "日用品", "体験・宿泊", "返礼品なし"];
  const NONE = "返礼品なし";
  const muni = r => r.pref + (r.city ? " " + r.city : "");
  const mkey = r => norm(r.pref) + "|" + norm(r.city);

  // ---------- 保存 ----------
  function cleanRec(r) {
    if (!r || typeof r !== "object") return null;
    const pref = PREFS.includes(r.pref) ? r.pref : "";
    const amt = Number.isInteger(r.amt) && r.amt > 0 && r.amt <= 99999999 ? r.amt : 0;
    if (!pref || !amt || !isYmd(r.date)) return null;
    const kind = str(r.kind, 20);
    return { id: str(r.id, 24) || uid(), pref, city: str(r.city, 20), date: r.date, amt, kind, gift: kind === NONE ? "" : str(r.gift, 40),
      arrived: kind !== NONE && r.arrived === true, receipt: r.receipt === true, applied: r.applied === true, note: str(r.note, 60), sample: r.sample === true };
  }
  function cleanYears(o) {
    const out = {};
    if (!o || typeof o !== "object" || Array.isArray(o)) return out;
    Object.keys(o).slice(0, 100).forEach(k => {
      if (!/^\d{4}$/.test(k)) return;
      const y = o[k] || {};
      const cap = Number.isInteger(y.cap) && y.cap > 0 && y.cap <= 99999999 ? y.cap : 0;
      const filing = y.filing === "no" || y.filing === "tax" ? y.filing : "";
      out[k] = { cap, filing, capSample: y.capSample === true && cap > 0 };
    });
    return out;
  }
  function clean(raw) {
    if (!raw || !Array.isArray(raw.recs)) return null;
    return { v: 1, recs: raw.recs.slice(0, 3000).map(cleanRec).filter(Boolean), years: cleanYears(raw.years) };
  }
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = { v: 1, recs: [], years: {} };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)); save(); };
  const ys = y => st.years[y] || { cap: 0, filing: "", capSample: false };
  const setYs = (y, patch) => { st.years[y] = Object.assign({}, ys(y), patch); };

  // ---------- 年のまとめ ----------
  function summary(y) {
    const recs = st.recs.filter(r => yearOf(r) === y).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
    const groups = new Map();
    recs.slice().reverse().forEach(r => { const k = mkey(r); if (!groups.has(k)) groups.set(k, { name: muni(r), recs: [] }); groups.get(k).recs.push(r); });
    const total = recs.reduce((a, r) => a + r.amt, 0);
    const s = ys(y);
    const over = groups.size > LIMIT;
    const oneStop = s.filing !== "tax" && !over; // ワンストップ特例を使える見込み
    return { y, recs, groups, total, cap: s.cap, filing: s.filing, over, oneStop, due: deadline(y), left: days(today, deadline(y)),
      pending: oneStop ? recs.filter(r => !r.applied) : [] };
  }
  const yearsList = () => {
    const set = new Set(st.recs.map(yearOf)); set.add(thisYear);
    return [...set].sort((a, b) => b - a);
  };
  let year = thisYear;
  // 1月1日〜10日は、前の年の申請書が残っていれば前の年を先に開く
  if (today <= `${thisYear}-01-10` && summary(thisYear - 1).pending.length) year = thisYear - 1;

  // ---------- 表示 ----------
  let flashId = null;
  function renderYears() {
    const list = yearsList();
    const nav = $("years");
    nav.hidden = !st.recs.length;
    nav.replaceChildren(...list.map(y => {
      const b = el("button", "yr", `${y}年`); b.type = "button";
      b.setAttribute("aria-pressed", String(y === year));
      const p = summary(y).pending.length;
      if (p && y < thisYear + 1) { const dot = el("span", "yr-dot"); dot.setAttribute("aria-label", `申請書がまだ${p}件`); b.append(dot); }
      b.addEventListener("click", () => { year = y; render(); });
      return b;
    }));
  }
  function alertBox(s) {
    const box = $("alert");
    box.replaceChildren(); box.className = "alert";
    if (!s.recs.length) { box.hidden = true; return; }
    const msgs = [];
    const nextY = s.y + 1;
    if (s.filing === "tax") {
      msgs.push(["info", "確定申告で寄付金控除を申告します", `${nextY}年の確定申告で、${s.y}年の寄付をすべて申告します。ワンストップ特例の申請書は使われません。受領証明書は申告に使うので、なくさないように取っておきましょう。`]);
    } else if (s.over) {
      msgs.push(["warn", `寄付先が${s.groups.size}団体になりました`, `ワンストップ特例は5団体までなので、${s.y}年の分は使えません。${nextY}年の確定申告で、寄付をすべて寄付金控除として申告してください。受領証明書は申告に使います。`]);
    } else if (s.pending.length) {
      if (s.left < 0) msgs.push(["warn", `申請書の期限（${nextY}年1月10日必着）を過ぎました`, `申請書が間に合わなかった寄付があるときは、確定申告で寄付金控除を申告すれば控除を受けられます。そのときは、${s.y}年の寄付をすべて申告します。`]);
      else msgs.push([s.left <= 14 ? "warn" : "todo", `申請書がまだの寄付が${s.pending.length}件あります`, `ワンストップ特例の申請書は、寄付した自治体に${nextY}年1月10日必着です（${s.left === 0 ? "今日が必着の日です" : `あと${s.left}日`}）。郵送なら日数に余裕をもって出しましょう。`]);
    } else {
      msgs.push(["ok", "申請書はすべて出しています", `${s.y}年の寄付は、すべてワンストップ特例の申請書を出した記録があります。`]);
    }
    if (!s.over && s.filing !== "tax" && s.groups.size === LIMIT) {
      msgs.push(["todo", "寄付先が5団体です", "これ以上ほかの自治体に寄付すると、ワンストップ特例は使えなくなります。同じ自治体への寄付なら、数は増えません。"]);
    }
    msgs.forEach(([cls, h, p]) => { const d = el("div", "al " + cls); d.append(el("b", null, h), el("p", null, p)); box.append(d); });
    box.hidden = false;
  }
  function renderBoard(s) {
    $("slotsH").textContent = `${s.y}年の寄付先`;
    $("slotsN").textContent = `${s.groups.size}団体`;
    $("slotsN").className = "slots-n" + (s.over ? " over" : "");
    const names = [...s.groups.values()].map(g => g.name);
    const n = Math.max(LIMIT, names.length);
    const slots = [];
    for (let i = 0; i < n; i++) {
      const d = el("div", "slot" + (i < names.length ? " on" : "") + (i >= LIMIT ? " ex" : ""));
      d.append(el("span", "slot-n", i < names.length ? names[i] : ""));
      slots.push(d);
    }
    $("slots").replaceChildren(...slots);
    $("slots").className = "slots" + (s.over ? " is-over" : "");
    $("board").setAttribute("aria-label", `${s.y}年：寄付先${s.groups.size}団体、合計${yen(s.total)}`);
    $("total").textContent = yen(s.total);
    $("count").textContent = s.recs.length ? `${s.recs.length}件` : "まだありません";
    if (s.cap) {
      const rest = s.cap - s.total;
      $("rest").textContent = rest >= 0 ? `あと${yen(rest)}` : `${yen(-rest)}超え`;
      $("rest").className = rest < 0 ? "over" : "";
      $("restSub").textContent = `目安 ${yen(s.cap)}`;
      $("bar").hidden = false;
      $("barIn").style.width = Math.min(100, Math.round(s.total / s.cap * 100)) + "%";
      $("bar").className = "bar" + (rest < 0 ? " over" : "");
    } else {
      $("rest").textContent = "—"; $("rest").className = "";
      $("restSub").textContent = "目安を入れると、残りがわかります";
      $("bar").hidden = true;
    }
    if (document.activeElement !== $("capIn")) $("capIn").value = s.cap ? String(s.cap) : "";
    $("capErr").textContent = ""; $("capIn").removeAttribute("aria-invalid");
    $("filingL").textContent = `${s.y}年の分で、確定申告をしますか？`;
    document.querySelectorAll("input[name=filing]").forEach(r => { r.checked = r.value === s.filing; });
    $("filingHint").textContent = s.filing === "tax" ? "確定申告をする人は、ワンストップ特例を使えません。確定申告で寄付金控除を申告します。"
      : s.filing === "no" ? "確定申告をしないなら、5団体までワンストップ特例を使えます。"
      : "医療費控除などで確定申告をするなら、ワンストップ特例は使えません。";
    alertBox(s);
  }
  function quickBtn(text, fn) { const b = el("button", "mini", text); b.type = "button"; b.addEventListener("click", fn); return b; }
  function flip(r, field, msg) {
    const snap = snapshot();
    r[field] = !r[field]; save(); flashId = r.id; render();
    toast(msg(r[field]), () => { restore(snap); render(); });
  }
  const shortRec = r => `${md(r.date)}・${yen(r.amt)}`;
  function renderTodo(s) {
    const lists = [];
    const group = (h, sub, recs, btnText, field, msg) => {
      if (!recs.length) return;
      const box = el("div", "td-g");
      const head = el("h3", null, h); head.append(el("span", "td-n", `${recs.length}件`));
      box.append(head);
      if (sub) box.append(el("p", "td-sub", sub));
      const ul = el("ul", "td-list");
      recs.forEach(r => {
        const li = el("li");
        const t = el("div", "td-t"); t.append(el("b", null, muni(r)), el("span", null, shortRec(r) + (r.gift ? `・${r.gift}` : "")));
        li.append(t, quickBtn(btnText, () => flip(r, field, msg)));
        ul.append(li);
      });
      box.append(ul); lists.push(box);
    };
    if (s.oneStop) group("申請書を出す", s.left >= 0 ? `${s.y + 1}年1月10日必着（あと${s.left}日）。寄付ごとに1通です。` : `${s.y + 1}年1月10日の期限を過ぎています。`, s.pending, "出した", "applied",
      on => on ? "申請書を出した、と記録しました。" : "申請書を、まだ出していないことにしました。");
    group("受領証明書がまだ", s.filing === "tax" || s.over ? "確定申告で使います。届いたら取っておきましょう。" : "届いたら、なくさないように取っておきましょう。", s.recs.filter(r => !r.receipt), "届いた", "receipt",
      on => on ? "受領証明書が届いた、と記録しました。" : "受領証明書を、まだ届いていないことにしました。");
    group("返礼品がまだ", "", s.recs.filter(r => r.kind !== NONE && !r.arrived), "届いた", "arrived",
      on => on ? "返礼品が届いた、と記録しました。" : "返礼品を、まだ届いていないことにしました。");
    $("todoLists").replaceChildren(...lists);
    $("todoNone").hidden = !!lists.length;
    $("todo").hidden = !s.recs.length;
  }
  function stamp(r, field, text, on) {
    const b = el("button", "stamp" + (on ? " on" : ""), text); b.type = "button";
    b.setAttribute("aria-pressed", String(on));
    b.addEventListener("click", e => { e.stopPropagation(); flip(r, field, v => `${muni(r)}：${text}を「${v ? "済み" : "まだ"}」にしました。`); });
    return b;
  }
  function card(r, s) {
    const li = el("li", "card");
    if (r.id === flashId) li.classList.add("flash");
    const main = el("button", "card-main"); main.type = "button";
    main.setAttribute("aria-label", `${muni(r)}、${md(r.date)}、${yen(r.amt)}。編集する`);
    const top = el("span", "c-top");
    top.append(el("span", "c-muni", muni(r)), el("span", "c-amt", yen(r.amt)));
    const sub = el("span", "c-sub", md(r.date));
    if (r.kind) sub.append(el("span", "c-kind" + (KINDS.includes(r.kind) ? "" : " own"), r.kind));
    if (r.gift) sub.append(el("span", "c-gift", r.gift));
    main.append(top, sub);
    if (r.note) main.append(el("span", "c-note", r.note));
    main.addEventListener("click", () => openEdit(r.id));
    const row = el("div", "stamps");
    if (r.kind !== NONE) row.append(stamp(r, "arrived", "返礼品", r.arrived));
    row.append(stamp(r, "receipt", "受領証明書", r.receipt));
    if (s.oneStop) row.append(stamp(r, "applied", "申請書", r.applied));
    else row.append(el("span", "stamp-off", s.filing === "tax" ? "申請書：確定申告するので不要" : "申請書：6団体以上なので使えない"));
    li.append(main, row);
    return li;
  }
  function renderList(s) {
    $("listSec").hidden = !st.recs.length;
    $("listH").textContent = `${s.y}年の寄付`;
    $("listN").textContent = s.recs.length ? `${s.recs.length}件` : "";
    const cards = s.recs.map(r => card(r, s));
    if (!cards.length) { const li = el("li", "none", `${s.y}年の寄付はまだありません。「寄付を記録」から追加できます。`); cards.push(li); }
    $("cards").replaceChildren(...cards);
  }
  function renderPicks() {
    const box = $("picks");
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const ok = p => { if (!p || typeof p !== "object" || typeof p.url !== "string" || typeof p.title !== "string" || !p.title.trim()) return false; if (!/^https:\/\//i.test(p.url)) return false; try { return new URL(p.url).protocol === "https:"; } catch (e) { return false; } };
    const list = st.recs.length ? raw.filter(p => ok(p) && p.when === "ふるさと納税").slice(0, 3) : [];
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
  function render() {
    const any = st.recs.length > 0;
    if (!yearsList().includes(year)) year = thisYear;
    const s = summary(year);
    $("empty").hidden = any; $("board").hidden = !any;
    $("sampleBar").hidden = !st.recs.some(r => r.sample);
    renderYears();
    if (any) { renderBoard(s); renderTodo(s); renderList(s); } else { $("todo").hidden = true; $("listSec").hidden = true; }
    renderPicks();
    flashId = null;
  }

  // ---------- 年の設定 ----------
  $("capForm").addEventListener("submit", e => {
    e.preventDefault();
    const v = $("capIn").value.trim();
    const snap = snapshot();
    if (!v) { setYs(year, { cap: 0, capSample: false }); save(); render(); toast("上限の目安を消しました。", () => { restore(snap); render(); }); return; }
    const n = parseYen(v);
    if (!n) { $("capErr").textContent = "金額を数字で入れてください（例：58000）。"; $("capIn").setAttribute("aria-invalid", "true"); $("capIn").focus(); return; }
    setYs(year, { cap: n, capSample: false }); save(); $("capIn").blur(); render();
    toast(`${year}年の上限の目安を${yen(n)}にしました。`, () => { restore(snap); render(); });
  });
  $("capIn").addEventListener("input", () => { $("capErr").textContent = ""; $("capIn").removeAttribute("aria-invalid"); });
  document.querySelectorAll("input[name=filing]").forEach(r => r.addEventListener("change", () => {
    if (!r.checked) return;
    setYs(year, { filing: r.value }); save(); render();
  }));

  // ---------- 記録 ----------
  let editId = null, kindSel = "";
  const kindFc = window.FreeChoice({
    key: CK, set: "kind", label: "返礼品の種類", max: 20, placeholder: "家具、工芸品",
    builtins: () => KINDS.map(k => ({ value: k, label: k })),
    onChange: () => renderKinds(),
    onPick: v => { kindSel = v; renderKinds(); syncKind(); }
  });
  function renderKinds() {
    const chip = v => {
      const l = el("label"); const r = el("input"); r.type = "radio"; r.name = "kind"; r.value = v; r.checked = v === kindSel;
      r.addEventListener("click", () => { if (kindSel === v) { kindSel = ""; r.checked = false; } else kindSel = v; syncKind(); });
      l.append(r, el("span", null, v)); return l;
    };
    const own = kindFc.values();
    const nodes = KINDS.map(chip);
    own.forEach(v => nodes.push(kindFc.wrap(chip(v), v)));
    if (kindSel && !KINDS.includes(kindSel) && !own.includes(kindSel)) nodes.push(chip(kindSel)); // 外した候補でも、この記録の値は出す
    $("kindChips").replaceChildren(...nodes, kindFc.root);
  }
  function syncKind() {
    const none = kindSel === NONE;
    $("giftF").hidden = none; $("arrivedL").hidden = none;
  }
  (function fillPrefs() {
    const o = [el("option", null, "選んでください")]; o[0].value = "";
    PREFS.forEach(p => { const x = el("option", null, p); x.value = p; o.push(x); });
    $("fPref").replaceChildren(...o);
  })();
  function renderMuniChips() {
    const seen = new Set(), list = [];
    st.recs.slice().sort((a, b) => a.date < b.date ? 1 : -1).forEach(r => { const k = mkey(r); if (!seen.has(k)) { seen.add(k); list.push(r); } });
    const box = $("muniChips");
    if (!list.length) { box.hidden = true; box.replaceChildren(); return; }
    box.hidden = false;
    box.replaceChildren(el("small", null, "前に寄付した自治体"), ...list.slice(0, 8).map(r => quickBtn(muni(r), () => { $("fPref").value = r.pref; $("fCity").value = r.city; clearErr(); countNote(); })));
  }
  function countNote() {
    const p = $("countNote"); p.textContent = ""; p.className = "count-note";
    const pref = $("fPref").value, date = $("fDate").value;
    if (!pref || !isYmd(date)) return;
    const y = Number(date.slice(0, 4));
    const k = norm(pref) + "|" + norm(str($("fCity").value, 20));
    const keys = new Set(st.recs.filter(r => r.id !== editId && yearOf(r) === y).map(mkey));
    if (keys.has(k)) { p.textContent = `${y}年にも寄付した自治体です。寄付先の数は増えません（申請書は寄付ごとに出します）。`; return; }
    const n = keys.size + 1;
    if (n > LIMIT) { p.textContent = `この寄付で、${y}年の寄付先は${n}団体になります。ワンストップ特例は5団体までなので、確定申告が必要になります。`; p.className = "count-note warn"; }
    else p.textContent = `この寄付で、${y}年の寄付先は${n}団体です（ワンストップ特例は5団体まで）。`;
  }
  ["fPref", "fCity", "fDate"].forEach(k => $(k).addEventListener("input", countNote));
  $("fPref").addEventListener("change", countNote);
  function clearErr() { $("fErr").textContent = ""; ["fPref", "fDate", "fAmt"].forEach(k => $(k).removeAttribute("aria-invalid")); }
  ["fPref", "fDate", "fAmt", "fCity"].forEach(k => $(k).addEventListener("input", clearErr));
  function openEdit(id) {
    editId = id || null;
    const r = id ? st.recs.find(x => x.id === id) : null;
    $("eH").textContent = r ? "記録を編集" : "寄付を記録";
    $("fPref").value = r ? r.pref : ""; $("fCity").value = r ? r.city : "";
    $("fDate").value = r ? r.date : (year < thisYear ? `${year}-12-31` : today); $("fDate").max = today;
    $("fAmt").value = r ? String(r.amt) : ""; $("fGift").value = r ? r.gift : ""; $("fNote").value = r ? r.note : "";
    $("fArrived").checked = !!(r && r.arrived); $("fReceipt").checked = !!(r && r.receipt); $("fApplied").checked = !!(r && r.applied);
    kindSel = r ? r.kind : ""; kindFc.close(); renderKinds(); syncKind(); renderMuniChips();
    $("eDel").hidden = !r;
    clearErr(); countNote();
    $("edit").showModal();
    $("fPref").focus();
  }
  $("addBtn").addEventListener("click", () => openEdit(null));
  $("eCancel").addEventListener("click", () => $("edit").close());
  function fail(id, msg) { $("fErr").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); }
  $("form").addEventListener("submit", e => {
    e.preventDefault();
    const pref = $("fPref").value;
    if (!PREFS.includes(pref)) return fail("fPref", "寄付した自治体の都道府県を選んでください。");
    const date = $("fDate").value;
    if (!isYmd(date)) return fail("fDate", "寄付した日を入れてください。");
    if (date > today) return fail("fDate", "寄付した日は、今日までの日付にしてください。");
    const amt = parseYen($("fAmt").value);
    if (!amt) return fail("fAmt", "金額を数字で入れてください（例：10000）。");
    const y = Number(date.slice(0, 4));
    const before = summary(y).groups.size;
    const snap = snapshot();
    const old = editId ? st.recs.find(x => x.id === editId) : null;
    const rec = cleanRec({ id: editId || uid(), pref, city: $("fCity").value, date, amt, kind: kindSel, gift: $("fGift").value,
      arrived: $("fArrived").checked, receipt: $("fReceipt").checked, applied: $("fApplied").checked, note: $("fNote").value, sample: old ? old.sample : false });
    if (old) st.recs[st.recs.indexOf(old)] = rec; else st.recs.push(rec);
    save(); flashId = rec.id; year = y;
    $("edit").close();
    render();
    const after = summary(y).groups.size;
    let msg = old ? "更新しました。" : `${muni(rec)}への寄付（${yen(amt)}）を記録しました。`;
    if (after > LIMIT && before <= LIMIT) msg += `${y}年の寄付先が${after}団体になり、ワンストップ特例は使えなくなりました。`;
    toast(msg, () => { restore(snap); render(); });
  });
  $("eDel").addEventListener("click", () => {
    const r = st.recs.find(x => x.id === editId); if (!r) return;
    const snap = snapshot(); st.recs = st.recs.filter(x => x !== r); save();
    $("edit").close(); render();
    toast(`${muni(r)}（${md(r.date)}）の記録を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot();
    const b = n => addDays(today, -n);
    [
      { pref: "山形県", city: "寒河江市", date: b(160), amt: 15000, kind: "果物", gift: "さくらんぼ 700g", arrived: true, receipt: true, applied: true },
      { pref: "北海道", city: "紋別市", date: b(120), amt: 12000, kind: "魚介", gift: "ほたて 1kg", arrived: true, receipt: true, applied: false },
      { pref: "宮崎県", city: "都城市", date: b(40), amt: 20000, kind: "お肉", gift: "豚肉の詰め合わせ 4kg", arrived: true, receipt: false, applied: false },
      { pref: "北海道", city: "紋別市", date: b(9), amt: 10000, kind: "魚介", gift: "いくら しょうゆ漬け 500g", arrived: false, receipt: false, applied: false }
    ].forEach(x => st.recs.push(cleanRec(Object.assign({}, x, { id: uid(), sample: true }))));
    const y = Number(b(9).slice(0, 4));
    if (!ys(y).cap) setYs(y, { cap: 70000, capSample: true });
    year = y;
    save(); render();
    toast("例を追加しました。「やること」に、申請書がまだの寄付が並びます。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    st.recs = st.recs.filter(r => !r.sample);
    Object.keys(st.years).forEach(k => { if (st.years[k].capSample) st.years[k] = Object.assign({}, st.years[k], { cap: 0, capSample: false }); });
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
    const blob = new Blob([JSON.stringify({ app: "furusato", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `furusato-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "furusato") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.recs.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.recs.length && !confirm(`今の記録を、ファイルの${data.recs.length}件と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && Array.isArray(custom.kind)) { try { localStorage.setItem(CK, JSON.stringify({ kind: custom.kind.filter(v => typeof v === "string").slice(0, 60) })); } catch (e) {} }
    renderKinds(); render();
    $("moveMsg").textContent = `${data.recs.length}件を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} renderKinds(); render(); });
  });

  renderKinds();
  render();
})();
