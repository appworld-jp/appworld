// 支払いの期限帳 — 税金・保険料・学費・年払いのサブスクなど、年に数回の支払いを期限の近い順に。払ったら済み、毎年の物は翌年に写す。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-harai-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseD = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return ymd(d); };
  const diffDays = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
  const WD = "日月火水木金土";
  const yen = n => `${Math.round(n).toLocaleString("ja-JP")}円`;
  const amt = x => x.amount ? yen(x.amount) : "金額未定";
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const okDate = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(parseD(s)) === s && s >= "1990-01-01" && s <= "2200-12-31";
  const MAXY = 99999999;
  function parseYen(s) {
    const t = String(s || "").normalize("NFKC").replace(/[,，、\s円¥￥]/g, "");
    let n = null;
    const m = t.match(/^(\d+(?:\.\d+)?)万(\d*)$/);
    if (m) n = Math.round(Number(m[1]) * 10000) + (m[2] ? Number(m[2]) : 0);
    else if (/^\d+$/.test(t)) n = Number(t);
    return n && n > 0 && n <= MAXY ? n : null;
  }
  // 1年後の同じ日。2月29日は2月28日に。
  const nextYear = s => { const y = Number(s.slice(0, 4)) + 1, m = Number(s.slice(5, 7)), d = Number(s.slice(8)); const last = new Date(y, m, 0).getDate(); return `${y}-${pad(m)}-${pad(Math.min(d, last))}`; };
  let today = ymd(new Date());

  const KINDS = ["税金", "保険料", "学費", "年払いのサブスク", "会費", "車検・車", "家の更新料"];
  const WAYS = ["口座振替", "振込", "コンビニ", "クレジットカード", "スマホ決済"];

  // ---------- 保存 ----------
  function cleanItem(o) {
    if (!o || typeof o !== "object") return null;
    const name = str(o.name, 30); if (!name || !okDate(o.due)) return null;
    const amount = Number.isInteger(o.amount) && o.amount > 0 && o.amount <= MAXY ? o.amount : 0;
    return { id: str(o.id, 24) || uid(), name, kind: str(o.kind, 20), amount, due: o.due, way: str(o.way, 20), repeat: o.repeat === true, memo: str(o.memo, 60), paid: o.paid === true, paidOn: o.paid === true && okDate(o.paidOn) ? o.paidOn : "", from: str(o.from, 24), added: Number.isFinite(o.added) ? o.added : Date.now(), sample: o.sample === true };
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

  let year = Number(today.slice(0, 4)), flashId = null;
  const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0);
  const md = s => { const d = parseD(s); return `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`; };
  const countdown = s => { const n = diffDays(today, s); return n === 0 ? "今日まで" : n === 1 ? "明日まで" : n > 0 ? `あと${n}日` : `${-n}日過ぎています`; };
  const byDue = (a, b) => a.due.localeCompare(b.due) || a.added - b.added;
  const unpaid = () => st.items.filter(x => !x.paid).sort(byDue);
  const hasNext = x => st.items.some(y => y.from === x.id);
  // 毎年くり返す物で、次の年の分がまだない物（払ったか、期限を過ぎた物）
  const needCopy = () => st.items.filter(x => x.repeat && !hasNext(x) && (x.paid || x.due < today));

  function copyNext(x) {
    const due = nextYear(x.due);
    const n = cleanItem({ id: uid(), name: x.name, kind: x.kind, amount: x.amount, due, way: x.way, repeat: true, memo: x.memo, paid: false, from: x.id, added: Date.now(), sample: x.sample });
    st.items.push(n); return n;
  }

  // ---------- 支払った ----------
  function setPaid(x, on) {
    const snap = snapshot();
    x.paid = on; x.paidOn = on ? today : "";
    let made = null;
    if (on && x.repeat && !hasNext(x)) made = copyNext(x);
    save(); flashId = made ? made.id : null; render();
    const msg = on ? `「${x.name}」を払った印にしました。` + (made ? `来年の分（${md(made.due)}）も作りました。` : "") : `「${x.name}」をまだに戻しました。`;
    toast(msg, () => { restore(snap); render(); });
  }

  // ---------- 表示 ----------
  function stamp(s) {
    const d = parseD(s); const b = el("span", "stamp-d");
    b.append(el("small", null, `${d.getFullYear() !== Number(today.slice(0, 4)) ? d.getFullYear() + "年" : ""}${d.getMonth() + 1}月`), el("b", null, String(d.getDate())), el("small", null, WD[d.getDay()]));
    return b;
  }
  function row(x) {
    const li = el("li", "it" + (x.paid ? " is-paid" : x.due < today ? " late" : diffDays(today, x.due) <= 7 ? " soon" : ""));
    const b = el("button", "it-b"); b.type = "button";
    const t = el("span", "it-t");
    t.append(el("b", "it-name", x.name));
    const meta = [x.kind, x.way, x.repeat ? "毎年" : ""].filter(Boolean).join("・");
    if (meta) t.append(el("small", "it-meta", meta));
    if (x.memo) t.append(el("small", "it-memo", x.memo));
    const r = el("span", "it-r");
    r.append(el("span", "it-amt" + (x.amount ? "" : " tbd"), amt(x)));
    r.append(el("span", "it-cd", x.paid ? (x.paidOn ? `${md(x.paidOn)}に払った` : "払った") : countdown(x.due)));
    b.append(stamp(x.due), t, r);
    b.setAttribute("aria-label", `${md(x.due)}期限、${x.name}、${amt(x)}、${x.paid ? "払った" : countdown(x.due)}。直す`);
    b.addEventListener("click", () => openForm(x.id));
    const p = el("button", "hanko" + (x.paid ? " on" : ""), x.paid ? "済" : "払った"); p.type = "button";
    p.setAttribute("aria-pressed", String(x.paid));
    p.setAttribute("aria-label", x.paid ? `「${x.name}」をまだに戻す` : `「${x.name}」を払った`);
    p.addEventListener("click", () => setPaid(x, !x.paid));
    li.append(b, p);
    if (x.id === flashId) li.classList.add("flash");
    return li;
  }
  function renderSheet(up) {
    const x = up[0];
    $("sheet").hidden = !x;
    if (!x) return;
    const d = parseD(x.due);
    $("sheet").classList.toggle("late", x.due < today);
    $("shDate").replaceChildren(el("span", "sd-m", `${d.getFullYear()}年 ${d.getMonth() + 1}月`), el("b", "sd-d", String(d.getDate())), el("span", "sd-w", `${WD[d.getDay()]}曜日`));
    $("shCd").textContent = countdown(x.due);
    $("shName").textContent = x.name;
    $("shAmt").textContent = amt(x);
    $("shMeta").textContent = [x.kind, x.way, x.memo].filter(Boolean).join("・");
    $("shPaid").onclick = () => setPaid(x, true);
    $("shPaid").setAttribute("aria-label", `「${x.name}」を払った`);
  }
  function renderList(up) {
    const late = up.filter(x => x.due < today), soon = up.filter(x => x.due >= today && diffDays(today, x.due) <= 30), later = up.filter(x => diffDays(today, x.due) > 30);
    const out = [];
    const grp = (h, xs, cls, sub) => {
      if (!xs.length) return;
      const head = el("h2", "grp " + cls); head.append(el("span", null, h));
      head.append(el("small", null, sub || `${xs.length}件` + (xs.some(x => x.amount) ? `・${yen(sum(xs, x => x.amount))}` : "")));
      const ul = el("ul", "rows"); ul.append(...xs.map(row));
      out.push(head, ul);
    };
    grp("期限を過ぎた支払い", late, "g-late");
    grp("30日以内", soon, "g-soon");
    const byM = new Map();
    later.forEach(x => { const k = x.due.slice(0, 7); if (!byM.has(k)) byM.set(k, []); byM.get(k).push(x); });
    byM.forEach((xs, k) => grp(`${Number(k.slice(0, 4))}年${Number(k.slice(5))}月`, xs, "g-later"));
    if (!up.length && st.items.length) { const p = el("p", "none", "まだの支払いはありません。次の支払いがわかったら「＋ 支払い」から入れてください。"); out.push(p); }
    $("list").replaceChildren(...out);
  }
  function renderTally() {
    const ys = st.items.filter(x => Number(x.due.slice(0, 4)) === year);
    $("tally").hidden = !st.items.length;
    $("taH").textContent = `${year}年`;
    $("taH").classList.toggle("now", year === Number(today.slice(0, 4)));
    const all = sum(ys, x => x.amount), paid = sum(ys.filter(x => x.paid), x => x.amount);
    const put = (id, v, n) => $(id).replaceChildren(document.createTextNode(yen(v)), el("small", null, `${n}件`));
    put("tAll", all, ys.length);
    put("tPaid", paid, ys.filter(x => x.paid).length);
    put("tLeft", all - paid, ys.filter(x => !x.paid).length);
    const per = Array.from({ length: 12 }, (_, i) => { const xs = ys.filter(x => Number(x.due.slice(5, 7)) === i + 1); return { all: sum(xs, x => x.amount), paid: sum(xs.filter(x => x.paid), x => x.amount), n: xs.length }; });
    const max = Math.max(1, ...per.map(p => p.all));
    const curM = year === Number(today.slice(0, 4)) ? Number(today.slice(5, 7)) : 0;
    $("months").replaceChildren(...per.map((p, i) => {
      const c = el("div", "mo" + (i + 1 === curM ? " cur" : ""));
      const bar = el("div", "mo-bar");
      const h = p.all ? Math.max(6, p.all / max * 100) : (p.n ? 6 : 0);
      const f = el("span", "mo-all"); f.style.height = h + "%";
      const pd = el("span", "mo-paid"); pd.style.height = (p.all ? p.paid / p.all * 100 : 0) + "%";
      f.append(pd); bar.append(f);
      c.append(bar, el("span", "mo-l", String(i + 1)));
      return c;
    }));
    const big = per.map((p, i) => ({ ...p, m: i + 1 })).filter(p => p.all).sort((a, b) => b.all - a.all)[0];
    $("months").setAttribute("aria-label", `${year}年の月ごとの支払い。` + per.map((p, i) => p.n ? `${i + 1}月 ${yen(p.all)}` : "").filter(Boolean).join("、"));
    $("tNote").textContent = big ? `いちばん多いのは${big.m}月の${yen(big.all)}です。濃い色は払った分。` : ys.length ? "金額を入れると、月ごとの棒が出ます。" : `${year}年の期限の支払いはまだありません。`;
    const dn = ys.filter(x => x.paid).sort(byDue);
    $("done").hidden = !dn.length;
    $("doneSum").textContent = `${year}年に期限の、払った支払い（${dn.length}件）`;
    $("doneList").replaceChildren(...dn.map(row));
  }
  function renderPicks() {
    const box = $("picks");
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const ok = p => { if (!p || typeof p !== "object" || typeof p.url !== "string" || typeof p.title !== "string" || !p.title.trim()) return false; if (!/^https:\/\/\S+$/i.test(p.url)) return false; try { return new URL(p.url).protocol === "https:"; } catch (e) { return false; } };
    const list = st.items.length ? raw.filter(p => ok(p) && p.when === "支払い").slice(0, 3) : [];
    if (!list.length) { box.hidden = true; box.replaceChildren(); return; }
    const ul = el("ul");
    list.forEach(p => {
      const li = el("li", "pk");
      const a = el("a"); a.href = p.url; a.target = "_blank"; a.rel = "sponsored nofollow noopener noreferrer";
      a.append(el("span", "pk-pr", "PR"), el("span", "pk-t", str(p.title, 60)));
      if (typeof p.note === "string" && p.note.trim()) a.append(el("span", "pk-n", str(p.note, 80)));
      if (typeof p.shop === "string" && p.shop.trim()) a.append(el("span", "pk-s", str(p.shop, 20)));
      li.append(a); ul.append(li);
    });
    box.replaceChildren(el("h2", null, "あると便利なもの"), ul, el("p", "pk-note", "リンクから買うと、運営に紹介料が入ることがあります。"));
    box.hidden = false;
  }
  function render() {
    today = ymd(new Date());
    const up = unpaid();
    $("empty").hidden = !!st.items.length;
    $("sampleBar").hidden = !st.items.some(x => x.sample);
    $("addBtn").hidden = !st.items.length;
    $("tools").hidden = !up.some(x => x.due >= today);
    renderSheet(up); renderList(up); renderTally(); renderPicks();
    const nc = needCopy();
    $("copyBar").hidden = !nc.length;
    if (nc.length) $("copyTxt").textContent = `毎年くり返す支払いのうち${nc.length}件は、次の年の分がまだありません（${nc.slice(0, 3).map(x => x.name).join("、")}${nc.length > 3 ? "など" : ""}）。`;
    flashId = null;
  }
  $("yPrev").addEventListener("click", () => { year--; render(); });
  $("yNext").addEventListener("click", () => { year++; render(); });
  $("copyBtn").addEventListener("click", () => {
    const nc = needCopy(); if (!nc.length) return;
    const snap = snapshot();
    nc.forEach(copyNext); save(); render();
    toast(`${nc.length}件を次の年に写しました。金額と期限を確かめてください。`, () => { restore(snap); render(); });
  });

  // ---------- 追加・編集 ----------
  let fId = null, kind = "", way = "";
  function chip(name, v, checked, onClick) {
    const l = el("label"); const r = el("input"); r.type = "radio"; r.name = name; r.value = v; r.checked = checked;
    r.addEventListener("click", onClick);
    l.append(r, el("span", null, v)); return l;
  }
  function freeSet(set, label, placeholder, builtins, get, setV, box) {
    let fc = null;
    const draw = () => {
      const c = v => chip(box, v, v === get(), e => { if (get() === v) { setV(""); e.target.checked = false; } else setV(v); });
      const own = fc.values();
      const nodes = builtins.map(c);
      own.forEach(v => { if (!builtins.includes(v)) nodes.push(fc.wrap(c(v), v)); });
      if (get() && !builtins.includes(get()) && !own.includes(get())) nodes.push(c(get()));
      $(box).replaceChildren(...nodes, fc.root);
    };
    fc = window.FreeChoice({ key: CK, set, label, max: 20, placeholder, builtins: () => builtins.map(k => ({ value: k, label: k })), onChange: draw, onPick: v => { setV(v); draw(); } });
    return { fc, draw };
  }
  const kindF = freeSet("kind", "種類", "NHK受信料", KINDS, () => kind, v => { kind = v; }, "fKind");
  const wayF = freeSet("way", "払い方", "現金で集金", WAYS, () => way, v => { way = v; }, "fWay");

  function clearErr() { $("fErr").textContent = ""; document.querySelectorAll("#form [aria-invalid]").forEach(x => x.removeAttribute("aria-invalid")); }
  function fail(id, msg) { $("fErr").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); }
  ["fName", "fDue", "fAmt"].forEach(k => $(k).addEventListener("input", clearErr));
  function openForm(id, copyOf) {
    fId = id || null;
    const r = id ? st.items.find(x => x.id === id) : copyOf || null;
    $("dH").textContent = id ? "支払いを直す" : copyOf ? "複製して追加" : "支払いを追加";
    $("fName").value = r ? r.name : ""; $("fDue").value = id && r ? r.due : "";
    $("fAmt").value = r && r.amount ? String(r.amount) : ""; $("fMemo").value = r ? r.memo : "";
    $("fRepeat").checked = r ? r.repeat : false; $("fPaid").checked = id && r ? r.paid : false;
    kind = r ? r.kind : ""; way = r ? r.way : "";
    kindF.fc.close(); wayF.fc.close(); kindF.draw(); wayF.draw();
    $("fDel").hidden = $("fDup").hidden = !id;
    clearErr();
    $("dlg").showModal();
    if (copyOf) $("fDue").focus(); else if (!id) $("fName").focus();
  }
  $("fCancel").addEventListener("click", () => $("dlg").close());
  $("form").addEventListener("submit", e => {
    e.preventDefault();
    const name = str($("fName").value, 30);
    if (!name) return fail("fName", "なにの支払いかを入れてください（例：自動車税）。");
    if (!okDate($("fDue").value)) return fail("fDue", "期限の日を選んでください。");
    const av = $("fAmt").value.trim();
    const amount = av ? parseYen(av) : 0;
    if (av && !amount) return fail("fAmt", "金額を数字で入れてください（例：36000）。わからなければ空のままで。");
    const old = fId ? st.items.find(x => x.id === fId) : null;
    const snap = snapshot();
    const paid = $("fPaid").checked;
    const rec = cleanItem({ id: fId || uid(), name, kind, amount, due: $("fDue").value, way, repeat: $("fRepeat").checked, memo: $("fMemo").value, paid, paidOn: paid ? (old && old.paid ? old.paidOn : today) : "", from: old ? old.from : "", added: old ? old.added : Date.now(), sample: old ? old.sample : false });
    if (old) st.items[st.items.indexOf(old)] = rec; else st.items.push(rec);
    let made = null;
    if (rec.paid && rec.repeat && !hasNext(rec) && !(old && old.paid)) made = copyNext(rec);
    save(); flashId = rec.id; $("dlg").close();
    render();
    toast((old ? "直しました。" : `「${name}」を追加しました（${countdown(rec.due)}）。`) + (made ? "来年の分も作りました。" : ""), () => { restore(snap); render(); });
  });
  $("fDup").addEventListener("click", () => {
    const r = st.items.find(x => x.id === fId); if (!r) return;
    $("dlg").close(); openForm(null, r);
  });
  $("fDel").addEventListener("click", () => {
    const r = st.items.find(x => x.id === fId); if (!r) return;
    const snap = snapshot(); st.items = st.items.filter(x => x !== r); save(); $("dlg").close(); render();
    toast(`「${r.name}」を消しました。`, () => { restore(snap); render(); });
  });
  $("addBtn").addEventListener("click", () => openForm());
  $("firstBtn").addEventListener("click", () => openForm());

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot(); const base = Date.now();
    const occ = (m, d) => { let s = `${today.slice(0, 4)}-${pad(m)}-${pad(d)}`; if (s < today) s = nextYear(s); return s; };
    [
      { name: "固定資産税（第4期）", kind: "税金", amount: 24800, due: occ(2, 28), way: "コンビニ", repeat: true, memo: "納付書は青いファイル" },
      { name: "自動車税", kind: "税金", amount: 36000, due: occ(5, 31), way: "スマホ決済", repeat: true },
      { name: "学資保険（年払い）", kind: "保険料", amount: 120000, due: addDays(today, 9), way: "口座振替", repeat: true, memo: "前の日までに口座に入れておく" },
      { name: "町内会費", kind: "会費", amount: 3600, due: addDays(today, 20), repeat: false },
      { name: "動画サービス（年額）", kind: "年払いのサブスク", amount: 5900, due: addDays(today, -12), way: "クレジットカード", repeat: true, paid: true, paidOn: addDays(today, -12) }
    ].forEach((x, i) => st.items.push(cleanItem({ ...x, id: uid(), added: base + i, sample: true })));
    st.items.filter(x => x.sample && x.paid && x.repeat && !hasNext(x)).forEach(copyNext);
    save(); render();
    toast("例を追加しました。行を押すと直せます。", () => { restore(snap); render(); });
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot(); st.items = st.items.filter(x => !x.sample); save(); render();
    toast("例を消しました。", () => { restore(snap); render(); });
  });

  // ---------- カレンダー用ファイル ----------
  const icsEsc = s => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  function fold(line) {
    const enc = new TextEncoder(); const out = []; let cur = "", n = 0;
    for (const ch of line) { const b = enc.encode(ch).length; if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ""; n = 0; } cur += ch; n += b; }
    out.push(cur); return out.join("\r\n ");
  }
  $("icsBtn").addEventListener("click", () => {
    const xs = unpaid().filter(x => x.due >= today);
    if (!xs.length) { $("toolMsg").textContent = "これからの支払いがありません。"; return; }
    const stampNow = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//UBUGOE Lab//harai//JA", "CALSCALE:GREGORIAN"];
    xs.forEach(x => {
      const d = x.due.replace(/-/g, ""), d2 = addDays(x.due, 1).replace(/-/g, "");
      lines.push("BEGIN:VEVENT", `UID:${x.id}-${d}@harai.lab.ubugoe.jp`, `DTSTAMP:${stampNow}`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${d2}`,
        `SUMMARY:${icsEsc(`支払い期限：${x.name}（${amt(x)}）`)}`);
      const desc = [x.kind, x.way, x.memo].filter(Boolean).join(" / ");
      if (desc) lines.push(`DESCRIPTION:${icsEsc(desc)}`);
      lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEsc(`${x.name}の期限まであと3日`)}`, "TRIGGER:-P3D", "END:VALARM", "END:VEVENT");
    });
    lines.push("END:VCALENDAR");
    const blob = new Blob([lines.map(fold).join("\r\n") + "\r\n"], { type: "text/calendar" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `harai-${today}.ics`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("toolMsg").textContent = `これからの支払い${xs.length}件を、カレンダー用のファイルにしました。開くとカレンダーのアプリに入ります（期限の3日前に知らせる設定つき）。`;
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
    const blob = new Blob([JSON.stringify({ app: "harai", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `harai-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "harai") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.items.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    const n = data.items.length;
    if (st.items.length && !confirm(`今の記録を、ファイルの${n}件と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && typeof custom === "object") {
      const c = {};
      ["kind", "way"].forEach(k => { if (Array.isArray(custom[k])) c[k] = custom[k].filter(v => typeof v === "string").slice(0, 60); });
      try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {}
    }
    render();
    $("moveMsg").textContent = `${n}件を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} render(); });
  });

  render();
})();
