// 日用品のストック帳 — 家にある日用品の数と使うペースから、なくなる日の目安を出し、少ない物から並べる。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-stock-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const isYmd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseYmd(s)) && ymd(parseYmd(s)) === s;
  let today = ymd(new Date());
  const days = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const WD = "日月火水木金土";
  const md = s => { const d = parseYmd(s); return `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`; };
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const int = (v, lo, hi) => typeof v === "number" && isFinite(v) && v >= lo && v <= hi ? Math.round(v) : null;

  const CATS = ["紙類", "洗濯", "台所", "お風呂・洗面", "掃除", "衛生用品"];
  const UNITS = ["個", "ロール", "本", "箱", "袋", "パック", "枚", "組"];
  const PRESETS = [
    ["トイレットペーパー", "紙類", "ロール"], ["ティッシュ", "紙類", "箱"], ["キッチンペーパー", "紙類", "ロール"],
    ["洗濯洗剤", "洗濯", "本"], ["柔軟剤", "洗濯", "本"], ["食器用洗剤", "台所", "本"], ["ラップ", "台所", "本"],
    ["ゴミ袋", "台所", "袋"], ["シャンプー", "お風呂・洗面", "本"], ["ボディソープ", "お風呂・洗面", "本"],
    ["歯みがき粉", "お風呂・洗面", "本"], ["ハンドソープ", "お風呂・洗面", "本"], ["マスク", "衛生用品", "箱"]
  ];
  const SOON = 7;

  // ---------- 保存 ----------
  function cleanItem(r) {
    if (!r || typeof r !== "object") return null;
    const name = str(r.name, 24);
    if (!name) return null;
    const count = int(r.count, 0, 9999); if (count == null) return null;
    const pace = int(r.pace, 1, 999);
    const min = int(r.min, 0, 999);
    const peak = int(r.peak, 1, 9999);
    const pack = int(r.pack, 1, 9999);
    return { id: str(r.id, 24) || uid(), name, cat: str(r.cat, 20) || "", count, unit: UNITS.includes(r.unit) ? r.unit : "個",
      pace, min: min == null ? 1 : min, note: str(r.note, 40), want: r.want === true,
      counted: isYmd(r.counted) ? r.counted : today, peak: Math.max(peak || 1, count, 1), pack, sample: r.sample === true };
  }
  function clean(raw) {
    const items = Array.isArray(raw && raw.items) ? raw.items.slice(0, 300).map(cleanItem).filter(Boolean) : [];
    return { items };
  }
  let st = { items: [] };
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast("保存できませんでした。ブラウザの設定で、サイトのデータの保存を許可してください。"); } }
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)); save(); };

  // ---------- 計算 ----------
  // なくなる日の目安：最後に数を直した日 + 数 × 1つを使う日数
  const leftDays = r => r.pace ? Math.max(0, r.counted ? days(today, addDays(r.counted, r.count * r.pace)) : r.count * r.pace) : null;
  const isLow = r => r.count <= r.min;
  const isSoon = r => { const d = leftDays(r); return d != null && d <= SOON; };
  const needBuy = r => r.want || isLow(r) || isSoon(r);
  function order(a, b) {
    const na = needBuy(a) ? 0 : 1, nb = needBuy(b) ? 0 : 1;
    if (na !== nb) return na - nb;
    const da = leftDays(a), db = leftDays(b);
    const ka = da == null ? (isLow(a) ? -1 : 1e6) : da, kb = db == null ? (isLow(b) ? -1 : 1e6) : db;
    if (ka !== kb) return ka - kb;
    if (a.count !== b.count) return a.count - b.count;
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  }
  function tone(r) {
    if (r.count === 0) return "out";
    if (isLow(r) || isSoon(r)) return "low";
    const d = leftDays(r);
    if (d != null && d <= 21) return "mid";
    return "ok";
  }
  function why(r) {
    if (r.count === 0) return "切れています";
    const bits = [];
    if (isLow(r)) bits.push(`残り${r.count}${r.unit}`);
    const d = leftDays(r);
    if (d != null && d <= SOON) bits.push(d === 0 ? "そろそろなくなります" : `あと約${d}日`);
    if (!bits.length && r.want) bits.push("次の買い物で買う");
    return bits.join("・");
  }

  // ---------- 表示 ----------
  let filter = "";
  let flashId = "";
  const unchecked = new Set();
  function renderSum() {
    const a = st.items;
    $("sum").hidden = !a.length;
    $("sumLow").textContent = `${a.filter(needBuy).length}品`;
    $("sumSoon").textContent = `${a.filter(r => r.count > 0 && isSoon(r)).length}品`;
    $("sumAll").textContent = `${a.length}品`;
  }
  function renderBuy() {
    const list = st.items.filter(needBuy).sort(order);
    $("buy").hidden = !list.length;
    if (!list.length) { $("buyList").replaceChildren(); $("copyArea").hidden = true; return; }
    const picked = list.filter(r => !unchecked.has(r.id));
    $("buyN").textContent = `${picked.length}品`;
    $("buyList").replaceChildren(...list.map(r => {
      const li = el("li");
      const l = el("label", "bl");
      const c = el("input"); c.type = "checkbox"; c.checked = !unchecked.has(r.id);
      c.addEventListener("change", () => { if (c.checked) unchecked.delete(r.id); else unchecked.add(r.id); $("copyArea").hidden = true; renderBuy(); });
      const t = el("span", "bl-t");
      t.append(el("b", null, r.name), el("small", null, why(r) + (r.note ? `・${r.note}` : "")));
      l.append(c, t); li.append(l); return li;
    }));
  }
  function renderTabs() {
    const cats = [...new Set(st.items.map(r => r.cat).filter(Boolean))];
    const box = $("catTabs");
    if (cats.length < 2) { box.hidden = true; filter = ""; box.replaceChildren(); return; }
    if (filter && !cats.includes(filter)) filter = "";
    const ordered = CATS.filter(k => cats.includes(k)).concat(cats.filter(k => !CATS.includes(k)));
    box.hidden = false;
    box.replaceChildren(...["", ...ordered].map(k => {
      const b = el("button", "tab", k || "すべて"); b.type = "button";
      b.setAttribute("aria-pressed", String(filter === k));
      b.addEventListener("click", () => { filter = k; render(); });
      return b;
    }));
  }
  function bin(r) {
    const li = el("li", "it " + tone(r));
    if (r.id === flashId) li.classList.add("flash");
    const box = el("div", "it-bin");
    box.append(el("b", null, String(r.count)), el("small", null, r.unit));
    const body = el("button", "it-body"); body.type = "button";
    const d = leftDays(r);
    const dText = r.count === 0 ? "切れています" : d == null ? "ペース未設定" : d === 0 ? "そろそろなくなります" : `あと約${d}日・${md(addDays(today, d))}ごろ`;
    body.setAttribute("aria-label", `${r.name}、残り${r.count}${r.unit}、${dText}。編集する`);
    const top = el("span", "it-top");
    if (r.cat) top.append(el("span", "it-cat" + (CATS.includes(r.cat) ? " c" + CATS.indexOf(r.cat) : ""), r.cat));
    if (needBuy(r)) top.append(el("span", "it-flag", "買う"));
    body.append(top, el("span", "it-name", r.name), el("span", "it-left", dText));
    const gauge = el("span", "it-gauge"); const fill = el("i");
    fill.style.width = Math.round(Math.min(1, r.count / Math.max(r.peak, 1)) * 100) + "%";
    gauge.append(fill); body.append(gauge);
    if (r.note) body.append(el("span", "it-note", r.note));
    body.addEventListener("click", () => openEdit(r));
    const act = el("div", "it-act");
    const minus = el("button", "ib minus", "−1"); minus.type = "button";
    minus.disabled = r.count === 0;
    minus.setAttribute("aria-label", `${r.name}を1${r.unit}減らす`);
    minus.addEventListener("click", () => useOne(r.id));
    const plus = el("button", "ib plus", "買った"); plus.type = "button";
    plus.setAttribute("aria-label", `${r.name}を買った`);
    plus.addEventListener("click", () => openBuy(r));
    act.append(minus, plus);
    li.append(box, body, act);
    return li;
  }
  function renderList() {
    const a = st.items.filter(r => !filter || r.cat === filter).sort(order);
    $("shelf").hidden = !st.items.length;
    $("items").replaceChildren(...a.map(bin));
  }
  function renderPicks() {
    const box = $("picks");
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const ok = p => { if (!p || typeof p !== "object" || typeof p.url !== "string" || typeof p.title !== "string" || !p.title.trim()) return false; if (!/^https:\/\//i.test(p.url)) return false; try { return new URL(p.url).protocol === "https:"; } catch (e) { return false; } };
    const good = raw.filter(p => ok(p) && typeof p.when === "string");
    const names = st.items.slice().sort(order).map(r => same(r.name));
    const rank = p => { const w = same(p.when); const i = names.indexOf(w); return i >= 0 ? i : w === same("まとめ買い") ? 1000 : -1; };
    const list = st.items.length ? good.filter(p => rank(p) >= 0).sort((a, b) => rank(a) - rank(b)).slice(0, 3) : [];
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
    const any = st.items.length > 0;
    $("empty").hidden = any;
    $("addBtn").hidden = !any;
    $("sampleBar").hidden = !st.items.some(r => r.sample);
    renderSum(); renderBuy(); renderTabs(); renderList(); renderPicks();
    flashId = "";
  }

  // ---------- 減らす・買った・消す ----------
  function useOne(id) {
    const r = st.items.find(x => x.id === id); if (!r || r.count === 0) return;
    const snap = snapshot();
    r.count -= 1; r.counted = today; flashId = r.id;
    save(); render();
    toast(r.count === 0 ? `${r.name}が切れました。買い物リストに入れました。` : `${r.name}：残り${r.count}${r.unit}`, () => { restore(snap); render(); });
  }
  let buyId = null;
  function openBuy(r) {
    buyId = r.id;
    $("bH").textContent = `${r.name}を買った`;
    $("bSub").textContent = `いま${r.count}${r.unit}。買った数を足します。`;
    $("bCount").value = String(r.pack || 1);
    $("bErr").textContent = ""; $("bCount").removeAttribute("aria-invalid");
    const opts = [...new Set([1, 2, r.pack || 0, 6, 12].filter(n => n > 0))].sort((a, b) => a - b);
    $("bChips").replaceChildren(...opts.map(n => quickBtn(`${n}${r.unit}`, () => { $("bCount").value = String(n); $("bErr").textContent = ""; })));
    $("buyDlg").showModal();
    $("bCount").select();
  }
  const stepper = (inp, d, lo) => { const n = parseInt(String(inp.value).normalize("NFKC"), 10); inp.value = String(Math.max(lo, Math.min(9999, (isNaN(n) ? lo : n) + d))); };
  $("bMinus").addEventListener("click", () => stepper($("bCount"), -1, 1));
  $("bPlus").addEventListener("click", () => stepper($("bCount"), 1, 1));
  $("bCancel").addEventListener("click", () => $("buyDlg").close());
  $("bForm").addEventListener("submit", e => {
    e.preventDefault();
    const n = parseNum($("bCount").value);
    if (n == null || n < 1 || n > 999) { $("bErr").textContent = "買った数を1〜999の数字で入れてください。"; $("bCount").setAttribute("aria-invalid", "true"); $("bCount").focus(); return; }
    const r = st.items.find(x => x.id === buyId); if (!r) { $("buyDlg").close(); return; }
    const snap = snapshot();
    r.count = Math.min(9999, r.count + n); r.counted = today; r.pack = n; r.want = false; r.peak = Math.max(r.count, 1);
    unchecked.delete(r.id); flashId = r.id;
    save(); $("buyDlg").close(); render();
    toast(`${r.name}を${n}${r.unit}足しました（いま${r.count}${r.unit}）。`, () => { restore(snap); render(); });
  });
  function delItem(id) {
    const r = st.items.find(x => x.id === id); if (!r) return;
    const snap = snapshot();
    st.items = st.items.filter(x => x.id !== id); save(); render();
    toast(`「${r.name}」を消しました。`, () => { restore(snap); render(); });
  }

  // ---------- 買い物リストのコピー ----------
  function listText() {
    const list = st.items.filter(needBuy).sort(order).filter(r => !unchecked.has(r.id));
    return list.length ? ["買う物", ...list.map(r => `・${r.name}${r.note ? `（${r.note}）` : ""}`)].join("\n") : "";
  }
  $("copyBtn").addEventListener("click", async () => {
    const t = listText();
    const area = $("copyArea");
    if (!t) { $("copyMsg").textContent = "コピーする品物がありません。チェックを入れてください。"; return; }
    try {
      if (!navigator.clipboard) throw 0;
      await navigator.clipboard.writeText(t);
      area.hidden = true;
      $("copyMsg").textContent = `${t.split("\n").length - 1}品をコピーしました。メモやメッセージに貼り付けられます。`;
    } catch (e) {
      area.value = t; area.hidden = false; area.focus(); area.select();
      $("copyMsg").textContent = "コピーできませんでした。下の文を長押しして選んでください。";
    }
  });

  // ---------- 種類（自分で入力つき） ----------
  let catSel = "";
  const catFc = window.FreeChoice({
    key: CK, set: "cat", label: "種類", max: 20, placeholder: "ペット用品",
    builtins: () => CATS.map(k => ({ value: k, label: k })),
    onChange: () => renderCats(),
    onPick: v => { catSel = v; renderCats(); }
  });
  function renderCats() {
    const chip = v => {
      const l = el("label"); const r = el("input"); r.type = "radio"; r.name = "cat"; r.value = v; r.checked = v === catSel;
      r.addEventListener("change", () => { catSel = v; });
      l.append(r, el("span", null, v)); return l;
    };
    const own = catFc.values();
    const nodes = CATS.map(chip);
    own.forEach(v => nodes.push(catFc.wrap(chip(v), v)));
    if (catSel && !CATS.includes(catSel) && !own.includes(catSel)) nodes.push(chip(catSel));
    $("catChips").replaceChildren(...nodes, catFc.root);
  }

  // ---------- 編集 ----------
  let editId = null;
  function quickBtn(text, fn) { const b = el("button", "q", text); b.type = "button"; b.addEventListener("click", fn); return b; }
  $("fUnit").replaceChildren(...UNITS.map(u => { const o = el("option", null, u); o.value = u; return o; }));
  const syncUnit = () => { document.querySelectorAll(".u-ref").forEach(x => { x.textContent = $("fUnit").value; }); renderPaceChips(); };
  $("fUnit").addEventListener("change", syncUnit);
  function renderPaceChips() {
    const opts = [["3日", 3], ["1週間", 7], ["2週間", 14], ["1か月", 30], ["2か月", 60]];
    $("paceChips").replaceChildren(...opts.map(([t, n]) => quickBtn(t, () => { $("fPace").value = String(n); clearErr(); })));
  }
  function renderNameChips() {
    const box = $("nameChips");
    const have = new Set(st.items.map(r => same(r.name)));
    const list = PRESETS.filter(p => !have.has(same(p[0])));
    if (editId || !list.length) { box.hidden = true; box.replaceChildren(); return; }
    box.hidden = false;
    box.replaceChildren(el("small", null, "よくある物"), ...list.slice(0, 9).map(([n, c, u]) => quickBtn(n, () => {
      $("fName").value = n; catSel = c; renderCats(); $("fUnit").value = u; syncUnit(); clearErr(); $("fCount").focus(); $("fCount").select();
    })));
  }
  function clearErr() { $("fErr").textContent = ""; ["fName", "fCount", "fPace", "fMin", "fNote"].forEach(id => $(id).removeAttribute("aria-invalid")); }
  function openEdit(r) {
    editId = r ? r.id : null;
    $("eH").textContent = r ? "品物を編集" : "品物を追加";
    $("fName").value = r ? r.name : "";
    catSel = r ? r.cat : "";
    $("fCount").value = String(r ? r.count : 1);
    $("fUnit").value = r ? r.unit : "個";
    $("fPace").value = r && r.pace ? String(r.pace) : "";
    $("fMin").value = String(r ? r.min : 1);
    $("fNote").value = r ? r.note : "";
    $("fWant").checked = !!(r && r.want);
    $("eMore").hidden = !r;
    catFc.close(); renderCats(); syncUnit(); renderNameChips(); clearErr();
    $("edit").showModal();
    if (!r) $("fName").focus();
  }
  $("addBtn").addEventListener("click", () => openEdit(null));
  $("firstBtn").addEventListener("click", () => openEdit(null));
  $("eCancel").addEventListener("click", () => $("edit").close());
  $("cMinus").addEventListener("click", () => stepper($("fCount"), -1, 0));
  $("cPlus").addEventListener("click", () => stepper($("fCount"), 1, 0));
  ["fName", "fCount", "fPace", "fMin", "fNote"].forEach(id => $(id).addEventListener("input", () => { if ($("fErr").textContent) clearErr(); }));
  function fail(id, msg) { $("fErr").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); }
  function parseNum(s) {
    const t = String(s || "").normalize("NFKC").replace(/[,\s]/g, "").replace(/(個|ロール|本|箱|袋|パック|枚|組|日)$/, "");
    if (!t) return null;
    return /^\d+$/.test(t) ? Number(t) : NaN;
  }
  $("form").addEventListener("submit", e => {
    e.preventDefault();
    const name = str($("fName").value, 24);
    if (!name) return fail("fName", "品名を入れてください（例：トイレットペーパー）。");
    const dup = st.items.find(x => x.id !== editId && same(x.name) === same(name));
    if (dup) return fail("fName", `「${dup.name}」はもう入っています。一覧から押して直してください。`);
    const count = parseNum($("fCount").value);
    if (count == null || isNaN(count) || count > 9999) return fail("fCount", "いまの数を0〜9999の数字で入れてください。");
    const paceRaw = parseNum($("fPace").value);
    if (paceRaw != null && (isNaN(paceRaw) || paceRaw < 1 || paceRaw > 999)) return fail("fPace", "何日で使うかを1〜999の数字で入れてください。わからなければ空けておけます。");
    const minRaw = parseNum($("fMin").value);
    if (minRaw == null || isNaN(minRaw) || minRaw > 999) return fail("fMin", "買いどきの数を0〜999の数字で入れてください（例：1）。");
    const snap = snapshot();
    const old = editId ? st.items.find(x => x.id === editId) : null;
    const counted = old && old.count === count && old.pace === paceRaw ? old.counted : today;
    const rec = cleanItem({ id: editId || uid(), name, cat: catSel, count, unit: $("fUnit").value, pace: paceRaw, min: minRaw,
      note: $("fNote").value, want: $("fWant").checked, counted, peak: old ? Math.max(old.peak, count) : count, pack: old ? old.pack : null, sample: old ? old.sample : false });
    if (old) Object.assign(old, rec); else st.items.push(rec);
    flashId = rec.id;
    save(); $("edit").close(); render();
    toast(old ? `「${rec.name}」を保存しました。` : `「${rec.name}」を追加しました。`, () => { restore(snap); render(); });
  });
  $("eDel").addEventListener("click", () => { const id = editId; $("edit").close(); delItem(id); });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot();
    const S = (name, cat, count, unit, pace, min, note, ago, peak) => ({ id: uid(), name, cat, count, unit, pace, min, note, want: false, counted: addDays(today, -ago), peak, pack: peak, sample: true });
    st.items.push(
      S("トイレットペーパー", "紙類", 2, "ロール", 4, 2, "12ロール入りのダブル", 2, 12),
      S("洗濯洗剤", "洗濯", 1, "本", 30, 0, "詰め替え用", 24, 2),
      S("ティッシュ", "紙類", 4, "箱", 10, 1, "", 3, 5),
      S("食器用洗剤", "台所", 2, "本", 35, 0, "", 10, 3),
      S("ゴミ袋", "台所", 1, "袋", 20, 1, "45Lの半透明", 6, 3),
      S("歯みがき粉", "お風呂・洗面", 2, "本", 30, 0, "", 5, 3)
    );
    st = clean(st);
    save(); render();
    toast("例を追加しました。買う物が上に並んでいます。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    st.items = st.items.filter(r => !r.sample); save(); render();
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
    const blob = new Blob([JSON.stringify({ app: "stock", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `stock-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "stock") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.items.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.items.length && !confirm(`今の記録を、ファイルの${data.items.length}品と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && Array.isArray(custom.cat)) { try { localStorage.setItem(CK, JSON.stringify({ cat: custom.cat.filter(v => typeof v === "string").slice(0, 60) })); } catch (e) {} }
    catFc.refresh(); renderCats(); render();
    $("moveMsg").textContent = `${data.items.length}品を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} renderCats(); render(); });
  });

  document.addEventListener("visibilitychange", () => { if (!document.hidden && ymd(new Date()) !== today) render(); });
  renderCats();
  render();
})();
