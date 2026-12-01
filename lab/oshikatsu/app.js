// 推し活手帳 — ライブ・イベント・発売日の予定と、チケット・グッズ・遠征の出費。月の予算と残り。推しは何人でも。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-oshikatsu-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseD = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return ymd(d); };
  const diffDays = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
  const WD = "日月火水木金土";
  const yen = n => `${Math.round(n).toLocaleString("ja-JP")}円`;
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const okDate = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(parseD(s)) === s && s >= "1990-01-01" && s <= "2200-12-31";
  const okTime = s => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  const okColor = s => typeof s === "string" && /^#[0-9a-f]{6}$/i.test(s);
  const MAXY = 99999999;
  const okInt = v => Number.isInteger(v) && v > 0 && v <= MAXY;
  function parseYen(s) {
    const t = String(s || "").normalize("NFKC").replace(/[,，、\s円¥￥]/g, "");
    let n = null;
    const m = t.match(/^(\d+(?:\.\d+)?)万(\d*)$/);
    if (m) n = Math.round(Number(m[1]) * 10000) + (m[2] ? Number(m[2]) : 0);
    else if (/^\d+$/.test(t)) n = Number(t);
    return n && n > 0 && n <= MAXY ? n : null;
  }
  let today = ymd(new Date());

  const KINDS = ["ライブ", "イベント", "発売日", "配信", "舞台", "お話し会"];
  const TICKETS = ["申込中", "当選", "落選", "発券済み", "入金待ち"];
  const CATS = ["チケット", "グッズ", "遠征の交通", "宿泊", "CD・円盤", "雑誌・本", "会費・配信"];
  const COLORS = [["#E8336E", "ピンク"], ["#E33B2E", "赤"], ["#F28C1E", "オレンジ"], ["#EBC21A", "黄"], ["#3DB54A", "緑"], ["#1FA9C9", "水色"], ["#2F5BD6", "青"], ["#8A4FD8", "紫"], ["#F4F4F4", "白"], ["#26232B", "黒"]];
  const colorName = c => (COLORS.find(x => x[0].toLowerCase() === c.toLowerCase()) || [c, "自分で選んだ色"])[1];
  const lum = hex => { const n = parseInt(hex.slice(1), 16); const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(n >> 16 & 255) + 0.7152 * f(n >> 8 & 255) + 0.0722 * f(n & 255); };
  const inkOn = hex => lum(hex) > 0.35 ? "#1E1726" : "#FFFFFF";

  // ---------- 保存 ----------
  function cleanOshi(o) {
    if (!o || typeof o !== "object") return null;
    const name = str(o.name, 20); if (!name) return null;
    return { id: str(o.id, 24) || uid(), name, color: okColor(o.color) ? o.color.toUpperCase() : COLORS[0][0], gone: o.gone === true, sample: o.sample === true };
  }
  function cleanEvent(o) {
    if (!o || typeof o !== "object") return null;
    const title = str(o.title, 40); if (!title || !okDate(o.date)) return null;
    return { id: str(o.id, 24) || uid(), title, kind: str(o.kind, 20), oshi: str(o.oshi, 24), date: o.date, time: okTime(o.time) ? o.time : "", place: str(o.place, 40), ticket: str(o.ticket, 20), memo: str(o.memo, 60), added: Number.isFinite(o.added) ? o.added : Date.now(), sample: o.sample === true };
  }
  function cleanSpend(o) {
    if (!o || typeof o !== "object") return null;
    if (!okInt(o.amount) || !okDate(o.date)) return null;
    return { id: str(o.id, 24) || uid(), amount: o.amount, cat: str(o.cat, 20), what: str(o.what, 40), oshi: str(o.oshi, 24), date: o.date, event: str(o.event, 24), added: Number.isFinite(o.added) ? o.added : Date.now(), sample: o.sample === true };
  }
  function cleanBudget(b) {
    const out = { base: 0, months: {}, sample: false };
    if (!b || typeof b !== "object") return out;
    if (Number.isInteger(b.base) && b.base >= 0 && b.base <= MAXY) out.base = b.base;
    if (b.months && typeof b.months === "object" && !Array.isArray(b.months)) Object.keys(b.months).slice(0, 600).forEach(k => { const v = b.months[k]; if (/^\d{4}-\d{2}$/.test(k) && Number.isInteger(v) && v >= 0 && v <= MAXY) out.months[k] = v; });
    out.sample = b.sample === true;
    return out;
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.oshis) || !Array.isArray(raw.events) || !Array.isArray(raw.spends)) return null;
    const s = { v: 1, oshis: raw.oshis.slice(0, 200).map(cleanOshi).filter(Boolean), events: raw.events.slice(0, 5000).map(cleanEvent).filter(Boolean), spends: raw.spends.slice(0, 20000).map(cleanSpend).filter(Boolean), budget: cleanBudget(raw.budget), filter: str(raw.filter, 24) };
    if (s.filter && !s.oshis.some(o => o.id === s.filter && !o.gone)) s.filter = "";
    return s;
  }
  const blank = () => ({ v: 1, oshis: [], events: [], spends: [], budget: cleanBudget(null), filter: "" });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = blank();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || blank(); save(); };

  let month = today.slice(0, 7), tab = "plan", flashId = null;
  const oshiOf = id => st.oshis.find(o => o.id === id) || null;
  const live = () => st.oshis.filter(o => !o.gone);
  const byFilter = x => !st.filter || x.oshi === st.filter;
  const monthLabel = m => `${Number(m.slice(0, 4))}年${Number(m.slice(5))}月`;
  const shiftMonth = (m, n) => { const d = new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  const budgetOf = m => Object.prototype.hasOwnProperty.call(st.budget.months, m) ? st.budget.months[m] : st.budget.base;
  const mdw = s => { const d = parseD(s); return `${d.getMonth() + 1}/${d.getDate()}（${WD[d.getDay()]}）`; };
  const countdown = s => { const n = diffDays(today, s); return n === 0 ? "今日" : n === 1 ? "明日" : n > 0 ? `あと${n}日` : `${-n}日前`; };
  const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0);

  // ---------- 推しの絞り込み ----------
  function dot(color) { const d = el("span", "dot"); d.style.backgroundColor = color; return d; }
  function renderFilter() {
    const box = $("oshiFilter");
    const mk = (id, label, color) => {
      const b = el("button", "of"); b.type = "button";
      b.setAttribute("aria-pressed", String(st.filter === id));
      if (color) b.append(dot(color));
      b.append(el("span", null, label));
      b.addEventListener("click", () => { st.filter = st.filter === id ? "" : id; save(); render(); });
      return b;
    };
    const nodes = [mk("", "みんな", "")];
    live().forEach(o => nodes.push(mk(o.id, o.name, o.color)));
    const add = el("button", "of add", "＋ 推し"); add.type = "button";
    add.addEventListener("click", () => openOshi());
    nodes.push(add);
    box.replaceChildren(...nodes);
  }

  // ---------- 次の予定 ----------
  const upcoming = () => st.events.filter(e => e.date >= today && byFilter(e)).sort((a, b) => a.date.localeCompare(b.date) || (a.time || "99").localeCompare(b.time || "99") || a.added - b.added);
  const pastEv = () => st.events.filter(e => e.date < today && byFilter(e)).sort((a, b) => b.date.localeCompare(a.date));
  function renderNext() {
    const e = upcoming()[0];
    $("next").hidden = !e;
    if (!e) return;
    const o = oshiOf(e.oshi);
    $("next").style.setProperty("--oc", o ? o.color : "var(--pink)");
    const n = diffDays(today, e.date);
    $("nextDays").replaceChildren();
    if (n === 0) $("nextDays").append(el("b", null, "今日！"));
    else if (n === 1) $("nextDays").append(el("b", null, "明日"));
    else $("nextDays").append(el("small", null, "あと"), el("b", null, String(n)), el("small", null, "日"));
    $("nextT").textContent = e.title;
    $("nextM").textContent = [mdw(e.date) + (e.time ? " " + e.time : ""), e.place, o ? o.name : ""].filter(Boolean).join("・");
    $("nextBtn").setAttribute("aria-label", `次の予定：${e.title}、${mdw(e.date)}、${countdown(e.date)}。直す`);
    $("nextBtn").onclick = () => openEvent(e.id);
  }

  // ---------- 月の予算 ----------
  function renderMoney() {
    $("monH").textContent = monthLabel(month);
    $("monH").classList.toggle("now", month === today.slice(0, 7));
    const ms = st.spends.filter(s => s.date.slice(0, 7) === month);
    const used = sum(ms, s => s.amount);
    const b = budgetOf(month);
    $("mUsed").textContent = yen(used);
    const stick = $("stickIn");
    stick.replaceChildren();
    const by = new Map();
    ms.forEach(s => { const k = oshiOf(s.oshi) ? s.oshi : ""; by.set(k, (by.get(k) || 0) + s.amount); });
    const scale = b ? Math.max(b, used) : used;
    [...by.entries()].sort((a, c) => c[1] - a[1]).forEach(([k, v]) => {
      const seg = el("span", "seg"); const o = oshiOf(k);
      seg.style.backgroundColor = o ? o.color : "var(--sub)";
      seg.style.width = (scale ? v / scale * 100 : 0) + "%";
      if (st.filter && k !== st.filter) seg.classList.add("dim");
      stick.append(seg);
    });
    $("stick").classList.toggle("over", !!b && used > b);
    $("stick").classList.toggle("lit", used > 0);
    if (b) {
      $("mLeftL").textContent = used > b ? "こえた分" : "残り";
      $("mLeft").textContent = yen(Math.abs(b - used));
      $("mLeft").classList.toggle("over", used > b);
      $("budgetBtn").textContent = `予算 ${yen(b)}（変える）`;
    } else {
      $("mLeftL").textContent = "残り"; $("mLeft").textContent = "—"; $("mLeft").classList.remove("over");
      $("budgetBtn").textContent = "予算を決める";
    }
    const subs = [];
    if (st.filter) { const o = oshiOf(st.filter); subs.push(`うち${o ? o.name : ""}の分：${yen(sum(ms.filter(byFilter), s => s.amount))}`); }
    if (b && used > b) subs.push(`予算を${yen(used - b)}こえています。`);
    else if (b && used) subs.push(`予算の${Math.round(used / b * 100)}%を使いました。`);
    else if (!b && !used) subs.push("出費を入れると、ここに合計が出ます。");
    $("mSub").textContent = subs.join("　");
  }

  // ---------- 予定 ----------
  function ticketCard(e) {
    const o = oshiOf(e.oshi);
    const d = parseD(e.date);
    const card = el("article", "tk" + (e.date < today ? " past-tk" : ""));
    const c = o ? o.color : "#8E8597";
    card.style.setProperty("--oc", c);
    card.style.setProperty("--oi", inkOn(c));
    const stub = el("div", "tk-stub");
    stub.append(el("span", "tk-mo", `${d.getMonth() + 1}月`), el("b", "tk-day", String(d.getDate())), el("span", "tk-wd", WD[d.getDay()]));
    const body = el("button", "tk-body"); body.type = "button";
    const top = el("span", "tk-top");
    if (e.kind) top.append(el("span", "tag", e.kind));
    if (e.ticket) top.append(el("span", "tag tkt", e.ticket));
    top.append(el("span", "tk-cd" + (diffDays(today, e.date) <= 7 && e.date >= today ? " soon" : ""), countdown(e.date)));
    body.append(top, el("span", "tk-t", e.title));
    const meta = [e.time, e.place, o ? o.name : ""].filter(Boolean).join("・");
    if (meta) body.append(el("span", "tk-m", meta));
    if (e.memo) body.append(el("span", "tk-memo", e.memo));
    const spent = sum(st.spends.filter(s => s.event === e.id), s => s.amount);
    if (spent) body.append(el("span", "tk-spent", `この予定に ${yen(spent)}`));
    body.setAttribute("aria-label", `${mdw(e.date)}、${e.title}${e.kind ? "、" + e.kind : ""}${o ? "、" + o.name : ""}、${countdown(e.date)}。直す`);
    body.addEventListener("click", () => openEvent(e.id));
    const add = el("button", "tk-add", "＋ 出費"); add.type = "button";
    add.setAttribute("aria-label", `「${e.title}」の出費を追加`);
    add.addEventListener("click", () => openSpend(null, e));
    card.append(stub, body, add);
    if (e.id === flashId) card.classList.add("flash");
    return card;
  }
  function renderPlan() {
    const up = upcoming(), past = pastEv();
    const groups = [];
    up.forEach(e => { const m = e.date.slice(0, 7); let g = groups.find(x => x.m === m); if (!g) { g = { m, xs: [] }; groups.push(g); } g.xs.push(e); });
    $("planList").replaceChildren(...groups.flatMap(g => [el("h3", "grp", monthLabel(g.m)), ...g.xs.map(ticketCard)]));
    $("planNone").hidden = !!up.length;
    $("planNone").textContent = st.filter ? `${(oshiOf(st.filter) || {}).name || ""}のこれからの予定はありません。` : "これからの予定はありません。右下の「＋ 予定」から追加できます。";
    $("past").hidden = !past.length;
    $("pastSum").textContent = `終わった予定（${past.length}）`;
    if (past.length && $("past").open) $("pastList").replaceChildren(...past.slice(0, 100).map(ticketCard));
  }
  $("past").addEventListener("toggle", () => { if ($("past").open) render(); });

  // ---------- 出費 ----------
  function renderSpend() {
    const ms = st.spends.filter(s => s.date.slice(0, 7) === month && byFilter(s)).sort((a, b) => b.date.localeCompare(a.date) || b.added - a.added);
    const cats = new Map();
    ms.forEach(s => { const k = s.cat || "そのほか"; cats.set(k, (cats.get(k) || 0) + s.amount); });
    $("cats").hidden = !ms.length;
    $("cats").replaceChildren(...[...cats.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => { const li = el("li", "cat"); li.append(el("span", null, k), el("b", null, yen(v))); return li; }));
    $("spendNone").hidden = !!ms.length;
    $("spendNone").textContent = `${monthLabel(month)}の出費はまだありません。` + (st.filter ? "" : "チケットやグッズを買ったら入れてください。");
    $("spendList").replaceChildren(...ms.map(s => {
      const o = oshiOf(s.oshi); const ev = st.events.find(e => e.id === s.event);
      const li = el("li");
      const b = el("button", "sp"); b.type = "button";
      b.style.setProperty("--oc", o ? o.color : "#8E8597");
      const left = el("span", "sp-l");
      left.append(el("b", null, s.what || s.cat || "出費"));
      left.append(el("small", null, [mdw(s.date), s.what ? s.cat : "", o ? o.name : "", ev ? ev.title : ""].filter(Boolean).join("・")));
      b.append(left, el("span", "sp-a", yen(s.amount)));
      b.setAttribute("aria-label", `${mdw(s.date)}、${s.what || s.cat || "出費"}、${yen(s.amount)}。直す`);
      if (s.id === flashId) b.classList.add("flash");
      b.addEventListener("click", () => openSpend(s.id));
      li.append(b); return li;
    }));
    renderPicks(ms);
  }

  // ---------- 推し ----------
  function renderOshi() {
    const xs = live();
    $("oshiNone").hidden = !!xs.length;
    const y = today.slice(0, 4);
    $("oshiList").replaceChildren(...xs.map(o => {
      const li = el("li");
      const b = el("button", "oc"); b.type = "button";
      b.style.setProperty("--oc", o.color); b.style.setProperty("--oi", inkOn(o.color));
      const av = el("span", "oc-av", [...o.name][0]);
      const t = el("span", "oc-t");
      t.append(el("b", null, o.name));
      const yr = sum(st.spends.filter(s => s.oshi === o.id && s.date.slice(0, 4) === y), s => s.amount);
      t.append(el("small", null, `${y}年に使った額 ${yen(yr)}`));
      const nx = st.events.filter(e => e.oshi === o.id && e.date >= today).sort((a, c) => a.date.localeCompare(c.date))[0];
      t.append(el("small", null, nx ? `次：${nx.title}（${countdown(nx.date)}）` : "これからの予定はまだありません"));
      b.append(av, t);
      b.setAttribute("aria-label", `${o.name}、${colorName(o.color)}。直す`);
      b.addEventListener("click", () => openOshi(o.id));
      li.append(b); return li;
    }));
  }

  // ---------- 紹介枠 ----------
  function renderPicks(ms) {
    const box = $("picks");
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["推し活"]);
    ms.forEach(s => { if (s.cat === "グッズ") keys.add("グッズ"); if (s.cat === "遠征の交通" || s.cat === "宿泊") keys.add("遠征"); });
    const ok = p => { if (!p || typeof p !== "object" || typeof p.url !== "string" || typeof p.title !== "string" || !p.title.trim() || typeof p.when !== "string") return false; if (!/^https:\/\/\S+$/i.test(p.url)) return false; try { return new URL(p.url).protocol === "https:"; } catch (e) { return false; } };
    const list = ms.length ? raw.filter(p => ok(p) && keys.has(p.when)).slice(0, 3) : [];
    if (!list.length) { box.hidden = true; box.replaceChildren(); return; }
    const ul = el("ul");
    list.forEach(p => {
      const li = el("li", "pk");
      const a = el("a"); a.href = p.url; a.target = "_blank"; a.rel = "sponsored nofollow noopener noreferrer";
      a.append(el("span", "pk-pr", "PR"), el("span", "pk-t", str(p.title, 60)));
      if (typeof p.note === "string" && p.note.trim()) a.append(el("span", "pk-n", str(p.note, 80)));
      if (typeof p.shop === "string" && p.shop.trim()) a.append(el("span", "pk-s", str(p.shop, 20)));
      li.append(a); ul.append(li);
    });
    box.replaceChildren(el("h2", null, "あると便利なもの"), ul, el("p", "pk-note", "リンクから買うと、運営に紹介料が入ることがあります。"));
    box.hidden = false;
  }

  // ---------- 描画 ----------
  document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => setTab(b.dataset.tab)));
  function setTab(t) { tab = t; document.querySelectorAll(".tab").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.tab === t))); render(); }
  $("mPrev").addEventListener("click", () => { month = shiftMonth(month, -1); render(); });
  $("mNext").addEventListener("click", () => { month = shiftMonth(month, 1); render(); });

  function render() {
    today = ymd(new Date());
    const empty = !st.oshis.length && !st.events.length && !st.spends.length;
    $("empty").hidden = !empty;
    $("sampleBar").hidden = !(st.oshis.some(x => x.sample) || st.events.some(x => x.sample) || st.spends.some(x => x.sample));
    renderFilter(); renderNext(); renderMoney();
    $("cPlan").textContent = upcoming().length ? ` ${upcoming().length}` : "";
    const mc = st.spends.filter(s => s.date.slice(0, 7) === month && byFilter(s)).length;
    $("cSpend").textContent = mc ? ` ${mc}` : "";
    $("cOshi").textContent = live().length ? ` ${live().length}` : "";
    document.querySelector(".tabs").hidden = empty;
    $("planView").hidden = empty || tab !== "plan"; $("spendView").hidden = empty || tab !== "spend"; $("oshiView").hidden = empty || tab !== "oshi";
    if (!empty) { if (tab === "plan") renderPlan(); else if (tab === "spend") renderSpend(); else renderOshi(); }
    if (tab !== "spend" || empty) $("picks").hidden = true;
    $("addBtn").hidden = empty;
    $("addTxt").textContent = tab === "spend" ? "出費" : tab === "oshi" ? "推し" : "予定";
    flashId = null;
  }

  // ---------- 選ぶ部品 ----------
  function chip(name, v, label, checked, onClick) {
    const l = el("label"); const r = el("input"); r.type = "radio"; r.name = name; r.value = v; r.checked = checked;
    r.addEventListener("click", onClick);
    l.append(r, el("span", null, label)); return l;
  }
  function chipSet(box, fc, builtins, get, set, name) {
    const c = v => chip(name, v, v, v === get(), e => { if (get() === v) { set(""); e.target.checked = false; } else set(v); });
    const own = fc.values();
    const nodes = builtins.map(c);
    own.forEach(v => { if (!builtins.includes(v)) nodes.push(fc.wrap(c(v), v)); });
    if (get() && !builtins.includes(get()) && !own.includes(get())) nodes.push(c(get()));
    box.replaceChildren(...nodes, fc.root);
  }
  function freeSet(set, label, placeholder, builtins, get, setV, box, name) {
    let fc = null;
    const draw = () => chipSet($(box), fc, builtins, get, setV, name);
    fc = window.FreeChoice({ key: CK, set, label, max: 20, placeholder, builtins: () => builtins.map(k => ({ value: k, label: k })), onChange: draw, onPick: v => { setV(v); draw(); } });
    return { fc, draw };
  }
  let eKind = "", eTicket = "", eOshi = "", sCat = "", sOshi = "";
  const kindF = freeSet("kind", "種類", "ファンミーティング", KINDS, () => eKind, v => { eKind = v; }, "eKind", "ekind");
  const ticketF = freeSet("ticket", "チケットの状態", "一般で再挑戦", TICKETS, () => eTicket, v => { eTicket = v; }, "eTicket", "eticket");
  const catF = freeSet("cat", "種類", "ライブの差し入れ", CATS, () => sCat, v => { sCat = v; }, "sCat", "scat");

  // 推しを選ぶ（その場で追加できる）
  function oshiPicker(boxId, get, setV) {
    const box = $(boxId);
    const draw = () => {
      const nodes = [chip(boxId + "r", "", "なし", get() === "", () => { setV(""); })];
      live().forEach(o => { const l = chip(boxId + "r", o.id, o.name, get() === o.id, () => { setV(o.id); }); l.querySelector("span").prepend(dot(o.color)); nodes.push(l); });
      const g = oshiOf(get()); if (g && g.gone) { const l = chip(boxId + "r", g.id, g.name, true, () => setV(g.id)); l.querySelector("span").prepend(dot(g.color)); nodes.push(l); }
      const open = el("button", "fc-open", "＋ 推しを追加"); open.type = "button";
      const row = el("div", "fc-row"); row.hidden = true;
      const inp = el("input", "fc-in"); inp.type = "text"; inp.maxLength = 20; inp.placeholder = "ミナト"; inp.autocomplete = "off"; inp.setAttribute("aria-label", "推しの名前を入力"); inp.setAttribute("enterkeyhint", "done");
      const ok = el("button", "fc-add", "追加"); ok.type = "button";
      const no = el("button", "fc-no", "やめる"); no.type = "button";
      const err = el("p", "fc-err"); err.setAttribute("role", "alert");
      row.append(inp, ok, no);
      const add = () => {
        const name = str(inp.value, 20);
        if (!name) { err.textContent = "推しの名前を入れてください。"; inp.setAttribute("aria-invalid", "true"); inp.focus(); return; }
        let o = live().find(x => same(x.name) === same(name));
        if (!o) { o = cleanOshi({ id: uid(), name, color: nextColor() }); st.oshis.push(o); save(); renderFilter(); }
        setV(o.id); draw();
        box.querySelector(`input[value="${o.id}"]`).focus();
      };
      open.addEventListener("click", () => { row.hidden = false; open.hidden = true; inp.focus(); });
      ok.addEventListener("click", add);
      no.addEventListener("click", () => { row.hidden = true; open.hidden = false; err.textContent = ""; open.focus(); });
      inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); if (e.isComposing || e.keyCode === 229) return; add(); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); no.click(); } });
      inp.addEventListener("input", () => { err.textContent = ""; inp.removeAttribute("aria-invalid"); });
      nodes.push(open, row, err);
      box.replaceChildren(...nodes);
    };
    return draw;
  }
  const nextColor = () => { const used = new Set(live().map(o => o.color)); const c = COLORS.find(x => !used.has(x[0])); return c ? c[0] : COLORS[live().length % COLORS.length][0]; };
  const drawEOshi = oshiPicker("eOshi", () => eOshi, v => { eOshi = v; });
  const drawSOshi = oshiPicker("sOshi", () => sOshi, v => { sOshi = v; });

  function clearErr(p) { $(p + "Err").textContent = ""; document.querySelectorAll(`#${p}Form [aria-invalid]`).forEach(x => x.removeAttribute("aria-invalid")); }
  function fail(p, id, msg) { $(p + "Err").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); }
  ["eTitle", "eDate"].forEach(k => $(k).addEventListener("input", () => clearErr("e")));
  ["sAmt", "sDate"].forEach(k => $(k).addEventListener("input", () => clearErr("s")));
  $("oName").addEventListener("input", () => clearErr("o"));
  $("bAmt").addEventListener("input", () => clearErr("b"));

  // ---------- 予定の追加・編集 ----------
  let eId = null;
  function openEvent(id) {
    eId = id || null;
    const r = id ? st.events.find(x => x.id === id) : null;
    $("eH").textContent = r ? "予定を直す" : "予定を追加";
    $("eTitle").value = r ? r.title : ""; $("eDate").value = r ? r.date : ""; $("eTime").value = r ? r.time : "";
    $("ePlace").value = r ? r.place : ""; $("eMemo").value = r ? r.memo : "";
    eKind = r ? r.kind : ""; eTicket = r ? r.ticket : ""; eOshi = r ? r.oshi : (st.filter || (live().length === 1 ? live()[0].id : ""));
    kindF.fc.close(); ticketF.fc.close(); kindF.draw(); ticketF.draw(); drawEOshi();
    $("eDel").hidden = !r; clearErr("e");
    $("eDlg").showModal(); if (!r) $("eTitle").focus();
  }
  $("eCancel").addEventListener("click", () => $("eDlg").close());
  $("eForm").addEventListener("submit", e => {
    e.preventDefault();
    const title = str($("eTitle").value, 40);
    if (!title) return fail("e", "eTitle", "なにがあるかを入れてください（例：冬のツアー 横浜公演）。");
    if (!okDate($("eDate").value)) return fail("e", "eDate", "日にちを選んでください。");
    const old = eId ? st.events.find(x => x.id === eId) : null;
    const snap = snapshot();
    const rec = cleanEvent({ id: eId || uid(), title, kind: eKind, oshi: eOshi, date: $("eDate").value, time: $("eTime").value, place: $("ePlace").value, ticket: eTicket, memo: $("eMemo").value, added: old ? old.added : Date.now(), sample: old ? old.sample : false });
    if (old) st.events[st.events.indexOf(old)] = rec; else st.events.push(rec);
    save(); flashId = rec.id; $("eDlg").close();
    if (tab !== "plan") setTab("plan"); else render();
    if (rec.date < today) $("past").open = true;
    toast(old ? "予定を直しました。" : `「${title}」を追加しました（${countdown(rec.date)}）。`, () => { restore(snap); render(); });
  });
  $("eDel").addEventListener("click", () => {
    const r = st.events.find(x => x.id === eId); if (!r) return;
    const snap = snapshot(); st.events = st.events.filter(x => x !== r); save(); $("eDlg").close(); render();
    toast(`「${r.title}」を消しました。出費の記録は残ります。`, () => { restore(snap); render(); });
  });

  // ---------- 出費の追加・編集 ----------
  let sId = null;
  function fillEvents(sel) {
    const evs = st.events.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 80);
    const o0 = el("option", null, "なし"); o0.value = "";
    $("sEvent").replaceChildren(o0, ...evs.map(e => { const o = el("option", null, `${mdw(e.date)} ${e.title}`); o.value = e.id; return o; }));
    $("sEvent").value = sel && evs.some(e => e.id === sel) ? sel : "";
  }
  function openSpend(id, fromEvent) {
    sId = id || null;
    const r = id ? st.spends.find(x => x.id === id) : null;
    $("sH").textContent = r ? "出費を直す" : fromEvent ? `「${fromEvent.title}」の出費` : "出費を追加";
    $("sAmt").value = r ? String(r.amount) : ""; $("sWhat").value = r ? r.what : "";
    const curM = today.slice(0, 7);
    $("sDate").value = r ? r.date : (month === curM ? today : `${month}-01`);
    sCat = r ? r.cat : (fromEvent ? "チケット" : ""); sOshi = r ? r.oshi : fromEvent ? fromEvent.oshi : (st.filter || (live().length === 1 ? live()[0].id : ""));
    if (fromEvent && st.spends.some(s => s.event === fromEvent.id && s.cat === "チケット")) sCat = "";
    catF.fc.close(); catF.draw(); drawSOshi(); fillEvents(r ? r.event : fromEvent ? fromEvent.id : "");
    $("sDel").hidden = !r; clearErr("s");
    $("sDlg").showModal(); if (!r) $("sAmt").focus();
  }
  $("sCancel").addEventListener("click", () => $("sDlg").close());
  $("sForm").addEventListener("submit", e => {
    e.preventDefault();
    const amount = parseYen($("sAmt").value);
    if (!amount) return fail("s", "sAmt", "金額を数字で入れてください（例：9800）。");
    if (!okDate($("sDate").value)) return fail("s", "sDate", "日にちを選んでください。");
    const old = sId ? st.spends.find(x => x.id === sId) : null;
    const snap = snapshot();
    const rec = cleanSpend({ id: sId || uid(), amount, cat: sCat, what: $("sWhat").value, oshi: sOshi, date: $("sDate").value, event: $("sEvent").value, added: old ? old.added : Date.now(), sample: old ? old.sample : false });
    if (old) st.spends[st.spends.indexOf(old)] = rec; else st.spends.push(rec);
    month = rec.date.slice(0, 7);
    save(); flashId = rec.id; $("sDlg").close();
    if (tab !== "spend") setTab("spend"); else render();
    const b = budgetOf(month), used = sum(st.spends.filter(s => s.date.slice(0, 7) === month), s => s.amount);
    toast(old ? "出費を直しました。" : `${yen(amount)}を追加しました。` + (b ? (used > b ? `予算を${yen(used - b)}こえました。` : `残り${yen(b - used)}。`) : ""), () => { restore(snap); render(); });
  });
  $("sDel").addEventListener("click", () => {
    const r = st.spends.find(x => x.id === sId); if (!r) return;
    const snap = snapshot(); st.spends = st.spends.filter(x => x !== r); save(); $("sDlg").close(); render();
    toast(`${yen(r.amount)}の出費を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 推しの追加・編集 ----------
  let oId = null, oColor = COLORS[0][0];
  function drawColors() {
    const box = $("oColor");
    const nodes = COLORS.map(([c, n]) => {
      const l = el("label", "sw"); const r = el("input"); r.type = "radio"; r.name = "ocol"; r.value = c; r.checked = c === oColor;
      r.setAttribute("aria-label", n);
      r.addEventListener("change", () => { oColor = c; drawColors(); });
      const s = el("span"); s.style.backgroundColor = c;
      l.append(r, s); return l;
    });
    const isOwn = !COLORS.some(x => x[0] === oColor);
    const own = el("label", "sw own" + (isOwn ? " on" : ""));
    const ci = el("input"); ci.type = "color"; ci.value = oColor.toLowerCase(); ci.setAttribute("aria-label", "自分で色を選ぶ");
    ci.addEventListener("input", () => { oColor = ci.value.toUpperCase(); own.classList.add("on"); box.querySelectorAll('input[name=ocol]').forEach(x => { x.checked = false; }); });
    const os = el("span", "own-s", "＋ 自分で選ぶ");
    if (isOwn) os.style.setProperty("--oc", oColor);
    own.append(ci, os);
    box.replaceChildren(...nodes, own);
  }
  function openOshi(id) {
    oId = id || null;
    const r = id ? oshiOf(id) : null;
    $("oH").textContent = r ? "推しを直す" : "推しを追加";
    $("oName").value = r ? r.name : ""; oColor = r ? r.color : nextColor();
    drawColors(); $("oDel").hidden = !r; clearErr("o");
    $("oDlg").showModal(); if (!r) $("oName").focus();
  }
  $("oCancel").addEventListener("click", () => $("oDlg").close());
  $("oForm").addEventListener("submit", e => {
    e.preventDefault();
    const name = str($("oName").value, 20);
    if (!name) return fail("o", "oName", "推しの名前を入れてください（例：ソラ）。");
    const dup = live().find(x => same(x.name) === same(name) && x.id !== oId);
    if (dup) return fail("o", "oName", `「${dup.name}」はもういます。ちがう名前にしてください。`);
    const old = oId ? oshiOf(oId) : null;
    const snap = snapshot();
    const rec = cleanOshi({ id: oId || uid(), name, color: oColor, sample: old ? old.sample : false });
    if (old) st.oshis[st.oshis.indexOf(old)] = rec; else st.oshis.push(rec);
    save(); $("oDlg").close();
    if (!old && tab !== "oshi" && !st.events.length && !st.spends.length) tab = "oshi";
    setTab(tab);
    toast(old ? "直しました。" : `${name}を追加しました。`, () => { restore(snap); render(); });
  });
  $("oDel").addEventListener("click", () => {
    const r = oshiOf(oId); if (!r) return;
    const snap = snapshot(); r.gone = true; if (st.filter === r.id) st.filter = ""; save(); $("oDlg").close(); render();
    toast(`${r.name}を外しました。予定と出費はそのまま残ります。`, () => { restore(snap); render(); });
  });

  // ---------- 予算 ----------
  $("budgetBtn").addEventListener("click", () => {
    const b = budgetOf(month);
    $("bAmt").value = b ? String(b) : "";
    $("bOnly").checked = Object.prototype.hasOwnProperty.call(st.budget.months, month);
    $("bOnlyL").textContent = `${monthLabel(month)}だけの予算にする`;
    clearErr("b"); $("bDlg").showModal(); $("bAmt").focus();
  });
  $("bCancel").addEventListener("click", () => $("bDlg").close());
  $("bForm").addEventListener("submit", e => {
    e.preventDefault();
    const v = $("bAmt").value.trim();
    const n = v ? parseYen(v) : 0;
    if (v && !n) return fail("b", "bAmt", "金額を数字で入れてください（例：30000）。");
    const snap = snapshot();
    if ($("bOnly").checked) st.budget.months[month] = n;
    else { st.budget.base = n; delete st.budget.months[month]; }
    st.budget.sample = false;
    save(); $("bDlg").close(); render();
    toast(n ? `${$("bOnly").checked ? monthLabel(month) + "の" : "毎月の"}予算を${yen(n)}にしました。` : "予算なしにしました。", () => { restore(snap); render(); });
  });

  // ---------- はじめて ----------
  $("firstBtn").addEventListener("click", () => openEvent());
  $("addBtn").addEventListener("click", () => tab === "spend" ? openSpend() : tab === "oshi" ? openOshi() : openEvent());
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot(); const base = Date.now();
    const a = cleanOshi({ id: uid(), name: "ソラ", color: "#2F5BD6", sample: true });
    const b = cleanOshi({ id: uid(), name: "ミナト", color: "#E8336E", sample: true });
    st.oshis.push(a, b);
    const ev = [
      { title: "冬のツアー 横浜公演", kind: "ライブ", oshi: a.id, date: addDays(today, 12), time: "17:00", place: "Kアリーナ横浜", ticket: "当選" },
      { title: "2ndアルバム 発売", kind: "発売日", oshi: b.id, date: addDays(today, 25), memo: "特典はショップごとにちがう" },
      { title: "ファンミーティング", kind: "イベント", oshi: b.id, date: addDays(today, 41), place: "大阪", ticket: "申込中", memo: "当落は来週の金曜" },
      { title: "秋の配信ライブ", kind: "配信", oshi: a.id, date: addDays(today, -20), time: "20:00" }
    ].map((x, i) => cleanEvent({ ...x, id: uid(), added: base + i, sample: true }));
    st.events.push(...ev);
    const m0 = today.slice(0, 7) + "-";
    const d = n => { const t = m0 + pad(n); return t > today ? today : t; };
    [
      { amount: 9800, cat: "チケット", what: "横浜公演の指定席", oshi: a.id, date: d(2), event: ev[0].id },
      { amount: 6500, cat: "グッズ", what: "アクスタとペンライト", oshi: a.id, date: d(4) },
      { amount: 14200, cat: "遠征の交通", what: "新幹線の往復", oshi: a.id, date: d(5), event: ev[0].id },
      { amount: 3300, cat: "CD・円盤", what: "アルバムの予約", oshi: b.id, date: d(1), event: ev[1].id }
    ].forEach((x, i) => st.spends.push(cleanSpend({ ...x, id: uid(), added: base + 10 + i, sample: true })));
    if (!st.budget.base) { st.budget.base = 40000; st.budget.sample = true; }
    month = today.slice(0, 7);
    save(); render();
    toast("例を追加しました。チケットを押すと直せます。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    st.oshis = st.oshis.filter(x => !x.sample); st.events = st.events.filter(x => !x.sample); st.spends = st.spends.filter(x => !x.sample);
    if (st.budget.sample) { st.budget.base = 0; st.budget.sample = false; }
    if (st.filter && !oshiOf(st.filter)) st.filter = "";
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
    const blob = new Blob([JSON.stringify({ app: "oshikatsu", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `oshikatsu-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 8e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "oshikatsu") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || (!data.oshis.length && !data.events.length && !data.spends.length)) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    const n = data.events.length + data.spends.length;
    if ((st.oshis.length || st.events.length || st.spends.length) && !confirm(`今の記録を、ファイルの記録（予定と出費${n}件）と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {};
      ["kind", "ticket", "cat"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    render();
    $("moveMsg").textContent = `予定と出費${n}件、推し${data.oshis.filter(o => !o.gone).length}人を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  render();
})();
