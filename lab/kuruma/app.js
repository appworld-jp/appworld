// 車のメンテ帳 — オイル・タイヤ・点検などの記録と、次の目安（距離か日付、使う人が決める）。給油は扱わない（給油ノートがある）。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-kuruma-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const isYmd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(parseYmd(s)) === s;
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const addMonths = (s, n) => { const d = parseYmd(s); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(day, last)); return ymd(d); };
  const days = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);
  const WD = "日月火水木金土";
  const fullDate = s => { const d = parseYmd(s); return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`; };
  const md = s => { const d = parseYmd(s); return `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`; };
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const num = s => { const t = String(s).normalize("NFKC").replace(/[,，\s円kmＫｍ]/gi, ""); return /^\d+$/.test(t) ? Number(t) : NaN; };
  const intIn = (v, lo, hi) => typeof v === "number" && isFinite(v) && v >= lo && v <= hi ? Math.round(v) : null;
  const km = n => `${n.toLocaleString("ja-JP")}km`;
  const yen = n => `${n.toLocaleString("ja-JP")}円`;
  let today = ymd(new Date());

  const KINDS = ["オイル交換", "オイルエレメント交換", "冬タイヤへ履き替え", "夏タイヤへ履き替え", "タイヤ交換", "タイヤローテーション", "12か月点検", "車検", "バッテリー交換", "ワイパー交換", "エアコンフィルター交換", "ブレーキパッド交換", "洗車・コーティング"];
  // 履き替えは、次にやるのが反対側の履き替え
  const PAIR = { "冬タイヤへ履き替え": "夏タイヤへ履き替え", "夏タイヤへ履き替え": "冬タイヤへ履き替え" };
  const MAXKM = 2000000;

  // ---------- 保存 ----------
  function cleanCar(c) {
    if (!c || typeof c !== "object") return null;
    const name = str(c.name, 20); if (!name) return null;
    return { id: str(c.id, 24) || uid(), name, odo: intIn(c.odo, 0, MAXKM), odoDate: isYmd(c.odoDate) ? c.odoDate : "", sample: c.sample === true };
  }
  function cleanRec(r, cars) {
    if (!r || typeof r !== "object" || !cars.some(c => c.id === r.car)) return null;
    const kind = str(r.kind, 20); if (!kind || !isYmd(r.date)) return null;
    const k = intIn(r.km, 0, MAXKM);
    const nk = k != null ? intIn(r.nextKm, k + 1, MAXKM * 2) : null;
    return { id: str(r.id, 24) || uid(), car: r.car, kind, date: r.date, km: k, cost: intIn(r.cost, 0, 99999999), shop: str(r.shop, 20), note: str(r.note, 60),
      nextKm: nk, nextDate: isYmd(r.nextDate) && r.nextDate > r.date ? r.nextDate : "" };
  }
  function clean(raw) {
    const cars = Array.isArray(raw && raw.cars) ? raw.cars.slice(0, 10).map(cleanCar).filter(Boolean) : [];
    const recs = Array.isArray(raw && raw.recs) ? raw.recs.slice(0, 2000).map(r => cleanRec(r, cars)).filter(Boolean) : [];
    const cur = raw && typeof raw.cur === "string" && cars.some(c => c.id === raw.cur) ? raw.cur : (cars[0] ? cars[0].id : "");
    const prefs = {};
    if (raw && raw.prefs && typeof raw.prefs === "object") cars.forEach(c => {
      const p = raw.prefs[c.id]; if (!p || typeof p !== "object") return;
      const o = {}; Object.keys(p).slice(0, 80).forEach(k => { const v = p[k]; if (!v || typeof v !== "object") return; const a = intIn(v.km, 1, MAXKM), b = intIn(v.days, 1, 3700); if (a || b) o[str(k, 20)] = { km: a, days: b }; });
      prefs[c.id] = o;
    });
    return { cars, recs, cur, prefs };
  }
  let st = { cars: [], recs: [], cur: "", prefs: {} };
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast("保存できませんでした。ブラウザの設定で、サイトのデータの保存を許可してください。"); } }
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)); save(); };
  const curCar = () => st.cars.find(c => c.id === st.cur) || null;
  const recsOf = c => st.recs.filter(r => r.car === c.id);

  // ---------- 計算 ----------
  function odoOf(c) {
    let m = c.odo != null ? c.odo : null;
    recsOf(c).forEach(r => { if (r.km != null && (m == null || r.km > m)) m = r.km; });
    return m;
  }
  // 1日あたりに走る距離（記録が30日以上あるときだけ）
  function paceOf(c) {
    const pts = recsOf(c).filter(r => r.km != null).map(r => ({ d: r.date, k: r.km }));
    if (c.odo != null && c.odoDate) pts.push({ d: c.odoDate, k: c.odo });
    if (pts.length < 2) return null;
    pts.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.k - b.k);
    const a = pts[0], b = pts[pts.length - 1], span = days(a.d, b.d);
    if (span < 30 || b.k <= a.k) return null;
    return (b.k - a.k) / span;
  }
  function superseded(r, list) {
    const idx = list.indexOf(r);
    return list.some((x, i) => x !== r && (x.kind === r.kind || x.kind === PAIR[r.kind]) && (x.date > r.date || (x.date === r.date && i > idx)));
  }
  function dues(c) {
    const list = recsOf(c), odo = odoOf(c), pace = paceOf(c);
    return list.filter(r => (r.nextKm != null || r.nextDate) && !superseded(r, list)).map(r => {
      const kmLeft = r.nextKm != null && odo != null ? r.nextKm - odo : null;
      const dLeft = r.nextDate ? days(today, r.nextDate) : null;
      const est = kmLeft != null && pace ? Math.round(kmLeft / pace) : null;
      const over = (kmLeft != null && kmLeft <= 0) || (dLeft != null && dLeft < 0);
      const soon = !over && ((kmLeft != null && kmLeft <= 500) || (dLeft != null && dLeft <= 30) || (est != null && est <= 30));
      const score = Math.min(dLeft != null ? dLeft : Infinity, est != null ? est : kmLeft != null ? kmLeft / 30 : Infinity, over ? -1e6 : Infinity);
      return { r, kmLeft, dLeft, est, over, soon, score, label: PAIR[r.kind] || r.kind };
    }).sort((a, b) => a.score - b.score);
  }

  // ---------- 表示 ----------
  function renderCars() {
    const nav = $("cars");
    const nodes = st.cars.map(c => {
      const b = el("button", "car-t", c.name); b.type = "button";
      b.setAttribute("aria-pressed", String(c.id === st.cur));
      b.addEventListener("click", () => { st.cur = c.id; save(); closeOdo(); render(); });
      return b;
    });
    const add = el("button", "car-t plus", "＋ 車"); add.type = "button";
    add.addEventListener("click", () => openCar(null));
    nav.replaceChildren(...nodes, add);
  }
  function renderMeter(c) {
    $("carName").textContent = c.name;
    const o = odoOf(c);
    const odo = $("odo"); odo.replaceChildren();
    if (o == null) { odo.append(el("span", "odo-none", "走行距離は未入力")); $("odoSub").textContent = "入れると、距離で決めた目安まであと何kmかわかります。"; }
    else {
      const digits = String(o).padStart(6, "0");
      const box = el("span", "digits"); box.setAttribute("aria-label", km(o));
      [...digits].forEach((d, i) => box.append(el("span", "dg" + (i < digits.length - String(o).length ? " lead0" : ""), d)));
      odo.append(box, el("span", "odo-u", "km"));
      const p = paceOf(c);
      const by = c.odoDate && c.odo === o ? `${md(c.odoDate)}に更新` : "記録の距離から";
      $("odoSub").textContent = by + (p ? `・1か月に約${km(Math.round(p * 30))}` : "");
    }
  }
  function renderDues(c) {
    const ds = dues(c);
    $("dueEmpty").hidden = !!ds.length;
    $("dueList").replaceChildren(...ds.map(d => {
      const r = d.r;
      const li = el("li", "stk" + (d.over ? " over" : d.soon ? " soon" : ""));
      const band = el("p", "stk-band");
      band.append(el("span", null, "次回"), el("b", null, d.label));
      const body = el("div", "stk-body");
      if (r.nextKm != null) {
        const line = el("p", "stk-line");
        line.append(el("b", "stk-big", km(r.nextKm)));
        if (d.kmLeft != null) line.append(el("span", "stk-left" + (d.kmLeft <= 0 ? " bad" : d.kmLeft <= 500 || (d.est != null && d.est <= 30) ? " warn" : ""), d.kmLeft > 0 ? `あと${km(d.kmLeft)}` + (d.est != null ? `（いまのペースで約${d.est < 60 ? d.est + "日" : Math.round(d.est / 30) + "か月"}）` : "") : `${km(-d.kmLeft)}過ぎています`));
        else line.append(el("span", "stk-left", "いまの距離を入れると残りが出ます"));
        body.append(line);
      }
      if (r.nextDate) {
        const line = el("p", "stk-line");
        line.append(el("b", "stk-big", fullDate(r.nextDate)));
        line.append(el("span", "stk-left" + (d.dLeft < 0 ? " bad" : d.dLeft <= 30 ? " warn" : ""), d.dLeft > 0 ? `あと${d.dLeft}日` : d.dLeft === 0 ? "今日です" : `${-d.dLeft}日過ぎています`));
        body.append(line);
      }
      body.append(el("p", "stk-prev", `前回 ${fullDate(r.date)}` + (r.km != null ? `・${km(r.km)}` : "") + (d.label !== r.kind ? `（${r.kind}）` : "")));
      const acts = el("div", "stk-acts");
      const done = el("button", "btn small", "やったので記録"); done.type = "button";
      done.setAttribute("aria-label", `${d.label}をやったので記録する`);
      done.addEventListener("click", () => openRec(null, d.label));
      const ed = el("button", "link", "前回の記録を見る"); ed.type = "button";
      ed.addEventListener("click", () => openRec(r));
      acts.append(done, ed);
      li.append(band, body, acts);
      return li;
    }));
  }
  function renderLog(c) {
    const list = recsOf(c).slice().sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : (b.km || 0) - (a.km || 0));
    $("logEmpty").hidden = !!list.length;
    const years = new Map();
    list.forEach(r => { const y = r.date.slice(0, 4); if (!years.has(y)) years.set(y, []); years.get(y).push(r); });
    const nodes = [];
    years.forEach((rs, y) => {
      const sec = el("div", "yr");
      const total = rs.reduce((a, r) => a + (r.cost || 0), 0);
      const h = el("h3", "yr-h"); h.append(el("span", null, `${y}年`), el("small", null, `${rs.length}件` + (total ? `・合計 ${yen(total)}` : "")));
      const ul = el("ul", "log");
      rs.forEach(r => {
        const li = el("li");
        const b = el("button", "lg"); b.type = "button";
        b.setAttribute("aria-label", `${md(r.date)}の${r.kind}を直す`);
        const d = parseYmd(r.date);
        const dt = el("span", "lg-d"); dt.append(el("b", null, `${d.getMonth() + 1}/${d.getDate()}`));
        const mid = el("span", "lg-m");
        mid.append(el("b", null, r.kind));
        const sub = [r.km != null ? km(r.km) : "", r.shop, r.note].filter(Boolean).join("・");
        if (sub) mid.append(el("small", null, sub));
        b.append(dt, mid, el("span", "lg-c", r.cost != null ? yen(r.cost) : ""));
        b.addEventListener("click", () => openRec(r));
        li.append(b); ul.append(li);
      });
      sec.append(h, ul); nodes.push(sec);
    });
    $("logList").replaceChildren(...nodes);
  }
  function renderPicks(c) {
    const box = $("picks");
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const ok = p => { if (!p || typeof p !== "object" || typeof p.url !== "string" || typeof p.title !== "string" || !p.title.trim()) return false; if (!/^https:\/\//i.test(p.url)) return false; try { return new URL(p.url).protocol === "https:"; } catch (x) { return false; } };
    const rs = c ? recsOf(c) : [];
    const kinds = rs.map(r => same(r.kind));
    const match = p => { const w = same(p.when); if (!w) return false; if (w === same("カー用品")) return true; return w.length >= 2 && kinds.some(k => k.includes(w)); };
    const list = rs.length ? raw.filter(p => ok(p) && typeof p.when === "string" && match(p)).slice(0, 3) : [];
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
    today = ymd(new Date());
    const c = curCar();
    $("empty").hidden = !!c;
    $("carView").hidden = !c;
    $("sampleBar").hidden = !st.cars.some(x => x.sample);
    if (!c) { renderPicks(null); return; }
    renderCars(); renderMeter(c); renderDues(c); renderLog(c); renderPicks(c);
  }

  // ---------- はじめる・車 ----------
  function fail(errId, inputId, msg) { $(errId).textContent = msg; const i = inputId && $(inputId); if (i) { i.setAttribute("aria-invalid", "true"); i.focus(); } }
  ["startName", "startOdo", "odoIn", "rDate", "rKm", "rCost", "rNextKm", "rNextDate", "cName", "cOdo"].forEach(id => $(id).addEventListener("input", () => { $(id).removeAttribute("aria-invalid"); }));
  const readOdo = (id, errId) => { const v = $(id).value.trim(); if (!v) return null; const n = num(v); if (isNaN(n) || n > MAXKM) { fail(errId, id, "走行距離は、kmの数字で入れてください（例：42800）。"); return undefined; } return n; };
  $("startForm").addEventListener("submit", ev => {
    ev.preventDefault();
    const name = str($("startName").value, 20);
    if (!name) return fail("startErr", "startName", "車の呼び名を入れてください。");
    const o = readOdo("startOdo", "startErr"); if (o === undefined) return;
    const c = { id: uid(), name, odo: o, odoDate: o != null ? today : "", sample: false };
    st.cars.push(c); st.cur = c.id; save();
    $("startName").value = ""; $("startOdo").value = ""; $("startErr").textContent = "";
    render(); $("addBtn").focus();
  });
  let editCar = null;
  function openCar(c) {
    editCar = c;
    $("cH").textContent = c ? "車の名前を直す" : "車を追加";
    $("cName").value = c ? c.name : ""; $("cOdo").value = c && c.odo != null ? String(c.odo) : "";
    $("cDel").hidden = !c; $("cErr").textContent = "";
    $("cDlg").showModal(); $("cName").focus();
  }
  $("cForm").addEventListener("submit", ev => {
    ev.preventDefault();
    const name = str($("cName").value, 20);
    if (!name) return fail("cErr", "cName", "車の呼び名を入れてください。");
    const o = readOdo("cOdo", "cErr"); if (o === undefined) return;
    if (editCar) { if (o !== editCar.odo) { editCar.odo = o; editCar.odoDate = o != null ? today : ""; } editCar.name = name; }
    else { const c = { id: uid(), name, odo: o, odoDate: o != null ? today : "", sample: false }; st.cars.push(c); st.cur = c.id; }
    save(); $("cDlg").close(); render();
  });
  $("carEdit").addEventListener("click", () => { const c = curCar(); if (c) openCar(c); });
  $("cCancel").addEventListener("click", () => $("cDlg").close());
  $("cDel").addEventListener("click", () => {
    if (!editCar) return;
    const n = recsOf(editCar).length;
    if (!confirm(`「${editCar.name}」と記録${n}件を消しますか？`)) return;
    const snap = snapshot(), nm = editCar.name;
    st.recs = st.recs.filter(r => r.car !== editCar.id); st.cars = st.cars.filter(c => c !== editCar); delete st.prefs[editCar.id];
    st.cur = st.cars[0] ? st.cars[0].id : ""; save(); $("cDlg").close(); render();
    toast(`「${nm}」を消しました。`, () => { restore(snap); render(); });
  });

  // 走行距離の更新
  function closeOdo() { $("odoForm").hidden = true; $("odoBtn").hidden = false; }
  $("odoBtn").addEventListener("click", () => { const c = curCar(); $("odoForm").hidden = false; $("odoBtn").hidden = true; $("odoErr").textContent = ""; $("odoIn").value = ""; $("odoIn").placeholder = c && odoOf(c) != null ? String(odoOf(c)) : "45210"; $("odoIn").focus(); });
  $("odoCancel").addEventListener("click", () => { closeOdo(); $("odoBtn").focus(); });
  $("odoForm").addEventListener("submit", ev => {
    ev.preventDefault();
    const c = curCar(); if (!c) return;
    const o = readOdo("odoIn", "odoErr"); if (o === undefined) return;
    if (o == null) return fail("odoErr", "odoIn", "いまの走行距離を入れてください。");
    const maxRec = recsOf(c).reduce((m, r) => r.km != null && r.km > m ? r.km : m, -1);
    if (o < maxRec) return fail("odoErr", "odoIn", `記録にある距離（${km(maxRec)}）より少なくなっています。数字を確かめてください。`);
    const snap = snapshot();
    c.odo = o; c.odoDate = today; save(); closeOdo(); render();
    toast(`走行距離を${km(o)}にしました。`, () => { restore(snap); render(); });
  });

  // ---------- 記録 ----------
  let editRec = null, kindSel = "オイル交換", quickM = null;
  const kindFc = window.FreeChoice({
    key: CK, set: "kind", label: "やったこと", max: 20, placeholder: "スタッドレスの点検",
    builtins: () => KINDS.map(k => ({ value: k, label: k })),
    onChange: () => renderKinds(),
    onPick: v => { pickKind(v); renderKinds(); }
  });
  function renderKinds() {
    const chip = v => {
      const l = el("label", "chip"); const r = el("input"); r.type = "radio"; r.name = "kind"; r.value = v; r.checked = v === kindSel;
      r.addEventListener("change", () => pickKind(v));
      l.append(r, el("span", null, v)); return l;
    };
    const own = kindFc.values();
    const nodes = KINDS.map(chip);
    own.forEach(v => nodes.push(kindFc.wrap(chip(v), v)));
    if (kindSel && !KINDS.includes(kindSel) && !own.includes(kindSel)) nodes.push(chip(kindSel));
    $("kindChips").replaceChildren(...nodes, kindFc.root);
  }
  // 自分で前に入れた間隔を、新しい記録に入れておく
  function pickKind(v) {
    kindSel = v;
    if (editRec) return;
    const c = curCar(); const p = c && st.prefs[c.id] && st.prefs[c.id][v];
    $("rNextKm").value = p && p.km ? String(p.km) : "";
    quickM = null;
    $("rNextDate").value = p && p.days && isYmd($("rDate").value) ? addDays($("rDate").value, p.days) : "";
    $("nextNote").textContent = p ? "前回と同じ間隔を入れました。変えてもかまいません。" : "";
  }
  [["3か月", 3], ["6か月", 6], ["1年", 12], ["2年", 24]].forEach(([t, m]) => {
    const b = el("button", "qk", `${t}後`); b.type = "button";
    b.addEventListener("click", () => {
      const base = isYmd($("rDate").value) ? $("rDate").value : today;
      quickM = m; $("rNextDate").value = addMonths(base, m); $("rNextDate").removeAttribute("aria-invalid");
    });
    $("quick").append(b);
  });
  $("rNextDate").addEventListener("input", () => { quickM = null; });
  $("rDate").addEventListener("change", () => { if (quickM && isYmd($("rDate").value)) $("rNextDate").value = addMonths($("rDate").value, quickM); });
  function openRec(r, kind) {
    const c = curCar(); if (!c) return;
    editRec = r || null; quickM = null;
    $("rH").textContent = r ? "記録を直す" : "記録する";
    $("rDate").value = r ? r.date : today;
    $("rKm").value = r && r.km != null ? String(r.km) : "";
    const o = odoOf(c); $("rKm").placeholder = o != null ? String(o) : "45210";
    $("rCost").value = r && r.cost != null ? String(r.cost) : "";
    $("rShop").value = r ? r.shop : "";
    $("rNote").value = r ? r.note : "";
    $("rNextKm").value = r && r.nextKm != null && r.km != null ? String(r.nextKm - r.km) : "";
    $("rNextDate").value = r ? r.nextDate : "";
    $("nextNote").textContent = "";
    $("rDel").hidden = !r; $("rErr").textContent = "";
    $("shops").replaceChildren(...[...new Set(st.recs.map(x => x.shop).filter(Boolean))].slice(0, 30).map(s => { const o2 = el("option"); o2.value = s; return o2; }));
    kindFc.close();
    kindSel = r ? r.kind : kind || kindSel || "オイル交換";
    if (!r) pickKind(kindSel);
    renderKinds();
    $("rDlg").showModal();
    const first = $("kindChips").querySelector("input:checked");
    if (first) first.focus();
  }
  $("addBtn").addEventListener("click", () => openRec(null));
  $("rCancel").addEventListener("click", () => $("rDlg").close());
  $("rForm").addEventListener("submit", ev => {
    ev.preventDefault();
    const c = curCar(); if (!c) return;
    if (!kindSel) return fail("rErr", null, "やったことを選んでください。");
    const date = $("rDate").value;
    if (!isYmd(date)) return fail("rErr", "rDate", "日付を選んでください。");
    if (date > today) return fail("rErr", "rDate", "まだ来ていない日です。やった日を選んでください。");
    const kv = $("rKm").value.trim(); const k = kv ? num(kv) : null;
    if (kv && (isNaN(k) || k > MAXKM)) return fail("rErr", "rKm", "走行距離は、kmの数字で入れてください（例：45210）。");
    const cv = $("rCost").value.trim(); const cost = cv ? num(cv) : null;
    if (cv && (isNaN(cost) || cost > 99999999)) return fail("rErr", "rCost", "費用は、円の数字で入れてください（例：4800）。");
    const nv = $("rNextKm").value.trim(); const nk = nv ? num(nv) : null;
    if (nv && (isNaN(nk) || nk < 1 || nk > MAXKM)) return fail("rErr", "rNextKm", "次の目安の距離は、kmの数字で入れてください（例：5000）。");
    if (nk != null && k == null) return fail("rErr", "rKm", "距離で目安を決めるときは、このときの走行距離も入れてください。");
    const nd = $("rNextDate").value;
    if (nd && !isYmd(nd)) return fail("rErr", "rNextDate", "次の目安の日付を選び直してください。");
    if (nd && nd <= date) return fail("rErr", "rNextDate", "次の目安の日付は、やった日より後にしてください。");
    const snap = snapshot();
    const rec = { id: editRec ? editRec.id : uid(), car: c.id, kind: kindSel, date, km: k, cost, shop: str($("rShop").value, 20), note: str($("rNote").value, 60), nextKm: nk != null ? k + nk : null, nextDate: nd || "" };
    if (editRec) { const i = st.recs.indexOf(editRec); st.recs[i] = rec; } else st.recs.push(rec);
    if (nk != null || nd) { const p = st.prefs[c.id] || (st.prefs[c.id] = {}); p[kindSel] = { km: nk, days: nd ? days(date, nd) : null }; }
    save(); $("rDlg").close(); render();
    toast(editRec ? "記録を直しました。" : `${kindSel}を記録しました。`, () => { restore(snap); render(); });
  });
  $("rDel").addEventListener("click", () => {
    if (!editRec) return;
    const snap = snapshot(), nm = editRec.kind;
    st.recs = st.recs.filter(r => r !== editRec); save(); $("rDlg").close(); render();
    toast(`${nm}の記録を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const id = uid();
    const d = n => addDays(today, -n);
    const raw = { cars: [...st.cars, { id, name: "例：白いミニバン", odo: 45210, odoDate: today, sample: true }], cur: id, prefs: st.prefs,
      recs: [...st.recs,
        { car: id, kind: "オイル交換", date: d(140), km: 40100, cost: 4800, shop: "駅前のスタンド", note: "0W-20", nextKm: 45100, nextDate: addMonths(d(140), 6) },
        { car: id, kind: "冬タイヤへ履き替え", date: d(12), km: 44950, cost: 2200, shop: "近所のタイヤ店", note: "夏タイヤは物置に保管", nextDate: addMonths(d(12), 4) },
        { car: id, kind: "12か月点検", date: d(300), km: 36800, cost: 16500, shop: "ディーラー", nextDate: addMonths(d(300), 12) },
        { car: id, kind: "ワイパー交換", date: d(400), km: 33900, cost: 1980 }] };
    st = clean(raw);
    st.cars.forEach(c => { if (c.id === id) c.sample = true; });
    save(); render();
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    const ids = st.cars.filter(c => c.sample).map(c => c.id);
    st.recs = st.recs.filter(r => !ids.includes(r.car)); st.cars = st.cars.filter(c => !c.sample); ids.forEach(i => delete st.prefs[i]);
    st.cur = st.cars[0] ? st.cars[0].id : ""; save(); render();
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
    const blob = new Blob([JSON.stringify({ app: "kuruma", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `kuruma-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "kuruma") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.cars.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.cars.length && !confirm(`今の記録を、ファイルの車${data.cars.length}台・記録${data.recs.length}件と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && Array.isArray(custom.kind)) { try { localStorage.setItem(CK, JSON.stringify({ kind: custom.kind.filter(v => typeof v === "string").slice(0, 60) })); } catch (e) {} }
    renderKinds(); render();
    $("moveMsg").textContent = `車${data.cars.length}台・記録${data.recs.length}件を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} renderKinds(); render(); });
  });

  document.addEventListener("visibilitychange", () => { if (!document.hidden && ymd(new Date()) !== today) render(); });
  renderKinds();
  render();
})();
