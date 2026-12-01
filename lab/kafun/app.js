// 花粉メモ — 毎日の症状を3段階で押して記録し、薬・外出・天気・花粉の量のメモと、1週間の小さなグラフを出す。予報や医療の判断はしない。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-kafun-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const isYmd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(parseYmd(s)) === s;
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const WD = "日月火水木金土";
  const md = s => { const d = parseYmd(s); return `${d.getMonth() + 1}月${d.getDate()}日`; };
  const mdw = s => `${md(s)}（${WD[parseYmd(s).getDay()]}）`;
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  let today = ymd(new Date());

  const SYM = ["くしゃみ", "鼻水", "鼻づまり", "目のかゆみ", "のど", "肌のかゆみ"];
  const LV = ["少し", "まあまあ", "つらい"];
  const MED = ["飲み薬", "目薬", "点鼻薬"];
  const OUT = ["出なかった", "少しだけ", "長め"];
  const WX = ["晴れ", "くもり", "雨", "風が強い"];
  const POL = ["少ない", "多い", "とても多い"];
  const POL_MARK = { "少ない": "少", "多い": "多", "とても多い": "激" };

  // ---------- 保存 ----------
  const strList = (a, max, n) => Array.isArray(a) ? [...new Set(a.map(v => str(v, max)).filter(Boolean))].slice(0, n) : [];
  function cleanRec(r) {
    if (!r || typeof r !== "object") return null;
    const s = {};
    if (r.s && typeof r.s === "object" && !Array.isArray(r.s)) {
      Object.keys(r.s).slice(0, 30).forEach(k => { const name = str(k, 20); const v = r.s[k]; if (name && (v === 1 || v === 2 || v === 3)) s[name] = v; });
    }
    const rec = { s, med: strList(r.med, 20, 12), out: str(r.out, 20), wx: strList(r.wx, 20, 8), pol: str(r.pol, 20), note: str(r.note, 60) };
    if (r.sample === true) rec.sample = true;
    return isEmpty(rec) ? null : rec;
  }
  const isEmpty = r => !Object.keys(r.s).length && !r.med.length && !r.out && !r.wx.length && !r.pol && !r.note;
  function clean(raw) {
    const days = {};
    if (raw && raw.days && typeof raw.days === "object" && !Array.isArray(raw.days)) {
      Object.keys(raw.days).filter(isYmd).sort().slice(-3000).forEach(k => { const r = cleanRec(raw.days[k]); if (r) days[k] = r; });
    }
    return { days };
  }
  let st = { days: {} };
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
  let saveFailed = false;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(st)); saveFailed = false; }
    catch (e) { saveFailed = true; toast("保存できませんでした。ブラウザの設定で、サイトのデータの保存を許可してください。"); }
  }
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)); save(); };
  const blank = () => ({ s: {}, med: [], out: "", wx: [], pol: "", note: "" });
  const recOf = d => st.days[d] || blank();
  const score = r => Object.values(r.s).reduce((a, b) => a + b, 0);

  // ---------- 選んでいる日 ----------
  let cur = today;
  let weekStart = mondayOf(today);
  function mondayOf(s) { const d = parseYmd(s); return addDays(s, -((d.getDay() + 6) % 7)); }
  function edit(fn) {
    const r = st.days[cur] ? st.days[cur] : blank();
    fn(r);
    delete r.sample;
    if (isEmpty(r)) delete st.days[cur]; else st.days[cur] = r;
    save();
    if (!saveFailed) $("saved").textContent = `${md(cur)}の記録を保存しました。`;
    renderDay(); renderWeek(); renderHist(); renderPicks(); renderSampleBar();
  }
  function setDay(d) {
    if (!isYmd(d)) return;
    if (noteTimer) saveNote();
    if (d > today) d = today;
    cur = d;
    weekStart = mondayOf(d);
    $("saved").textContent = "";
    renderDay(); renderWeek(); renderHist();
  }

  // ---------- 自分で入力 ----------
  const fcs = {};
  function makeFc(set, label, builtins, placeholder, onPick) {
    fcs[set] = window.FreeChoice({
      key: CK, set, label, max: 20, placeholder,
      builtins: () => builtins.map(v => ({ value: v, label: v })),
      onChange: () => renderDay(),
      onPick
    });
  }
  makeFc("sym", "症状", SYM, "頭が重い", v => {
    renderDay();
    const b = document.querySelector(`.sym[data-name="${CSS.escape(v)}"] .lv`);
    if (b) b.focus();
  });
  makeFc("med", "薬", MED, "いつもの飲み薬", v => edit(r => { if (!r.med.includes(v)) r.med.push(v); }));
  makeFc("out", "外出", OUT, "通勤だけ", v => edit(r => { r.out = v; }));
  makeFc("wx", "天気", WX, "黄砂", v => edit(r => { if (!r.wx.includes(v)) r.wx.push(v); }));
  makeFc("pol", "花粉の量", POL, "やや多い", v => edit(r => { r.pol = v; }));
  $("symAdd").append(fcs.sym.root);
  fcs.sym.root.querySelector(".fc-open").textContent = "＋ 症状を自分で入力";

  // ---------- 今日の記録 ----------
  function symNames(r) {
    const own = fcs.sym.values();
    const names = SYM.concat(own.filter(v => !SYM.includes(v)));
    Object.keys(r.s).forEach(k => { if (!names.includes(k)) names.push(k); });
    return names;
  }
  function symColor(name) { const i = SYM.indexOf(name); return i >= 0 ? "c" + i : "cx"; }
  function renderDay() {
    today = ymd(new Date());
    const r = recOf(cur);
    $("dayInput").max = today;
    $("dayInput").value = cur;
    $("dayLabel").textContent = cur === today ? "今日" : cur === addDays(today, -1) ? "きのう" : mdw(cur);
    $("nextDay").disabled = cur >= today;
    $("delDay").hidden = !st.days[cur];
    $("guide").hidden = Object.keys(st.days).length > 0;

    const own = fcs.sym.values();
    $("syms").replaceChildren(...symNames(r).map(name => {
      const row = el("div", "sym " + symColor(name));
      row.dataset.name = name;
      const head = el("div", "sym-n");
      head.append(el("span", "sym-dot"), el("span", "sym-t", name));
      if (own.includes(name) && !SYM.includes(name)) head.append(fcs.sym.removeButton(name));
      const lvs = el("div", "lvs");
      LV.forEach((lab, i) => {
        const v = i + 1;
        const b = el("button", "lv lv" + v); b.type = "button";
        b.setAttribute("aria-pressed", String(r.s[name] === v));
        b.setAttribute("aria-label", `${name}：${lab}`);
        const g = el("span", "grain"); g.setAttribute("aria-hidden", "true");
        b.append(g, el("span", "lv-t", lab));
        b.addEventListener("click", () => {
          edit(x => { if (x.s[name] === v) delete x.s[name]; else x.s[name] = v; });
          const again = document.querySelector(`.sym[data-name="${CSS.escape(name)}"] .lv${v}`);
          if (again) again.focus();
        });
        lvs.append(b);
      });
      row.append(head, lvs);
      return row;
    }));

    renderChips("medChips", "med", MED, r.med, true);
    renderChips("outChips", "out", OUT, r.out ? [r.out] : [], false);
    renderChips("wxChips", "wx", WX, r.wx, true);
    renderChips("polChips", "pol", POL, r.pol ? [r.pol] : [], false);
    if (document.activeElement !== $("note")) $("note").value = r.note;
  }
  function renderChips(boxId, set, builtins, selected, multi) {
    const fc = fcs[set];
    const own = fc.values();
    const chip = v => {
      const b = el("button", "chip", v); b.type = "button";
      b.setAttribute("aria-pressed", String(selected.includes(v)));
      b.addEventListener("click", () => {
        edit(r => {
          if (multi) { const i = r[set].indexOf(v); if (i >= 0) r[set].splice(i, 1); else r[set].push(v); }
          else r[set] = r[set] === v ? "" : v;
        });
        const again = [...$(boxId).querySelectorAll(".chip")].find(x => x.textContent === v);
        if (again) again.focus();
      });
      return b;
    };
    const nodes = builtins.map(chip);
    own.filter(v => !builtins.includes(v)).forEach(v => { const w = el("span", "fc-chip"); w.append(chip(v), fc.removeButton(v)); nodes.push(w); });
    selected.filter(v => !builtins.includes(v) && !own.includes(v)).forEach(v => nodes.push(chip(v)));
    $(boxId).replaceChildren(...nodes, fc.root);
  }

  let noteTimer = 0;
  const saveNote = () => { clearTimeout(noteTimer); const v = str($("note").value, 60); if (v !== recOf(cur).note) edit(r => { r.note = v; }); };
  $("note").addEventListener("input", () => { clearTimeout(noteTimer); noteTimer = setTimeout(saveNote, 700); });
  $("note").addEventListener("change", saveNote);
  $("dayInput").addEventListener("change", () => { if (isYmd($("dayInput").value)) setDay($("dayInput").value); else $("dayInput").value = cur; });
  $("prevDay").addEventListener("click", () => setDay(addDays(cur, -1)));
  $("nextDay").addEventListener("click", () => setDay(addDays(cur, 1)));
  $("delDay").addEventListener("click", () => {
    if (!st.days[cur]) return;
    const snap = snapshot(), d = cur;
    delete st.days[cur]; save();
    $("saved").textContent = "";
    renderAll();
    toast(`${md(d)}の記録を消しました。`, () => { restore(snap); renderAll(); });
  });

  // ---------- 1週間のグラフ ----------
  function renderWeek() {
    const days = [...Array(7)].map((_, i) => addDays(weekStart, i));
    const end = days[6];
    $("weekRange").textContent = `${md(weekStart)}〜${md(end)}`;
    $("nextWeek").disabled = end >= today;
    const any = Object.keys(st.days).length > 0;
    $("empty").hidden = any;
    $("chart").hidden = !any; $("weekSum").hidden = !any; $("legend").hidden = !any;
    if (!any) { $("chart").replaceChildren(); $("legend").replaceChildren(); return; }

    const recs = days.map(d => st.days[d] || null);
    const max = Math.max(6, ...recs.map(r => r ? score(r) : 0));
    $("chart").replaceChildren(...days.map((d, i) => {
      const r = recs[i];
      const col = el("button", "col"); col.type = "button";
      if (d === cur) col.classList.add("on");
      if (d > today) { col.disabled = true; col.classList.add("future"); }
      const sc = r ? score(r) : 0;
      const parts = [];
      if (r) Object.keys(r.s).forEach(k => parts.push(`${k}${LV[r.s[k] - 1]}`));
      col.setAttribute("aria-label", `${mdw(d)}：${r ? (parts.length ? parts.join("、") : "症状なし") + (r.med.length ? "、薬あり" : "") + (r.pol ? `、花粉${r.pol}` : "") : "記録なし"}。この日を開く`);
      const bar = el("span", "bar");
      if (r) {
        symNames(r).filter(k => r.s[k]).forEach(k => {
          const seg = el("span", "seg " + symColor(k));
          seg.style.height = (r.s[k] / max * 100) + "%";
          bar.append(seg);
        });
      }
      const num = el("span", "col-n", r ? String(sc) : "");
      const marks = el("span", "marks");
      if (r && r.med.length) marks.append(el("span", "m-med", "薬"));
      if (r && r.pol) { const m = el("span", "m-pol" + (POL.includes(r.pol) ? " p" + POL.indexOf(r.pol) : " px"), POL_MARK[r.pol] || r.pol.slice(0, 1)); marks.append(m); }
      const lab = el("span", "col-d");
      lab.append(el("b", null, WD[parseYmd(d).getDay()]), el("small", null, String(parseYmd(d).getDate())));
      col.append(num, bar, marks, lab);
      col.addEventListener("click", () => { setDay(d); $("dayH").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); });
      return col;
    }));
    const got = recs.filter(Boolean);
    const total = got.reduce((a, r) => a + score(r), 0);
    const hard = got.filter(r => Object.values(r.s).includes(3)).length;
    const med = got.filter(r => r.med.length).length;
    const prev = [...Array(7)].map((_, i) => st.days[addDays(weekStart, i - 7)]).filter(Boolean);
    const pTotal = prev.reduce((a, r) => a + score(r), 0);
    $("weekSum").textContent = got.length
      ? `記録${got.length}日・「つらい」があった日${hard}日・薬を使った日${med}日。重さの合計${total}` + (prev.length ? `（前の週は${pTotal}）` : "") + "。"
      : "この週の記録はまだありません。";
    const used = new Set();
    got.forEach(r => Object.keys(r.s).forEach(k => used.add(k)));
    const names = symNames(blank()).filter(k => used.has(k)).concat([...used].filter(k => !symNames(blank()).includes(k)));
    $("legend").replaceChildren(...names.map(k => { const li = el("li", symColor(k)); li.append(el("span", "sym-dot"), document.createTextNode(k)); return li; }));
  }
  $("prevWeek").addEventListener("click", () => { weekStart = addDays(weekStart, -7); renderWeek(); });
  $("nextWeek").addEventListener("click", () => { weekStart = addDays(weekStart, 7); renderWeek(); });

  // ---------- これまで ----------
  let histN = 14;
  function renderHist() {
    const ds = Object.keys(st.days).sort().reverse();
    $("histSec").hidden = !ds.length;
    $("moreHist").hidden = ds.length <= histN;
    $("histList").replaceChildren(...ds.slice(0, histN).map(d => {
      const r = st.days[d];
      const li = el("li");
      const b = el("button", "h-row" + (d === cur ? " on" : "")); b.type = "button";
      const date = el("span", "h-date"); date.append(el("b", null, md(d)), el("small", null, WD[parseYmd(d).getDay()]));
      const body = el("span", "h-body");
      const syms = el("span", "h-syms");
      symNames(r).filter(k => r.s[k]).forEach(k => {
        const s = el("span", "h-sym " + symColor(k));
        s.append(document.createTextNode(k), el("i", "h-lv l" + r.s[k], "●".repeat(r.s[k])));
        syms.append(s);
      });
      if (!syms.childNodes.length) syms.append(el("span", "h-none", "症状なし"));
      body.append(syms);
      const tags = [...r.med, r.out ? `外出：${r.out}` : "", ...r.wx, r.pol ? `花粉：${r.pol}` : ""].filter(Boolean);
      if (tags.length) body.append(el("span", "h-tags", tags.join("・")));
      if (r.note) body.append(el("span", "h-note", r.note));
      if (r.sample) body.append(el("span", "h-sample", "例"));
      b.append(date, body);
      b.setAttribute("aria-label", `${mdw(d)}の記録を開く`);
      b.addEventListener("click", () => { setDay(d); $("dayH").scrollIntoView({ block: "start" }); });
      li.append(b);
      return li;
    }));
  }
  $("moreHist").addEventListener("click", () => { histN += 30; renderHist(); });

  // ---------- 例 ----------
  function renderSampleBar() { $("sampleBar").hidden = !Object.values(st.days).some(r => r.sample); }
  $("sampleBtn").addEventListener("click", () => {
    const plan = [
      [{ "くしゃみ": 1, "鼻水": 1 }, [], "少しだけ", ["くもり"], "少ない", ""],
      [{ "くしゃみ": 2, "鼻水": 2, "目のかゆみ": 1 }, [], "長め", ["晴れ", "風が強い"], "多い", "洗濯物を外に干した"],
      [{ "くしゃみ": 3, "鼻水": 3, "目のかゆみ": 2, "鼻づまり": 2 }, ["飲み薬"], "長め", ["晴れ"], "とても多い", ""],
      [{ "鼻水": 2, "目のかゆみ": 2, "鼻づまり": 1 }, ["飲み薬", "目薬"], "少しだけ", ["晴れ"], "多い", ""],
      [{ "くしゃみ": 1, "鼻づまり": 1 }, ["飲み薬"], "出なかった", ["雨"], "少ない", "雨で楽だった"],
      [{ "くしゃみ": 1, "目のかゆみ": 1 }, ["飲み薬"], "少しだけ", ["くもり"], "少ない", ""],
      [{ "くしゃみ": 2, "鼻水": 1, "目のかゆみ": 2, "のど": 1 }, ["飲み薬", "目薬"], "長め", ["晴れ", "風が強い"], "とても多い", ""],
      [{ "鼻水": 1, "目のかゆみ": 1 }, ["飲み薬"], "少しだけ", ["晴れ"], "多い", "マスクを変えた"],
      [{ "くしゃみ": 1 }, ["飲み薬"], "少しだけ", ["くもり"], "少ない", ""]
    ];
    plan.forEach((p, i) => {
      const d = addDays(today, -(plan.length - i));
      if (st.days[d]) return;
      st.days[d] = { s: p[0], med: p[1], out: p[2], wx: p[3], pol: p[4], note: p[5], sample: true };
    });
    save();
    weekStart = mondayOf(cur);
    renderAll();
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    Object.keys(st.days).forEach(d => { if (st.days[d].sample) delete st.days[d]; });
    save(); renderAll();
    toast("例を消しました。", () => { restore(snap); renderAll(); });
  });

  // ---------- 紹介枠 ----------
  function renderPicks() {
    const box = $("picks");
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const ok = p => { if (!p || typeof p !== "object" || typeof p.url !== "string" || typeof p.title !== "string" || !p.title.trim()) return false; if (!/^https:\/\//i.test(p.url)) return false; try { return new URL(p.url).protocol === "https:"; } catch (e) { return false; } };
    const list = raw.filter(p => ok(p) && (p.when === "マスク" || p.when === "花粉")).slice(0, 3);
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
    const blob = new Blob([JSON.stringify({ app: "kafun", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `kafun-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "kafun") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    const n = data ? Object.keys(data.days).length : 0;
    if (!n) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (Object.keys(st.days).length && !confirm(`今の記録を、ファイルの${n}日分と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {};
      ["sym", "med", "out", "wx", "pol"].forEach(k => { const l = strList(custom[k], 20, 60); if (l.length) c[k] = l; });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    Object.values(fcs).forEach(fc => fc.refresh());
    renderAll();
    $("moveMsg").textContent = `${n}日分を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} renderAll(); });
  });

  function renderAll() { renderDay(); renderWeek(); renderHist(); renderPicks(); renderSampleBar(); }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && ymd(new Date()) !== today) { const was = cur === today; today = ymd(new Date()); if (was) setDay(today); else renderAll(); }
  });
  renderAll();
})();
