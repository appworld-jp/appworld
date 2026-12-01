// 新年の習慣チェック — 習慣を3つまで決め、やった日にはんこを押す。続いた日数・今月の記録・合計を出し、連続が切れても責めない。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-shukan-v1";
  const CK = KEY + ".custom";
  const MAX = 3;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const isYmd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseYmd(s)) && ymd(parseYmd(s)) === s;
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const WD = "日月火水木金土";
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  let today = ymd(new Date());

  const PRESETS = [["早起き", "起"], ["早寝", "寝"], ["歩く", "歩"], ["読書", "読"], ["ストレッチ", "伸"], ["筋トレ", "筋"], ["日記", "記"],
    ["英語の勉強", "英"], ["水を飲む", "水"], ["片付け", "片"], ["家計簿", "簿"], ["野菜を食べる", "菜"], ["おやつ控えめ", "控"], ["スマホを早めに置く", "休"]];
  const markOf = name => { const p = PRESETS.find(x => same(x[0]) === same(name)); return p ? p[1] : [...name.replace(/^[\s「『（(]+/, "")][0] || "済"; };

  // ---------- 保存 ----------
  function cleanHabit(h) {
    if (!h || typeof h !== "object") return null;
    const name = str(h.name, 20);
    if (!name) return null;
    const days = Array.isArray(h.days) ? [...new Set(h.days.filter(isYmd))].sort().slice(-4000) : [];
    return { id: str(h.id, 24) || uid(), name, created: isYmd(h.created) ? h.created : (days[0] || today), days, sample: h.sample === true };
  }
  function clean(raw) {
    const habits = Array.isArray(raw && raw.habits) ? raw.habits.map(cleanHabit).filter(Boolean).slice(0, MAX) : [];
    return { habits };
  }
  let st = { habits: [] };
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast("保存できませんでした。ブラウザの設定で、サイトのデータの保存を許可してください。"); } }
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)); save(); };

  // ---------- 数える ----------
  function stats(h) {
    const set = new Set(h.days);
    const doneToday = set.has(today);
    let cur = 0, d = doneToday ? today : addDays(today, -1);
    while (set.has(d)) { cur++; d = addDays(d, -1); }
    let best = 0, run = 0, prev = "";
    h.days.forEach(x => { if (x > today) return; run = prev && addDays(prev, 1) === x ? run + 1 : 1; prev = x; if (run > best) best = run; });
    const total = h.days.filter(x => x <= today).length;
    const m1 = today.slice(0, 8) + "01";
    const first = h.days.find(x => x <= today);
    let start = m1;
    const since = [h.created, first].filter(Boolean).sort()[0];
    if (since && since > m1) start = since;
    const span = Math.round((parseYmd(today) - parseYmd(start)) / 864e5) + 1;
    const month = h.days.filter(x => x >= m1 && x <= today).length;
    return { set, doneToday, cur, best, total, month, span, hadBefore: h.days.some(x => x < today) };
  }
  function message(h, s) {
    if (s.doneToday) {
      if (s.cur >= 2) return `今日で${s.cur}日続きました。`;
      return s.total > 1 ? `今日できました。これまでに${s.total}日です。` : "今日から始まりました。";
    }
    if (s.cur > 0) return `昨日まで${s.cur}日続いています。今日も押すと${s.cur + 1}日です。`;
    if (s.hadBefore) return `また今日から始められます。これまでに${s.total}日やりました。`;
    return "やったら、はんこを押してください。";
  }

  // ---------- 表示 ----------
  // カレンダーは5週間ずつ。page 0 は今週の土曜日で終わる5週間、1 はその前の5週間。
  let page = 0;
  let pulseId = "";
  const WEEKS = 5;
  const winEnd = p => addDays(today, 6 - parseYmd(today).getDay() - p * WEEKS * 7);
  const winStart = p => addDays(winEnd(p), -WEEKS * 7 + 1);
  const shortDate = s => { const d = parseYmd(s); return `${d.getMonth() + 1}月${d.getDate()}日`; };
  function firstDay() {
    const all = st.habits.flatMap(h => [h.created, ...h.days.slice(0, 1)]).filter(Boolean).sort();
    return all.length ? all[0] : today;
  }
  function toggle(h, day) {
    if (day > today) return;
    const i = h.days.indexOf(day);
    if (i >= 0) h.days.splice(i, 1); else { h.days.push(day); h.days.sort(); }
    pulseId = i >= 0 ? "" : h.id + "|" + day;
    save(); render();
  }
  function calendar(h, s) {
    const grid = el("div", "cal");
    grid.setAttribute("role", "group");
    const a = winStart(page), z = winEnd(page);
    grid.setAttribute("aria-label", `${h.name}、${shortDate(a)}から${shortDate(z)}まで`);
    [..."日月火水木金土"].forEach((w, i) => grid.append(el("span", "cal-w" + (i === 0 ? " sun" : i === 6 ? " sat" : ""), w)));
    for (let day = a; day <= z; day = addDays(day, 1)) {
      const dt = parseYmd(day), m = dt.getMonth() + 1, d = dt.getDate();
      const b = el("button", "cal-d"); b.type = "button";
      const on = s.set.has(day);
      b.setAttribute("aria-pressed", String(on));
      b.setAttribute("aria-label", `${m}月${d}日（${WD[dt.getDay()]}）${on ? "、やった" : ""}`);
      if (day === today) b.classList.add("is-today");
      if (day > today) { b.disabled = true; b.classList.add("future"); }
      if (d === 1) b.classList.add("first");
      b.append(el("span", "cal-n", d === 1 || day === a ? `${m}/${d}` : String(d)));
      if (on) { const k = el("span", "cal-s", markOf(h.name)); k.setAttribute("aria-hidden", "true"); b.append(k); }
      if (pulseId === h.id + "|" + day && day !== today) b.classList.add("pulse");
      const dd = day;
      b.addEventListener("click", () => toggle(h, dd));
      grid.append(b);
    }
    return grid;
  }
  function card(h, idx) {
    const s = stats(h);
    const li = el("li", "card c" + idx);
    const head = el("div", "c-head");
    const h3 = el("h3", "c-name", h.name);
    const menu = el("button", "c-menu", "…"); menu.type = "button";
    menu.setAttribute("aria-label", `「${h.name}」の名前を変える・外す`);
    menu.addEventListener("click", () => openEdit(h));
    head.append(h3, menu);

    const main = el("div", "c-main");
    const stamp = el("button", "stamp" + (s.doneToday ? " on" : "")); stamp.type = "button";
    stamp.setAttribute("aria-pressed", String(s.doneToday));
    stamp.setAttribute("aria-label", s.doneToday ? `「${h.name}」今日やった。押すと取り消します` : `「${h.name}」を今日やった`);
    const seal = el("span", "seal", markOf(h.name)); seal.setAttribute("aria-hidden", "true");
    const cap = el("span", "stamp-cap", s.doneToday ? "今日やった" : "今日やった？");
    stamp.append(seal, cap);
    if (pulseId === h.id + "|" + today) stamp.classList.add("pulse");
    stamp.addEventListener("click", () => toggle(h, today));

    const nums = el("dl", "nums");
    const num = (k, v, u, cls) => { const d = el("div", "num" + (cls ? " " + cls : "")); const dd = el("dd"); dd.append(el("b", null, String(v)), el("span", null, u)); d.append(el("dt", null, k), dd); return d; };
    nums.append(num("続いて", s.cur, "日", s.cur ? "" : "zero"), num("今月", s.month, `日 / ${s.span}日中`), num("合計", s.total, "日"));
    main.append(stamp, nums);

    const msg = el("p", "c-msg", message(h, s));
    li.append(head, main, msg);
    if (s.best >= 2) li.append(el("p", "c-best", `いちばん長く続いたのは${s.best}日です。`));
    li.append(calendar(h, s));
    return li;
  }
  function renderPicker() {
    const n = st.habits.length;
    $("pickSec").hidden = n >= MAX; $("full").hidden = n < MAX;
    $("pickH").textContent = n ? "習慣を追加" : "続けたい習慣を選んでください";
    $("pickN").textContent = n ? `あと${MAX - n}つ選べます` : "3つまで選べます。押すとすぐ始まります。";
    $("sampleRow").hidden = n > 0;
    const has = name => st.habits.some(h => same(h.name) === same(name));
    const chip = (name, mark) => {
      const b = el("button", "pc"); b.type = "button";
      const on = has(name);
      b.setAttribute("aria-pressed", String(on));
      b.disabled = on;
      const m = el("span", "pc-m", mark); m.setAttribute("aria-hidden", "true");
      b.append(m, el("span", null, name));
      b.addEventListener("click", () => addHabit(name));
      return b;
    };
    const own = habitFc.values();
    const nodes = PRESETS.map(([name, mark]) => chip(name, mark));
    own.forEach(v => { const c = chip(v, markOf(v)); nodes.push(habitFc.wrap(c, v)); });
    $("presetChips").replaceChildren(...nodes, habitFc.root);
  }
  function renderPicks() {
    const box = $("picks");
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const ok = p => { if (!p || typeof p !== "object" || typeof p.url !== "string" || typeof p.title !== "string" || !p.title.trim()) return false; if (!/^https:\/\//i.test(p.url)) return false; try { return new URL(p.url).protocol === "https:"; } catch (e) { return false; } };
    const keys = new Set(["手帳", ...st.habits.map(h => same(h.name))].map(same));
    const list = st.habits.length ? raw.filter(p => ok(p) && typeof p.when === "string" && keys.has(same(p.when))).slice(0, 3) : [];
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
    const t = parseYmd(today);
    $("todayLabel").textContent = `今日は ${t.getMonth() + 1}月${t.getDate()}日（${WD[t.getDay()]}）`;
    const fd = firstDay();
    while (page > 0 && winEnd(page) < fd) page--;
    const any = st.habits.length > 0;
    $("habits").hidden = !any;
    $("mLabel").textContent = page === 0 ? "最近の5週間" : `${shortDate(winStart(page))}〜${shortDate(winEnd(page))}`;
    $("mPrev").disabled = winStart(page) <= fd; $("mNext").disabled = page === 0;
    $("cards").replaceChildren(...st.habits.map(card));
    $("sampleBar").hidden = !st.habits.some(h => h.sample);
    renderPicker(); renderPicks();
    pulseId = "";
  }
  $("mPrev").addEventListener("click", () => { page++; render(); });
  $("mNext").addEventListener("click", () => { if (page > 0) page--; render(); });

  // ---------- 追加（自分で入力つき） ----------
  const habitFc = window.FreeChoice({
    key: CK, set: "habit", label: "習慣", max: 20, placeholder: "朝に10分歩く",
    builtins: () => PRESETS.map(([n]) => ({ value: n, label: n })),
    validate: v => st.habits.some(h => same(h.name) === same(v)) ? "その習慣はもう選んでいます。" : "",
    onChange: () => renderPicker(),
    onPick: v => addHabit(v)
  });
  function addHabit(name) {
    $("pickErr").textContent = "";
    if (st.habits.some(h => same(h.name) === same(name))) return;
    if (st.habits.length >= MAX) { $("pickErr").textContent = "習慣は3つまでです。どれかを外してから選んでください。"; return; }
    const snap = snapshot();
    st.habits.push({ id: uid(), name, created: today, days: [], sample: false });
    page = 0;
    save(); render();
    toast(`「${name}」を始めました。やった日に、はんこを押します。`, () => { restore(snap); render(); });
  }

  // ---------- 名前を変える・外す ----------
  let editId = null;
  function openEdit(h) {
    editId = h.id;
    $("fName").value = h.name; $("fErr").textContent = ""; $("fName").removeAttribute("aria-invalid");
    $("edit").showModal();
  }
  $("eCancel").addEventListener("click", () => $("edit").close());
  $("fName").addEventListener("input", () => { $("fErr").textContent = ""; $("fName").removeAttribute("aria-invalid"); });
  $("form").addEventListener("submit", e => {
    e.preventDefault();
    const h = st.habits.find(x => x.id === editId); if (!h) return $("edit").close();
    const name = str($("fName").value, 20);
    const fail = m => { $("fErr").textContent = m; $("fName").setAttribute("aria-invalid", "true"); $("fName").focus(); };
    if (!name) return fail("習慣の名前を入れてください。");
    if (st.habits.some(x => x.id !== h.id && same(x.name) === same(name))) return fail("同じ名前の習慣があります。ちがう名前にしてください。");
    const snap = snapshot();
    h.name = name; save(); $("edit").close(); render();
    toast("名前を変えました。", () => { restore(snap); render(); });
  });
  $("eDel").addEventListener("click", () => {
    const h = st.habits.find(x => x.id === editId); if (!h) return;
    const snap = snapshot();
    st.habits = st.habits.filter(x => x.id !== h.id); save(); $("edit").close(); render();
    toast(`「${h.name}」を外しました。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot();
    const mk = (name, skip) => {
      const days = [];
      for (let i = 20; i >= 1; i--) if (!skip.includes(i)) days.push(addDays(today, -i));
      return { id: uid(), name, created: addDays(today, -20), days, sample: true };
    };
    st.habits = [mk("早起き", [4, 9, 10, 15]), mk("歩く", [2, 6, 12, 13, 17, 18]), mk("日記", [1, 3, 5, 7, 8, 11, 14, 16, 19])].slice(0, MAX);
    page = 0;
    save(); render();
    toast("例を入れました。はんこを押してみてください。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    st.habits = st.habits.filter(h => !h.sample); save(); render();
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
    const blob = new Blob([JSON.stringify({ app: "shukan", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `shukan-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "shukan") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.habits.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.habits.length && !confirm(`今の記録を、ファイルの習慣${data.habits.length}つと置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && Array.isArray(custom.habit)) { try { localStorage.setItem(CK, JSON.stringify({ habit: custom.habit.filter(v => typeof v === "string").slice(0, 60) })); } catch (e) {} }
    habitFc.refresh(); render();
    $("moveMsg").textContent = `習慣${data.habits.length}つを読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  document.addEventListener("visibilitychange", () => { if (!document.hidden && ymd(new Date()) !== today) render(); });
  render();
})();
