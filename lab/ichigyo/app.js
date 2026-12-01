// 一行日記 — 1日1行だけ書く日記。気分の色を残し、ほかの年の同じ日の1行を並べて読む。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-ichigyo-v1";
  const CK = KEY + ".custom";
  const MAX = 60;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const pad = n => String(n).padStart(2, "0");
  const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayKey = () => keyOf(new Date());
  const parse = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
  const okKey = k => typeof k === "string" && /^\d{4}-\d{2}-\d{2}$/.test(k) && keyOf(parse(k)) === k && +k.slice(0, 4) >= 1900 && +k.slice(0, 4) <= 2200;
  const DOW = ["日", "月", "火", "水", "木", "金", "土"];
  const md = k => { const d = parse(k); return `${d.getMonth() + 1}月${d.getDate()}日`; };
  const full = k => { const d = parse(k); return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日（${DOW[d.getDay()]}）`; };
  const shiftDay = (k, n) => { const d = parse(k); d.setDate(d.getDate() + n); return keyOf(d); };
  const oneLine = s => String(s).replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
  const str = (v, max) => typeof v === "string" ? oneLine(v).slice(0, max) : "";
  const same = s => String(s).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const reduce = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } };

  // 気分の色（決まった色）。自分で入れた気分は、くすんだ色で出す。
  const MOODS = [
    { label: "うれしい", c: "#E3A03A" },
    { label: "たのしい", c: "#E07058" },
    { label: "おだやか", c: "#5FA27A" },
    { label: "ふつう", c: "#A19B8E" },
    { label: "つかれた", c: "#8D7DB8" },
    { label: "かなしい", c: "#5683B6" },
    { label: "いらいら", c: "#BF4139" }
  ];
  const CUSTOM_C = "#B9A98A";
  const colorOf = m => { const b = MOODS.find(x => x.label === m); return b ? b.c : m ? CUSTOM_C : ""; };

  // ---------- 保存 ----------
  function cleanDay(r) {
    if (!r || typeof r !== "object") return null;
    const t = str(r.t, MAX);
    if (!t) return null;
    return { t, m: str(r.m, 20), at: Number.isFinite(r.at) ? r.at : Date.now(), sample: r.sample === true };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !raw.days || typeof raw.days !== "object" || Array.isArray(raw.days)) return null;
    const days = {};
    Object.keys(raw.days).slice(0, 40000).forEach(k => { if (okKey(k)) { const d = cleanDay(raw.days[k]); if (d) days[k] = d; } });
    return { v: 1, days };
  }
  const blank = () => ({ v: 1, days: {} });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = blank();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast("保存できませんでした。ブラウザの保存領域を確かめてください。"); } };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || blank(); save(); };
  const count = () => Object.keys(st.days).length;

  let sel = todayKey();
  let calY = parse(sel).getFullYear(), calM = parse(sel).getMonth();
  let mood = "";

  // ---------- 気分のチップ ----------
  const moodFc = window.FreeChoice({
    key: CK, set: "mood", label: "気分", max: 12, placeholder: "ほっとした",
    builtins: () => MOODS.map(x => ({ value: x.label, label: x.label })),
    onChange: () => { renderMoods(); renderCal(); }, onPick: v => { mood = v; renderMoods(); }
  });
  function moodChip(v) {
    const l = el("label", "mood");
    const r = el("input"); r.type = "radio"; r.name = "mood"; r.value = v; r.checked = v === mood;
    r.addEventListener("click", () => { if (mood === v) { mood = ""; r.checked = false; } else mood = v; renderMoods(); });
    const s = el("span"); const dot = el("i", "dot"); dot.style.setProperty("--c", colorOf(v));
    if (!MOODS.some(x => x.label === v)) dot.classList.add("own");
    s.append(dot, document.createTextNode(v));
    l.append(r, s); return l;
  }
  function renderMoods() {
    const own = moodFc.values();
    const nodes = MOODS.map(x => moodChip(x.label));
    own.forEach(v => { if (!MOODS.some(x => x.label === v)) nodes.push(moodFc.wrap(moodChip(v), v)); });
    if (mood && !MOODS.some(x => x.label === mood) && !own.includes(mood)) nodes.push(moodChip(mood));
    $("moods").replaceChildren(...nodes, moodFc.root);
  }

  // ---------- 書く ----------
  const line = $("line");
  function updCount() { const n = [...line.value].length; $("count").textContent = `${n}/${MAX}`; $("count").classList.toggle("full", n >= MAX); }
  line.addEventListener("input", () => {
    const v = line.value.replace(/[\r\n]+/g, " ");
    if (v !== line.value) line.value = v;
    updCount(); $("wErr").textContent = ""; line.removeAttribute("aria-invalid"); $("savedMsg").textContent = "";
  });
  line.addEventListener("keydown", e => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (e.isComposing || e.keyCode === 229) return;
    $("wForm").requestSubmit();
  });
  function fail(msg) { $("wErr").textContent = msg; line.setAttribute("aria-invalid", "true"); line.setAttribute("aria-describedby", "wErr"); line.focus(); }

  $("wForm").addEventListener("submit", e => {
    e.preventDefault();
    if (sel > todayKey()) return fail("まだ来ていない日には書けません。");
    const t = oneLine(line.value);
    if (!t) return fail(st.days[sel] ? "1行書いてから押してください。この日を消すときは「この日を消す」を押します。" : "1行書いてから押してください。");
    const snap = snapshot();
    const had = !!st.days[sel];
    st.days[sel] = { t: t.slice(0, MAX), m: mood, at: Date.now(), sample: false };
    save(); render();
    $("savedMsg").textContent = `${md(sel)}の1行を${had ? "書き直しました" : "残しました"}。`;
    const page = document.querySelector(".page");
    if (!reduce()) { page.classList.remove("inked"); void page.offsetWidth; page.classList.add("inked"); }
    toast(had ? "書き直しました。" : "残しました。", () => { restore(snap); render(); });
  });
  $("delBtn").addEventListener("click", () => {
    if (!st.days[sel]) return;
    const snap = snapshot();
    delete st.days[sel]; save(); render();
    toast(`${md(sel)}の1行を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 日付 ----------
  function go(k, scroll) {
    if (!okKey(k)) return;
    const t = todayKey();
    sel = k > t ? t : k;
    const d = parse(sel); calY = d.getFullYear(); calM = d.getMonth();
    render(true);
    if (scroll) window.scrollTo({ top: 0, behavior: reduce() ? "auto" : "smooth" });
  }
  $("dPrev").addEventListener("click", () => go(shiftDay(sel, -1)));
  $("dNext").addEventListener("click", () => go(shiftDay(sel, 1)));
  $("toToday").addEventListener("click", () => go(todayKey()));
  $("dayInput").addEventListener("change", () => { if (okKey($("dayInput").value)) go($("dayInput").value); });
  $("mPrev").addEventListener("click", () => { calM--; if (calM < 0) { calM = 11; calY--; } renderCal(); });
  $("mNext").addEventListener("click", () => { calM++; if (calM > 11) { calM = 0; calY++; } renderCal(); });

  // ---------- ほかの年の同じ日 ----------
  const isLeap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  function sameDays(k) {
    const mmdd = k.slice(5), y = +k.slice(0, 4);
    const extra = mmdd === "02-28" && !isLeap(y) ? "02-29" : null;
    return Object.keys(st.days).filter(x => x !== k && (x.slice(5) === mmdd || (extra && x.slice(5) === extra))).sort().reverse();
  }
  function ago(k) {
    const n = +sel.slice(0, 4) - +k.slice(0, 4);
    return n > 0 ? `${n}年前` : n < 0 ? `${-n}年後` : "";
  }
  function renderYears() {
    $("yH").textContent = `ほかの年の${md(sel)}`;
    const ks = sameDays(sel);
    $("yList").replaceChildren(...ks.map(k => {
      const x = st.days[k];
      const li = el("li", "yr-i");
      const b = el("button", "yr-b"); b.type = "button";
      const bar = el("span", "bar"); bar.style.setProperty("--c", colorOf(x.m) || "transparent");
      const head = el("span", "yr-h");
      head.append(el("b", null, `${k.slice(0, 4)}年`), el("span", "ago", `${ago(k)}・${DOW[parse(k).getDay()]}曜`));
      if (x.m) head.append(el("span", "yr-m", x.m));
      b.append(bar, head, el("span", "yr-t", x.t));
      b.setAttribute("aria-label", `${full(k)}${x.m ? `、${x.m}` : ""}。${x.t}`);
      b.addEventListener("click", () => go(k, true));
      li.append(b); return li;
    }));
    const any = count() > 0;
    $("yEmpty").hidden = ks.length > 0;
    $("sampleBtn").hidden = Object.values(st.days).some(x => x.sample);
    $("yEmptyH").textContent = any ? `ほかの年の${md(sel)}は、まだありません。` : "まず、今日の1行を書いてみてください。";
    $("yEmptyP").textContent = any ? "書き続けると、1年後からここに「去年の今日」が並びます。どう見えるかは例で確かめられます。" : "書き続けると、1年後からここに「去年の今日」の1行が並びます。どう見えるかは例で確かめられます。";
    $("sampleBar").hidden = !Object.values(st.days).some(x => x.sample);
  }

  // ---------- 気分のカレンダー ----------
  function streak() {
    let k = todayKey(), n = 0;
    if (!st.days[k]) k = shiftDay(k, -1);
    while (st.days[k]) { n++; k = shiftDay(k, -1); }
    return n;
  }
  function renderCal() {
    $("calH").textContent = `${calY}年${calM + 1}月の気分`;
    const first = new Date(calY, calM, 1), days = new Date(calY, calM + 1, 0).getDate();
    const t = todayKey();
    const cells = [];
    for (let i = 0; i < first.getDay(); i++) cells.push(el("span", "c blank"));
    const tally = new Map(); let n = 0;
    for (let d = 1; d <= days; d++) {
      const k = `${calY}-${pad(calM + 1)}-${pad(d)}`;
      const x = st.days[k];
      const b = el("button", "c"); b.type = "button";
      b.append(el("span", "c-n", String(d)));
      if (x) {
        n++;
        b.classList.add("has");
        if (x.m) { b.classList.add("md"); b.style.setProperty("--c", colorOf(x.m)); tally.set(x.m, (tally.get(x.m) || 0) + 1); }
      }
      if (k === t) b.classList.add("today");
      if (k === sel) { b.classList.add("sel"); b.setAttribute("aria-current", "date"); }
      if (k > t) { b.disabled = true; b.classList.add("future"); }
      b.setAttribute("aria-label", `${calM + 1}月${d}日${x ? `、${x.m ? x.m + "、" : ""}${x.t}` : "、まだ書いていません"}`);
      b.addEventListener("click", () => go(k, true));
      cells.push(b);
    }
    $("grid").replaceChildren(...cells);
    const s = streak();
    const parts = [n ? `この月は${n}日書きました。` : "この月はまだ書いていません。"];
    if (s >= 2) parts.push(`今日まで${s}日続いています。`);
    $("calSum").textContent = parts.join("");
    const order = [...MOODS.map(x => x.label), ...[...tally.keys()].filter(m => !MOODS.some(x => x.label === m))];
    $("legend").replaceChildren(...order.filter(m => tally.has(m)).map(m => {
      const li = el("li"); const dot = el("i", "dot"); dot.style.setProperty("--c", colorOf(m));
      li.append(dot, document.createTextNode(`${m} ${tally.get(m)}日`)); return li;
    }));
    const now = new Date();
    $("mNext").disabled = calY > now.getFullYear() || (calY === now.getFullYear() && calM >= now.getMonth());
  }

  // ---------- ことばで探す ----------
  function renderFind() {
    const q = same($("q").value);
    if (!q) { $("fSum").textContent = ""; $("fList").replaceChildren(); return; }
    const hits = Object.keys(st.days).filter(k => same(st.days[k].t).includes(q) || same(st.days[k].m).includes(q)).sort().reverse();
    $("fSum").textContent = hits.length ? `${hits.length}日見つかりました。${hits.length > 60 ? "新しい60日を出しています。" : ""}` : "見つかりませんでした。ほかのことばで探してみてください。";
    $("fList").replaceChildren(...hits.slice(0, 60).map(k => {
      const x = st.days[k];
      const li = el("li"); const b = el("button", "f-b"); b.type = "button";
      const dot = el("i", "dot"); dot.style.setProperty("--c", colorOf(x.m) || "transparent"); if (!x.m) dot.classList.add("none");
      b.append(dot, el("span", "f-d", full(k)), el("span", "f-t", x.t));
      b.addEventListener("click", () => go(k, true));
      li.append(b); return li;
    }));
  }
  $("q").addEventListener("input", renderFind);

  // ---------- 紹介枠 ----------
  function renderPicks() {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const okUrl = u => { if (typeof u !== "string" || !/^https:\/\/\S+$/i.test(u)) return false; try { return new URL(u).protocol === "https:"; } catch (e) { return false; } };
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && okUrl(p.url) && p.when === "日記帳").slice(0, 3);
    const box = $("picks");
    if (!ok.length || !count()) { box.hidden = true; $("pickList").replaceChildren(); return; }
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

  // ---------- まとめて表示 ----------
  function render(loadForm) {
    const t = todayKey();
    if (sel > t) sel = t;
    $("dayLabel").replaceChildren(document.createTextNode(full(sel)));
    if (sel === t) $("dayLabel").append(el("span", "tag", "今日"));
    $("dNext").disabled = sel >= t;
    $("toToday").hidden = sel === t;
    $("dayInput").max = t; $("dayInput").value = sel;
    const x = st.days[sel];
    if (loadForm !== false) {
      line.value = x ? x.t : ""; mood = x ? x.m : "";
      $("wErr").textContent = ""; line.removeAttribute("aria-invalid"); $("savedMsg").textContent = "";
      moodFc.close();
    }
    updCount();
    $("saveBtn").textContent = x ? "書き直す" : "書く";
    $("delBtn").hidden = !x;
    line.setAttribute("aria-label", `${full(sel)}の1行`);
    renderMoods(); renderYears(); renderCal(); renderFind(); renderPicks();
  }

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot();
    const t = todayKey(), y = +t.slice(0, 4), mmdd = t.slice(5);
    const put = (k, tx, m) => { if (okKey(k) && !st.days[k] && k <= t) st.days[k] = { t: tx, m, at: Date.now(), sample: true }; };
    const ly = mmdd === "02-29" ? `${y - 1}-02-28` : `${y - 1}-${mmdd}`;
    const ly2 = mmdd === "02-29" ? `${y - 2}-02-28` : `${y - 2}-${mmdd}`;
    put(ly, "初めての一人暮らし。段ボールの山の中でカップ麺を食べた。", "つかれた");
    put(ly2, "友だちと夜中まで話した。笑いすぎてお腹が痛い。", "たのしい");
    put(shiftDay(t, -1), "雨の音を聞きながら、早めに寝た。", "おだやか");
    put(shiftDay(t, -2), "会議の資料が間に合わなかった。明日は早く出る。", "いらいら");
    put(shiftDay(t, -3), "帰り道の空がきれいで、写真を3枚撮った。", "うれしい");
    put(shiftDay(ly, -1), "引っ越しの前の日。部屋が広く見える。", "かなしい");
    save(); render();
    toast("例を入れました。上に去年の今日が出ています。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    Object.keys(st.days).forEach(k => { if (st.days[k].sample) delete st.days[k]; });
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
    const blob = new Blob([JSON.stringify({ app: "ichigyo", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `ichigyo-${todayKey()}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 1e7) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "ichigyo") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    const n = data ? Object.keys(data.days).length : 0;
    if (!n) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (count() && !confirm(`今の日記（${count()}日）を、ファイルの${n}日と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object" && Array.isArray(custom.mood)) {
      try { localStorage.setItem(CK, JSON.stringify({ mood: custom.mood.filter(v => typeof v === "string").slice(0, 60) })); } catch (e) {}
    }
    moodFc.refresh(); render();
    $("moveMsg").textContent = `${n}日ぶんを読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} moodFc.refresh(); render(); });
  });

  // 日付が変わったら、今日に合わせる
  let lastToday = todayKey();
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    const t = todayKey();
    if (t !== lastToday) { const wasToday = sel === lastToday; lastToday = t; if (wasToday && !oneLine(line.value)) go(t); else render(false); }
  });

  render();
})();
