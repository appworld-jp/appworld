// 家族のサイズ帳 — 家族ごとに服・靴・下着・帽子などのサイズと測った日を残す。前のサイズも並べて、伸びが見える。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-saizu-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const todayStr = () => { const t = new Date(); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; };
  const okDate = s => { if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; const [y, m, d] = s.split("-").map(Number); const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === d && y >= 1950 && y <= 2200; };
  const ym = s => { const [y, m] = s.split("-").map(Number); return `${y}年${m}月`; };
  const ymShort = s => { const [y, m] = s.split("-").map(Number); return `${y}/${m}`; };
  function ago(s) {
    const [y, m, d] = s.split("-").map(Number), t = new Date();
    let n = (t.getFullYear() - y) * 12 + (t.getMonth() + 1 - m) - (t.getDate() < d ? 1 : 0);
    if (n < 1) return s > todayStr() ? "" : "1か月以内";
    return n < 12 ? `${n}か月前` : n % 12 ? `${Math.floor(n / 12)}年${n % 12}か月前` : `${n / 12}年前`;
  }
  function monthsAgo(n) { const t = new Date(); t.setDate(10); t.setMonth(t.getMonth() - n); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; }

  const ITEMS = ["身長", "服（上）", "服（下）", "靴", "下着", "靴下", "帽子", "パジャマ"];
  const HINT = { "身長": "112cm", "服（上）": "110、M", "服（下）": "110、ウエスト64", "靴": "18.5cm", "下着": "110、M", "靴下": "16〜18cm", "帽子": "54cm", "パジャマ": "110、L" };
  const COLORS = 6;

  // ---------- 保存 ----------
  function cleanPerson(p) {
    if (!p || typeof p !== "object") return null;
    const name = str(p.name, 12); if (!name) return null;
    return { id: str(p.id, 24) || uid(), name, c: Number.isInteger(p.c) && p.c >= 0 && p.c < COLORS ? p.c : 0, sample: p.sample === true };
  }
  function cleanRec(r, ids) {
    if (!r || typeof r !== "object") return null;
    const item = str(r.item, 20), val = str(r.val, 20);
    if (!item || !val || !ids.has(r.pid) || !okDate(r.d)) return null;
    return { id: str(r.id, 24) || uid(), pid: r.pid, item, val, d: r.d, memo: str(r.memo, 40), added: Number.isFinite(r.added) ? r.added : Date.now(), sample: r.sample === true };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.people) || !Array.isArray(raw.recs)) return null;
    const people = raw.people.slice(0, 40).map(cleanPerson).filter(Boolean);
    const seen = new Set(); const ppl = people.filter(p => !seen.has(p.id) && seen.add(p.id));
    const ids = new Set(ppl.map(p => p.id));
    return { v: 1, people: ppl, recs: raw.recs.slice(0, 5000).map(r => cleanRec(r, ids)).filter(Boolean) };
  }
  const blank = () => ({ v: 1, people: [], recs: [] });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = blank();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || blank(); save(); };

  let sel = "all";
  try { const v = localStorage.getItem(KEY + ".sel"); if (v) sel = v; } catch (e) {}
  const setSel = v => { sel = v; try { localStorage.setItem(KEY + ".sel", v); } catch (e) {} };
  const person = id => st.people.find(p => p.id === id);

  // 新しい順（測った日、同じ日なら後から入れたほう）
  const newest = (a, b) => a.d !== b.d ? (a.d < b.d ? 1 : -1) : b.added - a.added;
  function itemsOf(pid) {
    const recs = st.recs.filter(r => r.pid === pid).sort(newest);
    const map = new Map();
    recs.forEach(r => { if (!map.has(r.item)) map.set(r.item, []); map.get(r.item).push(r); });
    const order = [...ITEMS.filter(i => map.has(i)), ...[...map.keys()].filter(i => !ITEMS.includes(i)).sort((a, b) => a.localeCompare(b, "ja"))];
    return order.map(i => ({ item: i, recs: map.get(i) }));
  }

  // ---------- 家族のタブ ----------
  function renderPpl() {
    const box = $("ppl");
    const nodes = [];
    if (st.people.length) {
      const all = el("button", "pp all", "みんな"); all.type = "button"; all.dataset.id = "all"; all.setAttribute("aria-pressed", String(sel === "all"));
      nodes.push(all);
      st.people.forEach(p => {
        const b = el("button", `pp c${p.c}`); b.type = "button"; b.dataset.id = p.id; b.setAttribute("aria-pressed", String(sel === p.id));
        b.append(el("span", "pp-dot"), document.createTextNode(p.name)); nodes.push(b);
      });
      const add = el("button", "pp add", "＋ 家族"); add.type = "button"; add.id = "addPerson"; nodes.push(add);
    }
    box.replaceChildren(...nodes);
  }
  $("ppl").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "addPerson") return openP(null);
    setSel(b.dataset.id); render();
  });

  // ---------- 1人の画面 ----------
  function renderPerson(p) {
    $("pvH").textContent = p.name;
    const groups = itemsOf(p.id);
    $("pvEmpty").hidden = groups.length > 0;
    $("tags").replaceChildren(...groups.map(g => {
      const r = g.recs[0], prev = g.recs.find(x => x.val !== r.val);
      const li = el("li");
      const b = el("button", `tag c${p.c}`); b.type = "button"; b.dataset.item = g.item;
      b.append(el("span", "tag-i", g.item), el("b", "tag-v", r.val));
      const a = ago(r.d);
      b.append(el("span", "tag-d", a ? `${ym(r.d)}・${a}` : ym(r.d)));
      if (prev) b.append(el("span", "tag-p", `前は ${prev.val}（${ym(prev.d)}）`));
      if (r.memo) b.append(el("span", "tag-m", r.memo));
      if (r.sample) b.append(el("span", "tag-s", "例"));
      li.append(b); return li;
    }));
    $("addRec").textContent = groups.length ? "サイズを記録" : `${p.name}のサイズを記録`;
  }
  $("tags").addEventListener("click", e => { const b = e.target.closest(".tag"); if (b) openHist(sel, b.dataset.item); });
  $("editPerson").addEventListener("click", () => openP(person(sel)));
  $("addRec").addEventListener("click", () => openRec(null, sel, ""));

  // ---------- みんな ----------
  function renderAll() {
    $("allList").replaceChildren(...st.people.map(p => {
      const sec = el("section", `fam c${p.c}`);
      const h = el("h3"); const hb = el("button", "fam-h", p.name); hb.type = "button"; hb.dataset.id = p.id; h.append(hb);
      sec.append(h);
      const groups = itemsOf(p.id);
      if (!groups.length) { sec.append(el("p", "fam-none", "まだサイズがありません。")); return sec; }
      const dl = el("dl", "fam-l");
      groups.forEach(g => {
        const r = g.recs[0];
        const row = el("div", "fam-r");
        const dd = el("dd"); dd.append(el("b", null, r.val), el("small", null, ymShort(r.d)));
        row.append(el("dt", null, g.item), dd); dl.append(row);
      });
      sec.append(dl); return sec;
    }));
  }
  $("allList").addEventListener("click", e => { const b = e.target.closest(".fam-h"); if (b) { setSel(b.dataset.id); render(); window.scrollTo({ top: 0 }); } });
  function copyText() {
    const t = new Date();
    const lines = [`家族のサイズ（${t.getFullYear()}年${t.getMonth() + 1}月${t.getDate()}日）`];
    st.people.forEach(p => {
      const groups = itemsOf(p.id); if (!groups.length) return;
      lines.push("", `■${p.name}`);
      groups.forEach(g => { const r = g.recs[0]; lines.push(`${g.item}：${r.val}（${ym(r.d)}）${r.memo ? "　" + r.memo : ""}`); });
    });
    return lines.join("\n");
  }
  $("copyBtn").addEventListener("click", async () => {
    const txt = copyText();
    $("copyArea").hidden = true;
    try {
      if (!navigator.clipboard) throw 0;
      await navigator.clipboard.writeText(txt);
      $("copyMsg").textContent = "コピーしました。LINEやメモに貼り付けられます。";
    } catch (e) {
      $("copyArea").value = txt; $("copyArea").hidden = false; $("copyArea").focus(); $("copyArea").select();
      $("copyMsg").textContent = "コピーできませんでした。下の文字を長押しして選んでください。";
    }
  });

  // ---------- 紹介枠 ----------
  function renderPicks() {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["子ども服", "靴"]);
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    const box = $("picks");
    if (!ok.length || !st.recs.length) { box.hidden = true; $("pickList").replaceChildren(); return; }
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
    if (sel !== "all" && !person(sel)) setSel("all");
    const has = st.people.length > 0;
    renderPpl();
    $("start").hidden = has;
    $("sampleBar").hidden = !st.people.some(p => p.sample);
    $("personView").hidden = !has || sel === "all";
    $("allView").hidden = !has || sel !== "all";
    if (has && sel !== "all") renderPerson(person(sel));
    if (has && sel === "all") renderAll();
    $("copyBtn").hidden = !st.recs.length;
    renderPicks();
  }

  // ---------- 家族の追加・名前 ----------
  function addPerson(name) {
    const used = new Set(st.people.map(p => p.c));
    let c = 0; for (let i = 0; i < COLORS; i++) if (!used.has(i)) { c = i; break; }
    if (used.size >= COLORS) c = st.people.length % COLORS;
    const p = { id: uid(), name, c, sample: false };
    st.people.push(p); return p;
  }
  function nameErr(v, selfId) {
    if (!v) return "名前を入れてください。";
    if (st.people.some(p => p.id !== selfId && same(p.name) === same(v))) return "同じ名前の人がいます。少し変えてください（例：はると、はると（兄））。";
    return "";
  }
  $("startForm").addEventListener("submit", e => {
    e.preventDefault();
    const v = str($("startName").value, 12), m = nameErr(v, null);
    if (m) { $("startErr").textContent = m; $("startName").setAttribute("aria-invalid", "true"); $("startName").focus(); return; }
    $("startErr").textContent = ""; $("startName").removeAttribute("aria-invalid"); $("startName").value = "";
    const p = addPerson(v); setSel(p.id); save(); render();
    openRec(null, p.id, "");
  });
  $("startName").addEventListener("input", () => { $("startErr").textContent = ""; $("startName").removeAttribute("aria-invalid"); });

  let pEdit = null;
  function openP(p) {
    pEdit = p ? p.id : null;
    $("pH").textContent = p ? "名前を直す" : "家族を追加";
    $("pName").value = p ? p.name : "";
    $("pErr").textContent = ""; $("pName").removeAttribute("aria-invalid");
    $("pDel").hidden = !p;
    $("pDlg").showModal(); $("pName").focus();
  }
  $("pCancel").addEventListener("click", () => $("pDlg").close());
  $("pName").addEventListener("input", () => { $("pErr").textContent = ""; $("pName").removeAttribute("aria-invalid"); });
  $("pForm").addEventListener("submit", e => {
    e.preventDefault();
    const v = str($("pName").value, 12), m = nameErr(v, pEdit);
    if (m) { $("pErr").textContent = m; $("pName").setAttribute("aria-invalid", "true"); $("pName").focus(); return; }
    const snap = snapshot();
    if (pEdit) { person(pEdit).name = v; save(); $("pDlg").close(); render(); toast("名前を直しました。", () => { restore(snap); render(); }); return; }
    const p = addPerson(v); setSel(p.id); save(); $("pDlg").close(); render();
    toast(`${v}を追加しました。`, () => { restore(snap); render(); });
  });
  $("pDel").addEventListener("click", () => {
    const p = person(pEdit); if (!p) return;
    const n = st.recs.filter(r => r.pid === p.id).length;
    if (!confirm(n ? `${p.name}と、そのサイズ（${n}件）を消しますか？` : `${p.name}を消しますか？`)) return;
    const snap = snapshot();
    st.people = st.people.filter(x => x.id !== p.id); st.recs = st.recs.filter(r => r.pid !== p.id);
    setSel("all"); save(); $("pDlg").close(); render();
    toast(`${p.name}を消しました。`, () => { restore(snap); setSel(p.id); render(); });
  });

  // ---------- サイズの記録 ----------
  let rEdit = null, rPid = null, itemSel = "";
  const itemFc = window.FreeChoice({
    key: CK, set: "item", label: "なんのサイズ", max: 20, placeholder: "手袋、ベルト",
    builtins: () => ITEMS.map(k => ({ value: k, label: k })),
    onChange: () => renderItems(), onPick: v => { itemSel = v; renderItems(); itemPicked(); }
  });
  function chip(v) {
    const l = el("label"); const r = el("input"); r.type = "radio"; r.name = "item"; r.value = v; r.checked = v === itemSel;
    r.addEventListener("change", () => { itemSel = v; itemPicked(); });
    l.append(r, el("span", null, v)); return l;
  }
  function renderItems() {
    const own = itemFc.values();
    const nodes = ITEMS.map(chip);
    own.forEach(v => nodes.push(itemFc.wrap(chip(v), v)));
    // 候補から外した言葉でも、この人の記録にあれば出す
    const used = [...new Set(st.recs.filter(r => r.pid === rPid).map(r => r.item))].filter(v => !ITEMS.includes(v) && !own.includes(v));
    if (itemSel && !ITEMS.includes(itemSel) && !own.includes(itemSel) && !used.includes(itemSel)) used.push(itemSel);
    used.forEach(v => nodes.push(chip(v)));
    $("itemChips").replaceChildren(...nodes, itemFc.root);
  }
  function itemPicked() {
    $("iErr").textContent = "";
    $("rVal").placeholder = HINT[itemSel] || "M、23cm";
    const prev = st.recs.filter(r => r.pid === rPid && r.item === itemSel && r.id !== rEdit).sort(newest)[0];
    $("rPrev").textContent = prev ? `前の記録：${prev.val}（${ym(prev.d)}）` : "";
  }
  function openRec(rec, pid, item) {
    rEdit = rec ? rec.id : null; rPid = rec ? rec.pid : pid; itemSel = rec ? rec.item : item;
    const p = person(rPid); if (!p) return;
    $("rH").textContent = rec ? `${p.name}のサイズを直す` : `${p.name}のサイズを記録`;
    $("rVal").value = rec ? rec.val : "";
    $("rDate").value = rec ? rec.d : todayStr();
    $("rMemo").value = rec ? rec.memo : "";
    ["iErr", "vErr"].forEach(i => { $(i).textContent = ""; });
    $("rVal").removeAttribute("aria-invalid");
    $("rDel").hidden = !rec;
    itemFc.close(); renderItems(); itemPicked();
    $("rDlg").showModal();
    if (itemSel) $("rVal").focus(); else { const f = $("itemChips").querySelector("input"); if (f) f.focus(); }
  }
  $("rCancel").addEventListener("click", () => $("rDlg").close());
  $("rVal").addEventListener("input", () => { $("vErr").textContent = ""; $("rVal").removeAttribute("aria-invalid"); });
  $("rForm").addEventListener("submit", e => {
    e.preventDefault();
    if (!itemSel) { $("iErr").textContent = "なんのサイズか選んでください。ないときは「＋ 自分で入力」から。"; const f = $("itemChips").querySelector("input"); if (f) f.focus(); return; }
    const val = str($("rVal").value, 20);
    if (!val) { $("vErr").textContent = "サイズを入れてください（例：110、M、18.5cm）。"; $("rVal").setAttribute("aria-invalid", "true"); $("rVal").focus(); return; }
    const d = okDate($("rDate").value) ? $("rDate").value : todayStr();
    const snap = snapshot();
    const old = rEdit ? st.recs.find(r => r.id === rEdit) : null;
    const ids = new Set(st.people.map(p => p.id));
    const rec = cleanRec({ id: rEdit || uid(), pid: rPid, item: itemSel, val, d, memo: $("rMemo").value, added: old ? old.added : Date.now() }, ids);
    st.recs = st.recs.filter(r => r.id !== rEdit); st.recs.push(rec);
    setSel(rPid); save(); $("rDlg").close(); render();
    toast(rEdit ? "直しました。" : `${person(rPid).name}の${itemSel}を ${val} で記録しました。`, () => { restore(snap); render(); });
    const t = document.querySelector(`.tag[data-item="${CSS.escape(itemSel)}"]`);
    if (t) { t.classList.remove("flash"); void t.offsetWidth; t.classList.add("flash"); }
  });
  $("rDel").addEventListener("click", () => {
    const r = st.recs.find(x => x.id === rEdit); if (!r) return;
    const snap = snapshot();
    st.recs = st.recs.filter(x => x.id !== rEdit); save(); $("rDlg").close(); render();
    toast(`${r.item}の記録（${r.val}）を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 1つのサイズの移り変わり ----------
  let hPid = null, hItem = "";
  function openHist(pid, item) {
    hPid = pid; hItem = item;
    const p = person(pid);
    const recs = st.recs.filter(r => r.pid === pid && r.item === item).sort(newest);
    $("hH").textContent = `${p.name}の${item}`;
    $("hList").replaceChildren(...recs.map((r, i) => {
      const li = el("li", i === 0 ? "now" : "");
      const b = el("button", "h-it"); b.type = "button"; b.dataset.id = r.id;
      b.append(el("span", "h-d", ym(r.d)), el("b", "h-v", r.val));
      if (r.memo) b.append(el("span", "h-m", r.memo));
      b.append(el("span", "h-e", "直す"));
      li.append(b); return li;
    }));
    $("hDlg").showModal();
  }
  $("hList").addEventListener("click", e => { const b = e.target.closest(".h-it"); if (!b) return; const r = st.recs.find(x => x.id === b.dataset.id); $("hDlg").close(); openRec(r); });
  $("hAdd").addEventListener("click", () => { $("hDlg").close(); openRec(null, hPid, hItem); });
  $("hClose").addEventListener("click", () => $("hDlg").close());

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot();
    const kid = addPerson("はると"), mom = addPerson("ママ");
    kid.sample = mom.sample = true;
    let k = 0;
    const add = (p, item, val, m, memo) => st.recs.push({ id: uid(), pid: p.id, item, val, d: monthsAgo(m), memo: memo || "", added: Date.now() + (k++), sample: true });
    add(kid, "身長", "98cm", 20); add(kid, "身長", "105cm", 11); add(kid, "身長", "112cm", 2);
    add(kid, "服（上）", "100", 14); add(kid, "服（上）", "110", 3, "120でもよさそう");
    add(kid, "服（下）", "110", 3);
    add(kid, "靴", "16.5cm", 15); add(kid, "靴", "17.5cm", 8); add(kid, "靴", "18.5cm", 1, "幅広のほうがはきやすい");
    add(kid, "帽子", "52cm", 9);
    add(mom, "服（上）", "M", 6); add(mom, "服（下）", "ウエスト64", 6); add(mom, "靴", "23.5cm", 10, "ブーツは24cm");
    setSel(kid.id); save(); render();
    toast("例を追加しました。タグを押すと、前のサイズが見られます。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    const ids = new Set(st.people.filter(p => p.sample).map(p => p.id));
    st.people = st.people.filter(p => !p.sample); st.recs = st.recs.filter(r => !ids.has(r.pid) && !r.sample);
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
    const blob = new Blob([JSON.stringify({ app: "saizu", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `saizu-${todayStr()}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "saizu") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.people.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.people.length && !confirm(`今の記録を、ファイルの${data.people.length}人・${data.recs.length}件と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object" && Array.isArray(custom.item)) {
      try { localStorage.setItem(CK, JSON.stringify({ item: custom.item.filter(v => typeof v === "string").slice(0, 60) })); } catch (e) {}
    }
    itemFc.refresh(); setSel("all"); render();
    $("moveMsg").textContent = `${data.people.length}人・${data.recs.length}件を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  render();
})();
