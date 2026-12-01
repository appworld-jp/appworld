// 入園・入学の準備帳 — 子どもごとに、持ち物（指定のサイズや数、用意のしかた、そろったか、名前つけ）と提出書類（締め切り）をまとめる。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-nyuen-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = ymd(new Date());
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const okDate = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v + "T00:00:00"));
  const dayN = s => Math.round(new Date(s + "T00:00:00").getTime() / 864e5);
  const left = s => dayN(s) - dayN(today);
  const WD = "日月火水木金土";
  const jdate = s => { const d = new Date(s + "T00:00:00"); return `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`; };

  const KINDS = ["入園", "入学（小学校）", "入学（中学校）", "入学（高校）", "進級"];
  const HOWS = ["買う", "作る", "家にある", "おさがり"];
  const SUGS = {
    "入園": ["通園バッグ", "上履き", "上履き入れ", "着替え", "着替え袋", "手拭きタオル", "コップ", "コップ袋", "お弁当箱", "お弁当袋", "箸・スプーン", "ランチョンマット", "水筒", "帽子", "スモック", "体操服", "連絡帳袋", "お昼寝布団", "歯ブラシ", "レインコート", "長靴"],
    "入学（小学校）": ["ランドセル", "上履き", "上履き入れ", "体操服", "体操服袋", "赤白帽子", "給食袋", "ナフキン", "マスク", "筆箱", "鉛筆", "赤鉛筆", "消しゴム", "下敷き", "色鉛筆", "クレヨン", "のり", "はさみ", "算数セット", "道具箱", "連絡袋", "防災ずきん", "雑巾", "水筒", "名札", "自由帳"],
    "入学（中学校）": ["制服", "通学かばん", "通学靴", "上履き", "体育館シューズ", "体操服", "ジャージ", "補助かばん", "筆箱", "ノート", "辞書", "水筒", "自転車", "ヘルメット", "雨がっぱ"],
    "入学（高校）": ["制服", "通学かばん", "通学靴", "上履き", "体操服", "電子辞書", "ノート", "筆箱", "定期券", "自転車", "上着"],
    "進級": ["上履き", "体操服", "筆箱", "ノート", "連絡袋", "水筒", "名札", "帽子"]
  };
  const SUG_OTHER = ["上履き", "上履き入れ", "体操服", "着替え袋", "タオル", "水筒", "筆箱", "連絡袋", "名札", "帽子", "雑巾"];
  const DOC_SUGS = ["家庭調査票", "健康調査票", "緊急連絡カード", "口座振替の申込書", "給食の申込書", "アレルギーの調査票", "送迎者の登録", "学童の申込書", "証明写真"];

  // ---------- 保存 ----------
  function cleanItem(r) {
    if (!r || typeof r !== "object") return null;
    const name = str(r.name, 30); if (!name) return null;
    const q = Number.isInteger(r.qty) && r.qty > 0 && r.qty < 1000 ? r.qty : 0;
    return { id: str(r.id, 24) || uid(), name, spec: str(r.spec, 60), qty: q, how: str(r.how, 20), needName: r.needName !== false, have: r.have === true, named: r.named === true, memo: str(r.memo, 60), added: Number.isFinite(r.added) ? r.added : Date.now() };
  }
  function cleanDoc(r) {
    if (!r || typeof r !== "object") return null;
    const name = str(r.name, 30); if (!name) return null;
    return { id: str(r.id, 24) || uid(), name, due: okDate(r.due) ? r.due : "", to: str(r.to, 30), memo: str(r.memo, 60), done: r.done === true, added: Number.isFinite(r.added) ? r.added : Date.now() };
  }
  function cleanKid(r) {
    if (!r || typeof r !== "object") return null;
    const name = str(r.name, 20); if (!name) return null;
    return {
      id: str(r.id, 24) || uid(), name, kind: str(r.kind, 20), school: str(r.school, 30), date: okDate(r.date) ? r.date : "",
      items: Array.isArray(r.items) ? r.items.slice(0, 300).map(cleanItem).filter(Boolean) : [],
      docs: Array.isArray(r.docs) ? r.docs.slice(0, 100).map(cleanDoc).filter(Boolean) : [],
      sample: r.sample === true, added: Number.isFinite(r.added) ? r.added : Date.now()
    };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.kids)) return null;
    const kids = raw.kids.slice(0, 12).map(cleanKid).filter(Boolean);
    return { v: 1, kids, cur: kids.some(k => k.id === raw.cur) ? raw.cur : (kids[0] ? kids[0].id : "") };
  }
  const blank = () => ({ v: 1, kids: [], cur: "" });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = blank();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || blank(); save(); };
  const kid = () => st.kids.find(k => k.id === st.cur) || null;

  let tab = "items", filter = "all", flashId = null;

  // ---------- 表示 ----------
  document.querySelectorAll(".seg-b").forEach(b => b.addEventListener("click", () => { tab = b.dataset.tab; render(); }));
  document.querySelectorAll(".flt").forEach(b => b.addEventListener("click", () => { filter = b.dataset.f; render(); }));

  const leftOf = x => !x.have || (x.needName && !x.named);
  const FILTERS = {
    all: () => true, left: leftOf, buy: x => x.how === "買う", make: x => x.how === "作る", noname: x => x.needName && !x.named
  };
  const FILTER_EMPTY = { left: "まだの物はありません。全部そろいました！", buy: "「買う」にした物はありません。持ち物を押して、用意のしかたを選べます。", make: "「作る」にした物はありません。持ち物を押して、用意のしかたを選べます。", noname: "名前つけがまだの物はありません。" };

  function meter(bar, txt, n, of) {
    $(bar).style.width = of ? `${Math.round(n / of * 100)}%` : "0%";
    $(txt).textContent = of ? `${n}/${of}` : "—";
    $(bar).parentElement.parentElement.classList.toggle("full", !!of && n === of);
  }

  function renderKid(k) {
    $("kidTabs").replaceChildren(...st.kids.map(x => {
      const b = el("button", "kid-tab", x.name); b.type = "button";
      b.setAttribute("aria-pressed", String(x.id === k.id));
      b.addEventListener("click", () => { st.cur = x.id; save(); filter = "all"; render(); });
      return b;
    }));
    $("kidName").textContent = k.name;
    $("kidKind").textContent = k.kind || "準備";
    $("kidSchool").textContent = k.school;
    $("kidSchool").hidden = !k.school;
    const day = $("kidDay"); day.replaceChildren();
    if (k.date) {
      const n = left(k.date);
      const lbl = /入園/.test(k.kind) ? "入園式" : /入学/.test(k.kind) ? "入学式" : "その日";
      day.append(el("small", null, `${jdate(k.date)}`));
      if (n > 0) { day.append(el("span", "d-l", `${lbl}まで`), el("b", null, String(n)), el("span", "d-u", "日")); }
      else if (n === 0) day.append(el("b", "d-today", "今日"));
      else day.append(el("span", "d-l", `${lbl}は済みました`));
      day.hidden = false;
    } else day.hidden = true;
    const it = k.items, nn = it.filter(x => x.needName);
    meter("mHave", "tHave", it.filter(x => x.have).length, it.length);
    meter("mName", "tName", nn.filter(x => x.named).length, nn.length);
    meter("mDoc", "tDoc", k.docs.filter(x => x.done).length, k.docs.length);
  }

  function sugList(k) {
    const base = SUGS[k.kind] || SUG_OTHER;
    const have = new Set(k.items.map(x => same(x.name)));
    return base.filter(s => !have.has(same(s)));
  }
  function renderSugs(k) {
    const have = new Set(k.items.map(x => same(x.name)));
    const nodes = sugList(k).map(s => sugBtn(s));
    itemFc.values().filter(v => !have.has(same(v))).forEach(v => nodes.push(itemFc.wrap(sugBtn(v), v)));
    $("itemSugs").replaceChildren(...nodes, itemFc.root);
  }
  function sugBtn(s) {
    const b = el("button", "sug"); b.type = "button";
    b.append(el("span", "sug-p", "＋"), document.createTextNode(s));
    b.setAttribute("aria-label", `${s}を追加`);
    b.addEventListener("click", () => addItem(s, b));
    return b;
  }

  function renderItems(k) {
    const list = k.items.filter(FILTERS[filter] || FILTERS.all);
    document.querySelectorAll(".flt").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.f === filter)));
    $("filters").hidden = !k.items.length;
    const emp = $("itemsEmpty");
    emp.hidden = !!list.length;
    emp.textContent = k.items.length ? FILTER_EMPTY[filter] || "" : "上の候補を押すか「＋ 自分で入力」で、園や学校の案内にある持ち物を入れてください。";
    emp.classList.toggle("yay", filter === "left" && !!k.items.length);
    $("itemHint").hidden = !k.items.length || k.items.some(x => x.spec || x.how || x.qty);
    $("itemList").replaceChildren(...list.map(x => itemRow(k, x)));
    const buy = k.items.filter(x => x.how === "買う" && !x.have), make = k.items.filter(x => x.how === "作る" && !x.have);
    $("copyRow").hidden = !buy.length && !make.length;
    $("copyBuy").hidden = !buy.length; $("copyMake").hidden = !make.length;
    $("copyBuy").textContent = `買う物をコピー（${buy.length}）`;
    $("copyMake").textContent = `作る物をコピー（${make.length}）`;
    renderPicks(k);
  }
  function itemRow(k, x) {
    const li = el("li", "item" + (x.have ? " have" : "") + (x.needName && x.named ? " named" : ""));
    if (x.how) li.dataset.how = HOWS.includes(x.how) ? x.how : "other";
    const h = el("button", "it-have"); h.type = "button";
    h.setAttribute("aria-pressed", String(x.have));
    h.setAttribute("aria-label", `${x.name}がそろった`);
    h.append(el("span", "it-check"), el("span", "it-hl", "そろった"));
    h.addEventListener("click", () => toggle(k, x, "have"));
    const b = el("button", "it-main"); b.type = "button";
    b.append(el("span", "it-name", x.name + (x.qty > 1 ? ` ×${x.qty}` : "")));
    const meta = el("span", "it-meta");
    if (x.how) meta.append(el("span", "it-how", x.how));
    if (x.spec) meta.append(el("span", "it-spec", x.spec));
    if (meta.childNodes.length) b.append(meta);
    if (x.memo) b.append(el("span", "it-memo", x.memo));
    b.setAttribute("aria-label", `${x.name}${x.qty ? `、${x.qty}こ` : ""}${x.how ? "、" + x.how : ""}${x.spec ? "、" + x.spec : ""}。直す`);
    b.addEventListener("click", () => openItem(x.id));
    if (x.id === flashId) li.classList.add("flash");
    li.append(h, b);
    if (x.needName) {
      const n = el("button", "it-nm"); n.type = "button";
      n.setAttribute("aria-pressed", String(x.named));
      n.setAttribute("aria-label", `${x.name}の名前つけが済んだ`);
      n.append(el("span", "nm-s", "名前"), el("span", "nm-t", x.named ? "済み" : "まだ"));
      n.addEventListener("click", () => toggle(k, x, "named"));
      li.append(n);
    } else li.append(el("span", "it-nm none", ""));
    return li;
  }
  function toggle(k, x, f) {
    const snap = snapshot();
    x[f] = !x[f]; save(); render();
    const msg = f === "have" ? (x.have ? `${x.name}がそろいました。` : `${x.name}をまだに戻しました。`) : (x.named ? `${x.name}の名前つけが済みました。` : `${x.name}の名前つけをまだに戻しました。`);
    const done = k.items.length && k.items.every(i => i.have && (!i.needName || i.named));
    toast(done && x[f] ? "持ち物が全部そろいました！" : msg, () => { restore(snap); render(); });
  }

  function renderDocs(k) {
    const list = k.docs.slice().sort((a, b) => Number(a.done) - Number(b.done) || (a.due || "9999") .localeCompare(b.due || "9999") || a.added - b.added);
    $("docsEmpty").hidden = !!list.length;
    $("docList").replaceChildren(...list.map(x => {
      const li = el("li", "doc" + (x.done ? " done" : ""));
      const t = el("button", "doc-t"); t.type = "button";
      t.setAttribute("aria-pressed", String(x.done));
      t.setAttribute("aria-label", `${x.name}を出した`);
      t.append(el("span", "doc-box"));
      t.addEventListener("click", () => {
        const snap = snapshot(); x.done = !x.done; save(); render();
        toast(x.done ? `${x.name}を出しました。` : `${x.name}をまだに戻しました。`, () => { restore(snap); render(); });
      });
      const b = el("button", "doc-main"); b.type = "button";
      b.append(el("span", "doc-name", x.name));
      const sub = [x.to, x.memo].filter(Boolean).join("　");
      if (sub) b.append(el("span", "doc-sub", sub));
      b.setAttribute("aria-label", `${x.name}${x.due ? "、締め切り" + jdate(x.due) : ""}。直す`);
      b.addEventListener("click", () => openDoc(x.id));
      const d = el("span", "doc-due");
      if (x.due) {
        const n = left(x.due);
        d.append(el("small", null, jdate(x.due)));
        if (x.done) d.append(el("span", "due-ok", "出した"));
        else if (n < 0) { d.append(el("span", "due-over", `${-n}日過ぎ`)); li.classList.add("over"); }
        else if (n === 0) { d.append(el("span", "due-soon", "今日まで")); li.classList.add("soon"); }
        else { d.append(el("span", n <= 7 ? "due-soon" : "due-n", `あと${n}日`)); if (n <= 7) li.classList.add("soon"); }
      } else d.append(el("span", "due-n", x.done ? "出した" : "締め切りなし"));
      if (x.id === flashId) li.classList.add("flash");
      li.append(t, b, d); return li;
    }));
  }

  function render() {
    const k = kid();
    const has = !!k;
    $("start").hidden = has; $("main").hidden = !has;
    $("sampleBar").hidden = !st.kids.some(x => x.sample);
    if (k) {
      renderKid(k);
      document.querySelectorAll(".seg-b").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.tab === tab)));
      $("cItems").textContent = k.items.length ? ` ${k.items.length}` : "";
      const od = k.docs.filter(x => !x.done).length;
      $("cDocs").textContent = od ? ` ${od}` : "";
      $("itemsView").hidden = tab !== "items"; $("docsView").hidden = tab !== "docs";
      if (tab === "items") { renderSugs(k); renderItems(k); } else { renderDocs(k); $("picks").hidden = true; }
    }
    flashId = null;
  }

  // ---------- 紹介枠 ----------
  function renderPicks(k) {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["名前シール", "名前つけ", "入学準備", "入園準備", ...k.items.map(x => x.name)]);
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    const box = $("picks");
    if (!ok.length || !k.items.length) { box.hidden = true; $("pickList").replaceChildren(); return; }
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

  // ---------- 持ち物 ----------
  const itemFc = window.FreeChoice({
    key: CK, set: "item", label: "持ち物", max: 20, placeholder: "防災ずきんカバー",
    builtins: () => { const k = kid(); return (k ? SUGS[k.kind] || SUG_OTHER : []).map(s => ({ value: s, label: s })); },
    onChange: () => { const k = kid(); if (k) renderSugs(k); },
    onPick: v => addItem(v)
  });
  function addItem(name, btn) {
    const k = kid(); if (!k) return;
    if (k.items.some(x => same(x.name) === same(name))) { toast(`${name}はもう入っています。`); return; }
    const snap = snapshot();
    const rec = cleanItem({ id: uid(), name, needName: !/定期券|自転車|ヘルメット/.test(name), added: Date.now() });
    k.items.push(rec); save();
    if (filter !== "all" && !FILTERS[filter](rec)) filter = "all";
    flashId = rec.id; render();
    toast(`${name}を追加しました。`, () => { restore(snap); render(); });
    if (btn) { const next = $("itemSugs").querySelector(".sug"); if (next) next.focus(); }
  }

  let iId = null, howSel = "";
  const howFc = window.FreeChoice({
    key: CK, set: "how", label: "用意のしかた", max: 20, placeholder: "祖母が作る",
    builtins: () => HOWS.map(k => ({ value: k, label: k })),
    onChange: () => renderHow(), onPick: v => { howSel = v; renderHow(); }
  });
  function chip(name, v, checked, onClick) {
    const l = el("label"); const r = el("input"); r.type = "radio"; r.name = name; r.value = v; r.checked = checked;
    r.addEventListener("click", onClick);
    l.append(r, el("span", null, v)); return l;
  }
  function chipSet(box, fc, builtins, sel, name, set) {
    const c = v => chip(name, v, v === sel(), e => { if (sel() === v) { set(""); e.target.checked = false; } else set(v); });
    const own = fc.values();
    const nodes = builtins.map(c);
    own.forEach(v => nodes.push(fc.wrap(c(v), v)));
    if (sel() && !builtins.includes(sel()) && !own.includes(sel())) nodes.push(c(sel()));
    box.replaceChildren(...nodes, fc.root);
  }
  function renderHow() { chipSet($("howChips"), howFc, HOWS, () => howSel, "how", v => { howSel = v; }); }
  function clearErr(p) { $(p + "Err").textContent = ""; document.querySelectorAll(`#${p}Form [aria-invalid]`).forEach(x => x.removeAttribute("aria-invalid")); }
  function fail(p, id, msg) { $(p + "Err").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); }
  ["iName", "iQty"].forEach(id => $(id).addEventListener("input", () => clearErr("i")));
  function openItem(id) {
    const k = kid(); const r = k && k.items.find(x => x.id === id); if (!r) return;
    iId = id;
    $("iName").value = r.name; $("iSpec").value = r.spec; $("iQty").value = r.qty ? String(r.qty) : ""; $("iMemo").value = r.memo;
    $("iNeedName").checked = r.needName;
    howSel = r.how; howFc.close(); renderHow(); clearErr("i");
    $("iDlg").showModal();
  }
  $("iCancel").addEventListener("click", () => $("iDlg").close());
  $("iForm").addEventListener("submit", e => {
    e.preventDefault();
    const k = kid(); const old = k && k.items.find(x => x.id === iId); if (!old) return;
    const name = str($("iName").value, 30);
    if (!name) return fail("i", "iName", "品名を入れてください（例：上履き入れ）。");
    if (k.items.some(x => x !== old && same(x.name) === same(name))) return fail("i", "iName", "同じ品名がもうあります。別の名前にしてください。");
    const qs = $("iQty").value.normalize("NFKC").trim();
    let qty = 0;
    if (qs) { if (!/^\d{1,3}$/.test(qs) || Number(qs) < 1) return fail("i", "iQty", "数は1〜999の数字で入れてください。空でもかまいません。"); qty = Number(qs); }
    const snap = snapshot();
    const rec = cleanItem({ ...old, name, spec: $("iSpec").value, qty, how: howSel, needName: $("iNeedName").checked, memo: $("iMemo").value });
    k.items[k.items.indexOf(old)] = rec; save();
    if (filter !== "all" && !FILTERS[filter](rec)) filter = "all";
    flashId = rec.id; $("iDlg").close(); render();
    toast("直しました。", () => { restore(snap); render(); });
  });
  $("iDel").addEventListener("click", () => {
    const k = kid(); const r = k && k.items.find(x => x.id === iId); if (!r) return;
    const snap = snapshot(); k.items = k.items.filter(x => x !== r); save(); $("iDlg").close(); render();
    toast(`${r.name}を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- コピー ----------
  function copyList(how) {
    const k = kid(); if (!k) return;
    const xs = k.items.filter(x => x.how === how && !x.have);
    const head = `${k.name}の${how === "買う" ? "買う物" : "作る物"}${k.school ? `（${k.school}）` : ""}`;
    const lines = xs.map(x => `・${x.name}${x.spec ? `（${x.spec}）` : ""}${x.qty > 1 ? ` ×${x.qty}` : ""}${x.memo ? ` … ${x.memo}` : ""}`);
    const text = [head, ...lines].join("\n");
    const ta = $("copyText");
    const fallback = () => { ta.value = text; ta.hidden = false; ta.focus(); ta.select(); $("copyMsg").textContent = "コピーできませんでした。下の文を長押しして選んでください。"; };
    ta.hidden = true;
    try {
      navigator.clipboard.writeText(text).then(() => { $("copyMsg").textContent = `${xs.length}品をコピーしました。メモや買い物リストに貼りつけられます。`; }, fallback);
    } catch (e) { fallback(); }
  }
  $("copyBuy").addEventListener("click", () => copyList("買う"));
  $("copyMake").addEventListener("click", () => copyList("作る"));

  // ---------- 子ども ----------
  let kId = null, kindSel = "";
  const kindFc = window.FreeChoice({
    key: CK, set: "kind", label: "何の準備", max: 20, placeholder: "転園、学童",
    builtins: () => KINDS.map(k => ({ value: k, label: k })),
    onChange: () => renderKind(), onPick: v => { kindSel = v; renderKind(); clearErr("k"); }
  });
  function renderKind() { chipSet($("kindChips"), kindFc, KINDS, () => kindSel, "kind", v => { kindSel = v; clearErr("k"); }); }
  $("kName").addEventListener("input", () => clearErr("k"));
  function openKid(id) {
    const r = id ? st.kids.find(x => x.id === id) : null;
    kId = r ? r.id : null;
    $("kH").textContent = r ? "名前や日付を直す" : "子どもを追加";
    $("kName").value = r ? r.name : ""; $("kSchool").value = r ? r.school : ""; $("kDate").value = r ? r.date : "";
    kindSel = r ? r.kind : ""; kindFc.close(); renderKind();
    $("kDel").hidden = !r; clearErr("k");
    $("kDlg").showModal(); if (!r) $("kName").focus();
  }
  $("firstKid").addEventListener("click", () => openKid());
  $("addKid").addEventListener("click", () => openKid());
  $("editKid").addEventListener("click", () => { const k = kid(); if (k) openKid(k.id); });
  $("kCancel").addEventListener("click", () => $("kDlg").close());
  $("kForm").addEventListener("submit", e => {
    e.preventDefault();
    const name = str($("kName").value, 20);
    if (!name) return fail("k", "kName", "名前を入れてください（例：はな）。");
    if (!kindSel) { $("kErr").textContent = "「入園」「入学」など、何の準備かを選んでください。"; const f = $("kindChips").querySelector("input"); if (f) f.focus(); return; }
    const dv = $("kDate").value;
    if (dv && !okDate(dv)) return fail("k", "kDate", "日付を選び直してください。");
    const old = kId ? st.kids.find(x => x.id === kId) : null;
    if (!old && st.kids.length >= 12) { $("kErr").textContent = "子どもは12人まで入れられます。"; return; }
    const snap = snapshot();
    const rec = cleanKid({ ...(old || {}), id: old ? old.id : uid(), name, kind: kindSel, school: $("kSchool").value, date: dv, items: old ? old.items : [], docs: old ? old.docs : [], sample: old ? old.sample : false, added: old ? old.added : Date.now() });
    if (old) st.kids[st.kids.indexOf(old)] = rec; else st.kids.push(rec);
    st.cur = rec.id; save(); $("kDlg").close();
    if (!old) { tab = "items"; filter = "all"; }
    render();
    toast(old ? "直しました。" : `${name}を追加しました。持ち物の候補を押して入れてください。`, () => { restore(snap); render(); });
  });
  $("kDel").addEventListener("click", () => {
    const r = st.kids.find(x => x.id === kId); if (!r) return;
    const snap = snapshot();
    st.kids = st.kids.filter(x => x !== r); st.cur = st.kids[0] ? st.kids[0].id : ""; save(); $("kDlg").close(); render();
    toast(`${r.name}の記録を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 書類 ----------
  let dId = null;
  function openDoc(id) {
    const k = kid(); if (!k) return;
    const r = id ? k.docs.find(x => x.id === id) : null;
    dId = r ? r.id : null;
    $("dH").textContent = r ? "書類を直す" : "書類を追加";
    $("dName").value = r ? r.name : ""; $("dDue").value = r ? r.due : ""; $("dTo").value = r ? r.to : ""; $("dMemo").value = r ? r.memo : "";
    $("dDone").checked = r ? r.done : false;
    const used = new Set(k.docs.map(x => same(x.name)));
    $("docNames").replaceChildren(...DOC_SUGS.filter(s => !used.has(same(s))).map(s => { const o = el("option"); o.value = s; return o; }));
    $("dDel").hidden = !r; clearErr("d");
    $("dDlg").showModal(); if (!r) $("dName").focus();
  }
  $("addDoc").addEventListener("click", () => openDoc());
  $("dCancel").addEventListener("click", () => $("dDlg").close());
  $("dName").addEventListener("input", () => clearErr("d"));
  $("dForm").addEventListener("submit", e => {
    e.preventDefault();
    const k = kid(); if (!k) return;
    const name = str($("dName").value, 30);
    if (!name) return fail("d", "dName", "書類の名前を入れてください（例：家庭調査票）。");
    const due = $("dDue").value;
    if (due && !okDate(due)) return fail("d", "dDue", "日付を選び直してください。");
    const old = dId ? k.docs.find(x => x.id === dId) : null;
    const snap = snapshot();
    const rec = cleanDoc({ id: old ? old.id : uid(), name, due, to: $("dTo").value, memo: $("dMemo").value, done: $("dDone").checked, added: old ? old.added : Date.now() });
    if (old) k.docs[k.docs.indexOf(old)] = rec; else k.docs.push(rec);
    save(); flashId = rec.id; $("dDlg").close(); render();
    toast(old ? "直しました。" : `${name}を追加しました。`, () => { restore(snap); render(); });
  });
  $("dDel").addEventListener("click", () => {
    const k = kid(); const r = k && k.docs.find(x => x.id === dId); if (!r) return;
    const snap = snapshot(); k.docs = k.docs.filter(x => x !== r); save(); $("dDlg").close(); render();
    toast(`${r.name}を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  function nextApril() { let y = new Date().getFullYear(); if (today > `${y}-04-07`) y++; return `${y}-04-07`; }
  function plus(n) { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); }
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot(); const base = Date.now();
    const items = [
      { name: "ランドセル", how: "買う", have: true, needName: true, named: true, memo: "祖父母から" },
      { name: "上履き", spec: "白、19cm", qty: 2, how: "買う", have: false, needName: true },
      { name: "上履き入れ", spec: "たて30×よこ25cm、持ち手つき", how: "作る", have: true, needName: true },
      { name: "給食袋", spec: "たて20×よこ15cm、ひもで閉じる", how: "作る", needName: true },
      { name: "ナフキン", spec: "40×30cm くらい", qty: 3, how: "買う", have: true, needName: true, named: true },
      { name: "体操服", spec: "学校指定。入学説明会で注文", how: "買う", needName: true },
      { name: "鉛筆", spec: "2B、5本", how: "家にある", have: true, needName: true },
      { name: "防災ずきん", how: "おさがり", have: true, needName: true }
    ].map((x, i) => ({ ...x, added: base + i }));
    const docs = [
      { name: "家庭調査票", due: plus(9), to: "入学説明会で担任へ" },
      { name: "健康調査票", due: plus(9), to: "入学説明会で担任へ" },
      { name: "口座振替の申込書", due: plus(20), memo: "通帳の届け出印を押す" },
      { name: "学童の申込書", due: plus(-2), done: true }
    ].map((x, i) => ({ ...x, added: base + i }));
    const rec = cleanKid({ id: uid(), name: "はな", kind: "入学（小学校）", school: "みどり小学校", date: nextApril(), items, docs, sample: true, added: base });
    st.kids.push(rec); st.cur = rec.id; tab = "items"; filter = "all"; save(); render();
    toast("例を追加しました。持ち物を押すと直せます。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot(); st.kids = st.kids.filter(x => !x.sample);
    if (!st.kids.some(k => k.id === st.cur)) st.cur = st.kids[0] ? st.kids[0].id : "";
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
    const blob = new Blob([JSON.stringify({ app: "nyuen", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `nyuen-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "nyuen") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.kids.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.kids.length && !confirm(`今の記録を、ファイルの${data.kids.length}人分と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {};
      ["kind", "how", "item"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    kindFc.refresh(); howFc.refresh(); itemFc.refresh(); tab = "items"; filter = "all"; render();
    $("moveMsg").textContent = `${data.kids.length}人分を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  render();
})();
