// 幹事帳 — 会ごとに、候補日の出欠（○△×）、会費の集金、お店の候補と決定、連絡文（コピー用）をまとめる。サーバーは使わない。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-kanjichou-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const isYmd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(parseYmd(s)) === s;
  const isHm = s => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  const WD = "日月火水木金土";
  const md = s => { const d = parseYmd(s); return `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`; };
  const shortMd = s => { const d = parseYmd(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const today = ymd(new Date());
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const yen = n => `${n.toLocaleString("ja-JP")}円`;
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const norm = s => String(s || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  function parseYen(s) {
    const t = String(s || "").normalize("NFKC").replace(/[,，、\s円¥￥]/g, "");
    if (!/^\d+$/.test(t)) return null;
    const n = Number(t); return n > 0 && n <= 999999 ? n : null;
  }
  const KINDS = ["忘年会", "新年会", "歓迎会", "送別会", "打ち上げ", "同窓会", "飲み会"];
  const MARKS = { o: "○", m: "△", x: "×" };
  const MARK_WORD = { o: "参加", m: "たぶん", x: "不参加", "": "未回答" };
  const NEXT = { "": "o", o: "m", m: "x", x: "" };

  // ---------- 保存 ----------
  function cleanEvent(e) {
    if (!e || typeof e !== "object") return null;
    const kind = str(e.kind, 20) || "飲み会";
    const members = (Array.isArray(e.members) ? e.members : []).slice(0, 100).map(m => m && typeof m === "object" ? { id: str(m.id, 24) || uid(), name: str(m.name, 20), paid: m.paid === true } : null).filter(m => m && m.name);
    const dates = (Array.isArray(e.dates) ? e.dates : []).slice(0, 30).map(d => d && typeof d === "object" && isYmd(d.date) ? { id: str(d.id, 24) || uid(), date: d.date, time: isHm(d.time) ? d.time : "" } : null).filter(Boolean);
    const venues = (Array.isArray(e.venues) ? e.venues : []).slice(0, 30).map(v => v && typeof v === "object" ? { id: str(v.id, 24) || uid(), name: str(v.name, 40), memo: str(v.memo, 80) } : null).filter(v => v && v.name);
    const ans = {};
    const mids = new Set(members.map(m => m.id)), dids = new Set(dates.map(d => d.id));
    if (e.ans && typeof e.ans === "object") Object.keys(e.ans).forEach(mid => {
      if (!mids.has(mid) || !e.ans[mid] || typeof e.ans[mid] !== "object") return;
      Object.keys(e.ans[mid]).forEach(did => { const v = e.ans[mid][did]; if (dids.has(did) && MARKS[v]) { (ans[mid] = ans[mid] || {})[did] = v; } });
    });
    const fee = Number.isInteger(e.fee) && e.fee > 0 && e.fee <= 999999 ? e.fee : 0;
    return { id: str(e.id, 24) || uid(), kind, title: str(e.title, 30), members, dates, venues, ans,
      decided: dids.has(e.decided) ? e.decided : "", venue: venues.some(v => v.id === e.venue) ? e.venue : "",
      fee, deadline: isYmd(e.deadline) ? e.deadline : "", sample: e.sample === true };
  }
  function clean(raw) {
    if (!raw || !Array.isArray(raw.events)) return null;
    const events = raw.events.slice(0, 50).map(cleanEvent).filter(Boolean);
    const cur = events.some(e => e.id === raw.cur) ? raw.cur : (events[0] ? events[0].id : "");
    const tab = ["att", "fee", "ven", "msg"].includes(raw.tab) ? raw.tab : "att";
    return { v: 1, events, cur, tab };
  }
  let st = null;
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { st = null; }
  if (!st) st = { v: 1, events: [], cur: "", tab: "att" };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)); save(); };
  const ev = () => st.events.find(e => e.id === st.cur) || null;
  const title = e => e.title || e.kind;
  const ansOf = (e, mid, did) => (e.ans[mid] && e.ans[mid][did]) || "";
  const dateLabel = d => md(d.date) + (d.time ? ` ${d.time}〜` : "");

  function counts(e, d) {
    const c = { o: 0, m: 0, x: 0, n: 0 };
    e.members.forEach(m => { const a = ansOf(e, m.id, d.id); if (a) c[a]++; else c.n++; });
    return c;
  }
  function bestDates(e) {
    if (!e.dates.length || !e.members.length) return [];
    const sc = e.dates.map(d => ({ d, c: counts(e, d) }));
    const top = Math.max(...sc.map(s => s.c.o * 10 + s.c.m));
    if (top <= 0) return [];
    return sc.filter(s => s.c.o * 10 + s.c.m === top);
  }
  // 参加する人：決めた日に○の人。日が決まっていなければ全員。
  function goers(e) {
    if (!e.decided) return e.members.slice();
    return e.members.filter(m => ansOf(e, m.id, e.decided) === "o");
  }

  // ---------- 表示 ----------
  function render() {
    const e = ev();
    $("empty").hidden = !!e; $("event").hidden = !e; $("delEvent").hidden = !e;
    $("sampleBar").hidden = !st.events.some(x => x.sample);
    if (!e) return;
    const sel = $("evSel");
    sel.replaceChildren(...st.events.map(x => { const o = el("option", null, title(x)); o.value = x.id; return o; }));
    sel.value = e.id;
    $("evSel").parentElement.hidden = st.events.length < 2;
    $("evKind").textContent = e.title && e.title !== e.kind ? e.kind : "";
    $("evKind").hidden = !$("evKind").textContent;
    $("evTitle").textContent = title(e);
    const dd = e.dates.find(d => d.id === e.decided);
    const vv = e.venues.find(v => v.id === e.venue);
    setFact("factDate", dd ? dateLabel(dd) : "");
    setFact("factVenue", vv ? vv.name : "");
    setFact("factFee", e.fee ? yen(e.fee) : "");
    renderTabs(); renderGrid(e); renderFee(e); renderVenues(e); renderMsg(e); renderPicks(e);
  }
  function setFact(id, v) { const n = $(id); n.textContent = v || "まだ"; n.classList.toggle("yet", !v); }

  function renderTabs() {
    ["att", "fee", "ven", "msg"].forEach(t => {
      const on = st.tab === t;
      $("tab-" + t).setAttribute("aria-selected", String(on)); $("tab-" + t).tabIndex = on ? 0 : -1;
      $("pane-" + t).hidden = !on;
    });
  }
  const TABS = ["att", "fee", "ven", "msg"];
  TABS.forEach((t, i) => {
    $("tab-" + t).addEventListener("click", () => { st.tab = t; save(); renderTabs(); });
    $("tab-" + t).addEventListener("keydown", k => {
      if (k.key !== "ArrowRight" && k.key !== "ArrowLeft") return;
      k.preventDefault();
      const n = TABS[(i + (k.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length];
      st.tab = n; save(); renderTabs(); $("tab-" + n).focus();
    });
  });

  function renderGrid(e) {
    const g = $("grid");
    const has = e.members.length && e.dates.length;
    $("attHint").textContent = !e.dates.length && !e.members.length ? "下で、参加する人と候補日を入れると、出欠の表ができます。"
      : !e.dates.length ? "候補日を入れると、表に列が増えます。" : !e.members.length ? "参加する人を入れると、表に行が増えます。"
      : "マスをたたくと ○ → △ → × → 空 の順に変わります。";
    $("gridWrap").hidden = !(e.members.length || e.dates.length);
    const best = new Set(bestDates(e).map(s => s.d.id));
    const dates = e.dates.slice().sort((a, b) => (a.date + a.time) < (b.date + b.time) ? -1 : 1);
    const thead = el("thead"), hr = el("tr");
    hr.append(el("th", "corner", "名前"));
    dates.forEach(d => {
      const th = el("th", "dh" + (best.has(d.id) ? " top" : "") + (e.decided === d.id ? " fixed" : ""));
      th.scope = "col";
      const dt = parseYmd(d.date);
      th.append(el("span", "dh-wd" + (dt.getDay() === 0 ? " sun" : dt.getDay() === 6 ? " sat" : ""), WD[dt.getDay()]), el("b", null, shortMd(d.date)), el("span", "dh-t", d.time || "時刻なし"));
      const x = el("button", "cell-del", "×"); x.type = "button"; x.setAttribute("aria-label", `${md(d.date)}を候補から外す`);
      x.addEventListener("click", () => removeDate(d.id));
      th.append(x);
      hr.append(th);
    });
    thead.append(hr);
    const tb = el("tbody");
    e.members.forEach(m => {
      const tr = el("tr"), th = el("th", "mh"); th.scope = "row";
      const nm = el("span", "mh-n", m.name);
      const x = el("button", "cell-del", "×"); x.type = "button"; x.setAttribute("aria-label", `${m.name}さんを外す`);
      x.addEventListener("click", () => removeMember(m.id));
      const inner = el("div", "mh-in"); inner.append(nm, x); th.append(inner); tr.append(th);
      dates.forEach(d => {
        const td = el("td", e.decided === d.id ? "fixed" : "");
        const a = ansOf(e, m.id, d.id);
        const b = el("button", "mark m-" + (a || "n"), MARKS[a] || ""); b.type = "button";
        b.setAttribute("aria-label", `${m.name}さん、${md(d.date)}：${MARK_WORD[a]}`);
        b.addEventListener("click", () => {
          const nx = NEXT[a];
          if (!e.ans[m.id]) e.ans[m.id] = {};
          if (nx) e.ans[m.id][d.id] = nx; else delete e.ans[m.id][d.id];
          save(); render();
          const again = document.querySelector(`[data-cell="${m.id}|${d.id}"]`); if (again) again.focus();
        });
        b.dataset.cell = m.id + "|" + d.id;
        td.append(b); tr.append(td);
      });
      tb.append(tr);
    });
    const tf = el("tfoot");
    if (has) {
      const fr = el("tr"); fr.append(el("th", "corner small", "集計"));
      dates.forEach(d => {
        const c = counts(e, d), td = el("td", "sum" + (e.decided === d.id ? " fixed" : ""));
        td.append(el("span", "sum-n", `○${c.o} △${c.m}`));
        const b = el("button", "pick-d", e.decided === d.id ? "決定" : "決める"); b.type = "button";
        b.setAttribute("aria-pressed", String(e.decided === d.id));
        b.setAttribute("aria-label", e.decided === d.id ? `${md(d.date)}に決定済み。押すと取り消し` : `${md(d.date)}に決める`);
        b.addEventListener("click", () => {
          const snap = snapshot();
          e.decided = e.decided === d.id ? "" : d.id; save(); render();
          toast(e.decided ? `${md(d.date)}に決めました。` : "日にちの決定を取り消しました。", () => { restore(snap); render(); });
        });
        td.append(b); fr.append(td);
      });
      tf.append(fr);
    }
    g.replaceChildren(thead, tb, tf);
    const bs = bestDates(e);
    const p = $("best");
    if (!has) p.textContent = "";
    else if (e.decided) { const d = e.dates.find(x => x.id === e.decided); const c = counts(e, d); p.textContent = `${md(d.date)}に決定。参加${c.o}人${c.m ? `、たぶん${c.m}人` : ""}${c.n ? `、未回答${c.n}人` : ""}。`; }
    else if (!bs.length) p.textContent = "出欠が入ると、集まりやすい日がわかります。";
    else { const c = bs[0].c; p.textContent = `いちばん集まりやすいのは ${bs.map(s => md(s.d.date)).join("・")}（○${c.o}${c.m ? `・△${c.m}` : ""}）。`; }
  }

  function removeMember(id) {
    const e = ev(); const m = e.members.find(x => x.id === id); if (!m) return;
    const snap = snapshot();
    e.members = e.members.filter(x => x.id !== id); delete e.ans[id]; save(); render();
    toast(`${m.name}さんを外しました。`, () => { restore(snap); render(); });
  }
  function removeDate(id) {
    const e = ev(); const d = e.dates.find(x => x.id === id); if (!d) return;
    const snap = snapshot();
    e.dates = e.dates.filter(x => x.id !== id);
    Object.keys(e.ans).forEach(mid => { delete e.ans[mid][id]; });
    if (e.decided === id) e.decided = "";
    save(); render();
    toast(`${md(d.date)}を候補から外しました。`, () => { restore(snap); render(); });
  }

  $("memForm").addEventListener("submit", x => {
    x.preventDefault();
    const e = ev(); const inp = $("memIn");
    const names = String(inp.value).split(/[、,，\n]|\s{2,}|　/).map(s => str(s, 20)).filter(Boolean);
    if (!names.length) return fieldErr("memIn", "memErr", "名前を入れてください（例：佐藤）。");
    const have = new Set(e.members.map(m => norm(m.name)));
    const fresh = []; names.forEach(n => { if (!have.has(norm(n))) { have.add(norm(n)); fresh.push(n); } });
    if (!fresh.length) return fieldErr("memIn", "memErr", "その名前はもう入っています。同じ名字の人は「佐藤（営業）」のように分けてください。");
    if (e.members.length + fresh.length > 100) return fieldErr("memIn", "memErr", "1つの会に入れられるのは100人までです。");
    fresh.forEach(n => e.members.push({ id: uid(), name: n, paid: false }));
    inp.value = ""; save(); render();
    $("memErr").textContent = fresh.length < names.length ? `${fresh.length}人を足しました（同じ名前は1人にしました）。` : "";
    inp.focus();
  });
  $("dateForm").addEventListener("submit", x => {
    x.preventDefault();
    const e = ev(); const d = $("dateIn").value, t = $("timeIn").value;
    if (!isYmd(d)) return fieldErr("dateIn", "dateErr", "日にちを選んでください。");
    if (t && !isHm(t)) return fieldErr("timeIn", "dateErr", "時刻は「19:00」の形で入れてください。");
    if (e.dates.some(z => z.date === d && z.time === t)) return fieldErr("dateIn", "dateErr", "同じ日時がもう入っています。");
    if (e.dates.length >= 30) return fieldErr("dateIn", "dateErr", "候補日は30日までです。");
    e.dates.push({ id: uid(), date: d, time: t }); save(); render();
    $("dateErr").textContent = "";
    $("dateIn").value = addDays(d, 1); $("dateIn").focus();
  });
  function fieldErr(inId, errId, msg) { $(errId).textContent = msg; $(inId).setAttribute("aria-invalid", "true"); $(inId).focus(); }
  ["memIn", "dateIn", "timeIn", "feeIn", "venIn", "evName"].forEach(id => $(id).addEventListener("input", () => {
    $(id).removeAttribute("aria-invalid");
    const err = { memIn: "memErr", dateIn: "dateErr", timeIn: "dateErr", feeIn: "feeErr", venIn: "venErr", evName: "evErr" }[id];
    $(err).textContent = "";
  }));

  // ---------- 会費 ----------
  function renderFee(e) {
    if (document.activeElement !== $("feeIn")) $("feeIn").value = e.fee ? String(e.fee) : "";
    const go = goers(e), goIds = new Set(go.map(m => m.id));
    const paidGo = go.filter(m => m.paid);
    $("meter").hidden = !e.members.length;
    $("paidSum").textContent = e.fee ? yen(paidGo.length * e.fee) : `${paidGo.length}人`;
    $("paidOf").textContent = e.fee ? ` / ${yen(go.length * e.fee)}` : ` / ${go.length}人`;
    $("paidSub").textContent = !go.length ? "参加する人がまだいません。" : paidGo.length === go.length ? `${go.length}人全員から集まりました。` : `集金済み ${paidGo.length}人・まだ ${go.length - paidGo.length}人`;
    $("barIn").style.width = go.length ? `${Math.round(paidGo.length / go.length * 100)}%` : "0%";
    $("feeHint").textContent = !e.members.length ? "出欠の画面で参加する人を入れると、ここに集金の表が出ます。"
      : e.decided ? "決めた日に○の人を、参加する人として数えています。" : "日にちが決まるまでは、全員を数えています。";
    const list = e.members.filter(m => goIds.has(m.id) || m.paid).sort((a, b) => goIds.has(b.id) - goIds.has(a.id));
    const others = e.members.filter(m => !goIds.has(m.id) && !m.paid);
    const items = list.map(m => {
      const li = el("li", m.paid ? "paid" : "");
      const lab = el("label", "pay");
      const c = el("input"); c.type = "checkbox"; c.checked = m.paid;
      c.addEventListener("change", () => { m.paid = c.checked; save(); render(); });
      lab.append(c, el("span", "pay-n", m.name), el("span", "pay-s", m.paid ? "集金済み" : goIds.has(m.id) ? "まだ" : "参加しない・集金済み"));
      li.append(lab); return li;
    });
    if (others.length) { const li = el("li", "others"); li.append(el("span", null, `参加しない・未定：${others.map(m => m.name).join("、")}`)); items.push(li); }
    $("payList").replaceChildren(...items);
  }
  $("feeForm").addEventListener("submit", x => {
    x.preventDefault();
    const e = ev(); const v = $("feeIn").value.trim();
    const snap = snapshot();
    if (!v) { e.fee = 0; save(); render(); toast("会費を消しました。", () => { restore(snap); render(); }); return; }
    const n = parseYen(v);
    if (!n) return fieldErr("feeIn", "feeErr", "金額を数字で入れてください（例：5000）。");
    e.fee = n; save(); $("feeIn").blur(); render();
    toast(`会費を${yen(n)}にしました。`, () => { restore(snap); render(); });
  });

  // ---------- お店 ----------
  function renderVenues(e) {
    $("venEmpty").hidden = e.venues.length > 0;
    $("venList").replaceChildren(...e.venues.map(v => {
      const on = e.venue === v.id;
      const li = el("li", "ven" + (on ? " on" : ""));
      const tx = el("div", "ven-tx");
      if (on) tx.append(el("span", "ven-badge", "決定"));
      tx.append(el("b", null, v.name));
      if (v.memo) tx.append(el("span", "ven-memo", v.memo));
      const acts = el("div", "ven-acts");
      const b = el("button", "btn small" + (on ? " ghost" : ""), on ? "取り消す" : "ここに決める"); b.type = "button";
      b.addEventListener("click", () => {
        const snap = snapshot(); e.venue = on ? "" : v.id; save(); render();
        toast(on ? "お店の決定を取り消しました。" : `${v.name}に決めました。`, () => { restore(snap); render(); });
      });
      const d = el("button", "icon-del", "×"); d.type = "button"; d.setAttribute("aria-label", `${v.name}を候補から外す`);
      d.addEventListener("click", () => {
        const snap = snapshot(); e.venues = e.venues.filter(z => z.id !== v.id); if (e.venue === v.id) e.venue = ""; save(); render();
        toast(`${v.name}を候補から外しました。`, () => { restore(snap); render(); });
      });
      acts.append(b, d); li.append(tx, acts); return li;
    }));
  }
  $("venForm").addEventListener("submit", x => {
    x.preventDefault();
    const e = ev(); const name = str($("venIn").value, 40);
    if (!name) return fieldErr("venIn", "venErr", "お店の名前を入れてください。");
    if (e.venues.some(v => norm(v.name) === norm(name))) return fieldErr("venIn", "venErr", "そのお店はもう候補にあります。");
    if (e.venues.length >= 30) return fieldErr("venIn", "venErr", "候補は30件までです。");
    e.venues.push({ id: uid(), name, memo: str($("venMemo").value, 80) });
    $("venIn").value = ""; $("venMemo").value = ""; save(); render(); $("venIn").focus();
  });

  // ---------- 紹介枠（PICKS が空なら出さない） ----------
  function renderPicks(e) {
    const box = $("picks");
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const ok = p => { if (!p || typeof p !== "object" || typeof p.url !== "string" || typeof p.title !== "string" || !p.title.trim()) return false; if (!/^https:\/\//i.test(p.url)) return false; try { return new URL(p.url).protocol === "https:"; } catch (x) { return false; } };
    const list = e ? raw.filter(p => ok(p) && p.when === "幹事").slice(0, 3) : [];
    if (!list.length) { box.hidden = true; box.replaceChildren(); return; }
    const ul = el("ul", "pk-list");
    list.forEach(p => {
      const li = el("li"), a = el("a", "pk");
      a.href = p.url; a.target = "_blank"; a.rel = "sponsored nofollow noopener noreferrer";
      a.append(el("span", "pk-pr", "PR"), el("b", "pk-t", str(p.title, 60)));
      if (typeof p.note === "string" && p.note.trim()) a.append(el("span", "pk-note", str(p.note, 80)));
      if (typeof p.shop === "string" && p.shop.trim()) a.append(el("small", "pk-shop", str(p.shop, 20)));
      li.append(a); ul.append(li);
    });
    box.replaceChildren(el("h2", null, "あると便利なもの"), ul, el("p", "pk-fine", "リンクから買うと、運営に紹介料が入ることがあります。"));
    box.hidden = false;
  }

  // ---------- 連絡文 ----------
  const msgKind = () => (document.querySelector("input[name=mk]:checked") || {}).value || "ask";
  function makeMsg(e) {
    const k = msgKind(), t = title(e);
    const dates = e.dates.slice().sort((a, b) => (a.date + a.time) < (b.date + b.time) ? -1 : 1);
    const dd = e.dates.find(d => d.id === e.decided), vv = e.venues.find(v => v.id === e.venue);
    if (k === "ask") {
      const lines = [`【${t}】日にちのご相談`, "", `${t}の日にちを決めたいので、都合を教えてください。`, "", "候補日"];
      if (dates.length) dates.forEach((d, i) => lines.push(`${i + 1}. ${dateLabel(d)}`)); else lines.push("（候補日をここに書きます）");
      lines.push("", "行ける日に○、たぶん行ける日に△、行けない日に×で返事をください。");
      if (dates.length) lines.push(`例）${dates.slice(0, 3).map((d, i) => `${i + 1}${["○", "△", "×"][i]}`).join(" ")}`);
      if (e.deadline) lines.push("", `${md(e.deadline)}までに返事をもらえると助かります。`);
      lines.push("", "よろしくお願いします。");
      return lines.join("\n");
    }
    if (k === "info") {
      const n = dd ? counts(e, dd).o : 0;
      const lines = [`【${t}】のご案内`, "", `日時：${dd ? dateLabel(dd) : "未定"}`, `場所：${vv ? vv.name : "未定"}`];
      if (vv && vv.memo) lines.push(`　　　${vv.memo}`);
      lines.push(`会費：${e.fee ? yen(e.fee) : "未定"}`);
      if (dd && n) lines.push(`参加：${n}人`);
      lines.push("", "遅れるときや来られなくなったときは、幹事まで連絡をください。", "当日はよろしくお願いします。");
      return lines.join("\n");
    }
    const go = goers(e), yet = go.filter(m => !m.paid);
    const lines = [`【${t}】会費のお願い`, "", `会費は${e.fee ? `ひとり${yen(e.fee)}` : "（金額をここに書きます）"}です。`];
    if (yet.length) lines.push(`まだの方（${yet.length}人）：${yet.map(m => m.name + "さん").join("、")}`, "", "お手数ですが、幹事までお願いします。");
    else if (go.length) lines.push("全員から集まりました。ありがとうございました。");
    return lines.join("\n");
  }
  let lastMsg = "";
  function renderMsg(e, force) {
    $("deadF").hidden = msgKind() !== "ask";
    if (document.activeElement !== $("deadIn")) $("deadIn").value = e.deadline || "";
    const m = makeMsg(e);
    const out = $("msgOut");
    if (force || out.value === lastMsg || document.activeElement !== out) { out.value = m; }
    lastMsg = m;
  }
  document.querySelectorAll("input[name=mk]").forEach(r => r.addEventListener("change", () => { $("copyMsg").textContent = ""; renderMsg(ev(), true); }));
  $("deadIn").addEventListener("change", () => { const e = ev(); const v = $("deadIn").value; e.deadline = isYmd(v) ? v : ""; save(); renderMsg(e, true); });
  $("resetMsg").addEventListener("click", () => { renderMsg(ev(), true); $("copyMsg").textContent = "最新の内容で作り直しました。"; });
  $("copyBtn").addEventListener("click", async () => {
    const out = $("msgOut"), msg = $("copyMsg");
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(out.value);
      else { out.focus(); out.select(); if (!document.execCommand("copy")) throw 0; }
      msg.textContent = "コピーしました。LINE やメールに貼り付けて送れます。";
    } catch (x) {
      out.focus(); out.select();
      msg.textContent = "コピーできませんでした。文を長押しして選んでください。";
    }
  });

  // ---------- 会をつくる・名前を変える ----------
  let kindSel = KINDS[0], editing = false;
  const kindFc = window.FreeChoice({
    key: CK, set: "kind", label: "会の種類", max: 20, placeholder: "歓送迎会",
    builtins: () => KINDS.map(k => ({ value: k, label: k })),
    onChange: () => renderKinds(),
    onPick: v => { kindSel = v; renderKinds(); $("evErr").textContent = ""; }
  });
  function renderKinds() {
    const chip = v => {
      const l = el("label"); const r = el("input"); r.type = "radio"; r.name = "kind"; r.value = v; r.checked = v === kindSel;
      r.addEventListener("change", () => { kindSel = v; });
      l.append(r, el("span", null, v)); return l;
    };
    const own = kindFc.values();
    const nodes = KINDS.map(chip);
    own.forEach(v => nodes.push(kindFc.wrap(chip(v), v)));
    if (kindSel && !KINDS.includes(kindSel) && !own.includes(kindSel)) nodes.push(chip(kindSel));
    $("kindChips").replaceChildren(...nodes, kindFc.root);
  }
  function openEv(edit) {
    editing = edit;
    const e = ev();
    kindSel = edit && e ? e.kind : guessKind();
    $("evName").value = edit && e ? e.title : "";
    $("evDlgH").textContent = edit ? "会の名前を変える" : "会をつくる";
    $("evSave").textContent = edit ? "保存" : "つくる";
    $("evErr").textContent = ""; kindFc.close(); renderKinds();
    $("evDlg").showModal();
  }
  function guessKind() { const m = new Date().getMonth() + 1; return m === 1 ? "新年会" : m >= 3 && m <= 4 ? "歓迎会" : "忘年会"; }
  $("newBtn0").addEventListener("click", () => openEv(false));
  $("newBtn").addEventListener("click", () => openEv(false));
  $("evEdit").addEventListener("click", () => openEv(true));
  $("evCancel").addEventListener("click", () => $("evDlg").close());
  $("evForm").addEventListener("submit", x => {
    x.preventDefault();
    if (!kindSel) { $("evErr").textContent = "会の種類を選んでください。"; return; }
    if (st.events.length >= 50 && !editing) { $("evErr").textContent = "会は50件までです。使わない会を消してください。"; return; }
    const snap = snapshot();
    const t = str($("evName").value, 30);
    if (editing && ev()) { const e = ev(); e.kind = kindSel; e.title = t === kindSel ? "" : t; }
    else { const e = cleanEvent({ id: uid(), kind: kindSel, title: t === kindSel ? "" : t }); st.events.unshift(e); st.cur = e.id; st.tab = "att"; }
    save(); $("evDlg").close(); render();
    toast(editing ? "会の名前を変えました。" : `「${t || kindSel}」をつくりました。`, () => { restore(snap); render(); });
    if (!editing) $("memIn").focus();
  });
  $("evSel").addEventListener("change", () => { st.cur = $("evSel").value; save(); render(); });
  $("delEvent").addEventListener("click", () => {
    const e = ev(); if (!e) return;
    const snap = snapshot();
    st.events = st.events.filter(x => x.id !== e.id); st.cur = st.events[0] ? st.events[0].id : ""; save(); render();
    toast(`「${title(e)}」を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  function nextFri(from) { const d = parseYmd(from); while (d.getDay() !== 5) d.setDate(d.getDate() + 1); return ymd(d); }
  $("sampleBtn").addEventListener("click", () => {
    const f1 = nextFri(addDays(today, 10)), f2 = addDays(f1, 1), f3 = addDays(f1, 7);
    const names = ["佐藤", "鈴木", "高橋", "田中", "伊藤", "山本"];
    const ms = names.map((n, i) => ({ id: "s" + i, name: n, paid: i < 2 }));
    const ds = [{ id: "d1", date: f1, time: "19:00" }, { id: "d2", date: f2, time: "18:00" }, { id: "d3", date: f3, time: "19:00" }];
    const pat = ["omx", "oom", "xoo", "o o", "mox", "oo "];
    const ans = {};
    ms.forEach((m, i) => { ans[m.id] = {}; [...pat[i]].forEach((c, j) => { if (c !== " ") ans[m.id][ds[j].id] = c; }); });
    const e = cleanEvent({ id: uid(), kind: "忘年会", title: "営業二課 忘年会", members: ms, dates: ds, ans, fee: 5000, deadline: addDays(today, 5),
      venues: [{ id: "v1", name: "炉端 はなび 駅前店", memo: "飲み放題つき 4,500円・個室あり" }, { id: "v2", name: "中華 東園", memo: "円卓・10人まで" }], sample: true });
    st.events.unshift(e); st.cur = e.id; st.tab = "att"; save(); render();
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    st.events = st.events.filter(e => !e.sample); if (!ev()) st.cur = st.events[0] ? st.events[0].id : ""; save(); render();
    toast("例の会を消しました。", () => { restore(snap); render(); });
  });

  // ---------- 元に戻す ----------
  let undoFn = null, toastTimer = 0;
  function toast(msg, undo) {
    $("toastMsg").textContent = msg; undoFn = undo || null;
    $("toastUndo").hidden = !undo; $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $("toast").hidden = true; undoFn = null; }, 6000);
  }
  $("toastUndo").addEventListener("click", () => { if (undoFn) undoFn(); undoFn = null; $("toast").hidden = true; });

  // ---------- 引っ越し ----------
  const readCustom = () => { try { const o = JSON.parse(localStorage.getItem(CK) || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch (x) { return {}; } };
  $("expBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ app: "kanjichou", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `kanjichou-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "kanjichou") { data = clean(j.data); custom = j.custom; } } catch (x) { data = null; }
    if (!data || !data.events.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.events.length && !confirm(`今の記録を、ファイルの${data.events.length}件の会と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && Array.isArray(custom.kind)) { try { localStorage.setItem(CK, JSON.stringify({ kind: custom.kind.filter(v => typeof v === "string").slice(0, 60) })); } catch (x) {} }
    renderKinds(); render();
    $("moveMsg").textContent = `${data.events.length}件の会を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (x) {} renderKinds(); render(); });
  });

  renderKinds();
  render();
})();
