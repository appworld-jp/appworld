// ポイント期限帳 — ポイント・クーポン・ギフト券の残りと期限を記録し、期限の近い順に並べる。カードの番号やパスワードは扱わない。
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "lab-point-v1";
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
  const fullDate = s => { const d = parseYmd(s); return (d.getFullYear() !== parseYmd(today).getFullYear() ? `${d.getFullYear()}年` : "") + md(s); };
  const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const same = s => String(s || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();

  const KINDS = ["ポイント", "期間限定ポイント", "クーポン", "ギフト券", "電子マネー", "マイル", "割引券"];
  const UNITS = ["pt", "円", "枚", "マイル", "回"];
  const UNIT_OF = { "ポイント": "pt", "期間限定ポイント": "pt", "クーポン": "枚", "ギフト券": "円", "電子マネー": "円", "マイル": "マイル", "割引券": "枚" };
  // カードの番号やコードらしい数字（8けた以上の続き）は受け付けない
  const looksLikeNumber = s => (String(s).normalize("NFKC").match(/\d[\d\s-]*\d/g) || []).some(m => m.replace(/\D/g, "").length >= 8);

  // ---------- 保存 ----------
  function cleanItem(r) {
    if (!r || typeof r !== "object") return null;
    const name = str(r.name, 30);
    if (!name || looksLikeNumber(name)) return null;
    const date = isYmd(r.date) ? r.date : "";
    const amt = typeof r.amt === "number" && isFinite(r.amt) && r.amt > 0 && r.amt <= 99999999 ? Math.round(r.amt * 100) / 100 : null;
    const note = looksLikeNumber(r.note) ? "" : str(r.note, 40);
    return { id: str(r.id, 24) || uid(), kind: str(r.kind, 20) || "ポイント", name, amt, unit: UNITS.includes(r.unit) ? r.unit : "pt",
      date, note, used: isYmd(r.used) ? r.used : "", sample: r.sample === true };
  }
  function clean(raw) {
    const items = Array.isArray(raw && raw.items) ? raw.items.slice(0, 500).map(cleanItem).filter(Boolean) : [];
    return { items };
  }
  let st = { items: [] };
  try { st = clean(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast("保存できませんでした。ブラウザの設定で、サイトのデータの保存を許可してください。"); } }
  const snapshot = () => JSON.stringify(st);
  const restore = s => { st = clean(JSON.parse(s)); save(); };

  // ---------- 表示 ----------
  let filter = "";
  const active = () => st.items.filter(r => !r.used);
  const left = r => r.date ? days(today, r.date) : Infinity;
  const byDate = (a, b) => left(a) - left(b) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const amtText = r => r.amt == null ? "" : `${r.amt.toLocaleString("ja-JP")}${r.unit}`;
  function leftText(r) {
    const n = left(r);
    if (n === Infinity) return { big: "なし", unit: "期限", label: "期限なし" };
    if (n < 0) return { big: String(-n), unit: "日過ぎ", label: `${-n}日前に期限が切れました` };
    if (n === 0) return { big: "今日", unit: "まで", label: "今日までです" };
    return { big: String(n), unit: "日", label: `あと${n}日` };
  }
  function tone(r) { const n = left(r); return n < 0 ? "gone" : n <= 7 ? "hot" : n <= 30 ? "warm" : n === Infinity ? "free" : "cool"; }

  function renderNext() {
    const list = active().filter(r => left(r) >= 0 && left(r) !== Infinity).sort(byDate);
    const r = list[0];
    $("next").hidden = !r;
    if (!r) return;
    const t = leftText(r);
    $("next").className = "next " + tone(r);
    $("nextDays").textContent = t.big; $("nextUnit").textContent = t.unit;
    $("nextName").textContent = r.name;
    $("nextSub").textContent = [fullDate(r.date) + "まで", amtText(r)].filter(Boolean).join("・");
    $("nextUse").onclick = () => useItem(r.id);
    $("nextUse").setAttribute("aria-label", `「${r.name}」を使った`);
  }
  function renderSum() {
    const a = active().filter(r => left(r) >= 0);
    $("sum").hidden = !a.length;
    $("sum7").textContent = `${a.filter(r => left(r) <= 7).length}件`;
    $("sum30").textContent = `${a.filter(r => left(r) <= 30).length}件`;
    $("sumAll").textContent = `${a.length}件`;
  }
  function renderTabs() {
    const kinds = [...new Set(active().map(r => r.kind))];
    const box = $("kindTabs");
    if (kinds.length < 2) { box.hidden = true; filter = ""; box.replaceChildren(); return; }
    if (filter && !kinds.includes(filter)) filter = "";
    const ordered = KINDS.filter(k => kinds.includes(k)).concat(kinds.filter(k => !KINDS.includes(k)));
    box.hidden = false;
    box.replaceChildren(...["", ...ordered].map(k => {
      const b = el("button", "tab", k || "すべて"); b.type = "button";
      b.setAttribute("aria-pressed", String(filter === k));
      b.addEventListener("click", () => { filter = k; render(); });
      return b;
    }));
  }
  function ticket(r) {
    const li = el("li", "tk " + tone(r));
    if (r.id === flashId) li.classList.add("flash");
    const t = leftText(r);
    const stub = el("div", "tk-stub");
    stub.append(el("b", null, t.big), el("small", null, t.unit));
    const body = el("button", "tk-body"); body.type = "button";
    body.setAttribute("aria-label", `${r.name}、${t.label}${r.date ? "、" + fullDate(r.date) + "まで" : ""}${r.amt != null ? "、残り" + amtText(r) : ""}。編集する`);
    const top = el("span", "tk-top");
    top.append(el("span", "tk-kind", r.kind));
    if (r.date) top.append(el("span", "tk-date", fullDate(r.date) + "まで"));
    body.append(top, el("span", "tk-name", r.name));
    if (r.amt != null) body.append(el("span", "tk-amt", amtText(r)));
    if (r.note) body.append(el("span", "tk-note", r.note));
    body.addEventListener("click", () => openEdit(r));
    const act = el("div", "tk-act");
    const gone = left(r) < 0;
    const b = el("button", "btn small " + (gone ? "ghost" : "used"), gone ? "消す" : "使った"); b.type = "button";
    b.setAttribute("aria-label", `「${r.name}」を${gone ? "消す" : "使った"}`);
    b.addEventListener("click", () => gone ? delItem(r.id) : useItem(r.id));
    act.append(b);
    li.append(stub, body, act);
    return li;
  }
  function renderList() {
    const a = active().filter(r => !filter || r.kind === filter).sort(byDate);
    $("listSec").hidden = !st.items.some(r => !r.used);
    const groups = [
      ["1週間以内", r => left(r) >= 0 && left(r) <= 7],
      ["30日以内", r => left(r) > 7 && left(r) <= 30],
      ["その先", r => left(r) > 30 && left(r) !== Infinity],
      ["期限なし", r => left(r) === Infinity],
      ["期限が過ぎた物", r => left(r) < 0]
    ];
    const nodes = [];
    groups.forEach(([h, f]) => {
      const list = a.filter(f);
      if (!list.length) return;
      const sec = el("section", "grp");
      const head = el("div", "grp-h"); head.append(el("h2", null, h), el("span", null, `${list.length}件`));
      sec.append(head);
      if (h === "期限が過ぎた物") sec.append(el("p", "fine", "使えないか、お店で確かめてから消してください。"));
      const ol = el("ol", "tks"); list.forEach(r => ol.append(ticket(r)));
      sec.append(ol); nodes.push(sec);
    });
    if (!nodes.length && active().length) nodes.push(el("p", "none", "この種類の物はありません。"));
    $("groups").replaceChildren(...nodes);
  }
  function renderUsed() {
    const u = st.items.filter(r => r.used).sort((a, b) => a.used < b.used ? 1 : a.used > b.used ? -1 : 0);
    $("usedBox").hidden = !u.length;
    $("usedSum").textContent = `使った物（${u.length}件）`;
    $("usedList").replaceChildren(...u.slice(0, 100).map(r => {
      const li = el("li");
      const t = el("div", "u-t");
      t.append(el("b", null, r.name), el("small", null, `${md(r.used)}に使った${r.amt != null ? "・" + amtText(r) : ""}`));
      const back = el("button", "btn ghost small", "戻す"); back.type = "button";
      back.setAttribute("aria-label", `「${r.name}」を一覧に戻す`);
      back.addEventListener("click", () => { const snap = snapshot(); r.used = ""; flashId = r.id; save(); render(); toast(`「${r.name}」を一覧に戻しました。`, () => { restore(snap); render(); }); });
      const del = el("button", "u-del", "×"); del.type = "button";
      del.setAttribute("aria-label", `「${r.name}」の記録を消す`);
      del.addEventListener("click", () => delItem(r.id));
      li.append(t, back, del); return li;
    }));
  }
  function renderPicks() {
    const box = $("picks");
    const raw = Array.isArray(window.PICKS) ? window.PICKS : [];
    const ok = p => { if (!p || typeof p !== "object" || typeof p.url !== "string" || typeof p.title !== "string" || !p.title.trim()) return false; if (!/^https:\/\//i.test(p.url)) return false; try { return new URL(p.url).protocol === "https:"; } catch (e) { return false; } };
    const list = active().length ? raw.filter(p => ok(p) && p.when === "ポイント").slice(0, 3) : [];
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
  let flashId = "";
  function render() {
    today = ymd(new Date());
    const any = active().length > 0;
    $("empty").hidden = any;
    $("sampleBar").hidden = !st.items.some(r => r.sample);
    renderNext(); renderSum(); renderTabs();
    if (any) renderList(); else { $("listSec").hidden = true; $("groups").replaceChildren(); }
    renderUsed(); renderPicks();
    flashId = "";
  }

  // ---------- 使った・消す ----------
  function useItem(id) {
    const r = st.items.find(x => x.id === id); if (!r) return;
    const snap = snapshot();
    r.used = today; save(); render();
    toast(`「${r.name}」を使った物に移しました。`, () => { restore(snap); render(); });
  }
  function delItem(id) {
    const r = st.items.find(x => x.id === id); if (!r) return;
    const snap = snapshot();
    st.items = st.items.filter(x => x.id !== id); save(); render();
    toast(`「${r.name}」を消しました。`, () => { restore(snap); render(); });
  }
  $("usedClear").addEventListener("click", () => {
    const n = st.items.filter(r => r.used).length; if (!n) return;
    const snap = snapshot();
    st.items = st.items.filter(r => !r.used); save(); render();
    toast(`使った物の記録を${n}件消しました。`, () => { restore(snap); render(); });
  });

  // ---------- 種類（自分で入力つき） ----------
  let kindSel = "ポイント";
  const kindFc = window.FreeChoice({
    key: CK, set: "kind", label: "種類", max: 20, placeholder: "株主優待券",
    builtins: () => KINDS.map(k => ({ value: k, label: k })),
    onChange: () => renderKinds(),
    onPick: v => { pickKind(v); renderKinds(); }
  });
  function pickKind(v) {
    kindSel = v;
    if (!$("fAmt").value.trim() && UNIT_OF[v]) $("fUnit").value = UNIT_OF[v];
  }
  function renderKinds() {
    const chip = v => {
      const l = el("label"); const r = el("input"); r.type = "radio"; r.name = "kind"; r.value = v; r.checked = v === kindSel;
      r.addEventListener("change", () => pickKind(v));
      l.append(r, el("span", null, v)); return l;
    };
    const own = kindFc.values();
    const nodes = KINDS.map(chip);
    own.forEach(v => nodes.push(kindFc.wrap(chip(v), v)));
    if (kindSel && !KINDS.includes(kindSel) && !own.includes(kindSel)) nodes.push(chip(kindSel));
    $("kindChips").replaceChildren(...nodes, kindFc.root);
  }
  $("fUnit").replaceChildren(...UNITS.map(u => { const o = el("option", null, u); o.value = u; return o; }));

  // ---------- 編集 ----------
  let editId = null;
  function quickBtn(text, fn) { const b = el("button", "q", text); b.type = "button"; b.addEventListener("click", fn); return b; }
  function monthEnd(off) { const d = parseYmd(today); return ymd(new Date(d.getFullYear(), d.getMonth() + 1 + off, 0)); }
  function renderDateChips() {
    const y = parseYmd(today).getFullYear();
    const opts = [["今月末", monthEnd(0)], ["来月末", monthEnd(1)], [`${y}年12月31日`, `${y}-12-31`], ["半年後", addDays(today, 182)]];
    const seen = new Set();
    $("dateChips").replaceChildren(...opts.filter(([, v]) => !seen.has(v) && seen.add(v)).map(([t, v]) => quickBtn(t, () => { $("fDate").value = v; $("fNone").checked = false; syncNone(); clearErr(); })));
  }
  function renderNameChips() {
    const seen = new Set(), list = [];
    st.items.slice().reverse().forEach(r => { const k = same(r.name); if (!seen.has(k)) { seen.add(k); list.push(r); } });
    const box = $("nameChips");
    if (!list.length || editId) { box.hidden = true; box.replaceChildren(); return; }
    box.hidden = false;
    box.replaceChildren(el("small", null, "前に入れた名前"), ...list.slice(0, 6).map(r => quickBtn(r.name, () => {
      $("fName").value = r.name; $("fUnit").value = r.unit; kindSel = r.kind; renderKinds(); clearErr();
    })));
  }
  function syncNone() { $("fDate").disabled = $("fNone").checked; }
  function clearErr() { $("fErr").textContent = ""; ["fName", "fAmt", "fDate", "fNote"].forEach(id => $(id).removeAttribute("aria-invalid")); }
  function openEdit(r) {
    editId = r ? r.id : null;
    $("eH").textContent = r ? "ポイントを編集" : "ポイントを追加";
    $("fName").value = r ? r.name : "";
    $("fAmt").value = r && r.amt != null ? String(r.amt) : "";
    kindSel = r ? r.kind : "ポイント";
    $("fUnit").value = r ? r.unit : UNIT_OF[kindSel] || "pt";
    $("fDate").value = r ? r.date : "";
    $("fNone").checked = !!r && !r.date;
    $("fNote").value = r ? r.note : "";
    $("eMore").hidden = !r; $("eIcs").hidden = !r || !r.date; $("partHint").hidden = !r;
    kindFc.close(); renderKinds(); renderNameChips(); renderDateChips(); syncNone(); clearErr();
    $("edit").showModal();
    if (!r) $("fName").focus();
  }
  $("addBtn").addEventListener("click", () => openEdit(null));
  $("eCancel").addEventListener("click", () => $("edit").close());
  $("fNone").addEventListener("change", () => { syncNone(); clearErr(); });
  ["fName", "fAmt", "fDate", "fNote"].forEach(id => $(id).addEventListener("input", () => { if ($("fErr").textContent) clearErr(); }));
  function fail(id, msg) { $("fErr").textContent = msg; $(id).setAttribute("aria-invalid", "true"); $(id).focus(); }
  function parseAmt(s) {
    const t = String(s || "").normalize("NFKC").replace(/[,，、\s]/g, "").replace(/(pt|円|枚|マイル|回|ポイント|p)$/i, "");
    if (!t) return { ok: true, v: null };
    if (!/^\d+(\.\d{1,2})?$/.test(t)) return { ok: false };
    const n = Number(t); return n > 0 && n <= 99999999 ? { ok: true, v: n } : { ok: false };
  }
  $("form").addEventListener("submit", e => {
    e.preventDefault();
    const name = str($("fName").value, 30);
    if (!name) return fail("fName", "どこのポイントか、名前を入れてください。");
    if (looksLikeNumber(name)) return fail("fName", "カードの番号のような数字は入れないでください。お店やサービスの名前だけで十分です。");
    const a = parseAmt($("fAmt").value);
    if (!a.ok) return fail("fAmt", "残りは数字で入れてください（例：300）。わからなければ空けておけます。");
    const none = $("fNone").checked;
    const date = $("fDate").value;
    if (!none && !isYmd(date)) return fail("fDate", "期限の日付を入れてください。期限がないときは「期限なし」を選びます。");
    const note = str($("fNote").value, 40);
    if (looksLikeNumber(note)) return fail("fNote", "カードの番号やコードのような数字は入れないでください。");
    const snap = snapshot();
    const old = editId ? st.items.find(x => x.id === editId) : null;
    const rec = cleanItem({ id: editId || uid(), kind: kindSel || "ポイント", name, amt: a.v, unit: $("fUnit").value, date: none ? "" : date, note, used: old ? old.used : "", sample: old ? old.sample : false });
    if (old) Object.assign(old, rec); else st.items.push(rec);
    flashId = rec.id;
    save(); $("edit").close(); render();
    const t = leftText(rec);
    toast(old ? `「${rec.name}」を保存しました。` : `「${rec.name}」を追加しました（${t.label}）。`, () => { restore(snap); render(); });
  });
  $("eDel").addEventListener("click", () => { const id = editId; $("edit").close(); delItem(id); });
  $("eIcs").addEventListener("click", () => { const r = st.items.find(x => x.id === editId); if (r && r.date) { downloadIcs([r], `point-${r.date}.ics`); } });

  // ---------- カレンダー（.ics） ----------
  const icsEsc = s => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  function fold(line) {
    const out = []; let cur = "", bytes = 0;
    for (const ch of line) {
      const b = new TextEncoder().encode(ch).length;
      if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ""; bytes = 0; }
      cur += ch; bytes += b;
    }
    out.push(cur);
    return out.join("\r\n ");
  }
  function downloadIcs(items, filename) {
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//UBUGOE Lab//point//JA", "CALSCALE:GREGORIAN"];
    items.forEach(r => {
      const sum = `期限：${r.name}${r.amt != null ? "（" + amtText(r) + "）" : ""}`;
      lines.push("BEGIN:VEVENT", `UID:${r.id}-${r.date}@point.lab.ubugoe.jp`, `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${r.date.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${addDays(r.date, 1).replace(/-/g, "")}`,
        `SUMMARY:${icsEsc(sum)}`);
      if (r.note) lines.push(`DESCRIPTION:${icsEsc(r.note)}`);
      lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEsc(sum)}`, "TRIGGER:-PT15H", "END:VALARM", "END:VEVENT");
    });
    lines.push("END:VCALENDAR");
    const blob = new Blob([lines.map(fold).join("\r\n") + "\r\n"], { type: "text/calendar" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = filename;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    return true;
  }
  $("icsAll").addEventListener("click", () => {
    const list = active().filter(r => r.date && left(r) >= 0).sort(byDate);
    if (!list.length) { $("icsMsg").textContent = "期限のある物がまだありません。期限を入れて追加してください。"; return; }
    downloadIcs(list, `point-${today}.ics`);
    $("icsMsg").textContent = `${list.length}件の期限をファイルにしました。開くと、カレンダーのアプリに追加できます。`;
  });

  // ---------- 例 ----------
  $("sampleBtn").addEventListener("click", () => {
    const snap = snapshot();
    const S = (kind, name, amt, unit, d, note) => ({ id: uid(), kind, name, amt, unit, date: d == null ? "" : addDays(today, d), note, used: "", sample: true });
    st.items.push(
      S("期間限定ポイント", "駅前ドラッグの期間限定ポイント", 300, "pt", 5, ""),
      S("クーポン", "カフェのコーヒー1杯無料券", 1, "枚", 12, "アプリで見せる"),
      S("割引券", "クリーニングの割引券", 2, "枚", -3, ""),
      S("ギフト券", "百貨店のギフト券", 3000, "円", 210, "おつりは出ない"),
      S("マイル", "航空会社のマイル", 8500, "マイル", 400, ""),
      S("ポイント", "本屋のポイント", 1240, "pt", null, "")
    );
    save(); render();
    toast("例を追加しました。期限の近い順に並んでいます。", () => { restore(snap); render(); });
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
    const blob = new Blob([JSON.stringify({ app: "point", version: 1, exportedAt: new Date().toISOString(), data: st, custom: readCustom() }, null, 1)], { type: "application/json" });
    const u = URL.createObjectURL(blob);
    const a = el("a"); a.href = u; a.download = `point-${today}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
    $("moveMsg").textContent = "書き出しました。新しい端末で「ファイルを読み込む」を押すと、そのまま使えます。";
  });
  $("impFile").addEventListener("change", async () => {
    const f = $("impFile").files[0]; $("impFile").value = "";
    if (!f) return;
    let data = null, custom = null;
    try { if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j && j.app === "point") { data = clean(j.data); custom = j.custom; } } catch (e) { data = null; }
    if (!data || !data.items.length) { $("moveMsg").textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。"; return; }
    if (st.items.length && !confirm(`今の記録を、ファイルの${data.items.length}件と置き換えますか？`)) return;
    const snap = snapshot(), csnap = JSON.stringify(readCustom());
    st = data; save();
    if (custom && Array.isArray(custom.kind)) { try { localStorage.setItem(CK, JSON.stringify({ kind: custom.kind.filter(v => typeof v === "string").slice(0, 60) })); } catch (e) {} }
    renderKinds(); render();
    $("moveMsg").textContent = `${data.items.length}件を読み込みました。`;
    toast("読み込みました。", () => { restore(snap); try { localStorage.setItem(CK, csnap); } catch (e) {} renderKinds(); render(); });
  });

  document.addEventListener("visibilitychange", () => { if (!document.hidden && ymd(new Date()) !== today) render(); });
  renderKinds();
  render();
})();
