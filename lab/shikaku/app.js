// 資格の勉強計画 — 試験日・教材の量・1日に使える時間から、毎日の量を逆算する。遅れたら残りの日で組み直す。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-shikaku-v1";
  const CK = KEY + ".custom";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const isYmd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(parseYmd(s)) === s;
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const days = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);
  const WD = "日月火水木金土";
  const fullDate = s => { const d = parseYmd(s); return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`; };
  const md = s => { const d = parseYmd(s); return `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`; };
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const num = s => { const t = String(s).normalize("NFKC").replace(/[,，\s]/g, ""); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; };
  const intIn = (v, lo, hi) => typeof v === "number" && isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : null;
  const fmt = n => Math.round(n).toLocaleString("ja-JP");
  const minText = m => { m = Math.round(m); if (m < 60) return `${m}分`; const h = Math.floor(m / 60), r = m % 60; return r ? `${h}時間${r}分` : `${h}時間`; };
  let today = ymd(new Date());

  const UNITS = ["ページ", "章", "問", "回", "講義", "単元"];
  const SUGG = ["日商簿記3級", "日商簿記2級", "FP3級", "FP2級", "宅建士", "ITパスポート", "基本情報技術者", "TOEIC", "英検2級", "秘書検定2級"];

  // ---------- 保存 ----------
  function cleanMat(m) {
    if (!m || typeof m !== "object") return null;
    const name = str(m.name, 24); if (!name) return null;
    const total = intIn(m.total, 1, 99999); if (total == null) return null;
    const done = intIn(m.done, 0, total) || 0;
    const mpu = typeof m.mpu === "number" && isFinite(m.mpu) && m.mpu > 0 && m.mpu <= 600 ? Math.round(m.mpu * 10) / 10 : null;
    return { id: str(m.id, 24) || uid(), name, unit: str(m.unit, 20) || "ページ", total, done, mpu };
  }
  function cleanExam(e) {
    if (!e || typeof e !== "object") return null;
    const name = str(e.name, 24); if (!name || !isYmd(e.date)) return null;
    const mats = Array.isArray(e.mats) ? e.mats.slice(0, 20).map(cleanMat).filter(Boolean) : [];
    const rest = Array.isArray(e.rest) ? [...new Set(e.rest.filter(n => Number.isInteger(n) && n >= 0 && n <= 6))] : [];
    const mins = v => intIn(v, 0, 1440);
    const baseDone = {};
    const bd = e.baseDone && typeof e.baseDone === "object" ? e.baseDone : {};
    mats.forEach(m => { const v = intIn(bd[m.id], 0, m.total); baseDone[m.id] = v == null ? m.done : v; });
    const log = {};
    if (e.log && typeof e.log === "object") {
      Object.keys(e.log).filter(isYmd).sort().slice(-400).forEach(d => {
        const o = e.log[d]; if (!o || typeof o !== "object") return;
        const r = {}; mats.forEach(m => { const v = intIn(o[m.id], -99999, 99999); if (v) r[m.id] = v; });
        if (Object.keys(r).length) log[d] = r;
      });
    }
    return { id: str(e.id, 24) || uid(), name, date: e.date, rest, wk: mins(e.wk), we: mins(e.we), review: intIn(e.review, 0, 365) || 0,
      mats, base: isYmd(e.base) ? e.base : today, baseDone, log, sample: e.sample === true };
  }
  function clean(raw) {
    const exams = Array.isArray(raw && raw.exams) ? raw.exams.slice(0, 20).map(cleanExam).filter(Boolean) : [];
    const cur = raw && typeof raw.cur === "string" && exams.some(e => e.id === raw.cur) ? raw.cur : (exams[0] ? exams[0].id : "");
    return { exams, cur };
  }
  let st = { exams: [], cur: "" };
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast("保存できませんでした。ブラウザの設定で、サイトのデータの保存を許可してください。"); } }
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)); save(); };
  const curExam = () => st.exams.find(e => e.id === st.cur) || null;

  // ---------- 計画 ----------
  // その日に使える分（重み）。分の指定がなければ 1。勉強しない曜日は 0。
  function weight(e, s) {
    const dw = parseYmd(s).getDay();
    if (e.rest.includes(dw)) return 0;
    const wk = e.wk != null ? e.wk : e.we, we = e.we != null ? e.we : e.wk;
    if (wk == null) return 1;
    return dw === 0 || dw === 6 ? we : wk;
  }
  const lastDay = e => addDays(e.date, -1 - e.review);
  function sumW(e, from, to) { let w = 0; for (let d = from; d <= to; d = addDays(d, 1)) w += weight(e, d); return w; }
  const todayLog = (e, m) => (e.log[today] && e.log[today][m.id]) || 0;
  const startDone = (e, m) => Math.max(0, Math.min(m.total, m.done - todayLog(e, m)));
  // 計画の始まり（base）から d の終わりまでに、どこまで進んでいる予定か
  function ideal(e, m, d) {
    const b0 = e.baseDone[m.id] != null ? e.baseDone[m.id] : 0;
    const base = e.base > today ? today : e.base;
    if (d < base) return b0;
    const end = lastDay(e);
    if (d >= end) return m.total;
    const tot = sumW(e, base, end);
    if (tot <= 0) return m.total;
    return Math.min(m.total, Math.ceil(b0 + (m.total - b0) * sumW(e, base, d) / tot - 1e-9));
  }
  function replan(e) {
    e.base = today; e.baseDone = {};
    e.mats.forEach(m => { e.baseDone[m.id] = startDone(e, m); });
  }
  function plan(e) {
    const left = days(today, e.date);
    const end = lastDay(e);
    const studyDays = []; for (let d = today; d <= end; d = addDays(d, 1)) if (weight(e, d) > 0) studyDays.push(d);
    const rows = e.mats.map(m => {
      const s0 = startDone(e, m);
      const target = Math.max(s0, ideal(e, m, today));
      const y = addDays(today, -1);
      const shouldY = y >= (e.base > today ? today : e.base) ? ideal(e, m, y) : (e.baseDone[m.id] || 0);
      return { m, s0, target, quota: target - s0, todayDone: m.done - s0, behind: Math.max(0, shouldY - s0), ahead: Math.max(0, s0 - shouldY), shouldY };
    });
    let need = null, avail = null;
    if (e.mats.length && e.mats.every(m => m.mpu)) need = rows.reduce((a, r) => a + (r.m.total - r.s0) * r.m.mpu, 0);
    if (e.wk != null || e.we != null) avail = studyDays.reduce((a, d) => a + weight(e, d), 0);
    return { left, end, studyDays, rows, need, avail };
  }

  // ---------- 表示 ----------
  function renderTabs() {
    const nav = $("exams");
    nav.hidden = !st.exams.length;
    const sorted = [...st.exams].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    const nodes = sorted.map(e => {
      const b = el("button", "ex-t"); b.type = "button";
      b.setAttribute("aria-pressed", String(e.id === st.cur));
      const n = days(today, e.date);
      b.append(el("b", null, e.name), el("small", null, n > 0 ? `あと${n}日` : n === 0 ? "今日" : "終了"));
      b.addEventListener("click", () => { st.cur = e.id; save(); render(); });
      return b;
    });
    const add = el("button", "ex-t add", "＋ 試験"); add.type = "button";
    add.addEventListener("click", () => openExam(null));
    nav.replaceChildren(...nodes, add);
  }
  function renderCount(e, p) {
    $("exName").textContent = e.name;
    $("exDate").textContent = `試験日　${fullDate(e.date)}`;
    const left = $("exLeft"); left.replaceChildren();
    if (p.left > 0) left.append(el("small", null, "あと"), el("b", null, String(p.left)), el("small", null, "日"));
    else if (p.left === 0) left.append(el("b", "word", "今日"));
    else left.append(el("b", "word", "終了"));
    const meta = [];
    if (p.left > 0) meta.push(p.studyDays.length ? `勉強する日 ${p.studyDays.length}日` : "勉強する日が残っていません");
    if (e.review && p.left > 0) meta.push(`見直し ${e.review}日`);
    $("exMeta").textContent = meta.join("・");
  }
  function renderStatus(e, p) {
    const box = $("status"), t = $("statusTxt"), rb = $("replanBtn");
    box.className = "status"; rb.hidden = true;
    if (!e.mats.length) { t.textContent = "教材を入れると、今日の分と進み具合が出ます。"; return; }
    const allDone = e.mats.every(m => m.done >= m.total);
    if (p.left < 0) { box.classList.add("fin"); t.textContent = "試験日を過ぎました。お疲れさまでした。"; return; }
    if (p.left === 0) { box.classList.add("fin"); t.textContent = "今日が試験です。落ち着いていきましょう。"; return; }
    if (allDone) { box.classList.add("ok"); t.textContent = "教材はすべて終わりました。あとは見直しです。"; return; }
    if (!p.studyDays.length) { box.classList.add("late"); t.textContent = today > p.end && e.review ? "見直しの期間に入りました。残りの分は見直しの日に進めてください。" : "勉強する日が残っていません。試験日や勉強しない曜日を見直してください。"; return; }
    const late = p.rows.filter(r => r.behind > 0);
    if (late.length) {
      box.classList.add("late");
      t.textContent = "予定より遅れています：" + late.map(r => `${r.m.name} ${fmt(r.behind)}${r.m.unit}`).join("、") + "。";
      rb.hidden = false;
    } else if (p.rows.some(r => r.ahead > 0)) { box.classList.add("ok"); t.textContent = "予定より進んでいます。この調子です。"; }
    else { box.classList.add("ok"); t.textContent = "予定どおりです。"; }
    if (p.need != null && p.avail != null && p.need > p.avail) {
      t.textContent += ` 残りの教材に約${minText(p.need)}かかり、使える時間（${minText(p.avail)}）を超えています。`;
      box.classList.remove("ok"); box.classList.add("late"); rb.hidden = !late.length;
    }
  }
  function step(e, m, delta) {
    const nd = Math.max(0, Math.min(m.total, m.done + delta));
    const real = nd - m.done; if (!real) return;
    m.done = nd;
    const lg = e.log[today] || (e.log[today] = {});
    lg[m.id] = (lg[m.id] || 0) + real; if (!lg[m.id]) delete lg[m.id];
    if (!Object.keys(lg).length) delete e.log[today];
    save();
  }
  let flash = "";
  function renderToday(e, p) {
    $("todayDate").textContent = md(today);
    const list = $("todayList"), hint = $("todayHint"), tm = $("todayTime");
    $("todaySec").hidden = !e.mats.length || p.left <= 0;
    if ($("todaySec").hidden) return;
    const rest = weight(e, today) === 0 && today <= p.end;
    hint.hidden = true;
    if (rest) { hint.hidden = false; hint.textContent = "今日は勉強しない日です。進めた分は、ここで記録できます。"; }
    const items = p.rows.filter(r => r.s0 < r.m.total || r.todayDone > 0).map(r => {
      const m = r.m;
      const li = el("li", "td" + (r.m.done >= r.target && r.quota > 0 ? " met" : "") + (flash === m.id ? " flash" : ""));
      const head = el("div", "td-h");
      head.append(el("b", "td-n", m.name));
      const goal = el("p", "td-goal");
      if (r.quota > 0) {
        goal.append(el("span", "mark", `${fmt(r.target)}${m.unit}目まで`));
        goal.append(el("small", null, r.quota > 1 ? `（${fmt(r.s0 + 1)}〜${fmt(r.target)}、${fmt(r.quota)}${m.unit}）` : `（1${m.unit}）`));
      } else goal.append(el("span", null, rest ? "今日の予定はありません" : "今日の予定は済んでいます"));
      head.append(goal);
      const pr = el("p", "td-p");
      const doneToday = Math.max(0, r.todayDone);
      pr.textContent = r.quota > 0 ? `今日 ${fmt(doneToday)} / ${fmt(r.quota)}${m.unit}` + (m.done >= r.target ? "　達成" : "") : `今日 ${fmt(doneToday)}${m.unit}　いま ${fmt(m.done)}${m.unit}目`;
      const ctl = el("div", "td-c");
      const mk = (txt, d, label) => { const b = el("button", "st", txt); b.type = "button"; b.setAttribute("aria-label", label); b.addEventListener("click", () => { step(e, m, d); flash = m.id; render(); flash = ""; }); return b; };
      ctl.append(mk("−1", -1, `${m.name}を1${m.unit}戻す`), mk("+1", 1, `${m.name}を1${m.unit}進める`));
      if (r.quota > 0 && m.done < r.target) {
        const all = el("button", "btn small", "ここまで終えた"); all.type = "button";
        all.setAttribute("aria-label", `${m.name}を${fmt(r.target)}${m.unit}目まで終えた`);
        all.addEventListener("click", () => {
          const snap = snapshot(); step(e, m, r.target - m.done); flash = m.id; render(); flash = "";
          toast(`${m.name}を${fmt(r.target)}${m.unit}目まで進めました。`, () => { restore(snap); render(); });
        });
        ctl.append(all);
      }
      li.append(head, pr, ctl);
      return li;
    });
    list.replaceChildren(...items);
    if (!items.length) { hint.hidden = false; hint.textContent = "すべての教材が終わっています。"; }
    let mins = 0, ok = true;
    p.rows.forEach(r => { if (r.quota > 0) { if (r.m.mpu) mins += r.quota * r.m.mpu; else ok = false; } });
    const cap = weight(e, today);
    if (mins > 0 && ok) {
      tm.hidden = false;
      tm.textContent = `今日の目安 約${minText(mins)}` + ((e.wk != null || e.we != null) && cap > 0 ? `（使える時間 ${minText(cap)}）` : "");
    } else tm.hidden = true;
  }
  function renderMats(e, p) {
    $("matEmpty").hidden = !!e.mats.length;
    $("matLegend").hidden = !e.mats.length || p.left <= 0;
    $("matList").replaceChildren(...p.rows.map(r => {
      const m = r.m;
      const li = el("li", "mt");
      const b = el("button", "mt-b"); b.type = "button";
      b.setAttribute("aria-label", `${m.name}を直す`);
      const top = el("span", "mt-top");
      top.append(el("b", null, m.name), el("span", "mt-n", `${fmt(m.done)} / ${fmt(m.total)}${m.unit}`));
      const bar = el("span", "bar"); bar.setAttribute("aria-hidden", "true");
      const fill = el("span", "bar-f"); fill.style.width = `${Math.min(100, m.done / m.total * 100)}%`;
      bar.append(fill);
      if (p.left > 0 && r.shouldY < m.total) { const tk = el("span", "bar-t"); tk.style.left = `${Math.min(100, r.shouldY / m.total * 100)}%`; bar.append(tk); }
      const pct = Math.floor(m.done / m.total * 100);
      const sub = el("span", "mt-s", `${pct}%` + (m.mpu ? `・1${m.unit} ${m.mpu}分` : "") + (m.done >= m.total ? "・終わり" : ""));
      b.append(top, bar, sub);
      b.addEventListener("click", () => openMat(m));
      li.append(b); return li;
    }));
    // 勉強した日
    const box = $("daysBox");
    box.hidden = !e.mats.length;
    if (box.hidden) return;
    const start = addDays(today, -27);
    const cells = []; let n = 0;
    for (let d = start; d <= today; d = addDays(d, 1)) {
      const lg = e.log[d]; const did = lg && Object.values(lg).some(v => v > 0);
      if (did) n++;
      const c = el("span", "dc" + (did ? " on" : "") + (d === today ? " now" : "") + (weight(e, d) === 0 ? " off" : ""));
      c.title = md(d) + (did ? "　勉強した" : "");
      cells.push(c);
    }
    $("daysGrid").replaceChildren(...cells);
    $("daysGrid").setAttribute("aria-label", `この4週間で${n}日勉強しました`);
    $("daysN").textContent = `28日のうち ${n}日`;
  }
  function renderPicks(e) {
    const box = $("picks");
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const ok = p => { if (!p || typeof p !== "object" || typeof p.url !== "string" || typeof p.title !== "string" || !p.title.trim()) return false; if (!/^https:\/\//i.test(p.url)) return false; try { return new URL(p.url).protocol === "https:"; } catch (x) { return false; } };
    const match = p => { const w = same(p.when); return w === same("参考書") || (w.length >= 2 && same(e.name).includes(w)); };
    const list = e && e.mats.length ? raw.filter(p => ok(p) && typeof p.when === "string" && match(p)).slice(0, 3) : [];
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
    renderTabs();
    const e = curExam();
    $("empty").hidden = !!e;
    $("examView").hidden = !e;
    $("sampleBar").hidden = !st.exams.some(x => x.sample);
    if (!e) { renderPicks(null); return; }
    const p = plan(e);
    renderCount(e, p); renderStatus(e, p); renderToday(e, p); renderMats(e, p); renderPicks(e);
  }

  // ---------- 試験の追加・編集 ----------
  let editing = null;
  const restBoxes = [];
  for (let i = 0; i < 7; i++) {
    const dw = (i + 1) % 7; // 月曜はじまり
    const l = el("label", "wd"); const c = el("input"); c.type = "checkbox"; c.value = String(dw);
    l.append(c, el("span", null, WD[dw])); $("eRest").append(l); restBoxes.push(c);
  }
  SUGG.forEach(s => { const b = el("button", "sg", s); b.type = "button"; b.addEventListener("click", () => { $("eName").value = s; $("eName").focus(); }); $("eSugg").append(b); });
  function openExam(e) {
    editing = e;
    $("eH").textContent = e ? "試験の設定を直す" : "試験を追加";
    $("eName").value = e ? e.name : "";
    $("eDate").value = e ? e.date : "";
    $("eDate").min = addDays(today, 1);
    $("eWk").value = e && e.wk != null ? String(e.wk) : "";
    $("eWe").value = e && e.we != null ? String(e.we) : "";
    $("eRev").value = e && e.review ? String(e.review) : "";
    restBoxes.forEach(c => { c.checked = !!e && e.rest.includes(Number(c.value)); });
    $("eSugg").hidden = !!e;
    $("eErr").textContent = "";
    $("eSave").textContent = e ? "保存" : "次へ";
    $("eDlg").showModal();
    $("eName").focus();
  }
  function fail(errId, inputId, msg) { $(errId).textContent = msg; const i = $(inputId); if (i) { i.setAttribute("aria-invalid", "true"); i.focus(); } }
  ["eName", "eDate", "eWk", "eWe", "eRev", "mName", "mTotal", "mDone", "mMpu"].forEach(id => $(id).addEventListener("input", () => $(id).removeAttribute("aria-invalid")));
  $("eForm").addEventListener("submit", ev => {
    ev.preventDefault();
    const name = str($("eName").value, 24);
    if (!name) return fail("eErr", "eName", "資格や試験の名前を入れてください。");
    const date = $("eDate").value;
    if (!isYmd(date)) return fail("eErr", "eDate", "試験日を選んでください。");
    if (!editing && date <= today) return fail("eErr", "eDate", "明日以降の日付を選んでください。");
    const mins = id => { const v = $(id).value.trim(); if (!v) return null; const n = num(v); return isNaN(n) || n > 1440 ? NaN : Math.round(n); };
    const wk = mins("eWk"), we = mins("eWe");
    if (Number.isNaN(wk)) return fail("eErr", "eWk", "平日の時間は、分の数字で入れてください（例：60）。");
    if (Number.isNaN(we)) return fail("eErr", "eWe", "土日の時間は、分の数字で入れてください（例：120）。");
    const rv = $("eRev").value.trim(); const review = rv ? num(rv) : 0;
    if (isNaN(review) || review > 365 || review !== Math.floor(review)) return fail("eErr", "eRev", "見直しの日数は、0以上の整数で入れてください。");
    if (date > today && addDays(date, -1 - review) < today) return fail("eErr", "eRev", "見直しの日数が、試験日までの日数より多くなっています。");
    const rest = restBoxes.filter(c => c.checked).map(c => Number(c.value));
    if (rest.length === 7) return fail("eErr", null, "勉強する曜日を1つ以上残してください。");
    const snap = snapshot();
    if (editing) {
      Object.assign(editing, { name, date, wk, we, review, rest });
      replan(editing);
      save(); $("eDlg").close(); render();
      toast("設定を直して、残りの日で組み直しました。", () => { restore(snap); render(); });
    } else {
      const e = { id: uid(), name, date, wk, we, review, rest, mats: [], base: today, baseDone: {}, log: {}, sample: false };
      st.exams.push(e); st.cur = e.id; save(); $("eDlg").close(); render();
      openMat(null);
    }
  });
  $("eCancel").addEventListener("click", () => $("eDlg").close());
  $("firstExam").addEventListener("click", () => openExam(null));
  $("editExam").addEventListener("click", () => { const e = curExam(); if (e) openExam(e); });
  $("delExam").addEventListener("click", () => {
    const e = curExam(); if (!e) return;
    if (!confirm(`「${e.name}」の計画と記録を消しますか？`)) return;
    const snap = snapshot();
    st.exams = st.exams.filter(x => x.id !== e.id); st.cur = st.exams[0] ? st.exams[0].id : ""; save(); render();
    toast(`「${e.name}」を消しました。`, () => { restore(snap); render(); });
  });
  $("replanBtn").addEventListener("click", () => {
    const e = curExam(); if (!e) return;
    const snap = snapshot(); replan(e); save(); render();
    toast("残りの日で組み直しました。", () => { restore(snap); render(); });
  });

  // ---------- 教材 ----------
  let editMat = null, unitSel = "ページ";
  const unitFc = window.FreeChoice({
    key: CK, set: "unit", label: "単位", max: 10, placeholder: "動画",
    builtins: () => UNITS.map(u => ({ value: u, label: u })),
    onChange: () => renderUnits(),
    onPick: v => { unitSel = v; renderUnits(); }
  });
  function renderUnits() {
    const chip = v => {
      const l = el("label", "chip"); const r = el("input"); r.type = "radio"; r.name = "unit"; r.value = v; r.checked = v === unitSel;
      r.addEventListener("change", () => { unitSel = v; });
      l.append(r, el("span", null, v)); return l;
    };
    const own = unitFc.values();
    const nodes = UNITS.map(chip);
    own.forEach(v => nodes.push(unitFc.wrap(chip(v), v)));
    if (unitSel && !UNITS.includes(unitSel) && !own.includes(unitSel)) nodes.push(chip(unitSel));
    $("unitChips").replaceChildren(...nodes, unitFc.root);
  }
  function openMat(m) {
    editMat = m;
    $("mH").textContent = m ? "教材を直す" : "教材を追加";
    $("mName").value = m ? m.name : "";
    unitSel = m ? m.unit : "ページ"; unitFc.close(); renderUnits();
    $("mTotal").value = m ? String(m.total) : "";
    $("mDone").value = m ? String(m.done) : "";
    $("mMpu").value = m && m.mpu ? String(m.mpu) : "";
    $("mDel").hidden = !m;
    $("mErr").textContent = "";
    $("mDlg").showModal();
    $("mName").focus();
  }
  $("mForm").addEventListener("submit", ev => {
    ev.preventDefault();
    const e = curExam(); if (!e) return;
    const name = str($("mName").value, 24);
    if (!name) return fail("mErr", "mName", "教材の名前を入れてください。");
    const total = num($("mTotal").value);
    if (isNaN(total) || total < 1 || total > 99999 || total !== Math.floor(total)) return fail("mErr", "mTotal", "全部の量を、1以上の整数で入れてください。");
    const dv = $("mDone").value.trim(); const done = dv ? num(dv) : 0;
    if (isNaN(done) || done !== Math.floor(done)) return fail("mErr", "mDone", "終わった分は、0以上の整数で入れてください。");
    if (done > total) return fail("mErr", "mDone", "終わった分が、全部の量より多くなっています。");
    const mv = $("mMpu").value.trim(); const mpu = mv ? num(mv) : null;
    if (mv && (isNaN(mpu) || mpu <= 0 || mpu > 600)) return fail("mErr", "mMpu", "かかる時間は、分の数字で入れてください（例：4）。");
    const snap = snapshot();
    if (editMat) {
      const diff = done - editMat.done;
      Object.assign(editMat, { name, unit: unitSel, total, mpu: mpu == null ? null : Math.round(mpu * 10) / 10 });
      if (diff) step(e, editMat, diff);
      replan(e);
    } else {
      const m = { id: uid(), name, unit: unitSel, total, done, mpu: mpu == null ? null : Math.round(mpu * 10) / 10 };
      e.mats.push(m); replan(e);
    }
    save(); $("mDlg").close(); render();
    toast(editMat ? "教材を直して、残りの日で組み直しました。" : `「${name}」を入れました。今日の分を見てください。`, () => { restore(snap); render(); });
  });
  $("mCancel").addEventListener("click", () => $("mDlg").close());
  $("addMat").addEventListener("click", () => openMat(null));
  $("mDel").addEventListener("click", () => {
    const e = curExam(); if (!e || !editMat) return;
    const snap = snapshot(), nm = editMat.name;
    e.mats = e.mats.filter(m => m !== editMat); delete e.baseDone[editMat.id];
    save(); $("mDlg").close(); render();
    toast(`「${nm}」を消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const date = addDays(today, 70);
    const e = cleanExam({ id: uid(), name: "日商簿記3級", date, wk: 90, we: 150, review: 7, rest: [3], sample: true,
      mats: [{ id: "s1", name: "合格テキスト", unit: "ページ", total: 280, done: 36, mpu: 4 }, { id: "s2", name: "過去問題集", unit: "回", total: 12, done: 0, mpu: 60 }],
      base: addDays(today, -6), baseDone: { s1: 0, s2: 0 },
      log: { [addDays(today, -6)]: { s1: 8 }, [addDays(today, -5)]: { s1: 6 }, [addDays(today, -3)]: { s1: 10 }, [addDays(today, -2)]: { s1: 4 }, [addDays(today, -1)]: { s1: 8 } } });
    replan(e);
    st.exams.push(e); st.cur = e.id; save(); render();
  });
  $("clearSample").addEventListener("click", () => {
    const snap = snapshot();
    st.exams = st.exams.filter(e => !e.sample); st.cur = st.exams[0] ? st.exams[0].id : ""; save(); render();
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
    const blob = new Blob([JSON.stringify({ app: "shikaku", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `shikaku-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "shikaku") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.exams.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.exams.length && !confirm(`今の記録を、ファイルの${data.exams.length}件の試験と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && Array.isArray(custom.unit)) { try { localStorage.setItem(CK, JSON.stringify({ unit: custom.unit.filter(v => typeof v === "string").slice(0, 60) })); } catch (e) {} }
    unitFc.refresh(); renderUnits(); render();
    $("moveMsg").textContent = `${data.exams.length}件の試験を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} renderUnits(); render(); });
  });

  document.addEventListener("visibilitychange", () => { if (!document.hidden && ymd(new Date()) !== today) render(); });
  renderUnits();
  render();
})();
