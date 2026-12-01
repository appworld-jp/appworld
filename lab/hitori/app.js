// 一人暮らしの買い物リスト — 新生活でそろえる物を部屋ごとに並べ、予算と実際の値段、置き場所の寸法を記録して、合計と予算の差を出す。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-hitori-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const yen = n => `${Math.round(n).toLocaleString("ja-JP")}円`;
  const pad = n => String(n).padStart(2, "0");
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

  const ROOMS = ["キッチン", "リビング・寝室", "洗面所・お風呂", "トイレ", "玄関", "ベランダ"];
  const KINDS = ["家電", "家具", "日用品", "インテリア"];
  const WHENS = ["入居の日までに", "入居して1週間", "あとで"];
  const DIMS = [["w", "幅"], ["d", "奥行"], ["h", "高さ"]];
  const STARTER = [
    ["キッチン", [["冷蔵庫", "家電", 0], ["電子レンジ", "家電", 1], ["炊飯器", "家電", 1], ["電気ケトル", "家電", 2], ["フライパン・鍋", "日用品", 1], ["包丁・まな板", "日用品", 1], ["食器・はし", "日用品", 1], ["ゴミ箱", "日用品", 0], ["食器用洗剤・スポンジ", "日用品", 0]]],
    ["リビング・寝室", [["カーテン", "インテリア", 0], ["照明", "家電", 0], ["ベッド・布団", "家具", 0], ["テーブル", "家具", 1], ["収納ケース", "家具", 2], ["掃除機", "家電", 1], ["延長コード", "日用品", 0], ["ハンガー", "日用品", 0]]],
    ["洗面所・お風呂", [["洗濯機", "家電", 0], ["バスタオル・タオル", "日用品", 0], ["バスマット", "日用品", 1], ["シャンプー・せっけん", "日用品", 0], ["洗濯用洗剤", "日用品", 0], ["ドライヤー", "家電", 1]]],
    ["トイレ", [["トイレットペーパー", "日用品", 0], ["トイレ用洗剤・ブラシ", "日用品", 1]]],
    ["玄関", [["玄関マット", "インテリア", 2], ["靴べら・靴箱の棚", "日用品", 2]]],
    ["ベランダ", [["物干しざお・ピンチハンガー", "日用品", 0]]]
  ];

  // ---------- 保存 ----------
  const num = (v, max) => typeof v === "number" && isFinite(v) && v >= 0 && v <= max ? Math.round(v) : null;
  const dimNum = v => typeof v === "number" && isFinite(v) && v > 0 && v <= 2000 ? Math.round(v * 10) / 10 : null;
  const cleanDims = o => { const r = {}; if (o && typeof o === "object") DIMS.forEach(([k]) => { const v = dimNum(o[k]); if (v != null) r[k] = v; }); return r; };
  function cleanItem(r) {
    if (!r || typeof r !== "object") return null;
    const name = str(r.name, 30); if (!name) return null;
    const it = { id: str(r.id, 24) || uid(), name, room: str(r.room, 20) || ROOMS[0], kind: str(r.kind, 20), when: str(r.when, 20),
      budget: num(r.budget, 99999999), price: num(r.price, 99999999), bought: r.bought === true,
      place: cleanDims(r.place), size: cleanDims(r.size), note: str(r.note, 40) };
    if (r.sample === true) it.sample = true;
    return it;
  }
  function clean(raw) {
    const items = Array.isArray(raw && raw.items) ? raw.items.slice(0, 500).map(cleanItem).filter(Boolean) : [];
    return { budget: num(raw && raw.budget, 999999999), items };
  }
  let st = { budget: null, items: [] };
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast("保存できませんでした。ブラウザの設定で、サイトのデータの保存を許可してください。"); } }
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)); save(); };

  // ---------- 数字 ----------
  function parseYen(s) {
    const t = String(s).normalize("NFKC").replace(/[,，\s円]/g, "");
    if (!t) return { v: null };
    if (!/^\d+$/.test(t)) return { err: "数字で入れてください（例：12800）。" };
    const v = Number(t);
    if (v > 99999999) return { err: "金額が大きすぎます。" };
    return { v };
  }
  function parseDim(s) {
    const t = String(s).normalize("NFKC").replace(/\s|cm/gi, "");
    if (!t) return { v: null };
    if (!/^\d+(\.\d)?$/.test(t)) return { err: "寸法はcmの数字で入れてください（例：65 や 65.5）。" };
    const v = Number(t);
    if (v <= 0 || v > 2000) return { err: "寸法は0より大きく、2000cmまでで入れてください。" };
    return { v };
  }
  const dimText = o => DIMS.some(([k]) => o[k] != null) ? DIMS.map(([k]) => o[k] != null ? String(o[k]) : "—").join("×") : "";
  function fit(place, size) {
    const pairs = DIMS.filter(([k]) => place[k] != null && size[k] != null);
    if (!pairs.length) return null;
    const short = pairs.filter(([k]) => size[k] > place[k]);
    if (short.length) return { ok: false, text: short.map(([k, l]) => `${l}が${fmt(size[k] - place[k])}cm`).join("、") + "足りません" };
    const room = pairs.map(([k, l]) => `${l}${fmt(place[k] - size[k])}`).join("・");
    return { ok: true, text: `置き場所に入ります（余り ${room}cm）` };
  }
  const fmt = n => String(Math.round(n * 10) / 10);

  // ---------- 合計 ----------
  function totals() {
    let plan = 0, bought = 0, boughtBudget = 0, diffN = 0, noBudget = 0, leftN = 0;
    st.items.forEach(r => {
      if (r.bought) {
        const v = r.price != null ? r.price : r.budget != null ? r.budget : 0;
        plan += v; if (r.price != null) bought += r.price;
        if (r.price != null && r.budget != null) { boughtBudget += r.budget - r.price; diffN++; }
      } else {
        leftN++;
        if (r.budget != null) plan += r.budget; else noBudget++;
      }
    });
    return { plan, bought, boughtBudget, diffN, noBudget, leftN, boughtN: st.items.filter(r => r.bought).length };
  }

  // ---------- 表示 ----------
  let filter = "";
  const roomOrder = rooms => { const own = fcs.room.values(); const base = ROOMS.concat(own.filter(v => !ROOMS.includes(v))); return base.filter(r => rooms.includes(r)).concat(rooms.filter(r => !base.includes(r))); };
  function renderPlan() {
    const any = st.items.length > 0;
    $("plan").hidden = !any;
    if (!any) return;
    const t = totals();
    $("sumAll").textContent = yen(t.plan);
    $("sumAllSub").textContent = t.noBudget ? `予算が未入力の物が${t.noBudget}品` : `全${st.items.length}品`;
    $("sumBought").textContent = yen(t.bought);
    $("sumBoughtSub").textContent = `${t.boughtN}品／残り${t.leftN}品`;
    const d = t.boughtBudget;
    $("diffLine").textContent = !t.diffN ? "買った物の値段を入れると、予算との差が出ます。"
      : d > 0 ? `買った物は、予算より${yen(d)}安く済みました。` : d < 0 ? `買った物は、予算より${yen(-d)}高くなりました。` : "買った物は、予算どおりです。";
    $("diffLine").className = "diff" + (t.diffN && d < 0 ? " over" : t.diffN && d > 0 ? " under" : "");
    if (document.activeElement !== $("budgetIn")) $("budgetIn").value = st.budget != null ? st.budget.toLocaleString("ja-JP") : "";
    if (st.budget) {
      const left = st.budget - t.plan;
      $("leftLine").textContent = left >= 0 ? `全体の予算まで、あと${yen(left)}。` : `全体の予算を${yen(-left)}超えています。`;
      $("leftLine").className = "left" + (left < 0 ? " over" : "");
      $("meter").hidden = false;
      const base = Math.max(st.budget, t.plan);
      $("mBought").style.width = (t.bought / base * 100) + "%";
      $("mPlan").style.width = (Math.max(0, t.plan - t.bought) / base * 100) + "%";
      $("meter").classList.toggle("over", left < 0);
    } else {
      $("leftLine").textContent = "全体の予算を入れると、あといくら使えるかがわかります。";
      $("leftLine").className = "left";
      $("meter").hidden = true;
    }
  }
  function renderTabs() {
    const rooms = roomOrder([...new Set(st.items.map(r => r.room))]);
    const box = $("roomTabs");
    if (rooms.length < 2) { box.hidden = true; filter = ""; box.replaceChildren(); return; }
    if (filter && !rooms.includes(filter)) filter = "";
    box.hidden = false;
    box.replaceChildren(...["", ...rooms].map(k => {
      const n = k ? st.items.filter(r => r.room === k && !r.bought).length : st.items.filter(r => !r.bought).length;
      const b = el("button", "tab"); b.type = "button";
      b.append(document.createTextNode(k || "すべて"), el("small", null, String(n)));
      b.setAttribute("aria-pressed", String(filter === k));
      b.setAttribute("aria-label", `${k || "すべて"}（まだ${n}品）`);
      b.addEventListener("click", () => { filter = k; render(); });
      return b;
    }));
  }
  const whenRank = w => { const i = WHENS.indexOf(w); return i < 0 ? (w ? 1.5 : 3) : i; };
  let flashId = "";
  function itemRow(r) {
    const li = el("li", "it" + (r.bought ? " done" : ""));
    if (r.id === flashId) li.classList.add("flash");
    const chk = el("button", "chk"); chk.type = "button";
    chk.setAttribute("aria-pressed", String(r.bought));
    chk.setAttribute("aria-label", `${r.name}を買った`);
    chk.addEventListener("click", () => toggleBought(r.id));
    const body = el("button", "it-body"); body.type = "button";
    body.setAttribute("aria-label", `${r.name}を編集する`);
    const top = el("span", "it-top");
    top.append(el("span", "it-name", r.name));
    const money = el("span", "it-money");
    if (r.bought && r.price != null) {
      money.append(el("b", null, yen(r.price)));
      if (r.budget != null && r.budget !== r.price) money.append(el("small", r.price > r.budget ? "over" : "under", (r.price > r.budget ? "＋" : "−") + yen(Math.abs(r.price - r.budget))));
    } else if (r.budget != null) money.append(el("span", "it-bud", "予算 " + yen(r.budget)));
    top.append(money);
    body.append(top);
    const tags = el("span", "it-tags");
    if (r.kind) tags.append(el("span", "tag", r.kind));
    if (r.when && !r.bought) tags.append(el("span", "tag when w" + (WHENS.includes(r.when) ? WHENS.indexOf(r.when) : "x"), r.when));
    const pt = dimText(r.place);
    if (pt) tags.append(el("span", "tag dim", "置き場所 " + pt));
    else if (!r.bought && (r.kind === "家電" || r.kind === "家具")) tags.append(el("span", "tag measure", "置き場所を測る"));
    const f = fit(r.place, r.size);
    if (f) tags.append(el("span", "tag " + (f.ok ? "fit" : "nofit"), f.ok ? "入る" : f.text));
    if (tags.childNodes.length) body.append(tags);
    if (r.note) body.append(el("span", "it-note", r.note));
    body.addEventListener("click", () => openEdit(r));
    li.append(chk, body);
    return li;
  }
  function renderList() {
    const any = st.items.length > 0;
    $("listSec").hidden = !any;
    $("empty").hidden = any;
    if (!any) { $("groups").replaceChildren(); return; }
    const rooms = roomOrder([...new Set(st.items.map(r => r.room))]).filter(k => !filter || k === filter);
    $("groups").replaceChildren(...rooms.map(k => {
      const list = st.items.filter(r => r.room === k).sort((a, b) => (a.bought - b.bought) || (whenRank(a.when) - whenRank(b.when)));
      const sec = el("section", "room");
      const head = el("div", "room-h");
      const left = list.filter(r => !r.bought).length;
      const sub = list.reduce((a, r) => a + (r.bought ? (r.price != null ? r.price : r.budget || 0) : (r.budget || 0)), 0);
      head.append(el("h2", null, k), el("span", null, (left ? `まだ${left}品` : "そろいました") + (sub ? `・${yen(sub)}` : "")));
      const ul = el("ul", "items");
      list.forEach(r => ul.append(itemRow(r)));
      sec.append(head, ul);
      return sec;
    }));
  }
  function renderPicks() {
    const box = $("picks");
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const ok = p => { if (!p || typeof p !== "object" || typeof p.url !== "string" || typeof p.title !== "string" || !p.title.trim() || typeof p.when !== "string") return false; if (!/^https:\/\//i.test(p.url)) return false; try { return new URL(p.url).protocol === "https:"; } catch (e) { return false; } };
    const names = new Set(st.items.filter(r => !r.bought).map(r => same(r.name)));
    const good = st.items.length ? raw.filter(ok) : [];
    const list = good.filter(p => names.has(same(p.when))).concat(good.filter(p => p.when === "新生活")).slice(0, 3);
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
    $("sampleBar").hidden = !st.items.some(r => r.sample);
    renderPlan(); renderTabs(); renderList(); renderPicks();
    flashId = "";
  }

  // ---------- 買った・消す ----------
  function toggleBought(id) {
    const r = st.items.find(x => x.id === id); if (!r) return;
    r.bought = !r.bought; delete r.sample; save(); render();
    const again = [...document.querySelectorAll(".chk")].find(b => b.getAttribute("aria-label") === `${r.name}を買った`);
    if (again) again.focus();
    if (r.bought && r.price == null) toast(`「${r.name}」を買った物にしました。品名を押すと、値段を入れられます。`);
  }
  function delItem(id) {
    const r = st.items.find(x => x.id === id); if (!r) return;
    const snap = snapshot();
    st.items = st.items.filter(x => x.id !== id); save(); render();
    toast(`「${r.name}」を消しました。`, () => { restore(snap); render(); });
  }

  // ---------- 予算 ----------
  $("budgetIn").addEventListener("change", () => {
    const p = parseYen($("budgetIn").value);
    if (p.err) { $("budgetErr").textContent = p.err; $("budgetIn").setAttribute("aria-invalid", "true"); return; }
    $("budgetErr").textContent = ""; $("budgetIn").removeAttribute("aria-invalid");
    st.budget = p.v || null; save(); render();
  });
  $("budgetIn").addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) $("budgetIn").blur(); });

  // ---------- 選択肢（自分で入力つき） ----------
  const sel = { room: ROOMS[0], kind: "", when: "" };
  const fcs = {};
  const SETS = { room: [ROOMS, "部屋", "ロフト", "roomChips"], kind: [KINDS, "種類", "防犯グッズ", "kindChips"], when: [WHENS, "いつまでに", "引っ越しの前日", "whenChips"] };
  Object.keys(SETS).forEach(set => {
    const [builtins, label, ph] = SETS[set];
    fcs[set] = window.FreeChoice({
      key: CK, set, label, max: 20, placeholder: ph,
      builtins: () => builtins.map(v => ({ value: v, label: v })),
      onChange: () => { renderChips(set); render(); },
      onPick: v => { sel[set] = v; renderChips(set); }
    });
  });
  function renderChips(set) {
    const [builtins, label, , boxId] = SETS[set];
    const fc = fcs[set];
    const chip = v => {
      const l = el("label"); const r = el("input"); r.type = "radio"; r.name = set; r.value = v; r.checked = v === sel[set];
      r.addEventListener("click", () => { if (set !== "room" && sel[set] === v) { sel[set] = ""; r.checked = false; } else sel[set] = v; });
      l.append(r, el("span", null, v)); return l;
    };
    const own = fc.values();
    const nodes = builtins.map(chip);
    own.filter(v => !builtins.includes(v)).forEach(v => nodes.push(fc.wrap(chip(v), v)));
    if (sel[set] && !builtins.includes(sel[set]) && !own.includes(sel[set])) nodes.push(chip(sel[set]));
    $(boxId).replaceChildren(...nodes, fc.root);
    $(boxId).setAttribute("aria-label", label);
  }

  // ---------- 編集 ----------
  let editing = null;
  const FIELDS = ["fName", "fBudget", "fPrice", "pW", "pD", "pH", "sW", "sD", "sH", "fNote"];
  function clearErr() { $("fErr").textContent = ""; FIELDS.forEach(id => $(id).removeAttribute("aria-invalid")); }
  function openEdit(r) {
    editing = r ? r.id : null;
    clearErr();
    $("eH").textContent = r ? "買う物を編集" : "買う物を追加";
    $("fName").value = r ? r.name : "";
    sel.room = r ? r.room : (filter || sel.room || ROOMS[0]);
    sel.kind = r ? r.kind : ""; sel.when = r ? r.when : "";
    Object.keys(SETS).forEach(s => { fcs[s].close(); renderChips(s); });
    $("fBudget").value = r && r.budget != null ? String(r.budget) : "";
    $("fPrice").value = r && r.price != null ? String(r.price) : "";
    $("fBought").checked = !!(r && r.bought);
    [["p", "place"], ["s", "size"]].forEach(([p, k]) => DIMS.forEach(([d]) => { $(p + d.toUpperCase()).value = r && r[k][d] != null ? String(r[k][d]) : ""; }));
    $("sizeD").open = !!(r && Object.keys(r.size).length);
    $("fNote").value = r ? r.note : "";
    $("eMore").hidden = !r;
    updateFit();
    $("edit").showModal();
    if (!r) $("fName").focus();
  }
  function readDims(p) {
    const o = {};
    for (const [d] of DIMS) { const id = p + d.toUpperCase(); const x = parseDim($(id).value); if (x.err) return { err: x.err, id }; if (x.v != null) o[d] = Math.round(x.v * 10) / 10; }
    return { o };
  }
  function updateFit() {
    const a = readDims("p"), b = readDims("s");
    const f = !a.err && !b.err ? fit(a.o, b.o) : null;
    $("fFit").textContent = f ? f.text : "";
    $("fFit").className = "fit" + (f ? (f.ok ? " ok" : " ng") : "");
  }
  ["pW", "pD", "pH", "sW", "sD", "sH"].forEach(id => $(id).addEventListener("input", updateFit));
  $("fPrice").addEventListener("input", () => { if ($("fPrice").value.trim() && !$("fBought").checked) $("fBought").checked = true; });
  function fail(id, msg) { $("fErr").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); }
  $("form").addEventListener("submit", e => {
    e.preventDefault(); clearErr();
    const name = str($("fName").value, 30);
    if (!name) return fail("fName", "品名を入れてください。");
    const b = parseYen($("fBudget").value); if (b.err) return fail("fBudget", "予算は" + b.err);
    const p = parseYen($("fPrice").value); if (p.err) return fail("fPrice", "値段は" + p.err);
    const pl = readDims("p"); if (pl.err) return fail(pl.id, "置き場所の" + pl.err);
    const sz = readDims("s"); if (sz.err) { $("sizeD").open = true; return fail(sz.id, "買う物の" + sz.err); }
    const data = { name, room: sel.room || ROOMS[0], kind: sel.kind, when: sel.when, budget: b.v, price: p.v, bought: $("fBought").checked, place: pl.o, size: sz.o, note: str($("fNote").value, 40) };
    if (editing) {
      const r = st.items.find(x => x.id === editing);
      if (r) { Object.assign(r, data); delete r.sample; flashId = r.id; }
    } else {
      const r = cleanItem(Object.assign({ id: uid() }, data));
      st.items.push(r); flashId = r.id;
    }
    save();
    $("edit").close();
    render();
  });
  $("eCancel").addEventListener("click", () => $("edit").close());
  $("eDel").addEventListener("click", () => { const id = editing; $("edit").close(); delItem(id); });
  $("addBtn").addEventListener("click", () => openEdit(null));

  // ---------- よくそろえる物 ----------
  function openStarter() {
    $("sErr").textContent = "";
    const have = new Set(st.items.map(r => same(r.name)));
    $("sGroups").replaceChildren(...STARTER.map(([room, list]) => {
      const fs = el("fieldset", "s-room");
      fs.append(el("legend", null, room));
      const box = el("div", "s-list");
      list.forEach(([name, kind, w]) => {
        const l = el("label", "s-item");
        const c = el("input"); c.type = "checkbox"; c.value = name;
        c.dataset.room = room; c.dataset.kind = kind; c.dataset.when = WHENS[w];
        const had = have.has(same(name));
        if (had) { c.disabled = true; c.checked = true; l.classList.add("had"); }
        l.append(c, el("span", null, name));
        if (had) l.append(el("small", null, "リストにあります"));
        box.append(l);
      });
      fs.append(box);
      return fs;
    }));
    $("starter").showModal();
  }
  $("starterBtn").addEventListener("click", openStarter);
  $("starterBtn2").addEventListener("click", openStarter);
  $("sCancel").addEventListener("click", () => $("starter").close());
  $("sForm").addEventListener("submit", e => {
    e.preventDefault();
    const picked = [...$("sGroups").querySelectorAll("input:checked:not(:disabled)")];
    if (!picked.length) { $("sErr").textContent = "要る物に印をつけてください。"; return; }
    const snap = snapshot();
    picked.forEach(c => st.items.push(cleanItem({ id: uid(), name: c.value, room: c.dataset.room, kind: c.dataset.kind, when: c.dataset.when })));
    save(); $("starter").close(); render();
    toast(`${picked.length}品をリストに入れました。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const ex = [
      ["冷蔵庫", "キッチン", "家電", 0, 50000, 46800, true, { w: 65, d: 70, h: 180 }, { w: 60, d: 66, h: 170 }, "右開き"],
      ["電子レンジ", "キッチン", "家電", 1, 15000, null, false, { w: 50, d: 40, h: 35 }, {}, ""],
      ["炊飯器", "キッチン", "家電", 1, 10000, 11800, true, {}, {}, ""],
      ["洗濯機", "洗面所・お風呂", "家電", 0, 40000, null, false, { w: 64, d: 64, h: 120 }, { w: 60, d: 66, h: 98 }, "防水パンの内側を測った"],
      ["カーテン", "リビング・寝室", "インテリア", 0, 6000, null, false, { w: 100, h: 135 }, {}, "窓の幅と丈"],
      ["照明", "リビング・寝室", "家電", 0, 5000, 4980, true, {}, {}, ""],
      ["ベッド・布団", "リビング・寝室", "家具", 0, 30000, null, false, {}, {}, ""],
      ["トイレットペーパー", "トイレ", "日用品", 0, 500, null, false, {}, {}, ""]
    ];
    ex.forEach(x => st.items.push(cleanItem({ id: uid(), name: x[0], room: x[1], kind: x[2], when: WHENS[x[3]], budget: x[4], price: x[5], bought: x[6], place: x[7], size: x[8], note: x[9], sample: true })));
    if (st.budget == null) st.budget = 200000;
    save(); render();
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    st.items = st.items.filter(r => !r.sample);
    if (!st.items.length && st.budget === 200000) st.budget = null;
    save(); render();
    toast("例を消しました。", () => { restore(snap); render(); });
  });

  // ---------- コピー ----------
  function listText() {
    const lines = ["一人暮らしの買い物リスト"];
    roomOrder([...new Set(st.items.map(r => r.room))]).forEach(k => {
      lines.push("", `■ ${k}`);
      st.items.filter(r => r.room === k).forEach(r => {
        const bits = [];
        if (r.bought && r.price != null) bits.push(yen(r.price)); else if (r.budget != null) bits.push(`予算${yen(r.budget)}`);
        const pt = dimText(r.place); if (pt) bits.push(`置き場所${pt}cm`);
        if (r.note) bits.push(r.note);
        lines.push(`${r.bought ? "☑" : "□"} ${r.name}${bits.length ? `（${bits.join("、")}）` : ""}`);
      });
    });
    const t = totals();
    lines.push("", `見込みの合計：${yen(t.plan)}`);
    if (st.budget) lines.push(`全体の予算：${yen(st.budget)}`);
    return lines.join("\n");
  }
  $("copyBtn").addEventListener("click", async () => {
    const text = listText();
    try { await navigator.clipboard.writeText(text); $("copyMsg").textContent = "コピーしました。メモやメッセージに貼りつけられます。"; }
    catch (e) {
      const ta = el("textarea", "copy-ta"); ta.value = text; ta.readOnly = true; ta.setAttribute("aria-label", "リストの文字");
      $("copyMsg").replaceChildren(document.createTextNode("コピーできませんでした。下の文字を長押しして選んでください。"), ta);
      ta.select();
    }
  });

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
    const blob = new Blob([JSON.stringify({ app: "hitori", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `hitori-${today()}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "hitori") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.items.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.items.length && !confirm(`今のリストを、ファイルの${data.items.length}品と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {};
      Object.keys(SETS).forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").map(v => str(v, 20)).filter(Boolean).slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    Object.values(fcs).forEach(fc => fc.refresh());
    render();
    $("moveMsg").textContent = `${data.items.length}品を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  render();
})();
