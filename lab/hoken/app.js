// 保険の一覧表 — 家族ごとの保険の種類、会社、保障の内容、保険料、更新日・満期日をまとめる。おすすめや比較はしない。証券番号は入れない。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-hoken-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = ymd(new Date());
  const yen = n => `${Math.round(n).toLocaleString("ja-JP")}円`;
  const str = (v, max) => typeof v === "string" ? v.replace(/[ \t　]+/g, " ").replace(/\r/g, "").trim().slice(0, max) : "";
  const line = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const MAXY = 99999999;
  function parseYen(s) {
    const t = String(s || "").normalize("NFKC").replace(/[,，、\s円¥￥]/g, "");
    if (!/^\d+$/.test(t)) return null;
    const n = Number(t); return n > 0 && n <= MAXY ? n : null;
  }
  const okDate = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + "T00:00:00"));
  const dayNum = s => Math.round(new Date(s + "T00:00:00").getTime() / 864e5);
  const daysTo = s => dayNum(s) - dayNum(today);
  const jpDate = s => { const [y, m, d] = s.split("-").map(Number); return `${y}年${m}月${d}日`; };

  const WHO = ["わたし", "配偶者", "子ども", "父", "母"];
  const KINDS = ["医療保険", "がん保険", "生命保険", "収入保障保険", "学資保険", "個人年金保険", "自動車保険", "火災保険", "地震保険", "自転車保険", "傷害保険", "ペット保険"];
  // 色の系統：人の保険（生命・医療など）と、物の保険（車・家など）。自分で入れた種類は中間の色。
  const LIFE = new Set(["医療保険", "がん保険", "生命保険", "収入保障保険", "学資保険", "個人年金保険", "傷害保険"]);
  const THING = new Set(["自動車保険", "火災保険", "地震保険", "自転車保険", "ペット保険"]);
  const tone = k => LIFE.has(k) ? "life" : THING.has(k) ? "thing" : "own";
  const PAY = [["month", "月払い"], ["half", "半年払い"], ["year", "年払い"], ["done", "払込済み"]];
  const payLabel = p => (PAY.find(x => x[0] === p) || PAY[0])[1];
  const perYear = x => x.pay === "done" || !x.premium ? 0 : x.pay === "month" ? x.premium * 12 : x.pay === "half" ? x.premium * 2 : x.premium;

  // 証券番号のような数字（8けた以上続く数字。0から始まる10〜11けたは電話番号、後ろに「円」が付くものは金額として見る）
  function looksLikeNumber(s) {
    const t = String(s || "").normalize("NFKC");
    return (t.match(/[A-Za-z]*\d{8,}(?![\d,])(?!\s*円)/g) || []).some(m => /[A-Za-z]/.test(m) || !/^0\d{9,10}$/.test(m));
  }

  // ---------- 保存 ----------
  function cleanItem(r) {
    if (!r || typeof r !== "object") return null;
    const kind = line(r.kind, 20);
    if (!kind) return null;
    const pay = PAY.some(p => p[0] === r.pay) ? r.pay : "month";
    const premium = Number.isInteger(r.premium) && r.premium > 0 && r.premium <= MAXY ? r.premium : null;
    return {
      id: line(r.id, 24) || uid(), who: line(r.who, 20) || "わたし", kind, company: line(r.company, 30), name: line(r.name, 30),
      cover: str(r.cover, 300), pay, premium: pay === "done" ? null : premium,
      renew: okDate(r.renew) ? r.renew : "", mature: okDate(r.mature) ? r.mature : "",
      contact: line(r.contact, 40), memo: line(r.memo, 60),
      added: Number.isFinite(r.added) ? r.added : Date.now(), sample: r.sample === true
    };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.items)) return null;
    return { v: 1, items: raw.items.slice(0, 500).map(cleanItem).filter(Boolean) };
  }
  const blank = () => ({ v: 1, items: [] });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = blank();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || blank(); save(); };

  let filter = "", flashId = null;
  try { filter = localStorage.getItem(KEY + ".who") || ""; } catch (e) {}
  const setFilter = v => { filter = v; try { localStorage.setItem(KEY + ".who", v); } catch (e) {} render(); };

  // ---------- 計算 ----------
  function whoOrder() {
    const seen = new Map();
    st.items.forEach(x => { if (!seen.has(x.who)) seen.set(x.who, x.added); });
    const rank = w => { const i = WHO.indexOf(w); return i < 0 ? 100 : i; };
    return [...seen.keys()].sort((a, b) => rank(a) - rank(b) || seen.get(a) - seen.get(b));
  }
  const shown = () => {
    const xs = filter ? st.items.filter(x => x.who === filter) : st.items.slice();
    const wo = whoOrder();
    return xs.sort((a, b) => wo.indexOf(a.who) - wo.indexOf(b.who) || a.added - b.added);
  };
  function dueOf(x) {
    const out = [];
    if (x.renew) out.push({ k: "更新", d: x.renew });
    if (x.mature) out.push({ k: "満期", d: x.mature });
    return out;
  }
  const leftText = n => n === 0 ? "今日" : n > 0 ? `あと${n}日` : `${-n}日過ぎています`;

  // ---------- 表示 ----------
  function renderSum(xs) {
    const y = xs.reduce((a, x) => a + perYear(x), 0);
    $("sMonth").textContent = yen(y / 12);
    $("sYear").textContent = yen(y);
    $("sCount").textContent = `${xs.length}件`;
    const done = xs.filter(x => x.pay === "done").length;
    const nop = xs.filter(x => x.pay !== "done" && !x.premium).length;
    const parts = [];
    if (filter) parts.push(`${filter}の保険だけの合計です。`);
    else if (whoOrder().length > 1) parts.push(whoOrder().map(w => `${w} ${yen(st.items.filter(x => x.who === w).reduce((a, x) => a + perYear(x), 0) / 12)}`).join("、") + "（月あたり）");
    if (done) parts.push(`払込済み${done}件は合計に入れていません。`);
    if (nop) parts.push(`保険料が空の${nop}件は0円で数えています。`);
    if (xs.some(x => x.pay === "half" || x.pay === "year")) parts.push("年払い・半年払いは月あたりに割って足しています。");
    $("sSub").textContent = parts.join("\n");
  }

  function renderWho() {
    const wo = whoOrder();
    if (filter && !wo.includes(filter)) filter = "";
    const nav = $("whoTabs");
    nav.hidden = wo.length < 2;
    if (nav.hidden) { nav.replaceChildren(); return; }
    const b = (label, v, n) => {
      const x = el("button", "who-b"); x.type = "button";
      x.append(document.createTextNode(label));
      if (n != null) x.append(el("span", "who-n", String(n)));
      x.setAttribute("aria-pressed", String(filter === v));
      x.addEventListener("click", () => setFilter(v));
      return x;
    };
    nav.replaceChildren(b("家族みんな", "", st.items.length), ...wo.map(w => b(w, w, st.items.filter(x => x.who === w).length)));
  }

  function renderSoon(xs) {
    const rows = [];
    xs.forEach(x => dueOf(x).forEach(d => { const n = daysTo(d.d); if (n <= 90 && n >= -30) rows.push({ x, ...d, n }); }));
    rows.sort((a, b) => a.n - b.n);
    $("soon").hidden = !rows.length;
    $("soonList").replaceChildren(...rows.map(r => {
      const li = el("li", "soon-it" + (r.n < 0 ? " past" : r.n <= 30 ? " near" : ""));
      const b = el("button", "soon-b"); b.type = "button";
      b.append(el("span", "soon-k", r.k), el("span", "soon-t", `${r.x.who}・${r.x.kind}${r.x.company ? `（${r.x.company}）` : ""}`), el("span", "soon-d", `${jpDate(r.d)}　${leftText(r.n)}`));
      b.addEventListener("click", () => openForm(r.x.id));
      li.append(b); return li;
    }));
  }

  function card(x) {
    const li = el("li", "card " + tone(x.kind));
    const b = el("button", "card-b"); b.type = "button";
    const tab = el("span", "tabl"); tab.append(el("span", "tabl-k", x.kind), el("span", "tabl-w", x.who));
    const body = el("span", "c-body");
    b.append(tab, body);
    const head = el("span", "c-head");
    head.append(el("span", "c-co", x.company || "会社は未記入"));
    if (x.name) head.append(el("span", "c-nm", x.name));
    body.append(head);
    if (x.cover) body.append(el("span", "c-cover", x.cover));
    const dl = el("span", "c-grid");
    const cell = (k, v, cls) => { const c = el("span", "c-cell" + (cls ? " " + cls : "")); c.append(el("small", null, k), el("span", null, v)); dl.append(c); };
    cell("保険料", x.pay === "done" ? "払込済み" : x.premium ? `${payLabel(x.pay)} ${yen(x.premium)}` : `${payLabel(x.pay)}（未記入）`);
    dueOf(x).forEach(d => { const n = daysTo(d.d); cell(d.k === "更新" ? "次の更新" : "満期", `${jpDate(d.d)}${n <= 90 ? `（${leftText(n)}）` : ""}`, n < 0 ? "past" : n <= 30 ? "near" : ""); });
    if (x.contact) cell("連絡先", x.contact, "wide");
    body.append(dl);
    if (x.memo) body.append(el("span", "c-memo", x.memo));
    b.setAttribute("aria-label", `${x.who}の${x.kind}${x.company ? "、" + x.company : ""}。直す`);
    if (x.id === flashId) b.classList.add("flash");
    b.addEventListener("click", () => openForm(x.id));
    li.append(b);
    return li;
  }

  function renderPicks(xs) {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["保険の見直し"]);
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    const box = $("picks");
    if (!ok.length || !xs.length) { box.hidden = true; $("pickList").replaceChildren(); return; }
    $("pickList").replaceChildren(...ok.map(p => {
      const li = el("li", "pk");
      const a = el("a"); a.href = p.url; a.target = "_blank"; a.rel = "sponsored nofollow noopener noreferrer";
      a.append(el("span", "pk-pr", "PR"), el("span", "pk-t", line(p.title, 60)));
      if (typeof p.note === "string" && p.note.trim()) a.append(el("span", "pk-n", line(p.note, 80)));
      if (typeof p.shop === "string" && p.shop.trim()) a.append(el("span", "pk-s", line(p.shop, 20)));
      li.append(a); return li;
    }));
    box.hidden = false;
  }

  function render() {
    renderWho();
    const xs = shown();
    renderSum(xs);
    renderSoon(xs);
    $("empty").hidden = !!st.items.length;
    $("sampleBtn").hidden = !!st.items.length;
    $("sampleBar").hidden = !st.items.some(x => x.sample);
    $("list").replaceChildren(...xs.map(card));
    $("listActs").hidden = !st.items.length;
    $("addBtn").hidden = !st.items.length;
    renderPicks(xs);
    flashId = null;
  }

  // ---------- 追加・直す ----------
  let editId = null, whoSel = "わたし", kindSel = "", paySel = "month", warned = false;
  const whoFc = window.FreeChoice({
    key: CK, set: "who", label: "家族", max: 20, placeholder: "長男、祖母",
    builtins: () => WHO.map(k => ({ value: k, label: k })),
    onChange: () => renderWhoChips(), onPick: v => { whoSel = v; renderWhoChips(); }
  });
  const kindFc = window.FreeChoice({
    key: CK, set: "kind", label: "保険の種類", max: 20, placeholder: "介護保険、ゴルフ保険",
    builtins: () => KINDS.map(k => ({ value: k, label: k })),
    onChange: () => renderKindChips(), onPick: v => { kindSel = v; $("kindErr").textContent = ""; renderKindChips(); }
  });
  function chip(name, v, checked, onClick) {
    const l = el("label"); const r = el("input"); r.type = "radio"; r.name = name; r.value = v; r.checked = checked;
    r.addEventListener("click", onClick);
    l.append(r, el("span", null, v)); return l;
  }
  function chipSet(box, fc, builtins, sel, name, set, required) {
    const c = v => chip(name, v, v === sel(), e => { if (sel() === v && !required) { set(""); e.target.checked = false; } else set(v); });
    const own = fc.values();
    const nodes = builtins.map(c);
    own.forEach(v => nodes.push(fc.wrap(c(v), v)));
    if (sel() && !builtins.includes(sel()) && !own.includes(sel())) nodes.push(c(sel()));
    box.replaceChildren(...nodes, fc.root);
  }
  function renderWhoChips() { chipSet($("whoChips"), whoFc, WHO, () => whoSel, "who", v => { whoSel = v; }, true); }
  function renderKindChips() { chipSet($("kindChips"), kindFc, KINDS, () => kindSel, "kind", v => { kindSel = v; $("kindErr").textContent = ""; }, true); }
  $("payChips").replaceChildren(...PAY.map(([v, l]) => { const c = chip("pay", l, false, () => { paySel = v; renderPay(); }); c.querySelector("input").value = v; return c; }));
  function renderPay() {
    $("payChips").querySelectorAll("input").forEach(inp => { inp.checked = inp.value === paySel; });
    $("premWrap").hidden = paySel === "done";
    $("premLabel").textContent = paySel === "year" ? "1年の保険料（円）" : paySel === "half" ? "半年の保険料（円）" : "1か月の保険料（円）";
  }
  function companies() { return [...new Set(st.items.map(x => x.company).filter(Boolean))].slice(0, 40); }
  const fields = ["fCompany", "fName", "fCover", "fContact", "fMemo"];
  function checkNum() {
    const hit = fields.some(id => looksLikeNumber($(id).value));
    $("numWarn").textContent = hit ? "証券番号のような長い数字が入っています。番号は消してから保存してください。" : "";
    return hit;
  }
  fields.forEach(id => $(id).addEventListener("input", () => { warned = false; checkNum(); $("err").textContent = ""; }));
  $("fPrem").addEventListener("input", () => { $("err").textContent = ""; $("fPrem").removeAttribute("aria-invalid"); });
  ["fRenew", "fMature"].forEach(id => $(id).addEventListener("input", () => { $("err").textContent = ""; $(id).removeAttribute("aria-invalid"); }));

  function openForm(id) {
    editId = id || null;
    const r = id ? st.items.find(x => x.id === id) : null;
    $("dH").textContent = r ? "保険を直す" : "保険を追加";
    whoSel = r ? r.who : (filter || "わたし"); kindSel = r ? r.kind : ""; paySel = r ? r.pay : "month";
    $("fCompany").value = r ? r.company : ""; $("fName").value = r ? r.name : ""; $("fCover").value = r ? r.cover : "";
    $("fPrem").value = r && r.premium ? String(r.premium) : ""; $("fRenew").value = r ? r.renew : ""; $("fMature").value = r ? r.mature : "";
    $("fContact").value = r ? r.contact : ""; $("fMemo").value = r ? r.memo : "";
    whoFc.close(); kindFc.close(); renderWhoChips(); renderKindChips(); renderPay();
    $("delBtn").hidden = !r; $("err").textContent = ""; $("kindErr").textContent = ""; warned = false; checkNum();
    document.querySelectorAll("#form [aria-invalid]").forEach(x => x.removeAttribute("aria-invalid"));
    $("companies").replaceChildren(...companies().map(s => { const o = el("option"); o.value = s; return o; }));
    $("dlg").showModal();
    $("dlg").scrollTop = 0;
  }
  function fail(id, msg) { $("err").textContent = msg; if (id) { $(id).setAttribute("aria-invalid", "true"); $(id).focus(); } }
  $("addBtn").addEventListener("click", () => openForm());
  $("firstAdd").addEventListener("click", () => openForm());
  $("cancelBtn").addEventListener("click", () => $("dlg").close());
  $("form").addEventListener("submit", e => {
    e.preventDefault();
    if (!kindSel) { $("kindErr").textContent = "保険の種類を選んでください。合うものがなければ「＋ 自分で入力」で書けます。"; const f = $("kindChips").querySelector("input"); if (f) f.focus(); return; }
    let premium = null;
    if (paySel !== "done" && $("fPrem").value.trim()) {
      premium = parseYen($("fPrem").value);
      if (!premium) return fail("fPrem", "保険料を数字で入れてください（例：3200）。わからなければ空のままでかまいません。");
    }
    for (const id of ["fRenew", "fMature"]) if ($(id).value && !okDate($(id).value)) return fail(id, "日付を選び直してください。");
    if (checkNum() && !warned) { warned = true; return fail(null, "証券番号のような数字が入っています。消してから保存してください。このまま保存するときは、もう一度「保存」を押してください。"); }
    const old = editId ? st.items.find(x => x.id === editId) : null;
    const snap = snapshot();
    const rec = cleanItem({ id: editId || uid(), who: whoSel, kind: kindSel, company: $("fCompany").value, name: $("fName").value, cover: $("fCover").value, pay: paySel, premium, renew: $("fRenew").value, mature: $("fMature").value, contact: $("fContact").value, memo: $("fMemo").value, added: old ? old.added : Date.now(), sample: old ? old.sample : false });
    if (old) st.items[st.items.indexOf(old)] = rec; else st.items.push(rec);
    if (filter && filter !== rec.who) filter = "";
    save(); flashId = rec.id; $("dlg").close(); render();
    toast(old ? "直しました。" : `${rec.who}の${rec.kind}を追加しました。`, () => { restore(snap); render(); });
  });
  $("delBtn").addEventListener("click", () => {
    const r = st.items.find(x => x.id === editId); if (!r) return;
    const snap = snapshot(); st.items = st.items.filter(x => x !== r); save(); $("dlg").close(); render();
    toast(`${r.who}の${r.kind}を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 文字でコピー ----------
  function asText() {
    const out = ["保険の一覧（" + jpDate(today) + "）"];
    whoOrder().filter(w => !filter || w === filter).forEach(w => {
      out.push("", `【${w}】`);
      st.items.filter(x => x.who === w).sort((a, b) => a.added - b.added).forEach(x => {
        out.push(`・${x.kind}${x.company ? "　" + x.company : ""}${x.name ? "「" + x.name + "」" : ""}`);
        if (x.cover) out.push("　保障：" + x.cover.replace(/\n+/g, " "));
        out.push("　保険料：" + (x.pay === "done" ? "払込済み" : x.premium ? `${payLabel(x.pay)} ${yen(x.premium)}` : payLabel(x.pay)));
        if (x.renew) out.push("　次の更新：" + jpDate(x.renew));
        if (x.mature) out.push("　満期：" + jpDate(x.mature));
        if (x.contact) out.push("　連絡先：" + x.contact);
        if (x.memo) out.push("　メモ：" + x.memo);
      });
    });
    return out.join("\n");
  }
  $("copyBtn").addEventListener("click", async () => {
    const t = asText();
    try { await navigator.clipboard.writeText(t); $("copyMsg").textContent = `${filter ? filter + "の" : ""}一覧をコピーしました。家族へのメッセージやメモに貼りつけられます。`; }
    catch (e) { $("copyMsg").textContent = "コピーできませんでした。お使いのブラウザでは、クリップボードへの書き込みが許可されていないようです。"; }
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot(); const base = Date.now();
    const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return ymd(x); };
    [
      { who: "わたし", kind: "医療保険", company: "さくら生命", name: "医療保険 ずっと安心", cover: "入院1日5,000円、手術1回5万円。先進医療の特約あり。", pay: "month", premium: 3200, contact: "さくら生命 お客さま窓口" },
      { who: "わたし", kind: "収入保障保険", company: "みどり生命", cover: "働けなくなったとき、月10万円を65歳まで。", pay: "month", premium: 2400, mature: "2051-03-31" },
      { who: "配偶者", kind: "がん保険", company: "あおば保険", cover: "がんと診断されたら一時金100万円。", pay: "year", premium: 21600, renew: d(48) },
      { who: "子ども", kind: "学資保険", company: "ひかり生命", cover: "18歳で満期金200万円。", pay: "month", premium: 9800, mature: "2041-04-01" },
      { who: "わたし", kind: "自動車保険", company: "そよかぜ損保", cover: "対人・対物無制限、車両保険あり（免責5万円）。", pay: "year", premium: 54000, renew: d(19), contact: "事故の受付 24時間" },
      { who: "わたし", kind: "火災保険", company: "そよかぜ損保", cover: "建物と家財。地震保険は付けていない。", pay: "done", mature: "2030-09-30", memo: "家を買ったときに10年分まとめて払った" }
    ].forEach((x, i) => st.items.push(cleanItem({ ...x, id: uid(), added: base + i, sample: true })));
    save(); render();
    toast("例を追加しました。カードを押すと直せます。", () => { restore(snap); render(); });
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
    const blob = new Blob([JSON.stringify({ app: "hoken", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `hoken-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "hoken") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.items.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    const n = data.items.length;
    if (st.items.length && !confirm(`今の${st.items.length}件を、ファイルの${n}件と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {};
      ["who", "kind"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    whoFc.refresh(); kindFc.refresh(); filter = ""; render();
    $("moveMsg").textContent = `${n}件を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  render();
})();
