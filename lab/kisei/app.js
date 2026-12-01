// 帰省じたく — 帰る日・戻る日・行き先・移動から、予約、持ち物（家族ごと）、お土産、留守中のこと、戻る日のことをチェック表にする。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-kisei-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const isYmd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseYmd(s));
  const now = new Date();
  const today = ymd(now);
  const WD = "日月火水木金土";
  const md = s => { const d = parseYmd(s); return `${d.getMonth() + 1}月${d.getDate()}日`; };
  const mdw = s => `${md(s)}（${WD[parseYmd(s).getDay()]}）`;
  const days = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const yen = n => `${Math.round(n).toLocaleString("ja-JP")}円`;
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  function parseYen(s) {
    const t = String(s || "").normalize("NFKC").replace(/[,，、\s円¥￥]/g, "");
    if (!/^\d+$/.test(t)) return null;
    const n = Number(t); return n > 0 && n <= 9999999 ? n : null;
  }

  // ---------- ひな形 ----------
  const MODES = ["新幹線", "飛行機", "車", "高速バス", "電車"];
  const MODE_ITEMS = {
    "新幹線": ["行きの新幹線の指定席", "帰りの新幹線の指定席", "駅までの行き方と時間"],
    "飛行機": ["行きの航空券", "帰りの航空券", "空港までの行き方と時間", "手荷物の決まり（液体・電池）を確かめる"],
    "車": ["タイヤ・オイル・燃料の点検", "冬道の備え（冬用タイヤ・チェーン）", "渋滞の予想を見て、出る時間を決める", "ETCカードと高速道路の料金"],
    "高速バス": ["行きの高速バス", "帰りの高速バス", "乗り場の場所と時間"],
    "電車": ["行きの電車の時間", "帰りの電車の時間"]
  };
  const MODE_OTHER = ["行きの移動を手配する", "帰りの移動を手配する"];
  const YOYAKU_ALWAYS = ["着く時間を実家に伝える"];
  const MOCHI = ["財布", "スマホと充電器", "保険証（マイナ保険証）", "常備薬", "家の鍵", "エコバッグ"];
  const MOCHI_TICKET = "予約の控え（切符・画面）";
  const MOCHI_CAR = "運転免許証";
  const MOCHI_NY = "お年玉とポチ袋";
  const TYPES = ["大人", "子ども", "赤ちゃん"];
  // dyn: "n" = 泊数をつける
  const TYPE_ITEMS = {
    "大人": [["着替え", "n"], ["寝間着"], ["歯ブラシ"], ["眼鏡・コンタクト"]],
    "子ども": [["着替え", "n"], ["寝間着"], ["歯ブラシ"], ["上着・手袋・帽子"], ["遊ぶもの（本・おもちゃ）"], ["冬休みの宿題"]],
    "赤ちゃん": [["おむつ（日数分と予備）"], ["おしりふき"], ["ミルク・哺乳瓶"], ["着替え", "n+"], ["母子健康手帳"], ["抱っこひも"]]
  };
  const TYPE_OTHER = [["着替え", "n"], ["歯ブラシ"]];
  const RUSU = ["郵便を止める（長く空けるときは郵便局に不在届）", "新聞を止める", "宅配便の受け取りをずらす", "ごみを出し切る（収集日を確かめて）", "冷蔵庫の生ものを片づける", "植物にたっぷり水をやる・水やりを頼む", "暖房と照明を切る", "ガスの元栓と戸締まり", "水道の凍結に気をつける（寒い地域）"];
  const MODORU = ["忘れ物がないか部屋を見て回る", "充電器を抜いて持つ", "帰りの時間をもう一度確かめる", "お世話になったお礼を伝える", "家に着いたら連絡する"];
  const SECS = {
    yoyaku: { no: 1, title: "移動の予約", ph: "レンタカー" },
    mochi: { no: 2, title: "持ち物（みんなの分）", ph: "カメラ" },
    rusu: { no: 5, title: "留守中のこと", ph: "ペットを預ける" },
    modoru: { no: 6, title: "戻る日", ph: "お土産のお礼の連絡" }
  };

  // ---------- 保存 ----------
  const okSec = s => ["yoyaku", "mochi", "mem", "rusu", "modoru"].includes(s);
  function cleanItem(r) {
    if (!r || typeof r !== "object" || !okSec(r.sec)) return null;
    const text = str(r.text, 40); if (!text) return null;
    return { id: str(r.id, 24) || uid(), sec: r.sec, mem: str(r.mem, 24), text, done: r.done === true, auto: str(r.auto, 40), dyn: r.dyn === "n" || r.dyn === "n+" ? r.dyn : "" };
  }
  function cleanGift(r) {
    if (!r || typeof r !== "object") return null;
    const to = str(r.to, 16); if (!to) return null;
    return { id: str(r.id, 24) || uid(), to, what: str(r.what, 24), price: Number.isInteger(r.price) && r.price > 0 && r.price <= 9999999 ? r.price : 0, done: r.done === true };
  }
  function cleanMem(r) {
    if (!r || typeof r !== "object") return null;
    const name = str(r.name, 12); if (!name) return null;
    return { id: str(r.id, 24) || uid(), name, type: str(r.type, 20) || "大人" };
  }
  function clean(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.items)) return null;
    const t = raw.trip && typeof raw.trip === "object" ? raw.trip : {};
    const trip = { to: str(t.to, 24), go: isYmd(t.go) ? t.go : "", back: isYmd(t.back) ? t.back : "", mode: str(t.mode, 20) };
    const members = (Array.isArray(raw.members) ? raw.members : []).slice(0, 20).map(cleanMem).filter(Boolean);
    const ids = new Set(members.map(m => m.id));
    const items = raw.items.slice(0, 600).map(cleanItem).filter(Boolean).filter(x => x.sec !== "mem" || ids.has(x.mem));
    return { v: 1, made: raw.made === true, sample: raw.sample === true, trip, members, items, gifts: (Array.isArray(raw.gifts) ? raw.gifts : []).slice(0, 100).map(cleanGift).filter(Boolean) };
  }
  const blank = () => ({ v: 1, made: false, sample: false, trip: { to: "", go: "", back: "", mode: "" }, members: [], items: [], gifts: [] });
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = blank();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)) || blank(); save(); };

  // ---------- 表の組み立て ----------
  const nights = () => st.trip.go && st.trip.back ? days(st.trip.go, st.trip.back) : 0;
  const spansNewYear = () => {
    const { go, back } = st.trip; if (!go || !back) return false;
    for (let y = parseYmd(go).getFullYear(); y <= parseYmd(back).getFullYear() + 1; y++) { const ny = `${y}-01-01`; if (go <= ny && ny <= back) return true; }
    return false;
  };
  const has = auto => st.items.some(x => x.auto === auto);
  const push = (sec, text, auto, extra) => { if (auto && has(auto)) return; st.items.push(cleanItem(Object.assign({ id: uid(), sec, text, auto }, extra || {}))); };
  function applyMode() {
    const m = st.trip.mode;
    // 前の移動のひな形のうち、まだチェックしていない物は外す
    st.items = st.items.filter(x => !(x.auto.startsWith("mode:") && !x.auto.startsWith(`mode:${m}:`) && !x.done));
    (MODE_ITEMS[m] || (m ? MODE_OTHER : [])).forEach((t, i) => push("yoyaku", t, `mode:${m}:${i}`));
    const ticket = m && m !== "車";
    st.items = st.items.filter(x => !((x.auto === "mochi:ticket" && !ticket) || (x.auto === "mochi:car" && m !== "車")) || x.done);
    if (ticket) push("mochi", MOCHI_TICKET, "mochi:ticket");
    if (m === "車") push("mochi", MOCHI_CAR, "mochi:car");
  }
  function build() {
    YOYAKU_ALWAYS.forEach((t, i) => push("yoyaku", t, `yoyaku:${i}`));
    MOCHI.forEach((t, i) => push("mochi", t, `mochi:${i}`));
    RUSU.forEach((t, i) => push("rusu", t, `rusu:${i}`));
    MODORU.forEach((t, i) => push("modoru", t, `modoru:${i}`));
    applyMode();
    if (spansNewYear()) push("mochi", MOCHI_NY, "mochi:ny");
    if (!st.members.length) addMember("自分", "大人");
  }
  function addMember(name, type) {
    const m = cleanMem({ id: uid(), name, type });
    st.members.push(m);
    (TYPE_ITEMS[type] || TYPE_OTHER).forEach(([t, dyn], i) => push("mem", t, `mem:${m.id}:${i}`, { mem: m.id, dyn: dyn || "" }));
    return m;
  }
  const itemText = x => {
    if (!x.dyn) return x.text;
    const n = nights();
    if (!n) return x.text;
    return `${x.text}（${n}泊分${x.dyn === "n+" ? "より多めに" : ""}）`;
  };

  // ---------- 表示 ----------
  let editing = !st.made, flashId = null;

  function renderTicket() {
    const t = st.trip;
    $("tkShow").hidden = editing || !st.made;
    $("tkForm").hidden = !editing && st.made;
    if (st.made && !editing) {
      $("tkTo").textContent = t.to || "行き先は未入力";
      $("tkGo").textContent = t.go ? mdw(t.go) : "未定";
      $("tkBack").textContent = t.back ? mdw(t.back) : "未定";
      const n = nights();
      $("tkMeta").textContent = [t.mode, n ? `${n}泊${n + 1}日` : "", st.members.length ? `${st.members.length}人` : ""].filter(Boolean).join("・");
      let c = "";
      if (t.go) {
        const d = days(today, t.go);
        if (d > 1) c = `出発まであと${d}日`;
        else if (d === 1) c = "明日出発です";
        else if (d === 0) c = "今日出発です。気をつけて";
        else if (t.back && today <= t.back) c = today === t.back ? "今日は戻る日です" : `帰省中。${md(t.back)}に戻ります`;
        else c = "おかえりなさい";
      }
      $("tkCount").textContent = c;
    }
    $("tkIntro").textContent = st.made ? "予定を変えると、表もそれに合わせます。" : "まず、帰省の予定を入れてください。";
    $("tkSave").textContent = st.made ? "変える" : "チェック表を作る";
    $("tkCancel").hidden = !st.made;
    $("sampleBtn").hidden = st.made;
  }

  function counts(list) { return { done: list.filter(x => x.done).length, all: list.length }; }
  function checkRow(x) {
    const li = el("li", "ck" + (x.done ? " done" : ""));
    if (x.id === flashId) li.classList.add("flash");
    const lab = el("label", "ck-l");
    const cb = el("input"); cb.type = "checkbox"; cb.checked = x.done;
    cb.addEventListener("change", () => {
      x.done = cb.checked; save();
      li.classList.toggle("done", x.done);
      updateCounts();
    });
    lab.append(cb, el("span", "ck-box"), el("span", "ck-t", itemText(x)));
    const del = el("button", "ck-del", "×"); del.type = "button";
    del.setAttribute("aria-label", `「${itemText(x)}」を表から外す`);
    del.addEventListener("click", () => {
      const snap = snapshot(); st.items = st.items.filter(y => y !== x); save(); render();
      toast(`「${x.text}」を外しました。`, () => { restore(snap); render(); });
    });
    li.append(lab, del);
    return li;
  }
  function addForm(sec, mem, ph, label) {
    const f = el("form", "it-add"); f.noValidate = true;
    const inp = el("input", "it-in"); inp.type = "text"; inp.maxLength = 40; inp.autocomplete = "off"; inp.placeholder = ph;
    inp.setAttribute("aria-label", label);
    inp.setAttribute("enterkeyhint", "done");
    const b = el("button", "it-b", "追加"); b.type = "submit";
    const err = el("p", "err"); err.setAttribute("role", "alert");
    f.append(inp, b, err);
    inp.addEventListener("input", () => { err.textContent = ""; inp.removeAttribute("aria-invalid"); });
    inp.addEventListener("keydown", e => { if (e.key === "Enter" && (e.isComposing || e.keyCode === 229)) e.preventDefault(); if (e.key === "Escape") { inp.value = ""; err.textContent = ""; } });
    f.addEventListener("submit", e => {
      e.preventDefault();
      const t = str(inp.value, 40);
      if (!t) { err.textContent = "足したいことを入れてください。"; inp.setAttribute("aria-invalid", "true"); inp.focus(); return; }
      if (st.items.some(x => x.sec === sec && x.mem === (mem || "") && same(x.text) === same(t))) { err.textContent = "同じ項目がもうあります。"; inp.setAttribute("aria-invalid", "true"); inp.focus(); return; }
      const it = cleanItem({ id: uid(), sec, mem: mem || "", text: t });
      st.items.push(it); save(); flashId = it.id; render();
      const again = document.querySelector(`.it-in[data-k="${sec}:${mem || ""}"]`); if (again) again.focus();
    });
    inp.dataset.k = `${sec}:${mem || ""}`;
    return f;
  }
  function dueText(sec) {
    const { go, back } = st.trip;
    if (sec === "yoyaku") return go ? "早めに。年末年始は混むので、発売日を確かめておきましょう。" : "早めに";
    if (sec === "mochi") return go ? `${mdw(go)}の出発までに` : "";
    if (sec === "rusu") return go ? `${mdw(addDays(go, -1))}〜出る日に` : "出る前日〜当日に";
    if (sec === "modoru") return back ? `${mdw(back)}に` : "";
    return "";
  }
  function renderSec(sec) {
    const box = document.querySelector(`.sec[data-sec="${sec}"]`);
    const def = SECS[sec];
    const list = st.items.filter(x => x.sec === sec);
    const c = counts(list);
    const hd = el("div", "sec-hd");
    const h = el("h2"); h.id = "h-" + sec;
    h.append(el("span", "sec-no", String(def.no)), def.title);
    h.firstChild.setAttribute("aria-hidden", "true");
    const cnt = el("span", "sec-c" + (c.all && c.done === c.all ? " full" : ""), c.all ? `${c.done}/${c.all}` : "");
    cnt.dataset.sec = sec;
    hd.append(h, cnt);
    const due = el("p", "sec-due", dueText(sec));
    const ul = el("ul", "cks");
    ul.append(...list.map(checkRow));
    box.replaceChildren(hd, due, ul, addForm(sec, "", def.ph, `${def.title}に項目を足す`));
    if (!due.textContent) due.remove();
  }
  function renderMembers() {
    const box = $("members");
    box.replaceChildren(...st.members.map(m => {
      const card = el("div", "mem");
      const hd = el("div", "mem-hd");
      const list = st.items.filter(x => x.sec === "mem" && x.mem === m.id);
      const c = counts(list);
      const nm = el("p", "mem-n");
      nm.append(el("b", null, m.name), el("span", "mem-t", m.type));
      const cnt = el("span", "sec-c" + (c.all && c.done === c.all ? " full" : ""), c.all ? `${c.done}/${c.all}` : "");
      cnt.dataset.mem = m.id;
      const del = el("button", "mem-del", "外す"); del.type = "button";
      del.setAttribute("aria-label", `${m.name}を外す`);
      del.addEventListener("click", () => {
        const snap = snapshot();
        st.members = st.members.filter(x => x !== m); st.items = st.items.filter(x => x.mem !== m.id); save(); render();
        toast(`${m.name}と持ち物を外しました。`, () => { restore(snap); render(); });
      });
      hd.append(nm, cnt, del);
      const ul = el("ul", "cks");
      ul.append(...list.map(checkRow));
      card.append(hd, ul, addForm("mem", m.id, "マフラー", `${m.name}の持ち物を足す`));
      return card;
    }));
    if (!st.members.length) box.append(el("p", "none", "一緒に行く人を足すと、その人の持ち物が出ます。"));
  }
  function renderGifts() {
    const g = st.gifts;
    const c = counts(g);
    $("giftC").textContent = c.all ? `${c.done}/${c.all}` : "";
    $("giftC").classList.toggle("full", c.all > 0 && c.done === c.all);
    $("giftDue").textContent = st.trip.go ? `${mdw(st.trip.go)}の出発までに` : "";
    $("giftList").replaceChildren(...g.map(x => {
      const li = el("li", "gift" + (x.done ? " done" : ""));
      if (x.id === flashId) li.classList.add("flash");
      const lab = el("label", "ck-l");
      const cb = el("input"); cb.type = "checkbox"; cb.checked = x.done;
      cb.addEventListener("change", () => { x.done = cb.checked; save(); li.classList.toggle("done", x.done); updateCounts(); renderGiftSum(); });
      const body = el("span", "g-body");
      body.append(el("b", "g-to", x.to), el("span", "g-what", x.what || "品はまだ決めていない"));
      lab.append(cb, el("span", "ck-box"), body);
      if (x.price) lab.append(el("span", "g-price", yen(x.price)));
      const del = el("button", "ck-del", "×"); del.type = "button";
      del.setAttribute("aria-label", `${x.to}へのお土産を外す`);
      del.addEventListener("click", () => {
        const snap = snapshot(); st.gifts = st.gifts.filter(y => y !== x); save(); render();
        toast(`${x.to}へのお土産を外しました。`, () => { restore(snap); render(); });
      });
      li.append(lab, del); return li;
    }));
    $("giftNone").hidden = !!g.length;
    $("giftTos").replaceChildren(...["父と母", "祖父母", "兄の家族", "姉の家族", "近所の親戚"].map(s => { const o = el("option"); o.value = s; return o; }));
    renderGiftSum();
    renderPicks();
  }
  function renderGiftSum() {
    const g = st.gifts.filter(x => x.price);
    $("giftSum").hidden = !g.length;
    if (g.length) {
      const all = g.reduce((a, x) => a + x.price, 0), done = g.filter(x => x.done).reduce((a, x) => a + x.price, 0);
      $("giftSum").textContent = `合計 ${yen(all)}（用意した分 ${yen(done)}）`;
    }
  }
  function updateCounts() {
    const all = st.items.length + st.gifts.length;
    const done = st.items.filter(x => x.done).length + st.gifts.filter(x => x.done).length;
    $("pgText").textContent = all && done === all ? "じたくができました" : `あと${all - done}項目`;
    $("pgSub").textContent = `${done}/${all}`;
    $("pgFill").style.width = all ? `${(done / all * 100).toFixed(1)}%` : "0%";
    $("progress").classList.toggle("full", all > 0 && done === all);
    document.querySelectorAll(".sec-c[data-sec]").forEach(n => { const c = counts(st.items.filter(x => x.sec === n.dataset.sec)); n.textContent = c.all ? `${c.done}/${c.all}` : ""; n.classList.toggle("full", c.all > 0 && c.done === c.all); });
    document.querySelectorAll(".sec-c[data-mem]").forEach(n => { const c = counts(st.items.filter(x => x.mem === n.dataset.mem)); n.textContent = c.all ? `${c.done}/${c.all}` : ""; n.classList.toggle("full", c.all > 0 && c.done === c.all); });
    const gc = counts(st.gifts);
    $("giftC").textContent = gc.all ? `${gc.done}/${gc.all}` : "";
    $("giftC").classList.toggle("full", gc.all > 0 && gc.done === gc.all);
  }

  // ---------- 紹介枠 ----------
  function renderPicks() {
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const keys = new Set(["お土産", "トラベル用品", "帰省"]);
    const ok = raw.filter(p => p && typeof p === "object" && typeof p.title === "string" && p.title.trim() && typeof p.url === "string" && /^https:\/\/[^\s]+$/i.test(p.url) && typeof p.when === "string" && keys.has(p.when)).slice(0, 3);
    const box = $("picks");
    if (!ok.length) { box.hidden = true; $("pickList").replaceChildren(); return; }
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
    renderTicket();
    $("sampleBar").hidden = !st.sample;
    $("board").hidden = !st.made;
    $("progress").hidden = !st.made;
    if (st.made) {
      Object.keys(SECS).forEach(renderSec);
      renderMembers(); renderGifts(); updateCounts();
    }
    flashId = null;
  }

  // ---------- 予定のフォーム ----------
  let modeSel = "";
  const modeFc = window.FreeChoice({
    key: CK, set: "mode", label: "移動", max: 20, placeholder: "フェリー、夜行バス",
    builtins: () => MODES.map(k => ({ value: k, label: k })),
    onChange: () => renderModes(), onPick: v => { modeSel = v; renderModes(); }
  });
  let typeSel = "大人";
  const typeFc = window.FreeChoice({
    key: CK, set: "type", label: "どんな人", max: 20, placeholder: "おじいちゃん、小学生",
    builtins: () => TYPES.map(k => ({ value: k, label: k })),
    onChange: () => renderTypes(), onPick: v => { typeSel = v; renderTypes(); }
  });
  function chip(name, v, checked, onClick) {
    const l = el("label"); const r = el("input"); r.type = "radio"; r.name = name; r.value = v; r.checked = checked;
    r.addEventListener("click", onClick);
    l.append(r, el("span", null, v)); return l;
  }
  function chipSet(box, fc, builtins, sel, name, set, toggle) {
    const c = v => chip(name, v, v === sel(), e => { if (toggle && sel() === v) { set(""); e.target.checked = false; } else set(v); });
    const own = fc.values();
    const nodes = builtins.map(c);
    own.forEach(v => nodes.push(fc.wrap(c(v), v)));
    if (sel() && !builtins.includes(sel()) && !own.includes(sel())) nodes.push(c(sel()));
    box.replaceChildren(...nodes, fc.root);
  }
  const renderModes = () => chipSet($("modeChips"), modeFc, MODES, () => modeSel, "mode", v => { modeSel = v; }, true);
  const renderTypes = () => chipSet($("typeChips"), typeFc, TYPES, () => typeSel, "type", v => { typeSel = v; }, false);

  function fillTrip() {
    $("fTo").value = st.trip.to; $("fGo").value = st.trip.go; $("fBack").value = st.trip.back;
    modeSel = st.trip.mode; modeFc.close(); renderModes();
    $("tkErr").textContent = "";
    ["fTo", "fGo", "fBack"].forEach(k => $(k).removeAttribute("aria-invalid"));
  }
  ["fTo", "fGo", "fBack"].forEach(k => $(k).addEventListener("input", () => { $("tkErr").textContent = ""; $(k).removeAttribute("aria-invalid"); }));
  function tkFail(id, msg) { $("tkErr").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); }
  $("tkForm").addEventListener("submit", e => {
    e.preventDefault();
    const to = str($("fTo").value, 24), go = $("fGo").value, back = $("fBack").value;
    if (!to) return tkFail("fTo", "行き先を入れてください（例：青森の実家）。");
    if (!isYmd(go)) return tkFail("fGo", "帰る日を選んでください。");
    if (!isYmd(back)) return tkFail("fBack", "戻る日を選んでください。");
    if (back < go) return tkFail("fBack", "戻る日は、帰る日と同じか後の日にしてください。");
    if (days(go, back) > 60) return tkFail("fBack", "60泊までにしてください。");
    const snap = snapshot(), first = !st.made;
    st.trip = { to, go, back, mode: modeSel };
    if (first) { build(); st.made = true; }
    else { applyMode(); if (spansNewYear()) push("mochi", MOCHI_NY, "mochi:ny"); }
    save(); editing = false; render();
    toast(first ? "チェック表を作りました。終わったものから押していきましょう。" : "予定を変えました。", () => { restore(snap); editing = !st.made; fillTrip(); render(); });
    if (first) $("progress").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    else $("tkEdit").focus();
  });
  $("tkEdit").addEventListener("click", () => { editing = true; fillTrip(); render(); $("fTo").focus(); });
  $("tkCancel").addEventListener("click", () => { editing = false; render(); $("tkEdit").focus(); });

  // ---------- 家族 ----------
  $("mName").addEventListener("input", () => { $("mErr").textContent = ""; $("mName").removeAttribute("aria-invalid"); });
  $("memForm").addEventListener("submit", e => {
    e.preventDefault();
    const name = str($("mName").value, 12);
    if (!name) { $("mErr").textContent = "名前を入れてください（例：はると）。"; $("mName").setAttribute("aria-invalid", "true"); $("mName").focus(); return; }
    if (st.members.some(m => same(m.name) === same(name))) { $("mErr").textContent = "同じ名前の人がもういます。"; $("mName").setAttribute("aria-invalid", "true"); $("mName").focus(); return; }
    if (st.members.length >= 20) { $("mErr").textContent = "20人までです。"; return; }
    const snap = snapshot();
    addMember(name, typeSel || "大人"); save();
    $("mName").value = ""; render();
    toast(`${name}の持ち物を足しました。`, () => { restore(snap); render(); });
  });

  // ---------- お土産 ----------
  ["gTo", "gPrice"].forEach(k => $(k).addEventListener("input", () => { $("gErr").textContent = ""; $(k).removeAttribute("aria-invalid"); }));
  $("giftForm").addEventListener("submit", e => {
    e.preventDefault();
    const to = str($("gTo").value, 16);
    if (!to) { $("gErr").textContent = "渡す相手を入れてください（例：父と母）。"; $("gTo").setAttribute("aria-invalid", "true"); $("gTo").focus(); return; }
    const pv = $("gPrice").value.trim();
    const price = pv ? parseYen(pv) : 0;
    if (price == null) { $("gErr").textContent = "値段は数字で入れてください（例：2000）。空でもかまいません。"; $("gPrice").setAttribute("aria-invalid", "true"); $("gPrice").focus(); return; }
    if (st.gifts.length >= 100) { $("gErr").textContent = "100件までです。"; return; }
    const g = cleanGift({ id: uid(), to, what: $("gWhat").value, price });
    st.gifts.push(g); save(); flashId = g.id;
    $("gTo").value = ""; $("gWhat").value = ""; $("gPrice").value = "";
    render(); $("gTo").focus();
  });

  // ---------- まとめて外す ----------
  $("uncheckAll").addEventListener("click", () => {
    if (!st.items.some(x => x.done) && !st.gifts.some(x => x.done)) { toast("チェックの付いた項目はありません。"); return; }
    const snap = snapshot();
    st.items.forEach(x => { x.done = false; }); st.gifts.forEach(x => { x.done = false; }); save(); render();
    toast("チェックをすべて外しました。", () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot();
    const y = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
    st = blank();
    st.trip = { to: "青森の実家", go: `${y}-12-29`, back: `${y + 1}-01-03`, mode: "新幹線" };
    st.members = [];
    build();
    st.members[0].name = "わたし";
    addMember("パートナー", "大人"); addMember("はると", "子ども"); addMember("ゆい", "赤ちゃん");
    st.gifts = [cleanGift({ to: "父と母", what: "東京の焼き菓子", price: 2500, done: true }), cleanGift({ to: "兄の家族", what: "子ども向けのお菓子", price: 1500 })];
    st.items.filter(x => x.sec === "yoyaku").slice(0, 3).forEach(x => { x.done = true; });
    st.made = true; st.sample = true; save(); editing = false; render();
    toast("例を表示しました。", () => { restore(snap); editing = !st.made; fillTrip(); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot(); st = blank(); save(); editing = true; fillTrip(); render();
    toast("例を消しました。予定を入れて始めてください。", () => { restore(snap); editing = !st.made; render(); });
    $("fTo").focus();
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
    const blob = new Blob([JSON.stringify({ app: "kisei", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `kisei-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "kisei") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.made) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.made && !confirm("今のチェック表を、ファイルの内容と置き換えますか？")) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {};
      ["mode", "type"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    editing = false; renderModes(); renderTypes(); render();
    $("moveMsg").textContent = `読み込みました（${data.items.length + data.gifts.length}項目）。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} editing = !st.made; renderModes(); renderTypes(); render(); });
  });

  fillTrip(); renderTypes();
  render();
})();
