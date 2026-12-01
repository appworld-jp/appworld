// 駐車場所メモ — 止めた階・エリア・番号・目印と時刻を残し、止めてからの時間と無料の時間の残りを出す。写真や位置情報は使わない。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-chuusha-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const hm = ms => { const d = new Date(ms); return `${d.getHours()}:${pad(d.getMinutes())}`; };
  const hhmm = ms => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const WD = "日月火水木金土";
  const mdw = ms => { const d = new Date(ms); return `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`; };
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const int = (v, lo, hi) => typeof v === "number" && isFinite(v) && v >= lo && v <= hi ? Math.round(v) : null;
  const isHM = s => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  function dur(min) {
    min = Math.max(0, Math.floor(min));
    if (min < 60) return `${min}分`;
    const h = Math.floor(min / 60), m = min % 60;
    if (h < 24) return m ? `${h}時間${m}分` : `${h}時間`;
    const d = Math.floor(h / 24), hh = h % 24;
    return hh ? `${d}日${hh}時間` : `${d}日`;
  }

  const FLOORS = ["B3", "B2", "B1", "1F", "2F", "3F", "4F", "5F", "屋上"];
  const AREAS = ["A", "B", "C", "D", "E", "赤", "青", "緑", "黄"];
  const MARKS = ["エレベーターの近く", "階段の近く", "出入口の近く", "精算機の近く", "柱の近く"];

  // ---------- 保存 ----------
  const T_MIN = Date.UTC(2020, 0, 1), T_MAX = Date.UTC(2100, 0, 1);
  function cleanRec(r, hist) {
    if (!r || typeof r !== "object") return null;
    const at = int(r.at, T_MIN, T_MAX); if (at == null) return null;
    const o = { id: str(r.id, 24) || uid(), place: str(r.place, 24), floor: str(r.floor, 20), area: str(r.area, 20), num: str(r.num, 12), mark: str(r.mark, 30),
      at, back: isHM(r.back) ? r.back : "", free: int(r.free, 1, 9999), unitMin: int(r.unitMin, 1, 9999), unitYen: int(r.unitYen, 1, 999999), memo: str(r.memo, 40) };
    if (!o.floor && !o.area && !o.num && !o.mark) return null;
    if (hist) { const out = int(r.out, T_MIN, T_MAX); if (out == null) return null; o.out = Math.max(out, at); }
    return o;
  }
  function clean(raw) {
    const cur = raw && raw.cur ? cleanRec(raw.cur, false) : null;
    const hist = Array.isArray(raw && raw.hist) ? raw.hist.slice(0, 30).map(r => cleanRec(r, true)).filter(Boolean) : [];
    return { cur, hist };
  }
  let st = { cur: null, hist: [] };
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast("保存できませんでした。ブラウザの設定で、サイトのデータの保存を許可してください。"); } }
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)); save(); };

  const parts = r => [r.floor, r.area ? (AREAS.includes(r.area) && r.area.length === 1 && /[A-Z]/.test(r.area) ? `${r.area}エリア` : r.area) : "", r.num, r.mark].filter(Boolean);
  const summary = r => [r.place, ...parts(r)].filter(Boolean).join("・");
  // 戻る予定の時刻：止めた時刻のあとで、最初にくるその時刻
  function backAt(r) {
    if (!r.back) return null;
    const [h, m] = r.back.split(":").map(Number);
    const d = new Date(r.at); d.setHours(h, m, 0, 0);
    if (d.getTime() <= r.at) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  function fee(r, min) {
    if (!r.unitMin || !r.unitYen) return null;
    const bill = Math.max(0, min - (r.free || 0));
    return Math.ceil(bill / r.unitMin) * r.unitYen;
  }

  // ---------- 止めているとき ----------
  let tick = 0;
  function renderSpot() {
    const r = st.cur;
    $("spPlace").textContent = r.place || "駐車場";
    $("spFloor").textContent = r.floor || "—";
    $("spArea").textContent = r.area || "—";
    $("spNum").textContent = r.num || "—";
    [["spFloor", 5], ["spArea", 3], ["spNum", 6]].forEach(([id, n]) => $(id).classList.toggle("long", [...$(id).textContent].length > n));
    $("spMark").textContent = r.mark;
    $("spMark").hidden = !r.mark;
    $("spMemo").textContent = r.memo; $("spMemo").hidden = !r.memo;
    const today = new Date().toDateString() === new Date(r.at).toDateString();
    $("spAt").textContent = `${today ? "" : mdw(r.at) + "の"}${hm(r.at)}に止めました`;
    renderTime();
  }
  function renderTime() {
    const r = st.cur; if (!r) return;
    const now = Date.now();
    const min = (now - r.at) / 6e4;
    $("spElapsed").textContent = dur(min);
    const info = [];
    const add = (cls, text) => info.push(el("li", cls, text));
    if (r.free) {
      const end = r.at + r.free * 6e4, left = (end - now) / 6e4;
      if (left > 0) add(left <= 15 ? "warn" : "ok", `無料の時間はあと${dur(Math.ceil(left))}（${hm(end)}まで）`);
      else add("over", `無料の時間を${dur(-left)}過ぎています（${hm(end)}まで）`);
    }
    const b = backAt(r);
    if (b) {
      const left = (b - now) / 6e4;
      if (left > 0) add(left <= 15 ? "warn" : "", `戻る予定の${hm(b)}まで、あと${dur(Math.ceil(left))}`);
      else add("over", `戻る予定の${hm(b)}を${dur(-left)}過ぎています`);
    }
    const y = fee(r, min);
    if (y != null) add("fee", `料金の目安 ${y.toLocaleString("ja-JP")}円（${r.unitMin}分ごとに${r.unitYen.toLocaleString("ja-JP")}円${r.free ? "、無料の時間を引いて" : "で"}数えています）`);
    $("spInfo").replaceChildren(...info);
    $("spInfo").hidden = !info.length;
  }

  // ---------- 書くとき ----------
  let floorSel = "", areaSel = "", editing = false;
  function chipSet(box, builtins, fc, sel, setSel) {
    const chip = v => {
      const b = el("button", "chip", v); b.type = "button";
      b.setAttribute("aria-pressed", String(v === sel()));
      b.addEventListener("click", () => { setSel(v === sel() ? "" : v); });
      return b;
    };
    const own = fc.values();
    const nodes = builtins.map(chip);
    own.forEach(v => nodes.push(fc.wrap(chip(v), v)));
    const s = sel();
    if (s && !builtins.includes(s) && !own.includes(s)) nodes.push(chip(s));
    box.replaceChildren(...nodes, fc.root);
  }
  const floorFc = window.FreeChoice({
    key: CK, set: "floor", label: "階", max: 12, placeholder: "R2",
    builtins: () => FLOORS.map(v => ({ value: v, label: v })),
    onChange: () => renderFloors(), onPick: v => setFloor(v)
  });
  const areaFc = window.FreeChoice({
    key: CK, set: "area", label: "エリア", max: 12, placeholder: "ひまわり",
    builtins: () => AREAS.map(v => ({ value: v, label: v })),
    onChange: () => renderAreas(), onPick: v => setArea(v)
  });
  function setFloor(v) { floorSel = v; renderFloors(); clearErr(); }
  function setArea(v) { areaSel = v; renderAreas(); clearErr(); }
  const renderFloors = () => chipSet($("floorChips"), FLOORS, floorFc, () => floorSel, setFloor);
  const renderAreas = () => chipSet($("areaChips"), AREAS, areaFc, () => areaSel, setArea);
  function quickBtn(text, fn, cls) { const b = el("button", cls || "q", text); b.type = "button"; b.addEventListener("click", fn); return b; }
  function renderMarks() {
    const seen = new Set(MARKS.map(same)), past = [];
    st.hist.forEach(r => { if (r.mark && !seen.has(same(r.mark))) { seen.add(same(r.mark)); past.push(r.mark); } });
    $("markChips").replaceChildren(...MARKS.concat(past.slice(0, 3)).map(m => quickBtn(m, () => { $("fMark").value = m; clearErr(); })));
  }
  function renderFreeChips() {
    $("freeChips").replaceChildren(...[["30分", 30], ["1時間", 60], ["2時間", 120], ["3時間", 180]].map(([t, n]) => quickBtn(t, () => { $("fFree").value = String(n); clearErr(); })));
  }
  function renderAgain() {
    const seen = new Set(), list = [];
    st.hist.forEach(r => { const k = same([r.place, r.floor, r.area, r.num].join("|")); if (!seen.has(k)) { seen.add(k); list.push(r); } });
    $("again").hidden = editing || !list.length;
    $("againChips").replaceChildren(...list.slice(0, 4).map(r => {
      const b = quickBtn(summary(r), () => fillForm(r, false), "q again-b");
      b.setAttribute("aria-label", `${summary(r)}を入れる`);
      return b;
    }));
  }
  function fillForm(r, withTime) {
    $("fPlace").value = r ? r.place : "";
    floorSel = r ? r.floor : ""; areaSel = r ? r.area : "";
    $("fNum").value = r ? r.num : "";
    $("fMark").value = r ? r.mark : "";
    $("fAt").value = r && withTime ? hhmm(r.at) : "";
    $("fBack").value = r && withTime ? r.back : "";
    $("fFree").value = r && r.free ? String(r.free) : "";
    $("fUnitMin").value = r && r.unitMin ? String(r.unitMin) : "";
    $("fUnitYen").value = r && r.unitYen ? String(r.unitYen) : "";
    $("fMemo").value = r ? r.memo : "";
    if (r && (r.free || r.unitMin || r.memo || (withTime && r.back))) $("more").open = true;
    renderFloors(); renderAreas(); clearErr();
  }
  const ids = ["fPlace", "fNum", "fMark", "fAt", "fBack", "fFree", "fUnitMin", "fUnitYen", "fMemo"];
  function clearErr() { $("fErr").textContent = ""; ids.forEach(id => $(id).removeAttribute("aria-invalid")); }
  ids.forEach(id => $(id).addEventListener("input", () => { if ($("fErr").textContent) clearErr(); }));
  function fail(id, msg) { $("fErr").textContent = msg; if (id) { $(id).setAttribute("aria-invalid", "true"); if (["fAt", "fBack", "fFree", "fUnitMin", "fUnitYen"].includes(id)) $("more").open = true; $(id).focus(); } }
  function parseNum(s) {
    const t = String(s || "").normalize("NFKC").replace(/[,\s]/g, "").replace(/(分|円)$/, "");
    if (!t) return null;
    return /^\d+$/.test(t) ? Number(t) : NaN;
  }
  $("form").addEventListener("submit", e => {
    e.preventDefault();
    const place = str($("fPlace").value, 24), num = str($("fNum").value, 12), mark = str($("fMark").value, 30);
    if (!floorSel && !areaSel && !num && !mark) return fail("fNum", "階・エリア・番号・目印の、どれか1つは入れてください。");
    const free = parseNum($("fFree").value);
    if (free != null && (isNaN(free) || free < 1 || free > 9999)) return fail("fFree", "無料になる時間を、分の数字で入れてください（例：120）。");
    const um = parseNum($("fUnitMin").value), uy = parseNum($("fUnitYen").value);
    if (um != null && (isNaN(um) || um < 1 || um > 9999)) return fail("fUnitMin", "料金の「何分ごと」を数字で入れてください（例：30）。");
    if (uy != null && (isNaN(uy) || uy < 1 || uy > 999999)) return fail("fUnitYen", "料金の「何円」を数字で入れてください（例：200）。");
    if ((um == null) !== (uy == null)) return fail(um == null ? "fUnitMin" : "fUnitYen", "料金は「何分ごとに何円」の両方を入れてください。いらなければ両方空けておけます。");
    const old = editing ? st.cur : null;
    const now = Date.now();
    let at = now;
    const t = $("fAt").value;
    if (isHM(t)) {
      if (old && t === hhmm(old.at)) at = old.at;
      else {
        const [h, m] = t.split(":").map(Number);
        const d = new Date(old ? old.at : now); d.setHours(h, m, 0, 0);
        if (d.getTime() > now + 6e4) d.setDate(d.getDate() - 1);
        at = d.getTime();
      }
    } else if (old) at = old.at;
    const rec = cleanRec({ id: old ? old.id : uid(), place, floor: floorSel, area: areaSel, num, mark, at, back: $("fBack").value, free, unitMin: um, unitYen: uy, memo: $("fMemo").value });
    if (!rec) return fail("fNum", "保存できませんでした。入れた内容を見直してください。");
    const snap = snapshot();
    st.cur = rec; editing = false; save(); render();
    window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    toast(old ? "止めた場所を直しました。" : `${parts(rec).join("・")}を残しました。`, () => { restore(snap); render(); });
  });
  $("editBtn").addEventListener("click", () => {
    if (!st.cur) return;
    editing = true; fillForm(st.cur, true); render();
    $("fPlace").focus();
  });
  $("cancelEdit").addEventListener("click", () => { editing = false; render(); });
  $("leaveBtn").addEventListener("click", () => {
    if (!st.cur) return;
    const snap = snapshot();
    const r = Object.assign({}, st.cur, { out: Date.now() });
    st.hist.unshift(r); st.hist = st.hist.slice(0, 30); st.cur = null;
    save(); fillForm(null); render();
    toast(`おかえりなさい。止めていた時間は${dur((r.out - r.at) / 6e4)}でした。`, () => { restore(snap); render(); });
  });

  // ---------- コピー ----------
  $("copyBtn").addEventListener("click", async () => {
    const r = st.cur; if (!r) return;
    const t = `車を止めた場所：${summary(r)}\n${hm(r.at)}に止めました`;
    const area = $("copyArea");
    try {
      if (!navigator.clipboard) throw 0;
      await navigator.clipboard.writeText(t);
      area.hidden = true;
      $("copyMsg").textContent = "コピーしました。家族へのメッセージなどに貼り付けられます。";
    } catch (e) {
      area.value = t; area.hidden = false; area.focus(); area.select();
      $("copyMsg").textContent = "コピーできませんでした。下の文を長押しして選んでください。";
    }
  });

  // ---------- 前の記録 ----------
  function renderHist() {
    $("hist").hidden = !st.hist.length;
    $("histList").replaceChildren(...st.hist.map(r => {
      const li = el("li");
      const t = el("div", "h-t");
      t.append(el("b", null, summary(r)), el("small", null, `${mdw(r.at)} ${hm(r.at)}から${dur((r.out - r.at) / 6e4)}`));
      const del = el("button", "h-del", "×"); del.type = "button";
      del.setAttribute("aria-label", `${mdw(r.at)}の記録を消す`);
      del.addEventListener("click", () => {
        const snap = snapshot();
        st.hist = st.hist.filter(x => x !== r); save(); render();
        toast("記録を1件消しました。", () => { restore(snap); render(); });
      });
      li.append(t, del); return li;
    }));
  }
  $("histClear").addEventListener("click", () => {
    const n = st.hist.length; if (!n) return;
    const snap = snapshot();
    st.hist = []; save(); render();
    toast(`前の記録を${n}件消しました。`, () => { restore(snap); render(); });
  });

  function renderPicks() {
    const box = $("picks");
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const ok = p => { if (!p || typeof p !== "object" || typeof p.url !== "string" || typeof p.title !== "string" || !p.title.trim()) return false; if (!/^https:\/\//i.test(p.url)) return false; try { return new URL(p.url).protocol === "https:"; } catch (e) { return false; } };
    const list = st.cur || st.hist.length ? raw.filter(p => ok(p) && p.when === "駐車").slice(0, 3) : [];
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
    const parked = !!st.cur && !editing;
    $("spot").hidden = !parked;
    $("park").hidden = parked;
    $("parkH").textContent = editing ? "止めた場所を直す" : "どこに止めた？";
    $("saveBtn").textContent = editing ? "保存" : "ここに止めた";
    $("cancelEdit").hidden = !editing;
    if (parked) renderSpot();
    else { renderAgain(); renderMarks(); }
    renderHist(); renderPicks();
    clearInterval(tick);
    if (parked) tick = setInterval(renderTime, 15000);
  }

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
    const blob = new Blob([JSON.stringify({ app: "chuusha", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `chuusha-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "chuusha") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || (!data.cur && !data.hist.length)) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if ((st.cur || st.hist.length) && !confirm("今の記録を、ファイルの記録と置き換えますか？")) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; editing = false; save();
    if (custom && typeof custom === "object") {
      const c = {};
      ["floor", "area"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    renderFloors(); renderAreas(); render();
    $("moveMsg").textContent = `読み込みました（止めている場所${data.cur ? "1件" : "なし"}、前の記録${data.hist.length}件）。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} renderFloors(); renderAreas(); render(); });
  });

  document.addEventListener("visibilitychange", () => { if (!document.hidden && st.cur && !editing) renderSpot(); });
  renderFreeChips();
  fillForm(null);
  render();
})();
