// 初売り・福袋の予算帳 — 欲しい物を予算と並べ、超えたら欲しさの低い物から見送り候補を出す。買った値段を入れると残りがわかる。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-hatsuuri-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const isYmd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseYmd(s));
  const now = new Date();
  const today = ymd(now);
  const WD = "日月火水木金土";
  const md = s => { const d = parseYmd(s); return `${d.getMonth() + 1}月${d.getDate()}日`; };
  const mdw = s => `${md(s)}（${WD[parseYmd(s).getDay()]}）`;
  const yen = n => `${Math.round(n).toLocaleString("ja-JP")}円`;
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const MAXY = 99999999;
  function parseYen(s) {
    const t = String(s || "").normalize("NFKC").replace(/[,，、\s円¥￥]/g, "");
    if (!/^\d+$/.test(t)) return null;
    const n = Number(t); return n > 0 && n <= MAXY ? n : null;
  }
  const okInt = v => Number.isInteger(v) && v > 0 && v <= MAXY;

  // 今の時期の「年末年始」：7月以降なら翌年のお正月
  const NY = now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear();
  const DATE_CHIPS = [`${NY - 1}-12-26`, `${NY - 1}-12-31`, `${NY}-01-01`, `${NY}-01-02`, `${NY}-01-03`];
  const dayNote = s => { const d = parseYmd(s); const m = d.getMonth() + 1, n = d.getDate(); return m === 1 && n === 1 ? "元日" : m === 12 && n === 31 ? "大みそか" : ""; };

  const KINDS = ["福袋", "初売り", "年末セール", "ネットのセール"];
  const WANT = { 3: { mark: "◎", text: "絶対ほしい" }, 2: { mark: "○", text: "できれば" }, 1: { mark: "△", text: "安ければ" } };

  // ---------- 保存 ----------
  function cleanItem(r) {
    if (!r || typeof r !== "object") return null;
    const name = str(r.name, 30);
    if (!name || !okInt(r.price)) return null;
    const state = r.state === "bought" || r.state === "skip" ? r.state : "plan";
    return {
      id: str(r.id, 24) || uid(), name, shop: str(r.shop, 20), kind: str(r.kind, 20), price: r.price,
      want: [1, 2, 3].includes(r.want) ? r.want : 2, date: isYmd(r.date) ? r.date : "", memo: str(r.memo, 40),
      state, paid: state === "bought" ? (Number.isInteger(r.paid) && r.paid >= 0 && r.paid <= MAXY ? r.paid : r.price) : 0,
      added: Number.isFinite(r.added) ? r.added : Date.now(), sample: r.sample === true
    };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.items)) return null;
    return { v: 1, budget: okInt(raw.budget) ? raw.budget : 0, items: raw.items.slice(0, 1000).map(cleanItem).filter(Boolean) };
  }
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = { v: 1, budget: 0, items: [] };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || { v: 1, budget: 0, items: [] }; save(); };
  const find = id => st.items.find(x => x.id === id);

  // ---------- 計算 ----------
  const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0);
  function totals() {
    const plan = st.items.filter(x => x.state === "plan"), bought = st.items.filter(x => x.state === "bought"), skip = st.items.filter(x => x.state === "skip");
    const paid = sum(bought, x => x.paid), planned = sum(plan, x => x.price), saved = sum(skip, x => x.price);
    const diff = st.budget ? st.budget - paid - planned : null;
    return { plan, bought, skip, paid, planned, saved, diff, left: st.budget ? st.budget - paid : null, cheaper: sum(bought, x => x.price - x.paid) };
  }
  // 予算を超えた分を、欲しさの低い物から埋める。同じ欲しさの中では、足りない額を1つで埋められる一番安い物、なければ一番高い物。
  // 「絶対ほしい」は候補にしない。
  function cutPlan(t) {
    let need = -t.diff; const picks = [];
    for (const w of [1, 2]) {
      const pool = t.plan.filter(x => x.want === w).slice();
      while (need > 0 && pool.length) {
        const enough = pool.filter(x => x.price >= need).sort((a, b) => a.price - b.price);
        const x = enough.length ? enough[0] : pool.slice().sort((a, b) => b.price - a.price)[0];
        picks.push(x); need -= x.price; pool.splice(pool.indexOf(x), 1);
      }
    }
    return { picks, rest: Math.max(0, need) };
  }

  // ---------- 表示 ----------
  let tab = "want", flashId = null;
  document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => setTab(b.dataset.tab)));
  function setTab(t) { tab = t; document.querySelectorAll(".tab").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.tab === t))); render(); }

  const whenText = r => r.date ? mdw(r.date) : "日付未定";
  function row(r, opt) {
    opt = opt || {};
    const li = el("li", "w" + r.want + (r.state !== "plan" ? " " + r.state : ""));
    const b = el("button", "it"); b.type = "button";
    const nm = el("span", "nm");
    nm.append(el("span", "mk w" + r.want, WANT[r.want].mark), el("span", "nt", r.name));
    const meta = [r.shop, opt.noDate ? "" : whenText(r), r.kind].filter(Boolean).join("・");
    const pr = el("span", "pr");
    if (r.state === "bought") { pr.textContent = yen(r.paid); if (r.paid !== r.price) pr.append(el("s", null, yen(r.price))); }
    else pr.textContent = (r.state === "plan" ? "約" : "") + yen(r.price);
    b.append(nm, pr, el("span", "meta", meta || "店・日付は未入力"));
    if (opt.badge) b.append(el("span", "badge " + r.state, r.state === "bought" ? "買った" : r.state === "skip" ? "見送り" : ""));
    b.setAttribute("aria-label", `${r.name}、${WANT[r.want].text}、${r.state === "bought" ? "買った " + yen(r.paid) : r.state === "skip" ? "見送り " + yen(r.price) : "約" + yen(r.price)}、${meta}`);
    if (r.id === flashId) b.classList.add("flash");
    b.addEventListener("click", () => openView(r.id));
    li.append(b);
    if (opt.skipBtn) {
      const s = el("button", "skip-b", "見送る"); s.type = "button";
      s.setAttribute("aria-label", `「${r.name}」を見送る`);
      s.addEventListener("click", () => skipItems([r.id]));
      li.append(s);
    }
    return li;
  }
  const byWant = (a, b) => b.want - a.want || (a.date || "9999") .localeCompare(b.date || "9999") || a.added - b.added;

  function renderPurse(t) {
    const B = st.budget;
    $("budNum").textContent = B ? yen(B) : "未設定";
    $("budBtn").textContent = B ? "変える" : "予算を決める";
    $("nPaid").textContent = yen(t.paid) + (t.bought.length ? `（${t.bought.length}品）` : "");
    $("nPlan").textContent = yen(t.planned) + (t.plan.length ? `（${t.plan.length}品）` : "");
    $("nLeft").textContent = B ? (t.left >= 0 ? yen(t.left) : `${yen(-t.left)}オーバー`) : "—";
    $("nLeft").classList.toggle("bad", B > 0 && t.left < 0);
    $("nSaved").textContent = yen(t.saved);
    $("nSaved").closest("div").hidden = !t.skip.length;
    const p = $("purse"); p.classList.toggle("over", B > 0 && t.diff < 0);
    const vm = $("vMain"), vs = $("vSub");
    vm.replaceChildren();
    if (!B) {
      vm.textContent = st.items.length ? `欲しい物の合計 ${yen(t.paid + t.planned)}` : "まず、予算を決めましょう。";
      vs.textContent = st.items.length ? "予算を決めると、収まるかどうかがわかります。" : "福袋や初売りに使ってもいい額を入れてください。";
    } else if (!st.items.length) {
      vm.textContent = `${yen(B)}まで使えます`;
      vs.textContent = "欲しい物を入れていきましょう。";
    } else if (t.diff < 0) {
      vm.append("予算を ", el("b", null, yen(-t.diff)), " 超えています");
      vs.textContent = "見送り候補を下に出しました。";
    } else {
      vm.append(t.plan.length ? "全部買っても あと " : "予算の残り ", el("b", null, yen(t.diff)));
      vs.textContent = t.plan.length ? "予算に収まっています。" : t.bought.length ? "買う予定の物はすべて片づきました。" : "";
    }
    if (t.cheaper > 0) vs.textContent += `見込みより${yen(t.cheaper)}安く買えました。`;
    // ゲージ：予算（超えたら合計）を100%として
    const whole = Math.max(B, t.paid + t.planned) || 1;
    const w = v => `${(v / whole * 100).toFixed(2)}%`;
    $("gauge").hidden = !st.items.length && !B;
    $("nums").hidden = !st.items.length;
    $("gPaid").style.width = w(Math.min(t.paid, B || t.paid));
    $("gPlan").style.width = w(B ? Math.max(0, Math.min(t.planned, B - t.paid)) : t.planned);
    $("gOver").style.width = w(B ? Math.max(0, t.paid + t.planned - B) : 0);
    $("gauge").style.setProperty("--bud", B && t.paid + t.planned > B ? w(B) : "100%");
  }
  function renderCut(t) {
    const show = st.budget > 0 && t.diff < 0 && t.plan.length > 0;
    $("cutSec").hidden = !show;
    if (!show) return;
    const c = cutPlan(t);
    $("cutList").replaceChildren(...c.picks.map(r => row(r, { skipBtn: true })));
    $("cutAll").hidden = c.picks.length < 2;
    const s = sum(c.picks, x => x.price);
    let note;
    if (!c.picks.length) note = `「絶対ほしい」物だけで予算を${yen(-t.diff)}超えています。予算を見直すか、どれかを見送ってください。`;
    else if (c.rest > 0) note = `この${c.picks.length}品（${yen(s)}）を見送っても、まだ${yen(c.rest)}超えます。残りは「絶対ほしい」物です。`;
    else note = `欲しさの低い物から選びました。この${c.picks.length}品（${yen(s)}）を見送ると、予算に収まります。`;
    $("cutNote").textContent = note;
  }
  function renderWant(t) {
    const list = t.plan.slice().sort(byWant);
    $("wantList").replaceChildren(...list.map(r => row(r)));
    $("wantNone").hidden = !!list.length;
    renderPicks(t);
  }
  function renderDays() {
    const groups = new Map();
    st.items.filter(x => x.state !== "skip").forEach(r => { const k = r.date || ""; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); });
    const keys = [...groups.keys()].sort((a, b) => !a ? 1 : !b ? -1 : a.localeCompare(b));
    const box = $("days"); box.replaceChildren();
    if (!keys.length) { box.append(el("p", "none", "日付のついた物はまだありません。欲しい物に「いつ売る？」を入れると、日ごとに並びます。")); return; }
    keys.forEach(k => {
      const xs = groups.get(k).sort(byWant);
      const sec = el("section", "day" + (k && k < today ? " past" : "") + (k === today ? " today" : ""));
      const h = el("h3", "day-h");
      const left = el("span", "dh-d", k ? mdw(k) : "日付未定");
      if (k && dayNote(k)) left.append(el("small", null, dayNote(k)));
      if (k === today) left.append(el("small", "now", "今日"));
      const tot = sum(xs, x => x.state === "bought" ? x.paid : x.price);
      h.append(left, el("span", "dh-s", `${xs.length}品・${yen(tot)}`));
      const ul = el("ul", "list");
      xs.forEach(r => {
        const li = row(r, { noDate: true, badge: r.state !== "plan" });
        if (r.memo) li.querySelector(".meta").textContent = [li.querySelector(".meta").textContent, r.memo].filter(x => x && x !== "店・日付は未入力").join("・");
        ul.append(li);
      });
      sec.append(h, ul); box.append(sec);
    });
  }
  function renderDone(t) {
    $("boughtList").replaceChildren(...t.bought.slice().sort((a, b) => (b.date || "").localeCompare(a.date || "")).map(r => row(r)));
    $("boughtNone").hidden = !!t.bought.length;
    $("skipList").replaceChildren(...t.skip.slice().sort(byWant).map(r => row(r)));
    $("skipNone").hidden = !!t.skip.length;
  }

  // ---------- 紹介枠 ----------
  function renderPicks(t) {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["福袋", "初売り", "セール"]);
    t.plan.forEach(x => { if (x.kind) keys.add(x.kind); });
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    const box = $("picks");
    if (!ok.length || !st.items.length) { box.hidden = true; $("pickList").replaceChildren(); return; }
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
    const t = totals(), any = st.items.length > 0;
    $("empty").hidden = any; $("tabs").hidden = !any; $("addBtn").hidden = !any;
    $("sampleBar").hidden = !st.items.some(x => x.sample);
    $("cWant").textContent = t.plan.length ? ` ${t.plan.length}` : "";
    $("cDone").textContent = t.bought.length + t.skip.length ? ` ${t.bought.length + t.skip.length}` : "";
    renderPurse(t); renderCut(t);
    $("wantView").hidden = !any || tab !== "want"; $("dayView").hidden = !any || tab !== "day"; $("doneView").hidden = !any || tab !== "done";
    if (tab === "want") renderWant(t); else if (tab === "day") renderDays(); else renderDone(t);
    if (tab !== "want") $("picks").hidden = true;
    flashId = null;
  }

  // ---------- 予算 ----------
  function openBud() {
    $("budForm").hidden = false; $("budBtn").hidden = true;
    $("budIn").value = st.budget ? String(st.budget) : ""; $("budErr").textContent = ""; $("budIn").removeAttribute("aria-invalid");
    $("budIn").focus();
  }
  const closeBud = () => { $("budForm").hidden = true; $("budBtn").hidden = false; };
  $("budBtn").addEventListener("click", openBud);
  $("budCancel").addEventListener("click", () => { closeBud(); $("budBtn").focus(); });
  $("budIn").addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); closeBud(); $("budBtn").focus(); } });
  $("budIn").addEventListener("input", () => { $("budErr").textContent = ""; $("budIn").removeAttribute("aria-invalid"); });
  $("budForm").addEventListener("submit", e => {
    e.preventDefault();
    const n = parseYen($("budIn").value);
    if (!n) { $("budErr").textContent = "予算を数字で入れてください（例：30000）。"; $("budIn").setAttribute("aria-invalid", "true"); $("budIn").focus(); return; }
    const snap = snapshot(), had = st.budget;
    st.budget = n; save(); closeBud(); render();
    toast(had ? `予算を${yen(n)}に変えました。` : `予算を${yen(n)}にしました。`, () => { restore(snap); render(); });
    $("budBtn").focus();
  });

  // ---------- 追加・編集 ----------
  let editId = null, kindSel = "";
  const kindFc = window.FreeChoice({
    key: CK, set: "kind", label: "種類", max: 20, placeholder: "クリアランス、決算セール",
    builtins: () => KINDS.map(k => ({ value: k, label: k })),
    onChange: () => renderKinds(),
    onPick: v => { kindSel = v; renderKinds(); }
  });
  function chip(name, v, checked, onClick, text) {
    const l = el("label"); const r = el("input"); r.type = "radio"; r.name = name; r.value = v; r.checked = checked;
    r.addEventListener("click", onClick);
    l.append(r, el("span", null, text || v)); return l;
  }
  function renderKinds() {
    const c = v => chip("kind", v, v === kindSel, e => { if (kindSel === v) { kindSel = ""; e.target.checked = false; } else kindSel = v; });
    const own = kindFc.values();
    const nodes = KINDS.map(c);
    own.forEach(v => nodes.push(kindFc.wrap(c(v), v)));
    if (kindSel && !KINDS.includes(kindSel) && !own.includes(kindSel)) nodes.push(c(kindSel)); // 外した候補でも、この記録の値は出す
    $("kindChips").replaceChildren(...nodes, kindFc.root);
  }
  function renderDateChips() {
    const v = $("fDate").value;
    $("dateChips").replaceChildren(...DATE_CHIPS.map(d => chip("dchip", d, v === d, () => { $("fDate").value = d; renderDateChips(); }, mdw(d))));
  }
  $("fDate").addEventListener("change", renderDateChips);
  $("dateClear").addEventListener("click", () => { $("fDate").value = ""; renderDateChips(); });
  function renderShops() {
    const seen = new Set();
    $("shops").replaceChildren(...st.items.slice().reverse().map(x => x.shop).filter(s => s && !seen.has(s) && seen.add(s)).slice(0, 20).map(s => { const o = el("option"); o.value = s; return o; }));
  }
  function clearErr() { $("fErr").textContent = ""; ["fName", "fPrice"].forEach(k => $(k).removeAttribute("aria-invalid")); }
  ["fName", "fPrice"].forEach(k => $(k).addEventListener("input", clearErr));
  function openEdit(id) {
    editId = id || null;
    const r = id ? find(id) : null;
    $("eH").textContent = r ? "編集" : "欲しい物を追加";
    $("fName").value = r ? r.name : ""; $("fShop").value = r ? r.shop : ""; $("fPrice").value = r ? String(r.price) : "";
    $("fDate").value = r ? r.date : ""; $("fMemo").value = r ? r.memo : "";
    document.querySelector(`input[name=want][value="${r ? r.want : 2}"]`).checked = true;
    kindSel = r ? r.kind : ""; kindFc.close(); renderKinds(); renderDateChips(); renderShops(); clearErr();
    $("edit").showModal(); $("fName").focus();
  }
  $("addBtn").addEventListener("click", () => openEdit());
  $("firstAdd").addEventListener("click", () => openEdit());
  $("eCancel").addEventListener("click", () => $("edit").close());
  function fail(id, msg) { $("fErr").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); }
  $("form").addEventListener("submit", e => {
    e.preventDefault();
    const name = str($("fName").value, 30);
    if (!name) return fail("fName", "欲しい物の名前を入れてください（例：コーヒー豆の福袋）。");
    const price = parseYen($("fPrice").value);
    if (!price) return fail("fPrice", "だいたいの値段を数字で入れてください（例：3000）。");
    const old = editId ? find(editId) : null;
    const snap = snapshot();
    const rec = cleanItem({
      id: editId || uid(), name, shop: $("fShop").value, kind: kindSel, price, want: Number(document.querySelector("input[name=want]:checked").value),
      date: $("fDate").value, memo: $("fMemo").value, state: old ? old.state : "plan", paid: old ? old.paid : 0, added: old ? old.added : Date.now(), sample: old ? old.sample : false
    });
    if (old) st.items[st.items.indexOf(old)] = rec; else st.items.push(rec);
    save(); flashId = rec.id; $("edit").close();
    if (!old && tab === "done") setTab("want"); else render();
    const t = totals();
    const tail = !old && st.budget && t.diff < 0 ? `予算を${yen(-t.diff)}超えました。` : !old && st.budget ? `残り${yen(t.diff)}。` : "";
    toast(old ? "更新しました。" : `「${name}」を追加しました。${tail}`, () => { restore(snap); render(); });
  });

  // ---------- 詳細 ----------
  let curId = null;
  function openView(id) {
    const r = find(id); if (!r) return;
    curId = id;
    $("vState").textContent = r.state === "bought" ? "買った" : r.state === "skip" ? "見送り" : `${WANT[r.want].mark} ${WANT[r.want].text}`;
    $("vState").className = "v-state " + r.state + " w" + r.want;
    $("vName").textContent = r.name;
    const dl = $("vDl"); dl.replaceChildren();
    const add = (k, v) => { if (!v) return; dl.append(el("dt", null, k), el("dd", null, v)); };
    add("だいたいの値段", yen(r.price));
    if (r.state === "bought") add("払った値段", yen(r.paid) + (r.paid < r.price ? `（${yen(r.price - r.paid)}安く買えた）` : r.paid > r.price ? `（${yen(r.paid - r.price)}高かった）` : ""));
    add("店", r.shop); add("種類", r.kind);
    add("いつ売る", r.date ? mdw(r.date) + (dayNote(r.date) ? `・${dayNote(r.date)}` : "") : "未定");
    if (r.state !== "bought") add("どれくらい欲しい", WANT[r.want].text);
    add("時間・メモ", r.memo);
    $("buyForm").hidden = true;
    $("vActs").hidden = r.state !== "plan";
    $("vBack").hidden = r.state === "plan";
    $("view").showModal();
  }
  $("vClose").addEventListener("click", () => $("view").close());
  $("vEdit").addEventListener("click", () => { const id = curId; $("view").close(); openEdit(id); });
  $("vBuy").addEventListener("click", () => {
    const r = find(curId); if (!r) return;
    $("buyForm").hidden = false; $("vActs").hidden = true;
    $("buyIn").value = String(r.price); $("buyErr").textContent = ""; $("buyIn").removeAttribute("aria-invalid");
    $("buyIn").focus(); $("buyIn").select();
  });
  $("buyCancel").addEventListener("click", () => { $("buyForm").hidden = true; $("vActs").hidden = false; $("vBuy").focus(); });
  $("buyIn").addEventListener("input", () => { $("buyErr").textContent = ""; $("buyIn").removeAttribute("aria-invalid"); });
  $("buyForm").addEventListener("submit", e => {
    e.preventDefault();
    const r = find(curId); if (!r) return;
    const t0 = String($("buyIn").value).normalize("NFKC").replace(/[,，、\s円¥￥]/g, "");
    const n = t0 === "0" ? 0 : parseYen(t0);
    if (n == null) { $("buyErr").textContent = "払った値段を数字で入れてください（例：2980）。"; $("buyIn").setAttribute("aria-invalid", "true"); $("buyIn").focus(); return; }
    const snap = snapshot();
    r.state = "bought"; r.paid = n; save(); flashId = r.id;
    $("view").close(); render();
    const t = totals();
    toast(`「${r.name}」を${yen(n)}で買いました。` + (st.budget ? (t.left >= 0 ? `残りの予算は${yen(t.left)}。` : `予算を${yen(-t.left)}超えています。`) : ""), () => { restore(snap); render(); });
  });
  function skipItems(ids) {
    const xs = ids.map(find).filter(Boolean); if (!xs.length) return;
    const snap = snapshot();
    xs.forEach(x => { x.state = "skip"; x.paid = 0; }); save(); render();
    const s = sum(xs, x => x.price);
    toast(xs.length === 1 ? `「${xs[0].name}」を見送りました。${yen(s)}浮きます。` : `${xs.length}品を見送りました。${yen(s)}浮きます。`, () => { restore(snap); render(); });
  }
  $("vSkip").addEventListener("click", () => { const id = curId; $("view").close(); skipItems([id]); });
  $("cutAll").addEventListener("click", () => { const c = cutPlan(totals()); skipItems(c.picks.map(x => x.id)); });
  $("vBack").addEventListener("click", () => {
    const r = find(curId); if (!r) return;
    const snap = snapshot(), was = r.state;
    r.state = "plan"; r.paid = 0; save(); flashId = r.id; $("view").close(); render();
    toast(`「${r.name}」を欲しい物に戻しました。` + (was === "bought" ? "払った値段は消しました。" : ""), () => { restore(snap); render(); });
  });
  $("vDel").addEventListener("click", () => {
    const r = find(curId); if (!r) return;
    const snap = snapshot(); st.items = st.items.filter(x => x !== r); save();
    $("view").close(); render();
    toast(`「${r.name}」を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot();
    const [d26, d31, d1, d2, d3] = DATE_CHIPS;
    if (!st.budget) st.budget = 30000;
    const base = Date.now();
    [
      { name: "コーヒー豆の福袋", shop: "駅前のコーヒー店", kind: "福袋", price: 3240, want: 3, date: d1, memo: "10時から。毎年すぐ売り切れる" },
      { name: "冬物のコート", shop: "百貨店", kind: "初売り", price: 15000, want: 3, date: d2, memo: "9時半開店" },
      { name: "洋服の福袋", shop: "百貨店", kind: "福袋", price: 11000, want: 1, date: d2, memo: "中身が見えるタイプ" },
      { name: "ワイヤレスイヤホン", shop: "家電量販店", kind: "初売り", price: 8800, want: 2, date: d2 },
      { name: "ふきんと鍋つかみ", shop: "雑貨店", kind: "年末セール", price: 1500, want: 1, date: d31 },
      { name: "まとめ買いの洗剤", shop: "ネットのお店", kind: "ネットのセール", price: 2800, want: 2, date: d26, state: "bought", paid: 2480 },
      { name: "お菓子の福袋", shop: "スーパー", kind: "福袋", price: 2160, want: 2, date: d3 }
    ].forEach((x, i) => st.items.push(cleanItem({ ...x, id: uid(), added: base + i, sample: true })));
    save(); render();
    toast("例を追加しました。予算30,000円を超えたので、見送り候補が出ています。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot(); st.items = st.items.filter(x => !x.sample); save(); render();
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
    const blob = new Blob([JSON.stringify({ app: "hatsuuri", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `hatsuuri-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "hatsuuri") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || (!data.items.length && !data.budget)) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.items.length && !confirm(`今の記録を、ファイルの${data.items.length}品と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && Array.isArray(custom.kind)) { try { localStorage.setItem(CK, JSON.stringify({ kind: custom.kind.filter(v => typeof v === "string").slice(0, 60) })); } catch (e) {} }
    renderKinds(); render();
    $("moveMsg").textContent = `${data.items.length}品を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} renderKinds(); render(); });
  });

  renderKinds();
  render();
})();
