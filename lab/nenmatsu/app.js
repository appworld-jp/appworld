// 年末年始の買い出し帳 — 12/26〜1/3 の献立から材料を集め、買い出しの日に振り分ける。
// 日持ちする物はいちばん早い買い出しの日、生ものや冷蔵の物は使う日の直前の買い出しの日。店の休みの日は避ける。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-nenmatsu-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const isYmd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseYmd(s));
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const gapDays = (a, b) => Math.round((parseYmd(a) - parseYmd(b)) / 864e5);
  const WD = "日月火水木金土";
  const wd = s => WD[parseYmd(s).getDay()];
  const md = s => { const d = parseYmd(s); return `${d.getMonth() + 1}月${d.getDate()}日`; };
  const mdw = s => `${md(s)}（${wd(s)}）`;
  const short = s => { const d = parseYmd(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const now = new Date();
  const today = ymd(now);
  const NY = now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear(); // 今度のお正月の年

  const range = (a, n) => Array.from({ length: n }, (_, i) => addDays(a, i));
  const menuDays = ny => range(`${ny - 1}-12-26`, 9);
  const tripDays = ny => range(`${ny - 1}-12-20`, 15);
  const dayNote = s => { const d = parseYmd(s), m = d.getMonth() + 1, n = d.getDate(); return m === 12 && n === 31 ? "大みそか" : m === 1 && n === 1 ? "元日" : m === 1 && n <= 3 ? "三が日" : ""; };

  const PRESETS = Array.isArray(window.NENMATSU_DISHES) ? window.NENMATSU_DISHES : [];
  const KEEP = [
    { value: "fresh", label: "生もの（前日か当日）", short: "生もの", days: 1 },
    { value: "chill", label: "冷蔵で数日", short: "冷蔵で数日", days: 3 },
    { value: "long", label: "日持ちする", short: "日持ちする", days: Infinity }
  ];
  const keepOf = k => KEEP.find(x => x.value === k);
  const keepDays = k => { const b = keepOf(k); if (b) return b.days; const m = String(k).match(/(\d+)日/); return m ? Number(m[1]) : 3; };
  const keepShort = k => { const b = keepOf(k); return b ? b.short : k; };

  // ---------- 保存 ----------
  function cleanItem(r) {
    if (!r || typeof r !== "object") return null;
    const name = str(r.name, 24); if (!name) return null;
    const keep = keepOf(r.keep) ? r.keep : (typeof r.keep === "string" && /^\d{1,2}日もつ$/.test(r.keep) ? r.keep : "chill");
    return { id: str(r.id, 24) || uid(), name, qty: str(r.qty, 14), keep, store: str(r.store, 20), done: r.done === true };
  }
  function cleanDish(r) {
    if (!r || typeof r !== "object") return null;
    const name = str(r.name, 20);
    if (!name || !isYmd(r.date)) return null;
    return {
      id: str(r.id, 24) || uid(), date: r.date, name,
      items: Array.isArray(r.items) ? r.items.slice(0, 60).map(cleanItem).filter(Boolean) : [],
      added: Number.isFinite(r.added) ? r.added : Date.now(), sample: r.sample === true
    };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.dishes)) return null;
    const ny = Number.isInteger(raw.ny) && raw.ny > 2000 && raw.ny < 2200 ? raw.ny : NY;
    const stores = [];
    (Array.isArray(raw.stores) ? raw.stores : []).slice(0, 40).forEach(s => {
      const name = s && str(s.name, 20);
      if (name && !stores.some(x => same(x.name) === same(name))) stores.push({ name, off: Array.isArray(s.off) ? [...new Set(s.off.filter(isYmd))].sort() : [], sample: s.sample === true });
    });
    return {
      v: 1, ny,
      trips: Array.isArray(raw.trips) ? [...new Set(raw.trips.filter(isYmd))].sort() : [],
      sampleTrips: Array.isArray(raw.sampleTrips) ? raw.sampleTrips.filter(isYmd) : [],
      stores, dishes: raw.dishes.slice(0, 300).map(cleanDish).filter(Boolean)
    };
  }
  const fresh = () => ({ v: 1, ny: NY, trips: [], sampleTrips: [], stores: [], dishes: [] });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = fresh();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || fresh(); save(); };
  const findDish = id => st.dishes.find(x => x.id === id);
  const store = name => name ? st.stores.find(x => same(x.name) === same(name)) : null;
  const isOff = (name, day) => { const s = store(name); return !!s && s.off.includes(day); };

  // ---------- 振り分け ----------
  function assign(dish, it) {
    const D = dish.date, N = keepDays(it.keep);
    const before = st.trips.filter(t => t <= D);
    const ok = before.filter(t => !isOff(it.store, t));
    if (!ok.length) {
      let reason;
      if (!st.trips.length) reason = "";
      else if (!before.length) reason = `${md(D)}までに買い出しの日がありません。`;
      else reason = `${md(D)}までの買い出しの日は、${store(it.store).name}が休みです。`;
      return { trip: null, reason };
    }
    if (N === Infinity) return { trip: ok[0], warn: "" };
    const t = ok[ok.length - 1], gap = gapDays(D, t);
    return { trip: t, warn: gap > N ? `${keepShort(it.keep)}ですが、使う日の${gap}日前に買うことになります。` : "" };
  }
  // 同じ日・同じ店の同じ材料は1行にまとめる
  function shopping() {
    const groups = new Map(), none = [];
    const dishes = st.dishes.slice().sort((a, b) => a.date.localeCompare(b.date) || a.added - b.added);
    const put = (list, dish, it, a) => {
      const k = same(it.name) + "|" + same(it.store);
      let line = list.find(x => x.k === k);
      if (!line) { line = { k, name: it.name, store: it.store, parts: [], warns: [], reasons: [] }; list.push(line); }
      line.parts.push({ dish, it });
      if (a.warn && !line.warns.includes(a.warn)) line.warns.push(a.warn);
      if (a.reason && !line.reasons.includes(a.reason)) line.reasons.push(a.reason);
    };
    dishes.forEach(d => d.items.forEach(it => {
      const a = assign(d, it);
      if (!a.trip) return put(none, d, it, a);
      if (!groups.has(a.trip)) groups.set(a.trip, []);
      put(groups.get(a.trip), d, it, a);
    }));
    const order = l => l.sort((a, b) => (a.store || "￿").localeCompare(b.store || "￿", "ja") || a.name.localeCompare(b.name, "ja"));
    order(none); groups.forEach(order);
    return { none, groups: [...groups.keys()].sort().map(t => ({ trip: t, lines: groups.get(t) })) };
  }
  const lineDone = l => l.parts.every(p => p.it.done);

  // ---------- 表示 ----------
  let view = "menu", flashId = null;
  document.querySelectorAll(".sw button").forEach(b => b.addEventListener("click", () => setView(b.dataset.v)));
  function setView(v) { view = v; document.querySelectorAll(".sw button").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.v === v))); render(); }

  function renderMenu() {
    const box = $("days"); box.replaceChildren();
    menuDays(st.ny).forEach(day => {
      const li = el("li", "day" + (day === today ? " today" : "") + (day < today ? " past" : "") + (dayNote(day) && dayNote(day) !== "三が日" ? " hare" : ""));
      const d = parseYmd(day);
      const h = el("div", "day-h");
      const num = el("span", "dnum", String(d.getDate()));
      const lab = el("span", "dlab");
      lab.append(el("span", null, `${d.getMonth() + 1}月・${wd(day)}`));
      if (dayNote(day)) lab.append(el("b", null, dayNote(day)));
      if (day === today) lab.append(el("b", "now", "今日"));
      h.append(num, lab);
      const body = el("div", "day-b");
      const ds = st.dishes.filter(x => x.date === day).sort((a, b) => a.added - b.added);
      ds.forEach(x => {
        const b = el("button", "dish"); b.type = "button";
        if (x.id === flashId) b.classList.add("flash");
        const done = x.items.filter(i => i.done).length;
        b.append(el("span", "dn", x.name));
        b.append(el("span", "di", x.items.length ? x.items.slice(0, 6).map(i => i.name).join("・") + (x.items.length > 6 ? ` ほか${x.items.length - 6}品` : "") : "材料はまだありません"));
        b.append(el("span", "dc", x.items.length ? (done === x.items.length ? "そろった" : `${done}/${x.items.length}`) : "＋材料"));
        if (x.items.length && done === x.items.length) b.classList.add("ok");
        b.setAttribute("aria-label", `${md(day)}の${x.name}、材料${x.items.length}品${x.items.length ? `、買った${done}品` : ""}。開いて編集`);
        b.addEventListener("click", () => openDish(x.id));
        body.append(b);
      });
      const add = el("button", "add-dish", ds.length ? "＋" : "＋ 献立"); add.type = "button";
      add.setAttribute("aria-label", `${md(day)}に献立を足す`);
      add.addEventListener("click", () => openDish(null, day));
      body.append(add);
      li.append(h, body); box.append(li);
    });
  }

  function renderCal() {
    const box = $("cal"); box.replaceChildren();
    WD.split("").forEach(w => box.append(el("span", "cw", w)));
    const days = tripDays(st.ny);
    for (let i = 0; i < parseYmd(days[0]).getDay(); i++) box.append(el("span", "cb"));
    const dishDays = new Set(st.dishes.map(x => x.date));
    days.forEach((day, i) => {
      const d = parseYmd(day), on = st.trips.includes(day);
      const offs = st.stores.filter(s => s.off.includes(day)).map(s => s.name);
      const b = el("button", "cd" + (day < today ? " past" : "")); b.type = "button";
      b.setAttribute("aria-pressed", String(on));
      b.append(el("span", "cdn", i === 0 || d.getDate() === 1 ? short(day) : String(d.getDate())));
      const marks = el("span", "cm");
      if (offs.length) marks.append(el("span", "off", "休"));
      if (dishDays.has(day)) marks.append(el("span", "dot"));
      b.append(marks);
      if (on) b.append(el("span", "cart", "買"));
      b.setAttribute("aria-label", `${mdw(day)}${dayNote(day) ? "・" + dayNote(day) : ""}、${on ? "買い出しに行く" : "行かない"}${offs.length ? `、${offs.join("と")}が休み` : ""}${dishDays.has(day) ? "、献立あり" : ""}`);
      b.addEventListener("click", () => {
        if (on) st.trips = st.trips.filter(t => t !== day); else st.trips = [...st.trips, day].sort();
        save(); render();
        const nb = box.querySelectorAll(".cd")[i]; if (nb) nb.focus();
      });
      box.append(b);
    });
  }

  function renderStores() {
    $("storeCount").textContent = st.stores.length ? `（${st.stores.length}店）` : "";
    const ul = $("storeList"); ul.replaceChildren();
    st.stores.forEach((s, si) => {
      const li = el("li", "store");
      const top = el("div", "st-top");
      top.append(el("b", null, s.name));
      top.append(el("span", "st-sum", s.off.length ? `休み：${s.off.map(short).join("・")}` : "休みの日を選んでください"));
      const del = el("button", "x", "×"); del.type = "button"; del.setAttribute("aria-label", `「${s.name}」を消す`);
      del.addEventListener("click", () => {
        const snap = snapshot(); st.stores.splice(si, 1); save(); render();
        toast(`「${s.name}」を消しました。材料の店の名前はそのままです。`, () => { restore(snap); render(); });
      });
      top.append(del);
      const days = el("div", "offs"); days.setAttribute("role", "group"); days.setAttribute("aria-label", `${s.name}の休みの日`);
      menuDays(st.ny).forEach(day => {
        const l = el("label"); const c = el("input"); c.type = "checkbox"; c.checked = s.off.includes(day);
        c.setAttribute("aria-label", `${mdw(day)}は休み`);
        c.addEventListener("change", () => {
          s.off = c.checked ? [...s.off, day].sort() : s.off.filter(x => x !== day);
          save(); renderCal(); renderShop(); top.querySelector(".st-sum").textContent = s.off.length ? `休み：${s.off.map(short).join("・")}` : "休みの日を選んでください";
        });
        l.append(c, el("span", null, `${short(day)}${wd(day)}`));
        days.append(l);
      });
      li.append(top, days); ul.append(li);
    });
  }

  function lineNode(l, trip) {
    const li = el("li", "ln" + (lineDone(l) ? " done" : ""));
    const lab = el("label", "ln-l");
    const c = el("input"); c.type = "checkbox"; c.checked = lineDone(l); c.dataset.k = (trip || "none") + "|" + l.k;
    c.addEventListener("change", () => {
      l.parts.forEach(p => { p.it.done = c.checked; });
      save(); renderShop(); renderCounts();
      const n = document.querySelector(`#shopList input[data-k="${CSS.escape(c.dataset.k)}"]`); if (n) n.focus();
    });
    const qtys = [...new Set(l.parts.map(p => p.it.qty).filter(Boolean))];
    const main = el("span", "ln-m");
    main.append(el("span", "ln-n", l.name));
    if (qtys.length) main.append(el("span", "ln-q", qtys.join("＋")));
    if (l.parts.length > 1) main.append(el("span", "ln-x", `×${l.parts.length}`));
    const uses = [];
    l.parts.forEach(p => { const u = `${short(p.dish.date)} ${p.dish.name}`; if (!uses.includes(u)) uses.push(u); });
    const keeps = [...new Set(l.parts.map(p => keepShort(p.it.keep)))];
    const meta = el("span", "ln-meta", [uses.join("、") + "に使う", keeps.join("・"), l.store].filter(Boolean).join("・"));
    lab.append(c, main, meta);
    li.append(lab);
    [...l.warns, ...l.reasons].forEach(w => li.append(el("p", "ln-w", w)));
    return li;
  }

  function renderShop() {
    const s = shopping(), box = $("shopList");
    box.replaceChildren();
    const all = [...s.none, ...s.groups.flatMap(g => g.lines)];
    const left = all.filter(l => !lineDone(l)).length;
    if (!all.length) {
      $("shopSum").textContent = "";
      box.append(el("p", "none", "材料の入った献立がまだありません。「献立」で材料を入れると、ここに並びます。"));
    } else if (!st.trips.length) {
      $("shopSum").textContent = `${all.length}品（あと${left}品）。上のカレンダーで買い出しに行ける日を選ぶと、日ごとに分かれます。`;
    } else {
      $("shopSum").textContent = `買い出し${s.groups.length}回・${all.length}品` + (left ? `（あと${left}品）` : "。すべて買いました。");
    }
    if (s.none.length) {
      const sec = el("section", "grp none-g");
      const h = el("h3", "g-h");
      h.append(el("span", "g-d", st.trips.length ? "買う日が決まらない物" : "買う物"), el("span", "g-c", `${s.none.length}品`));
      const ul = el("ul", "lines"); s.none.forEach(l => ul.append(lineNode(l, null)));
      sec.append(h);
      if (st.trips.length) sec.append(el("p", "g-note", "使う日より前に、買い出しの日を足してください。"));
      sec.append(ul); box.append(sec);
    }
    s.groups.forEach(g => {
      const sec = el("section", "grp" + (g.trip < today ? " past" : "") + (g.trip === today ? " today" : ""));
      const h = el("h3", "g-h");
      const dd = el("span", "g-d", mdw(g.trip));
      if (dayNote(g.trip)) dd.append(el("small", null, dayNote(g.trip)));
      if (g.trip === today) dd.append(el("small", "now", "今日"));
      const left = g.lines.filter(l => !lineDone(l)).length;
      h.append(dd, el("span", "g-c", left ? `${g.lines.length}品` : `${g.lines.length}品・済`));
      sec.append(h);
      const offs = st.stores.filter(x => x.off.includes(g.trip)).map(x => x.name);
      if (offs.length) sec.append(el("p", "g-note", `この日は${offs.join("、")}が休み`));
      const ul = el("ul", "lines"); g.lines.forEach(l => ul.append(lineNode(l, g.trip)));
      sec.append(ul); box.append(sec);
    });
    $("copyRow").hidden = !all.length;
    $("uncheckAll").hidden = !all.some(lineDone);
    renderPicks(all.length > 0);
  }

  function renderPicks(any) {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["保存容器", ...st.dishes.map(d => d.name)]);
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    const box = $("picks");
    if (!ok.length || !any) { box.hidden = true; $("pickList").replaceChildren(); return; }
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

  function renderCounts() {
    const n = st.dishes.length, items = shopping(), all = [...items.none, ...items.groups.flatMap(g => g.lines)];
    const left = all.filter(l => !lineDone(l)).length;
    $("cMenu").textContent = n ? `${n}` : "";
    $("cShop").textContent = all.length ? (left ? `${left}` : "済") : "";
    $("cShop").setAttribute("aria-label", all.length ? (left ? `あと${left}品` : "すべて買った") : "");
  }

  function renderNames() {
    const seen = new Set(), names = [];
    st.stores.forEach(s => { if (!seen.has(same(s.name))) { seen.add(same(s.name)); names.push(s.name); } });
    st.dishes.forEach(d => d.items.forEach(i => { if (i.store && !seen.has(same(i.store))) { seen.add(same(i.store)); names.push(i.store); } }));
    $("storeNames").replaceChildren(...names.slice(0, 30).map(v => { const o = el("option"); o.value = v; return o; }));
    const iseen = new Set(), inames = [];
    st.dishes.forEach(d => d.items.forEach(i => { if (!iseen.has(same(i.name))) { iseen.add(same(i.name)); inames.push(i.name); } }));
    PRESETS.forEach(p => p.items.forEach(i => { if (!iseen.has(same(i[0]))) { iseen.add(same(i[0])); inames.push(i[0]); } }));
    $("itemNames").replaceChildren(...inames.slice(0, 120).map(v => { const o = el("option"); o.value = v; return o; }));
  }

  function render() {
    const any = st.dishes.length > 0;
    $("first").hidden = any; $("sw").hidden = !any;
    $("sampleBar").hidden = !st.dishes.some(x => x.sample);
    const old = any && st.ny < NY;
    $("oldBar").hidden = !old;
    if (old) $("oldTxt").textContent = `${st.ny - 1}〜${st.ny}年の年末年始の記録です。`;
    $("menuView").hidden = !any || view !== "menu";
    $("shopView").hidden = !any || view !== "shop";
    if (any) { if (view === "menu") renderMenu(); else { renderCal(); renderStores(); renderShop(); } }
    renderCounts(); renderNames();
    flashId = null;
  }

  // ---------- 店 ----------
  $("storeIn").addEventListener("input", () => { $("storeErr").textContent = ""; $("storeIn").removeAttribute("aria-invalid"); });
  $("storeForm").addEventListener("submit", e => {
    e.preventDefault();
    const name = str($("storeIn").value, 20);
    const bad = m => { $("storeErr").textContent = m; $("storeIn").setAttribute("aria-invalid", "true"); $("storeIn").focus(); };
    if (!name) return bad("お店の名前を入れてください（例：駅前のスーパー）。");
    if (store(name)) return bad(`「${store(name).name}」はもう入っています。`);
    st.stores.push({ name, off: [], sample: false }); save();
    $("storeIn").value = ""; render();
    $("storeMsg").textContent = `「${name}」を足しました。休みの日を選んでください。`;
    const last = $("storeList").lastElementChild; if (last) { const c = last.querySelector("input"); if (c) c.focus(); }
  });

  // ---------- チェック ----------
  $("uncheckAll").addEventListener("click", () => {
    const snap = snapshot();
    st.dishes.forEach(d => d.items.forEach(i => { i.done = false; })); save(); render();
    toast("チェックをすべて外しました。", () => { restore(snap); render(); });
  });

  // ---------- コピー ----------
  function listText() {
    const s = shopping(), out = ["年末年始の買い出し"];
    const line = l => `${lineDone(l) ? "☑" : "□"} ${l.name}${[...new Set(l.parts.map(p => p.it.qty).filter(Boolean))].length ? " " + [...new Set(l.parts.map(p => p.it.qty).filter(Boolean))].join("＋") : ""}${l.store ? `［${l.store}］` : ""}`;
    if (s.none.length) { out.push("", st.trips.length ? "■ 買う日が決まらない物" : "■ 買う物"); s.none.forEach(l => out.push(line(l))); }
    s.groups.forEach(g => { out.push("", `■ ${mdw(g.trip)}`); g.lines.forEach(l => out.push(line(l))); });
    return out.join("\n");
  }
  $("copyBtn").addEventListener("click", async () => {
    const t = listText();
    $("copyArea").hidden = true;
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) throw 0;
      await navigator.clipboard.writeText(t);
      $("copyMsg").textContent = "コピーしました。メモやメッセージに貼りつけられます。";
    } catch (e) {
      $("copyArea").value = t; $("copyArea").hidden = false; $("copyArea").focus(); $("copyArea").select();
      $("copyMsg").textContent = "コピーできませんでした。下のリストを長押しして選んでください。";
    }
  });

  // ---------- 献立の入力 ----------
  let editId = null, dishSel = "", daySel = "", keepTarget = null, keepPrev = "";
  const dishFc = window.FreeChoice({
    key: CK, set: "dish", label: "献立", max: 20, placeholder: "ローストビーフ",
    builtins: () => PRESETS.map(p => ({ value: p.name, label: p.name })),
    onChange: () => renderDishChips(),
    onPick: v => { dishSel = v; renderDishChips(); fillFromPreset(); }
  });
  const keepFc = window.FreeChoice({
    key: CK, set: "keep", label: "日持ちの日数", max: 8, placeholder: "5", list: "open", noOpenButton: true, listLabel: "自分で入れた日持ち",
    builtins: () => KEEP.map(k => ({ value: k.value, label: k.label })),
    validate: v => { const m = v.normalize("NFKC").match(/^(\d{1,2})\s*日?\s*(もつ)?$/); return m && Number(m[1]) >= 1 && Number(m[1]) <= 60 ? "" : "何日もつかを、1〜60の数字で入れてください（例：5）。"; },
    transform: v => `${Number(v.normalize("NFKC").match(/\d+/)[0])}日もつ`,
    onChange: () => refillKeeps(),
    onPick: v => { refillKeeps(); if (keepTarget) { keepTarget.value = v; keepTarget.dataset.prev = v; keepTarget.focus(); } keepTarget = null; },
    onCancel: () => { if (keepTarget) { keepTarget.value = keepPrev; keepTarget.focus(); } keepTarget = null; }
  });
  $("keepFc").append(keepFc.root);

  function chip(name, v, checked, onClick, text) {
    const l = el("label"); const r = el("input"); r.type = "radio"; r.name = name; r.value = v; r.checked = checked;
    r.addEventListener("click", onClick);
    l.append(r, el("span", null, text || v)); return l;
  }
  function renderDayPick() {
    $("dayPick").replaceChildren(...menuDays(st.ny).map(d => {
      const l = chip("dday", d, d === daySel, () => { daySel = d; }, "");
      const sp = l.querySelector("span"); sp.replaceChildren(el("b", null, short(d)), el("small", null, dayNote(d) && dayNote(d) !== "三が日" ? dayNote(d) : wd(d)));
      l.querySelector("input").setAttribute("aria-label", mdw(d) + (dayNote(d) ? "・" + dayNote(d) : ""));
      return l;
    }));
  }
  function renderDishChips() {
    const names = PRESETS.map(p => p.name), own = dishFc.values();
    const c = v => chip("dname", v, v === dishSel, () => { dishSel = v; renderDishChips(); fillFromPreset(); });
    const nodes = names.map(c);
    own.forEach(v => nodes.push(dishFc.wrap(c(v), v)));
    if (dishSel && !names.includes(dishSel) && !own.includes(dishSel)) nodes.push(c(dishSel));
    $("dishChips").replaceChildren(...nodes, dishFc.root);
    renderHint();
  }
  const rowNames = () => [...$("rows").querySelectorAll(".r-name")].map(i => same(i.value)).filter(Boolean);
  function renderHint() {
    const p = PRESETS.find(x => x.name === dishSel), h = $("dishHint"); h.replaceChildren();
    if (!p) return;
    const have = rowNames(), miss = p.items.filter(i => !have.includes(same(i[0])));
    if (!miss.length) return;
    const b = el("button", "link", have.length ? `「${p.name}」の定番の材料を足す（${miss.length}品）` : `「${p.name}」の定番の材料を入れる（${miss.length}品）`); b.type = "button";
    b.addEventListener("click", () => { addPresetRows(p); });
    h.append(b);
  }
  function addPresetRows(p) {
    const have = rowNames();
    $("rows").querySelectorAll("li").forEach(li => { if (!li.querySelector(".r-name").value.trim() && !li.querySelector(".r-qty").value.trim()) li.remove(); });
    p.items.filter(i => !have.includes(same(i[0]))).forEach(i => addRow({ name: i[0], qty: i[1], keep: i[2], store: "" }));
    renderHint(); updateRowCount();
  }
  function fillFromPreset() {
    const p = PRESETS.find(x => x.name === dishSel);
    if (p && !rowNames().length) addPresetRows(p);
  }
  function refillKeeps() {
    $("rows").querySelectorAll(".r-keep").forEach(s => { const v = s.value === "__free" ? (s.dataset.prev || "chill") : s.value; keepFc.fillSelect(s, v, "", keepOf(v) ? null : v, "chill"); s.dataset.prev = s.value; });
  }
  function updateRowCount() { const n = $("rows").children.length; $("rowCount").textContent = n ? `（${n}品）` : ""; }
  function addRow(it) {
    it = it || { name: "", qty: "", keep: "chill", store: "" };
    const li = el("li", "r"); if (it.id) li.dataset.id = it.id; if (it.done) li.dataset.done = "1";
    const n = el("input", "r-name"); n.type = "text"; n.maxLength = 24; n.autocomplete = "off"; n.placeholder = "かまぼこ"; n.value = it.name; n.setAttribute("list", "itemNames"); n.setAttribute("aria-label", "材料の名前");
    const q = el("input", "r-qty"); q.type = "text"; q.maxLength = 14; q.autocomplete = "off"; q.placeholder = "1本"; q.value = it.qty; q.setAttribute("aria-label", "量");
    const k = el("select", "r-keep"); k.setAttribute("aria-label", "日持ち");
    keepFc.fillSelect(k, it.keep, "", keepOf(it.keep) ? null : it.keep, "chill"); k.dataset.prev = k.value;
    k.addEventListener("change", () => {
      if (k.value === "__free") { keepTarget = k; keepPrev = k.dataset.prev || "chill"; keepFc.open(); }
      else k.dataset.prev = k.value;
    });
    const s = el("input", "r-store"); s.type = "text"; s.maxLength = 20; s.autocomplete = "off"; s.placeholder = "店（なくても可）"; s.value = it.store; s.setAttribute("list", "storeNames"); s.setAttribute("aria-label", "買う店");
    const x = el("button", "x", "×"); x.type = "button"; x.setAttribute("aria-label", "この材料を外す");
    x.addEventListener("click", () => { const nx = li.nextElementSibling || li.previousElementSibling; li.remove(); updateRowCount(); renderHint(); (nx ? nx.querySelector(".r-name") : $("addRow")).focus(); });
    n.addEventListener("input", () => { n.removeAttribute("aria-invalid"); $("dishErr").textContent = ""; });
    n.addEventListener("change", renderHint);
    const top = el("div", "r-top"); top.append(n, q, x);
    const bot = el("div", "r-bot"); bot.append(k, s);
    li.append(top, bot); $("rows").append(li); updateRowCount();
    return li;
  }
  $("addRow").addEventListener("click", () => { addRow().querySelector(".r-name").focus(); });

  function openDish(id, day) {
    editId = id || null;
    const d = id ? findDish(id) : null;
    $("dH").textContent = d ? "献立を編集" : "献立を入れる";
    daySel = d ? d.date : (day || menuDays(st.ny)[5]);
    dishSel = d ? d.name : "";
    $("rows").replaceChildren();
    if (d) d.items.forEach(i => addRow(i));
    updateRowCount();
    dishFc.close(); keepFc.close(); keepTarget = null;
    renderDayPick(); renderDishChips();
    $("dishErr").textContent = "";
    $("dishDel").hidden = !d;
    $("dish").showModal();
    const first = $("dishChips").querySelector("input:checked") || $("dishChips").querySelector("input");
    if (first) first.focus();
  }
  $("firstAdd").addEventListener("click", () => openDish(null, menuDays(st.ny)[5]));
  $("dishCancel").addEventListener("click", () => $("dish").close());
  $("dishForm").addEventListener("submit", e => {
    e.preventDefault();
    const err = (m, node) => { $("dishErr").textContent = m; if (node) { node.setAttribute("aria-invalid", "true"); node.focus(); } };
    if (!daySel) return err("使う日を選んでください。", $("dayPick").querySelector("input"));
    if (!dishSel) return err("献立を選ぶか、「＋ 自分で入力」で入れてください。", $("dishChips").querySelector("input"));
    const items = [];
    for (const li of $("rows").children) {
      const name = str(li.querySelector(".r-name").value, 24), qty = li.querySelector(".r-qty").value;
      if (!name && !qty.trim() && !li.querySelector(".r-store").value.trim()) continue;
      if (!name) return err("材料の名前を入れてください。いらない行は「×」で外せます。", li.querySelector(".r-name"));
      let keep = li.querySelector(".r-keep").value; if (keep === "__free") keep = li.querySelector(".r-keep").dataset.prev || "chill";
      items.push(cleanItem({ id: li.dataset.id || uid(), name, qty, keep, store: li.querySelector(".r-store").value, done: li.dataset.done === "1" }));
    }
    const old = editId ? findDish(editId) : null;
    const snap = snapshot();
    const rec = cleanDish({ id: editId || uid(), date: daySel, name: dishSel, items, added: old ? old.added : Date.now(), sample: old ? old.sample : false });
    if (old) st.dishes[st.dishes.indexOf(old)] = rec; else st.dishes.push(rec);
    // 材料の店で、まだ入っていない店は「お店の休み」に足しておく
    items.forEach(i => { if (i.store && !store(i.store) && st.stores.length < 40) st.stores.push({ name: i.store, off: [], sample: false }); });
    save(); flashId = rec.id; $("dish").close();
    if (view !== "menu") setView("menu"); else render();
    toast(old ? `「${rec.name}」を更新しました。` : `${md(rec.date)}に「${rec.name}」を入れました（材料${items.length}品）。`, () => { restore(snap); render(); });
  });
  $("dishDel").addEventListener("click", () => {
    const d = findDish(editId); if (!d) return;
    const snap = snapshot(); st.dishes = st.dishes.filter(x => x !== d); save();
    $("dish").close(); render();
    toast(`「${d.name}」を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot();
    const y = st.ny - 1, ny = st.ny;
    const p = name => PRESETS.find(x => x.name === name);
    const S = "駅前のスーパー", F = "商店街の魚屋";
    const mk = (date, name, extra, edit) => {
      let items = (p(name) ? p(name).items : []).map(i => ({ name: i[0], qty: i[1], keep: i[2], store: S }));
      if (edit) items = edit(items);
      st.dishes.push(cleanDish({ id: uid(), date, name, items: items.concat(extra || []), added: Date.now() + st.dishes.length, sample: true }));
    };
    mk(`${y}-12-30`, "おせち");
    mk(`${y}-12-30`, "煮しめ");
    mk(`${y}-12-31`, "年越しそば");
    mk(`${ny}-01-01`, "お雑煮");
    mk(`${ny}-01-01`, "お刺身", null, items => items.map(i => i.keep === "fresh" ? { ...i, store: F } : i));
    mk(`${ny}-01-02`, "寄せ鍋", null, items => items.map(i => i.name === "たら" ? { ...i, store: F } : i));
    [[S, [`${ny}-01-01`, `${ny}-01-02`]], [F, [`${ny}-01-01`, `${ny}-01-02`, `${ny}-01-03`]]].forEach(([name, off]) => {
      const s = store(name); if (s) s.off = [...new Set([...s.off, ...off])].sort(); else st.stores.push({ name, off, sample: true });
    });
    const add = [`${y}-12-27`, `${y}-12-30`, `${y}-12-31`].filter(t => !st.trips.includes(t));
    st.trips = [...st.trips, ...add].sort(); st.sampleTrips = add;
    save(); render();
    toast("例を入れました。「買い物リスト」で、日ごとの振り分けを見られます。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    st.dishes = st.dishes.filter(x => !x.sample);
    st.stores = st.stores.filter(x => !x.sample);
    st.trips = st.trips.filter(t => !st.sampleTrips.includes(t)); st.sampleTrips = [];
    save(); render();
    toast("例を消しました。", () => { restore(snap); render(); });
  });
  $("shiftYear").addEventListener("click", () => {
    const snap = snapshot(), n = NY - st.ny;
    const sh = s => { const [y, m, d] = s.split("-"); return `${Number(y) + n}-${m}-${d}`; };
    st.trips = st.trips.map(sh); st.sampleTrips = [];
    st.stores.forEach(s => { s.off = s.off.map(sh); });
    st.dishes.forEach(d => { d.date = sh(d.date); d.items.forEach(i => { i.done = false; }); });
    st.ny = NY; save(); render();
    toast("今度の年末年始に移しました。チェックは外してあります。", () => { restore(snap); render(); });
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
    const blob = new Blob([JSON.stringify({ app: "nenmatsu", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `nenmatsu-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "nenmatsu") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || (!data.dishes.length && !data.stores.length && !data.trips.length)) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.dishes.length && !confirm(`今の献立を、ファイルの${data.dishes.length}件と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {};
      ["dish", "keep"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    render();
    $("moveMsg").textContent = `献立${data.dishes.length}件を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  render();
})();
