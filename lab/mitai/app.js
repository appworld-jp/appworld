// 観たいリスト — 観たい映画・ドラマ・アニメを、どこで観られるか（自由入力）と一緒にためる。観たら日付と★。気分で1本選ぶ。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-mitai-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => iso(new Date());
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const okDate = s => { if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; const [y, m, d] = s.split("-").map(Number); const t = new Date(y, m - 1, d); return y >= 1900 && y <= 2200 && t.getMonth() === m - 1 && t.getDate() === d; };
  const md = s => { const [, m, d] = s.split("-").map(Number); return `${m}月${d}日`; };
  const reduced = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } };

  const KINDS = ["映画", "ドラマ", "アニメ", "ドキュメンタリー", "バラエティ"];
  const MOODS = ["笑いたい", "泣きたい", "ドキドキしたい", "ほっこりしたい", "考えたい", "ながら見", "みんなで"];
  const STATUS = { want: "観たい", watching: "観ている", done: "観た" };

  // ---------- 保存 ----------
  function cleanItem(r) {
    if (!r || typeof r !== "object") return null;
    const title = str(r.title, 60);
    if (!title) return null;
    const status = STATUS[r.status] ? r.status : "want";
    const moods = Array.isArray(r.moods) ? [...new Set(r.moods.map(m => str(m, 20)).filter(Boolean))].slice(0, 12) : [];
    const stars = Number.isInteger(r.stars) && r.stars >= 0 && r.stars <= 5 ? r.stars : 0;
    return { id: str(r.id, 24) || uid(), title, kind: str(r.kind, 20), where: str(r.where, 30), moods, memo: str(r.memo, 80), status, date: status === "done" && okDate(r.date) ? r.date : "", stars: status === "done" ? stars : 0, note: status === "done" ? str(r.note, 120) : "", added: Number.isFinite(r.added) ? r.added : Date.now(), sample: r.sample === true };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.items)) return null;
    return { v: 1, items: raw.items.slice(0, 5000).map(cleanItem).filter(Boolean) };
  }
  const blank = () => ({ v: 1, items: [] });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = blank();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || blank(); save(); };

  let tab = "want", kindFilter = "", flashId = null;
  const wants = () => st.items.filter(x => x.status !== "done").sort((a, b) => (a.status === "watching" ? 0 : 1) - (b.status === "watching" ? 0 : 1) || b.added - a.added);
  const dones = () => st.items.filter(x => x.status === "done").sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.added - a.added);
  const starText = n => n ? "★".repeat(n) + "☆".repeat(5 - n) : "";

  // ---------- 表示 ----------
  document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => setTab(b.dataset.tab)));
  function setTab(t) { tab = t; document.querySelectorAll(".tab").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.tab === t))); render(); }

  function ticket(x) {
    const li = el("li", "tk" + (x.status === "watching" ? " now" : ""));
    const kl = [...(x.kind || "作品")];
    const stub = el("span", "tk-stub" + (kl.length > 5 ? " long" : ""));
    (kl.length > 8 ? kl.slice(0, 7).concat("…") : kl).forEach(c => stub.append(el("span", null, c === "ー" ? "｜" : c)));
    stub.setAttribute("aria-hidden", "true");
    const b = el("button", "tk-b"); b.type = "button";
    if (x.status === "watching") b.append(el("span", "tk-now", "観ている"));
    b.append(el("span", "tk-t", x.title));
    if (x.where) b.append(el("span", "tk-w", x.where));
    if (x.moods.length) { const m = el("span", "tk-m"); x.moods.forEach(v => m.append(el("i", null, v))); b.append(m); }
    if (x.memo) b.append(el("span", "tk-memo", x.memo));
    b.setAttribute("aria-label", `${x.title}${x.kind ? "、" + x.kind : ""}${x.where ? "、" + x.where : ""}${x.status === "watching" ? "、観ている" : ""}。直す`);
    b.addEventListener("click", () => openDlg(x.id));
    const d = el("button", "tk-done", "観た"); d.type = "button";
    d.setAttribute("aria-label", `${x.title}を観た`);
    d.addEventListener("click", () => openDlg(x.id, "done"));
    if (x.id === flashId) li.classList.add("flash");
    li.append(stub, b, d);
    return li;
  }

  function renderWant() {
    const all = wants();
    $("wantEmpty").hidden = !!all.length;
    const kinds = [...new Set(all.map(x => x.kind || "その他"))];
    if (kindFilter && !kinds.includes(kindFilter)) kindFilter = "";
    $("filter").hidden = kinds.length < 2;
    if (kinds.length >= 2) {
      $("filter").replaceChildren(...[["", `すべて ${all.length}`]].concat(kinds.map(k => [k, `${k} ${all.filter(x => (x.kind || "その他") === k).length}`])).map(([k, t]) => {
        const b = el("button", "fl", t); b.type = "button"; b.setAttribute("aria-pressed", String(kindFilter === k));
        b.addEventListener("click", () => { kindFilter = k; render(); }); return b;
      }));
    }
    const list = kindFilter ? all.filter(x => (x.kind || "その他") === kindFilter) : all;
    $("wantList").replaceChildren(...list.map(ticket));
    $("filterEmpty").hidden = !!list.length || !all.length;
    renderPicks(all);
  }

  function renderDone() {
    const ds = dones();
    $("doneEmpty").hidden = !!ds.length;
    const y = String(new Date().getFullYear());
    const thisYear = ds.filter(x => x.date.startsWith(y)).length;
    $("doneSum").hidden = !ds.length;
    $("doneSum").textContent = `ぜんぶで${ds.length}本　${y}年に観たのは${thisYear}本`;
    const groups = new Map();
    ds.forEach(x => { const k = x.date ? x.date.slice(0, 4) + "年" : "日付なし"; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); });
    $("doneGroups").replaceChildren(...[...groups.entries()].map(([k, xs]) => {
      const s = el("section", "dg");
      s.append(el("h2", "dg-h", `${k}（${xs.length}本）`));
      const ul = el("ul", "stubs");
      ul.append(...xs.map(x => {
        const li = el("li", "sb"); if (x.id === flashId) li.classList.add("flash");
        const b = el("button", "sb-b"); b.type = "button";
        const top = el("span", "sb-top");
        top.append(el("span", "sb-d", x.date ? md(x.date) : "—"), el("span", "sb-k", x.kind || ""));
        b.append(top, el("span", "sb-t", x.title));
        if (x.stars) { const s2 = el("span", "sb-s", starText(x.stars)); s2.setAttribute("aria-label", `★${x.stars}`); b.append(s2); }
        if (x.note) b.append(el("span", "sb-n", x.note));
        b.setAttribute("aria-label", `${x.title}、${x.date ? md(x.date) + "に観た" : "観た"}${x.stars ? "、★" + x.stars : ""}。直す`);
        b.addEventListener("click", () => openDlg(x.id));
        li.append(b); return li;
      }));
      s.append(ul); return s;
    }));
  }

  // ---------- 紹介枠 ----------
  function renderPicks(all) {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["動画配信"]);
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    const box = $("picks");
    if (!ok.length || !all.length) { box.hidden = true; $("pickList").replaceChildren(); return; }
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
    const w = wants().length, d = dones().length;
    $("cWant").textContent = w ? ` ${w}` : "";
    $("cDone").textContent = d ? ` ${d}` : "";
    $("sampleBar").hidden = !st.items.some(x => x.sample);
    $("wantView").hidden = tab !== "want"; $("doneView").hidden = tab !== "done";
    if (tab === "want") renderWant(); else { $("picks").hidden = true; renderDone(); }
    $("addBtn").hidden = !st.items.length;
    if (!$("pickPanel").hidden) renderPickPanel();
    flashId = null;
  }

  // ---------- 選択肢（自分で入力つき） ----------
  let kindSel = "", moodSel = new Set(), starSel = 0;
  function chip(type, name, v, checked, onClick) {
    const l = el("label"); const r = el("input"); r.type = type; r.name = name; r.value = v; r.checked = checked;
    r.addEventListener("click", onClick);
    l.append(r, el("span", null, v)); return l;
  }
  const kindFc = window.FreeChoice({ key: CK, set: "kind", label: "種類", max: 20, placeholder: "舞台の配信", builtins: () => KINDS.map(k => ({ value: k, label: k })), onChange: () => { renderKind(); if (!$("pickPanel").hidden) renderPickPanel(); }, onPick: v => { kindSel = v; renderKind(); } });
  const moodFc = window.FreeChoice({ key: CK, set: "mood", label: "気分", max: 20, placeholder: "スカッとしたい", builtins: () => MOODS.map(k => ({ value: k, label: k })), onChange: () => { renderMood(); if (!$("pickPanel").hidden) renderPickPanel(); }, onPick: v => { moodSel.add(v); renderMood(); } });
  function renderKind() {
    const c = v => chip("radio", "kind", v, v === kindSel, e => { if (kindSel === v) { kindSel = ""; e.target.checked = false; } else kindSel = v; });
    const own = kindFc.values();
    const nodes = KINDS.map(c);
    own.forEach(v => { if (!KINDS.includes(v)) nodes.push(kindFc.wrap(c(v), v)); });
    if (kindSel && !KINDS.includes(kindSel) && !own.includes(kindSel)) nodes.push(c(kindSel));
    $("kindChips").replaceChildren(...nodes, kindFc.root);
  }
  function renderMood() {
    const c = v => chip("checkbox", "mood", v, moodSel.has(v), e => { if (e.target.checked) moodSel.add(v); else moodSel.delete(v); });
    const own = moodFc.values();
    const nodes = MOODS.map(c);
    own.forEach(v => { if (!MOODS.includes(v)) nodes.push(moodFc.wrap(c(v), v)); });
    [...moodSel].forEach(v => { if (!MOODS.includes(v) && !own.includes(v)) nodes.push(c(v)); });
    $("moodChips").replaceChildren(...nodes, moodFc.root);
  }
  function renderStars() {
    const nodes = [0, 1, 2, 3, 4, 5].map(n => {
      const l = el("label", n ? "st" : "st none"); const r = el("input"); r.type = "radio"; r.name = "stars"; r.value = String(n); r.checked = starSel === n;
      r.setAttribute("aria-label", n ? `★${n}` : "★をつけない");
      r.addEventListener("change", () => { starSel = n; paintStars(); });
      l.append(r, el("span", null, n ? "★" : "なし")); return l;
    });
    $("stars").replaceChildren(...nodes); paintStars();
  }
  function paintStars() { $("stars").querySelectorAll(".st:not(.none)").forEach((l, i) => l.classList.toggle("on", i < starSel)); }

  // ---------- 追加・編集 ----------
  let editId = null;
  const statusVal = () => (document.querySelector('input[name="status"]:checked') || {}).value || "want";
  function setStatus(s) { document.querySelectorAll('input[name="status"]').forEach(r => { r.checked = r.value === s; }); statusChanged(); }
  function statusChanged() { const d = statusVal() === "done"; $("doneF").hidden = !d; if (d && !$("fDate").value) $("fDate").value = today(); }
  document.querySelectorAll('input[name="status"]').forEach(r => r.addEventListener("change", statusChanged));
  function openDlg(id, preset) {
    editId = id || null;
    const x = id ? st.items.find(i => i.id === id) : null;
    $("dH").textContent = preset === "done" ? "観た記録" : x ? "直す" : "作品を追加";
    $("fTitle").value = x ? x.title : ""; $("fWhere").value = x ? x.where : ""; $("fMemo").value = x ? x.memo : "";
    $("fDate").value = x && x.date ? x.date : ""; $("fNote").value = x ? x.note : "";
    kindSel = x ? x.kind : ""; moodSel = new Set(x ? x.moods : []); starSel = x ? x.stars : 0;
    kindFc.close(); moodFc.close(); renderKind(); renderMood(); renderStars();
    setStatus(preset || (x ? x.status : "want"));
    $("fDel").hidden = !x;
    $("wheres").replaceChildren(...[...new Set(st.items.map(i => i.where).filter(Boolean))].slice(0, 30).map(v => { const o = el("option"); o.value = v; return o; }));
    $("fErr").textContent = ""; $("fTitle").removeAttribute("aria-invalid"); $("fDate").removeAttribute("aria-invalid");
    $("dlg").showModal();
    if (preset === "done") { const s = $("stars").querySelector('input[value="0"]'); (starSel ? $("stars").querySelector(`input[value="${starSel}"]`) : s).focus(); }
    else if (!x) $("fTitle").focus();
  }
  $("addBtn").addEventListener("click", () => openDlg());
  $("firstAdd").addEventListener("click", () => openDlg());
  $("fCancel").addEventListener("click", () => $("dlg").close());
  ["fTitle", "fDate"].forEach(k => $(k).addEventListener("input", () => { $("fErr").textContent = ""; $(k).removeAttribute("aria-invalid"); }));
  function fail(id, msg) { $("fErr").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); }
  $("form").addEventListener("submit", e => {
    e.preventDefault();
    const title = str($("fTitle").value, 60);
    if (!title) return fail("fTitle", "作品名を入れてください（例：ローマの休日）。");
    const status = statusVal();
    let date = "";
    if (status === "done") {
      date = $("fDate").value;
      if (date && !okDate(date)) return fail("fDate", "観た日を正しく入れてください。わからなければ空でもかまいません。");
    }
    const old = editId ? st.items.find(i => i.id === editId) : null;
    const dup = !old && st.items.find(i => same(i.title) === same(title));
    const snap = snapshot();
    const rec = cleanItem({ id: editId || uid(), title, kind: kindSel, where: $("fWhere").value, moods: [...moodSel], memo: $("fMemo").value, status, date, stars: starSel, note: $("fNote").value, added: old ? old.added : Date.now(), sample: old ? old.sample : false });
    if (old) st.items[st.items.indexOf(old)] = rec; else st.items.push(rec);
    save(); flashId = rec.id; $("dlg").close();
    const wasDone = old && old.status === "done";
    if (status === "done" && !wasDone) tab = "done";
    if (status !== "done" && tab === "done" && !wasDone) tab = "want";
    setTab(tab);
    const msg = status === "done" && !wasDone ? `「${title}」を観たに入れました。${rec.stars ? starText(rec.stars) : ""}` : old ? "直しました。" : `「${title}」を追加しました。${dup ? "同じ名前の作品がもう1つあります。" : ""}`;
    toast(msg, () => { restore(snap); render(); });
  });
  $("fDel").addEventListener("click", () => {
    const x = st.items.find(i => i.id === editId); if (!x) return;
    const snap = snapshot(); st.items = st.items.filter(i => i !== x); save(); $("dlg").close(); render();
    toast(`「${x.title}」を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 気分で1本 ----------
  let pMood = new Set(), pKind = "", spinT = 0, lastPick = null;
  function candidates() {
    return wants().filter(x => x.status === "want" || x.status === "watching")
      .filter(x => !pKind || (x.kind || "その他") === pKind)
      .filter(x => !pMood.size || x.moods.some(m => pMood.has(m)));
  }
  function renderPickPanel() {
    const all = wants();
    const used = new Set(all.flatMap(x => x.moods));
    const order = MOODS.concat(moodFc.values());
    const moods = [...used].sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));
    $("pickMoods").parentElement.hidden = !moods.length;
    [...pMood].forEach(m => { if (!moods.includes(m)) pMood.delete(m); });
    $("pickMoods").replaceChildren(...moods.map(m => {
      const l = el("label"); const r = el("input"); r.type = "checkbox"; r.value = m; r.checked = pMood.has(m);
      r.addEventListener("change", () => { if (r.checked) pMood.add(m); else pMood.delete(m); renderCount(); });
      l.append(r, el("span", null, m)); return l;
    }));
    const kinds = [...new Set(all.map(x => x.kind || "その他"))];
    if (pKind && !kinds.includes(pKind)) pKind = "";
    $("pickKindF").hidden = kinds.length < 2;
    $("pickKinds").replaceChildren(...[""].concat(kinds).map(k => {
      const l = el("label"); const r = el("input"); r.type = "radio"; r.name = "pk"; r.value = k; r.checked = pKind === k;
      r.addEventListener("change", () => { pKind = k; renderCount(); });
      l.append(r, el("span", null, k || "どれでも")); return l;
    }));
    renderCount();
  }
  function renderCount() {
    const n = candidates().length;
    $("pickCount").textContent = !wants().length ? "観たいリストに作品を入れると、ここから選べます。" : n ? `${n}本の中から選びます。` : "この条件に合う作品がありません。気分を減らしてみてください。";
    $("pickRun").disabled = !n;
  }
  $("pickOpen").addEventListener("click", () => { $("pickPanel").hidden = false; $("pickOpen").setAttribute("aria-expanded", "true"); $("reel").hidden = true; renderPickPanel(); });
  $("pickOpen").setAttribute("aria-expanded", "false");
  $("pickClose").addEventListener("click", () => { clearInterval(spinT); $("pickPanel").hidden = true; $("pickOpen").setAttribute("aria-expanded", "false"); $("pickOpen").focus(); });
  function spin() {
    const xs = candidates(); if (!xs.length) return;
    let pool = xs.length > 1 && lastPick ? xs.filter(x => x.id !== lastPick) : xs;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    lastPick = pick.id;
    $("reel").hidden = false; $("reelActs").hidden = true; $("reel").classList.remove("hit");
    const show = (x, final) => { $("reelK").textContent = x.kind || "作品"; $("reelT").textContent = x.title; $("reelW").textContent = final ? (x.where ? `${x.where}で観られます` : "") : ""; };
    clearInterval(spinT);
    if (reduced() || xs.length === 1) { show(pick, true); done(); return; }
    let i = 0; const steps = 12;
    spinT = setInterval(() => {
      i++;
      if (i >= steps) { clearInterval(spinT); show(pick, true); done(); return; }
      show(xs[Math.floor(Math.random() * xs.length)], false);
    }, 70);
    function done() { $("reelActs").hidden = false; $("reel").classList.add("hit"); $("reelGo").dataset.id = pick.id; $("reelGo").textContent = pick.status === "watching" ? "続きを観る" : "これを観る"; }
  }
  $("pickRun").addEventListener("click", spin);
  $("reelAgain").addEventListener("click", spin);
  $("reelGo").addEventListener("click", () => {
    const x = st.items.find(i => i.id === $("reelGo").dataset.id); if (!x) return;
    const snap = snapshot();
    if (x.status !== "watching") { x.status = "watching"; save(); }
    flashId = x.id; $("pickPanel").hidden = true; $("pickOpen").setAttribute("aria-expanded", "false"); kindFilter = ""; setTab("want");
    toast(`今夜は「${x.title}」。観終わったら「観た」を押してください。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot(); const base = Date.now();
    [
      { title: "ローマの休日", kind: "映画", where: "レンタル店", moods: ["ほっこりしたい"], memo: "名作なのに観たことがない" },
      { title: "海辺の町のドラマ", kind: "ドラマ", where: "録画", moods: ["ドキドキしたい", "泣きたい"], memo: "母のおすすめ。全10話", status: "watching" },
      { title: "猫が主人公のアニメ", kind: "アニメ", where: "配信", moods: ["ほっこりしたい", "ながら見"] },
      { title: "深海のドキュメンタリー", kind: "ドキュメンタリー", where: "テレビの再放送", moods: ["考えたい"] },
      { title: "年末のお笑い特番", kind: "バラエティ", where: "録画", moods: ["笑いたい", "みんなで"] },
      { title: "七人の侍", kind: "映画", where: "映画館", status: "done", date: today(), stars: 4, note: "音がすごかった" }
    ].forEach((x, i) => st.items.push(cleanItem({ ...x, id: uid(), added: base + i, sample: true })));
    save(); render();
    toast("例を追加しました。「気分で1本えらぶ」も試せます。", () => { restore(snap); render(); });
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
    const blob = new Blob([JSON.stringify({ app: "mitai", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `mitai-${today()}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "mitai") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.items.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.items.length && !confirm(`今のリストを、ファイルの${data.items.length}本と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {};
      ["kind", "mood"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    render();
    $("moveMsg").textContent = `${data.items.length}本を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  render();
})();
