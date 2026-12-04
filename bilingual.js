/* A-BILINGUAL-REVIEW-01 錯詞雙語支援卡.
   A word missed on its first answer in a meaning / vocabulary / sentence question (never a KK sound question) gets,
   after the battle or round, an optional card: a mixed Chinese-English memory line (今天的 schedule 排得很滿。)
   and the full Chinese → the full English (My schedule is full today., the key word coloured and underlined) →
   one gap to fill (practice: the answer was just shown). Some questions later, in another battle, the word comes back
   in a different reviewed sentence with nothing shown first: that one is the independent retest.
   - At most 2 cards per summary; the same card not again within 3 days unless missed again after its retest.
   - Skipping is neither wrong nor mastered. The mixed line is a memory aid, not the target English.
   - A missed word without a reviewed entry is listed as 教材待補 (missing), never invented on the spot.
   - Content: data/bilingual-v1.json. Save: pm-bilingual-v1 (shown, retests, missing). */
const Bilingual = (() => {
  "use strict";
  const KEY = "pm-bilingual-v1",
    MAX_CARDS = 2,
    AGAIN_MS = 3 * 864e5,
    RETEST_AFTER = 5;
  let DATA = null, session = [], battleId = 0, el = null;
  const ls = {
    get() {
      try {
        const o = JSON.parse(localStorage.getItem(KEY) || "null");
        if (o && typeof o === "object") return { v: 1, shown: o.shown || {}, retests: Array.isArray(o.retests) ? o.retests : [], missing: o.missing || {} };
      } catch (e) {}
      return { v: 1, shown: {}, retests: [], missing: {} };
    },
    set(o) {
      try {
        localStorage.setItem(KEY, JSON.stringify(o));
      } catch (e) {}
    },
  };
  let ST = ls.get();
  const save = () => ls.set(ST);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((x) => x[1]);
  const ready =
    typeof fetch === "undefined"
      ? Promise.resolve(null)
      : fetch("data/bilingual-v1.json")
          .then((r) => r.json())
          .then((d) => (DATA = d))
          .catch(() => null);
  const entries = () => (DATA ? DATA.entries : []);
  const hasWord = (text, w) => new RegExp("\\b" + w + "\\b", "i").test(text || "");

  /* ---------- noticing misses ---------- */
  // first answer wrong on a meaning / word / sentence question; KK sound questions never feed this
  function noteMiss(q, where) {
    if (!q || q.assisted || q.reveal === "right-only" || q.kind === "sound" || (q.recK !== "w" && q.recK !== "s")) return;
    const words = q.recK === "w" ? [q.item && q.item.w].filter(Boolean) : [...new Set(entries().filter((e) => hasWord(q.answer && q.answer.en, e.w)).map((e) => e.w))];
    words.forEach((w) => noteWord(w, where));
  }
  function noteWord(w, where) {
    if (!w) return;
    const now = Date.now(),
      cands = entries().filter((e) => e.w === w);
    if (!cands.length) {
      ST.missing[w] = (ST.missing[w] || 0) + 1; // 教材待補: no reviewed card for this word yet
      return save();
    }
    if (session.some((s) => s.e.w === w) || session.length >= MAX_CARDS) return;
    // a sense not shown lately (noun before verb for schedule); a card shown within 3 days waits
    const e = cands.find((x) => !ST.shown[x.id] || now - ST.shown[x.id] > AGAIN_MS);
    if (e) session.push({ e, where });
  }
  const pending = () => session.length;

  /* ---------- the cards ---------- */
  function build() {
    if (el) return;
    el = document.createElement("section");
    el.id = "bl-cards";
    el.className = "bl";
    el.hidden = true;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "錯詞小卡");
    el.innerHTML = '<div class="bl-inner"><header class="bl-head"><h2 id="bl-title">🧩 錯詞小卡</h2><button type="button" id="bl-skip">略過（不算錯）</button></header><div id="bl-body"></div></div>';
    document.body.appendChild(el);
  }
  const say = (t, f) => (typeof Pron !== "undefined" ? Pron.play(t, f || "") : Promise.resolve(false));
  const audioOf = (w) => {
    const v = typeof Vocab !== "undefined" && Vocab.lookup ? Vocab.lookup(w) : null;
    return (v && v.au) || "";
  };
  function keyLine(text, w) {
    // the key word stands out by colour and underline (not colour alone); other words stay tappable
    return typeof Learn !== "undefined" && Learn.sayHTML ? Learn.sayHTML(text, "") : esc(text);
  }
  function markKey(root, w) {
    let hit = false;
    root.querySelectorAll(".pw").forEach((n) => {
      if (!hit && n.textContent.replace(/[^a-z]/gi, "").toLowerCase() === w.toLowerCase()) (n.classList.add("bl-key"), (hit = true));
    });
  }
  /* Show the session's cards (after a battle / round); resolves when closed. Nothing is required. */
  async function open(onDone) {
    await ready;
    build();
    const list = session.splice(0);
    if (!list.length) return onDone && onDone();
    let i = 0;
    el.hidden = false;
    const finish = () => {
      el.hidden = true;
      if (typeof AudioBus !== "undefined" && AudioBus.stop) AudioBus.stop();
      if (onDone) onDone();
    };
    el.querySelector("#bl-skip").onclick = finish;
    const card = () => {
      if (i >= list.length) return finish();
      const { e, where } = list[i];
      el.querySelector("#bl-title").textContent = `🧩 錯詞小卡 ${i + 1}/${list.length}`;
      const body = el.querySelector("#bl-body");
      // 1. mixed memory line + full Chinese
      body.innerHTML = `<p class="bl-step">① 先用熟悉的中文記住它</p>
        <p class="bl-mixed">${esc(e.mixed).replace(e.w, `<button type="button" class="bl-word" id="bl-word">${esc(e.w)}</button>`)}</p>
        <p class="bl-mean" id="bl-mean" hidden><b>${esc(e.w)}</b>（${e.pos === "verb" ? "動詞" : "名詞"}）：${esc(e.zh)}</p>
        <p class="bl-zh">完整中文：${esc(e.zhFull)}</p>
        <p class="bl-small">中英夾雜只是幫忙記，不是最後要說的英文。</p>
        <div class="bl-row"><button type="button" class="bl-go" id="bl-next">看完整英文 →</button></div>`;
      body.querySelector("#bl-word").onclick = () => {
        body.querySelector("#bl-mean").hidden = false;
        say(e.w, audioOf(e.w));
      };
      body.querySelector("#bl-next").onclick = () => step2(e, where);
    };
    // 2. the full English, the key word marked, listen, tap words
    const step2 = (e, where) => {
      const body = el.querySelector("#bl-body");
      body.innerHTML = `<p class="bl-step">② 完整的英文</p>
        <p class="bl-en">${keyLine(e.en, e.w)}</p><p class="bl-zh">${esc(e.zhFull)}</p>
        ${e.note ? `<p class="bl-note">${esc(e.note)}</p>` : ""}
        <div class="bl-row"><button type="button" id="bl-say">🔊 整句</button><button type="button" id="bl-sayw">🔊 ${esc(e.w)}</button><button type="button" class="bl-go" id="bl-next">自己補一次 →</button></div>`;
      markKey(body.querySelector(".bl-en"), e.w);
      body.querySelector("#bl-say").onclick = () => say(e.en, "");
      body.querySelector("#bl-sayw").onclick = () => say(e.w, audioOf(e.w));
      body.querySelector("#bl-next").onclick = () => step3(e, where);
    };
    // 3. one gap (practice: the sentence was just shown); the bilingual hint is assisted
    const step3 = (e, where) => {
      const body = el.querySelector("#bl-body"),
        opts = shuffle(e.gapOptions.slice());
      let hint = false, done = false;
      body.innerHTML = `<p class="bl-step">③ 把字放回去（這一題是練習）</p><p class="bl-zh">${esc(e.zhFull)}</p>
        <p class="bl-en">${esc(e.en).replace(new RegExp("\\b" + e.w + "\\b", "i"), '<span class="bl-gap">＿＿＿</span>')}</p>
        <div class="bl-opts">${opts.map((o, k) => `<button type="button" data-o="${k}">${esc(o)}</button>`).join("")}</div>
        <button type="button" id="bl-hint" class="bl-hint">🌏 雙語提示（會記為輔助）</button><div id="bl-fb" class="bl-fb"></div>`;
      body.querySelector("#bl-hint").onclick = () => {
        hint = true;
        body.querySelector("#bl-hint").disabled = true;
        body.querySelector("#bl-fb").innerHTML = `<small>${esc(e.mixed)}</small>`;
      };
      body.querySelectorAll("[data-o]").forEach((b) => (b.onclick = () => {
        if (done) return;
        done = true;
        const ok = opts[+b.dataset.o] === e.w;
        b.classList.add(ok ? "right" : "wrong");
        body.querySelectorAll("[data-o], #bl-hint").forEach((x) => (x.disabled = true));
        if (typeof Ability !== "undefined")
          Ability.log({ recK: "s", item: { en: e.en } }, { result: ok ? "correct" : "wrong", qtype: "sent:blank", ctx: "bilingual:card", via: "bilingual", revealed: true, hint, links: { word: "w:" + e.w } });
        ST.shown[e.id] = Date.now();
        // the independent retest: another reviewed sentence, in a later battle, some questions on
        ST.retests = ST.retests.filter((r) => r.id !== e.id).concat({ id: e.id, battle: battleId, after: RETEST_AFTER, at: Date.now() });
        save();
        say(e.en, "");
        body.querySelector("#bl-fb").innerHTML = `<b class="${ok ? "good" : "bad"}">${ok ? "✓ 對了" : "正確是 " + esc(e.w)}</b><small>隔幾題，會在另一場戰鬥換一句再考一次；那一題不先播答案，才算獨立答對。</small>
          <div class="bl-row"><button type="button" class="bl-go" id="bl-more">${i + 1 < list.length ? "下一張" : "完成"}</button></div>`;
        body.querySelector("#bl-more").onclick = () => {
          i++;
          card();
        };
      }));
    };
    card();
  }

  /* ---------- the independent retest inside a later battle ---------- */
  const battleStart = () => ++battleId;
  function tick() {
    if (!ST.retests.length) return;
    ST.retests.forEach((r) => (r.after = Math.max(0, r.after - 1)));
    save();
  }
  // a due retest from another battle: a different reviewed sentence, nothing shown or played before answering
  function retestQuestion() {
    const r = ST.retests.find((x) => x.after <= 0 && x.battle !== battleId);
    const e = r && entries().find((x) => x.id === r.id);
    if (!e) return null;
    ST.retests = ST.retests.filter((x) => x !== r);
    save();
    const t = e.retest,
      gapped = esc(t.en).replace(new RegExp("\\b" + e.w + "\\b", "i"), '<span class="qz-gap">＿＿＿</span>');
    return {
      kind: "s", recK: "s", item: { en: t.en, zh: t.zh }, qtype: "sent:blank", ctx: "bilingual:retest", links: { word: "w:" + e.w }, bilingual: e.id,
      prompt: `<p class="qz-ask">🧩 之前的錯詞，換一句再試：選字完成這句話</p><p class="qz-hint">${esc(t.zh)}</p><p class="qz-sent">${gapped}</p>`,
      options: shuffle(t.options.slice()).map((o) => ({ html: `<b>${esc(o)}</b>`, ok: o === e.w })),
      answer: { en: t.en, zh: t.zh }, after: true,
    };
  }

  return {
    ready, noteMiss, noteWord, pending, open, battleStart, tick, retestQuestion,
    get saved() { return ls.get(); },
    get entries() { return entries().slice(); },
    resetSession: () => (session = []),
  };
})();
if (typeof module !== "undefined") module.exports = Bilingual;
