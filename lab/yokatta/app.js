// 買ってよかった物リスト — 買った物、どこで、いくら、★、よかった点・いまいちな点、また買うか。人に教える文をコピー。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-yokatta-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const yen = n => `${Math.round(n).toLocaleString("ja-JP")}円`;
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const MAXY = 9999999;
  function parseYen(s) {
    const t = String(s || "").normalize("NFKC").replace(/[,，、\s円¥￥]/g, "");
    if (!t) return undefined;
    if (!/^\d+$/.test(t)) return null;
    const n = Number(t); return n <= MAXY ? n : null;
  }
  const okDate = k => typeof k === "string" && /^\d{4}-\d{2}-\d{2}$/.test(k) && !isNaN(new Date(k + "T00:00:00"));
  const dateText = k => { const [y, m, d] = k.split("-").map(Number); return `${y}年${m}月${d}日`; };
  const starText = n => "★".repeat(n) + "☆".repeat(5 - n);

  const CATS = ["日用品", "台所", "家電", "服・靴", "美容", "食品", "子ども", "趣味", "本"];
  const AGAIN = ["また買う", "たぶん買う", "もう買わない"];
  const againCls = a => a === "また買う" ? "a-yes" : a === "たぶん買う" ? "a-maybe" : a === "もう買わない" ? "a-no" : "a-own";

  // ---------- 保存 ----------
  function cleanItem(r) {
    if (!r || typeof r !== "object") return null;
    const name = str(r.name, 30);
    const star = Number(r.star);
    if (!name || !Number.isInteger(star) || star < 1 || star > 5) return null;
    const price = Number.isInteger(r.price) && r.price >= 0 && r.price <= MAXY ? r.price : null;
    return {
      id: str(r.id, 24) || uid(), name, cat: str(r.cat, 20), shop: str(r.shop, 20), price,
      date: okDate(r.date) ? r.date : "", star, good: str(r.good, 100), bad: str(r.bad, 100), again: str(r.again, 20),
      added: Number.isFinite(r.added) ? r.added : Date.now(), sample: r.sample === true
    };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.items)) return null;
    return { v: 1, items: raw.items.slice(0, 3000).map(cleanItem).filter(Boolean) };
  }
  const blank = () => ({ v: 1, items: [] });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = blank();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast("保存できませんでした。ブラウザの保存領域を確かめてください。"); } };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || blank(); save(); };

  let view = { q: "", cat: "", sort: "new" };
  try { const v = JSON.parse(localStorage.getItem(KEY + ".view") || "{}"); if (v && ["new", "star", "cheap", "name"].includes(v.sort)) view.sort = v.sort; } catch (e) {}
  const saveView = () => { try { localStorage.setItem(KEY + ".view", JSON.stringify({ sort: view.sort })); } catch (e) {} };
  let flashId = null;

  // ---------- 教える文 ----------
  function shareText(x) {
    const lines = [`【${x.star >= 3 ? "買ってよかった" : "買ってみた"}】${x.name}`, `${starText(x.star)}（5つ中${x.star}つ）`];
    const where = [x.shop, x.price != null ? yen(x.price) : ""].filter(Boolean).join("で");
    if (where) lines.push(`買ったところ：${where}`);
    if (x.good) lines.push(`よかった点：${x.good}`);
    if (x.bad) lines.push(`いまいちな点：${x.bad}`);
    if (x.again) lines.push(x.again);
    return lines.join("\n");
  }
  function bulkText(xs) {
    return ["買ってよかった物", ...xs.map(x => {
      const sub = [`★${x.star}`, x.shop, x.price != null ? yen(x.price) : "", x.again].filter(Boolean).join("、");
      return `・${x.name}（${sub}）${x.good ? `　${x.good}` : ""}`;
    })].join("\n");
  }

  // ---------- 一覧 ----------
  function visible() {
    const q = same(view.q);
    let xs = st.items.filter(x => (!view.cat || x.cat === view.cat) && (!q || [x.name, x.shop, x.good, x.bad, x.cat, x.again].some(s => same(s).includes(q))));
    const byNew = (a, b) => (b.date || "").localeCompare(a.date || "") || b.added - a.added;
    if (view.sort === "star") xs.sort((a, b) => b.star - a.star || byNew(a, b));
    else if (view.sort === "cheap") xs.sort((a, b) => (a.price == null) - (b.price == null) || (a.price || 0) - (b.price || 0) || byNew(a, b));
    else if (view.sort === "name") xs.sort((a, b) => a.name.localeCompare(b.name, "ja"));
    else xs.sort(byNew);
    return xs;
  }
  function card(x) {
    const li = el("li", "tag" + (x.id === flashId ? " flash" : ""));
    li.append(el("span", "hole"));
    const top = el("div", "t-top");
    if (x.cat) top.append(el("span", "t-cat", x.cat));
    if (x.again) top.append(el("span", "t-again " + againCls(x.again), x.again));
    li.append(top);
    li.append(el("h3", "t-name", x.name));
    const stars = el("p", "t-stars", starText(x.star)); stars.setAttribute("aria-label", `★5つ中${x.star}つ`);
    li.append(stars);
    const meta = [x.shop, x.price != null ? yen(x.price) : "", x.date ? dateText(x.date) : ""].filter(Boolean);
    if (meta.length) li.append(el("p", "t-meta", meta.join("・")));
    if (x.good) { const p = el("p", "t-pt good"); p.append(el("b", null, "よかった"), document.createTextNode(x.good)); li.append(p); }
    if (x.bad) { const p = el("p", "t-pt bad"); p.append(el("b", null, "いまいち"), document.createTextNode(x.bad)); li.append(p); }
    const acts = el("div", "t-acts");
    const sh = el("button", "t-b main", "人に教える"); sh.type = "button"; sh.setAttribute("aria-label", `${x.name}を人に教える文を作る`);
    sh.addEventListener("click", () => openShare(shareText(x)));
    const ed = el("button", "t-b", "直す"); ed.type = "button"; ed.setAttribute("aria-label", `${x.name}を直す`);
    ed.addEventListener("click", () => openForm(x.id));
    acts.append(sh, ed); li.append(acts);
    return li;
  }
  function renderFilters() {
    const used = [...new Set(st.items.map(x => x.cat).filter(Boolean))];
    const order = [...CATS.filter(c => used.includes(c)), ...used.filter(c => !CATS.includes(c))];
    if (view.cat && !order.includes(view.cat)) view.cat = "";
    const mk = (v, label) => { const b = el("button", "flt", label); b.type = "button"; b.setAttribute("aria-pressed", String(view.cat === v)); b.addEventListener("click", () => { view.cat = v; render(); }); return b; };
    $("filters").replaceChildren(mk("", "すべて"), ...order.map(c => mk(c, c)));
    $("filters").hidden = order.length < 2;
  }
  function render() {
    const all = st.items;
    $("sAll").textContent = String(all.length);
    $("sGood").textContent = String(all.filter(x => x.star >= 4).length);
    $("sAgain").textContent = String(all.filter(x => x.again === "また買う").length);
    $("stats").hidden = !all.length;
    $("tools").hidden = all.length < 2;
    $("empty").hidden = all.length > 0;
    $("addBtn").hidden = !all.length;
    $("sampleBar").hidden = !all.some(x => x.sample);
    $("sort").value = view.sort;
    renderFilters();
    const xs = visible();
    $("none").hidden = !all.length || xs.length > 0;
    $("list").replaceChildren(...xs.map(card));
    $("bulkRow").hidden = xs.length < 2;
    flashId = null;
    renderPicks();
  }
  $("q").addEventListener("input", () => { view.q = $("q").value; render(); });
  $("sort").addEventListener("change", () => { view.sort = $("sort").value; saveView(); render(); });
  $("resetView").addEventListener("click", () => { view.q = ""; view.cat = ""; $("q").value = ""; render(); });
  $("bulkBtn").addEventListener("click", () => openShare(bulkText(visible())));

  // ---------- 紹介枠 ----------
  function renderPicks() {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const okUrl = u => { if (typeof u !== "string" || !/^https:\/\/\S+$/i.test(u)) return false; try { return new URL(u).protocol === "https:"; } catch (e) { return false; } };
    const keys = new Set(["日用品", ...st.items.map(x => same(x.name))].map(same));
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && okUrl(p.url) && typeof p.when === "string" && keys.has(same(p.when))).slice(0, 3);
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

  // ---------- 入力 ----------
  let editId = null, catSel = "", againSel = "", starSel = 0;
  const catFc = window.FreeChoice({
    key: CK, set: "cat", label: "種類", max: 20, placeholder: "ペット用品",
    builtins: () => CATS.map(k => ({ value: k, label: k })),
    onChange: () => renderCat(), onPick: v => { catSel = v; renderCat(); }
  });
  const againFc = window.FreeChoice({
    key: CK, set: "again", label: "また買うか", max: 20, placeholder: "セールなら買う",
    builtins: () => AGAIN.map(k => ({ value: k, label: k })),
    onChange: () => renderAgain(), onPick: v => { againSel = v; renderAgain(); }
  });
  function chip(name, v, checked, onClick) {
    const l = el("label", "chip"); const r = el("input"); r.type = "radio"; r.name = name; r.value = v; r.checked = checked;
    r.addEventListener("click", onClick);
    l.append(r, el("span", null, v)); return l;
  }
  function chipSet(box, fc, builtins, sel, name, set) {
    const c = v => chip(name, v, v === sel(), e => { if (sel() === v) { set(""); e.target.checked = false; } else set(v); });
    const own = fc.values().filter(v => !builtins.includes(v));
    const nodes = builtins.map(c);
    own.forEach(v => nodes.push(fc.wrap(c(v), v)));
    if (sel() && !builtins.includes(sel()) && !own.includes(sel())) nodes.push(c(sel()));
    box.replaceChildren(...nodes, fc.root);
  }
  function renderCat() { chipSet($("catChips"), catFc, CATS, () => catSel, "cat", v => { catSel = v; }); }
  function renderAgain() { chipSet($("againChips"), againFc, AGAIN, () => againSel, "again", v => { againSel = v; }); }
  function renderStars() {
    const box = $("starIn");
    box.replaceChildren(...[1, 2, 3, 4, 5].map(n => {
      const l = el("label", "st" + (n <= starSel ? " on" : ""));
      const r = el("input"); r.type = "radio"; r.name = "star"; r.value = String(n); r.checked = n === starSel;
      r.setAttribute("aria-label", `★${n}つ`);
      r.addEventListener("change", () => { starSel = n; $("starErr").textContent = ""; renderStars(); const f = box.querySelector(`input[value="${n}"]`); if (f) f.focus(); });
      l.append(r, el("span", null, "★")); return l;
    }));
    box.setAttribute("data-n", String(starSel));
  }
  const clearErrs = () => { ["nameErr", "priceErr", "starErr"].forEach(i => { $(i).textContent = ""; }); ["fName", "fPrice"].forEach(i => $(i).removeAttribute("aria-invalid")); };
  $("fName").addEventListener("input", () => { $("nameErr").textContent = ""; $("fName").removeAttribute("aria-invalid"); });
  $("fPrice").addEventListener("input", () => { $("priceErr").textContent = ""; $("fPrice").removeAttribute("aria-invalid"); });

  function openForm(id) {
    const x = id ? st.items.find(i => i.id === id) : null;
    editId = x ? x.id : null;
    $("dH").textContent = x ? "買った物を直す" : "買った物を追加";
    $("fName").value = x ? x.name : "";
    $("fShop").value = x ? x.shop : "";
    $("fPrice").value = x && x.price != null ? String(x.price) : "";
    $("fDate").value = x ? x.date : todayKey();
    $("fDate").max = todayKey();
    $("fGood").value = x ? x.good : "";
    $("fBad").value = x ? x.bad : "";
    catSel = x ? x.cat : ""; againSel = x ? x.again : ""; starSel = x ? x.star : 0;
    catFc.close(); againFc.close(); renderCat(); renderAgain(); renderStars(); clearErrs();
    const shops = [...new Set(st.items.map(i => i.shop).filter(Boolean))].slice(0, 40);
    $("shops").replaceChildren(...shops.map(s => { const o = el("option"); o.value = s; return o; }));
    $("del").hidden = !x;
    $("dlg").showModal();
    if (!x) $("fName").focus();
  }
  $("addBtn").addEventListener("click", () => openForm(null));
  $("firstAdd").addEventListener("click", () => openForm(null));
  $("cancel").addEventListener("click", () => $("dlg").close());
  $("form").addEventListener("submit", e => {
    e.preventDefault(); clearErrs();
    const name = str($("fName").value, 30);
    const price = parseYen($("fPrice").value);
    let bad = null;
    if (!name) { $("nameErr").textContent = "品名を入れてください（例：シリコンのスパチュラ）。"; $("fName").setAttribute("aria-invalid", "true"); bad = bad || $("fName"); }
    if (price === null) { $("priceErr").textContent = "値段は数字で入れてください（例：880）。わからなければ空のままでかまいません。"; $("fPrice").setAttribute("aria-invalid", "true"); bad = bad || $("fPrice"); }
    if (!starSel) { $("starErr").textContent = "★をいくつにするか選んでください。"; bad = bad || $("starIn").querySelector("input"); }
    if (bad) { bad.focus(); return; }
    const snap = snapshot();
    const old = editId ? st.items.find(i => i.id === editId) : null;
    const rec = cleanItem({
      id: old ? old.id : uid(), name, cat: catSel, shop: $("fShop").value, price: price === undefined ? null : price,
      date: $("fDate").value, star: starSel, good: $("fGood").value, bad: $("fBad").value, again: againSel,
      added: old ? old.added : Date.now(), sample: false
    });
    if (old) Object.assign(old, rec); else st.items.push(rec);
    flashId = rec.id;
    save(); $("dlg").close(); render();
    toast(old ? `「${rec.name}」を直しました。` : `「${rec.name}」を入れました。`, () => { restore(snap); render(); });
  });
  $("del").addEventListener("click", () => {
    const x = st.items.find(i => i.id === editId); if (!x) return;
    const snap = snapshot();
    st.items = st.items.filter(i => i.id !== editId);
    save(); $("dlg").close(); render();
    toast(`「${x.name}」を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 教える文のダイアログ ----------
  function openShare(text) {
    $("shareTxt").value = text; $("shareMsg").textContent = "";
    $("shareDlg").showModal(); $("copyBtn").focus();
  }
  $("shareClose").addEventListener("click", () => $("shareDlg").close());
  $("copyBtn").addEventListener("click", async () => {
    const t = $("shareTxt").value;
    let ok = false;
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(t); ok = true; } } catch (e) { ok = false; }
    if (!ok) {
      try { $("shareTxt").focus(); $("shareTxt").select(); ok = document.execCommand("copy"); } catch (e) { ok = false; }
    }
    $("shareMsg").textContent = ok ? "コピーしました。メッセージに貼り付けて送れます。" : "コピーできませんでした。上の文を長押しして選んでください。";
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot();
    const base = Date.now();
    [
      { name: "シリコンのスパチュラ", cat: "台所", shop: "駅前のホームセンター", price: 880, star: 5, good: "鍋のすみまで取れる。熱に強くて溶けない。", bad: "柄が短くて、深い鍋だと手が熱い。", again: "また買う" },
      { name: "詰め替えできるハンドソープの泡ボトル", cat: "日用品", shop: "近所のドラッグストア", price: 418, star: 4, good: "泡がきめ細かい。子どもが自分で洗うようになった。", bad: "詰め替えのとき、口が少し小さい。", again: "また買う" },
      { name: "折りたたみの傘", cat: "服・靴", shop: "ネット通販", price: 2980, star: 3, good: "軽くてかばんに入れっぱなしにできる。", bad: "風が強いと骨が心配。", again: "たぶん買う" }
    ].forEach((x, i) => st.items.push(cleanItem({ ...x, id: uid(), date: "", added: base + i, sample: true })));
    save(); render();
    toast("例を入れました。「人に教える」を押すと、送る文ができます。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot(); st.items = st.items.filter(x => !x.sample); save(); render();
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
    const blob = new Blob([JSON.stringify({ app: "yokatta", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `yokatta-${todayKey()}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "yokatta") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.items.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    const n = data.items.length;
    if (st.items.length && !confirm(`今のリスト（${st.items.length}品）を、ファイルの${n}品と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {};
      ["cat", "again"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    catFc.refresh(); againFc.refresh(); render();
    $("moveMsg").textContent = `${n}品を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  render();
})();
