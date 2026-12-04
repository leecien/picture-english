/* A-VOCAB-QUICKPLAY-01 單字接力: a 3–5 minute relay with six words of one everyday situation.
   Prep (meet the words in reviewed sentences; meeting is not learning) → station 1 hear the word, pick it →
   station 2 fill the gap in a different reviewed sentence (the full line plays after answering) → station 3 match
   visible phrase halves and spell the short words by tapping letters → result: met / right on every first try /
   to practise again.
   - Content: data/quickplay-v1.json, every sentence quoted from reviewed sources (no new sentences).
   - The rival is a computer pacer at a fixed speed, labelled so; never presented as a person.
   - A wrong answer pauses on a bilingual support card, then the word comes back once later as practice (not
     scored again). A hint before answering makes the answer assisted. Speed is never scored.
   - Sounds: one at a time; options and any countdown start only after the sound has finished. The timer can be
     switched off. Leaving the page pauses everything.
   - Records: one ability event per answer (first result kept); the card book / XP only through Learn.grade on the
     first independent try of a word (its own cool-down stops farming). Badge once. Save: pm-relay-v1 (new key). */
const Relay = (() => {
  "use strict";
  const KEY = "pm-relay-v1",
    Q_SEC = 15;
  let DATA = null, el = null, R = null, serial = 0;
  const ls = {
    get() {
      try {
        const o = JSON.parse(localStorage.getItem(KEY) || "null");
        return o && typeof o === "object" && o.rounds && typeof o.rounds === "object" ? o : { v: 1, rounds: {} };
      } catch (e) {
        return { v: 1, rounds: {} };
      }
    },
    set(o) {
      try {
        localStorage.setItem(KEY, JSON.stringify(o));
      } catch (e) {}
    },
  };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const shuffle = (a) => {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const q = (id) => el.querySelector("#" + id);
  const lowMotion = () => (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) || !!(R && R.lowfx);
  function load() {
    if (DATA) return Promise.resolve(DATA);
    return fetch("data/quickplay-v1.json")
      .then((r) => r.json())
      .then((d) => (DATA = d));
  }
  const vocabOf = (w) => (typeof Vocab !== "undefined" && Vocab.lookup ? Vocab.lookup(w) : null);
  const audioOf = (w) => {
    const v = vocabOf(w);
    return (v && v.au) || "";
  };
  // one sound at a time; resolves true when it has played to the end
  function say(text, file) {
    if (typeof AudioBus !== "undefined" && AudioBus.stop) AudioBus.stop();
    return typeof Pron !== "undefined" ? Promise.resolve(Pron.play(text, file || "")).then((ok) => ok !== false) : Promise.resolve(false);
  }
  const stopSound = () => typeof AudioBus !== "undefined" && AudioBus.stop && AudioBus.stop();

  /* ---------- round plan ---------- */
  function plan(round) {
    const words = round.words;
    const s1 = shuffle(words).map((w) => ({ st: 1, w }));
    const s2 = shuffle(words).map((w) => ({ st: 2, w }));
    const s3 = [{ st: 3, kind: "match" }, ...words.filter((w) => w.spell).map((w) => ({ st: 3, kind: "spell", w }))];
    return [...s1, ...s2, ...s3];
  }
  const steps = (round) => round.words.length * 2 + round.words.length + round.words.filter((w) => w.spell).length;

  /* ---------- open / close ---------- */
  function build() {
    if (el) return;
    el = document.createElement("section");
    el.id = "relay";
    el.className = "relay";
    el.hidden = true;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "單字接力");
    el.innerHTML = `<div class="rl-inner">
      <header class="rl-head"><button type="button" id="rl-close">← 返回</button><h2 id="rl-title">單字接力</h2>
        <label class="rl-opt"><input type="checkbox" id="rl-timer">計時</label></header>
      <div class="rl-track" aria-label="接力進度">
        <div class="rl-lane"><span class="rl-who">🧒 你</span><div class="rl-road"><i id="rl-me" class="rl-runner">🏃</i></div></div>
        <div class="rl-lane"><span class="rl-who">🤖 電腦訓練對手<small>固定速度，不是真人</small></span><div class="rl-road"><i id="rl-bot" class="rl-runner">🤖</i></div></div>
        <p id="rl-station" class="rl-station"></p>
      </div>
      <div id="rl-clock" class="rl-clock" hidden><i id="rl-clock-bar"></i><span id="rl-clock-n"></span></div>
      <div id="rl-body" class="rl-body"></div>
      <p id="rl-status" class="rl-status" role="status"></p>
    </div>`;
    document.body.appendChild(el);
    q("rl-close").onclick = close;
    q("rl-timer").onchange = () => {
      if (!R) return;
      R.timer = q("rl-timer").checked;
      if (!R.timer) stopClock();
    };
    document.addEventListener("visibilitychange", () => {
      if (!R || document.visibilityState !== "hidden") return;
      stopClock();
      stopSound();
      R.paused = true;
      if (R.cur && !R.cur.done) status("切換畫面時已暫停，回來後按「再聽一次」或直接作答即可。倒數不會偷跑。");
    });
  }
  async function open(opt = {}) {
    build();
    await load();
    const round = DATA.rounds.find((r) => r.id === (opt.round || "travel-airport")) || DATA.rounds[0];
    R = {
      round, onClose: opt.onClose, queue: plan(round), first: {}, hints: {}, retried: new Set(), retryQ: [],
      me: 0, bot: 0, total: steps(round), timer: false, paused: false, cur: null, tok: ++serial, startedAt: Date.now(),
      prevFocus: document.activeElement,
    };
    q("rl-timer").checked = false;
    q("rl-title").textContent = "🏃 " + round.title;
    el.hidden = false;
    moveRunners();
    prep();
    q("rl-close").focus();
    return true;
  }
  function close() {
    if (!R) return;
    stopClock();
    stopSound();
    const r = R;
    R = null;
    el.hidden = true;
    if (typeof Learn !== "undefined" && Learn.flush) Learn.flush("quest", "單字接力・" + r.round.title);
    if (r.prevFocus && r.prevFocus.isConnected) r.prevFocus.focus();
    if (typeof r.onClose === "function") r.onClose();
  }
  const status = (t) => q("rl-status") && (q("rl-status").textContent = t || "");
  function moveRunners(dash) {
    // inside the road: 0 at the start line, the full width minus the runner at the finish
    const at = (n) => `calc((100% - 28px) * ${Math.min(1, n / R.total).toFixed(4)})`;
    q("rl-me").style.left = at(R.me);
    q("rl-bot").style.left = at(R.bot);
    if (dash && !lowMotion()) {
      q("rl-me").classList.remove("dash");
      void q("rl-me").offsetWidth;
      q("rl-me").classList.add("dash");
    }
  }
  const stationName = { 1: "第一站：聽音辨詞", 2: "第二站：情境補句", 3: "第三站：搭配連線與拼字" };

  /* ---------- prep: meet the six words (not counted as learned) ---------- */
  function prep() {
    const r = R.round;
    q("rl-station").textContent = "準備區：先認識今天的 6 個字";
    q("rl-body").innerHTML = `<p class="rl-sit">${esc(r.situation)}</p>
      <div class="rl-cards">${r.words
        .map((w, i) => `<div class="rl-card"><b>${esc(w.w)}</b><span>${esc(w.zh)}</span>
          <p class="rl-line">${typeof Learn !== "undefined" ? Learn.sayHTML(w.intro.en, "") : esc(w.intro.en)}</p><small>${esc(w.intro.zh)}</small>
          <div class="rl-row"><button type="button" data-say-w="${i}">🔊 ${esc(w.w)}</button><button type="button" data-say-s="${i}">🔊 整句</button></div></div>`)
        .join("")}</div>
      <p class="rl-small">看過、聽過只是「接觸」，不算已學會。點句子裡的字可以查意思。</p>
      <button type="button" class="rl-go" id="rl-start">開始接力</button>`;
    q("rl-body").querySelectorAll("[data-say-w]").forEach((b) => (b.onclick = () => { const w = r.words[+b.dataset.sayW]; say(w.w, audioOf(w.w)); }));
    q("rl-body").querySelectorAll("[data-say-s]").forEach((b) => (b.onclick = () => say(r.words[+b.dataset.sayS].intro.en, "")));
    q("rl-start").onclick = () => { stopSound(); next(); };
    status("");
  }

  /* ---------- questions ---------- */
  function next() {
    if (!R) return;
    stopClock();
    let item = R.queue.shift();
    // a missed word comes back once, after other questions of the station, as practice
    if (!item || (R.retryQ.length && R.retryQ[0].st <= item.st && R.retryQ[0].after <= 0)) {
      if (item) R.queue.unshift(item);
      item = R.retryQ.shift();
    }
    R.retryQ.forEach((x) => x.after--);
    if (!item) return results();
    R.cur = { ...item, done: false, hint: false, tok: ++serial };
    R.paused = false;
    q("rl-station").textContent = stationName[item.st] + (item.practice ? "（再練一次，不另計分）" : "");
    if (item.st === 1) return listenQ(R.cur);
    if (item.st === 2) return gapQ(R.cur);
    if (item.kind === "match") return matchQ(R.cur);
    return spellQ(R.cur);
  }
  const live = (c) => R && R.cur === c;
  function hintBtn(c, fn) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "rl-hint";
    b.textContent = "💡 提示（會記為輔助）";
    b.onclick = () => {
      if (!live(c) || c.done) return;
      c.hint = true;
      b.disabled = true;
      fn();
    };
    return b;
  }
  /* station 1: hear the word, pick it (the sound is the question itself, not a hint) */
  function listenQ(c) {
    const r = R.round,
      words = r.words.map((x) => x.w),
      opts = shuffle([c.w.w, ...shuffle(words.filter((x) => x !== c.w.w)).slice(0, 2), ...shuffle(r.extra || []).slice(0, 1)]);
    c.opts = opts;
    q("rl-body").innerHTML = `<p class="rl-ask">🎧 聽一個字，選出它</p><button type="button" class="rl-say" id="rl-replay">🔊 再聽一次</button>
      <div class="rl-opts">${opts.map((o, i) => `<button type="button" data-o="${i}" disabled>${esc(o)}</button>`).join("")}</div><div id="rl-fb" class="rl-fb"></div>`;
    q("rl-body").insertBefore(hintBtn(c, () => (q("rl-fb").innerHTML = `<small>提示：中文是「${esc(c.w.zh)}」</small>`)), q("rl-fb"));
    const play = () => say(c.w.w, audioOf(c.w.w)).then(() => {
      if (!live(c) || c.done) return;
      q("rl-body").querySelectorAll("[data-o]").forEach((b) => (b.disabled = false));
      startClock(c);
    });
    q("rl-replay").onclick = () => !c.done && play();
    q("rl-body").querySelectorAll("[data-o]").forEach((b) => (b.onclick = () => answer(c, opts[+b.dataset.o] === c.w.w, b, { qtype: "word:listen", item: "w" })));
    status(audioOf(c.w.w) ? "" : "這個字沒有真人錄音，用裝置語音念整個字。");
    play();
  }
  /* station 2: Chinese need + English line with a gap; the full line plays after answering */
  function gapQ(c) {
    const g = c.w.gap,
      gapped = esc(g.en).replace(new RegExp("\\b" + c.w.w + "\\b", "i"), '<span class="rl-gap">＿＿＿</span>'),
      opts = shuffle(g.options);
    c.opts = opts;
    q("rl-body").innerHTML = `<p class="rl-ask">✍️ 選字完成這句話</p><p class="rl-need">${esc(g.zh)}</p><p class="rl-sent">${gapped}</p>
      <div class="rl-opts">${opts.map((o, i) => `<button type="button" data-o="${i}">${esc(o)}</button>`).join("")}</div><div id="rl-fb" class="rl-fb"></div>`;
    // the example is the line itself: hearing it first gives the answer away → assisted practice
    q("rl-body").insertBefore(hintBtn(c, () => say(g.en, "")), q("rl-fb"));
    q("rl-body").querySelectorAll("[data-o]").forEach((b) => (b.onclick = () => answer(c, opts[+b.dataset.o] === c.w.w, b, { qtype: "sent:blank", item: "s", then: () => say(g.en, "") })));
    startClock(c);
  }
  /* station 3a: all halves visible; tap a phrase, then its word */
  function matchQ(c) {
    const words = R.round.words,
      left = shuffle(words),
      right = shuffle(words.map((w) => w.w));
    c.pairs = {};
    c.picked = null;
    q("rl-body").innerHTML = `<p class="rl-ask">🔗 配對：先點一個片語，再點能放進空格的字</p>
      <div class="rl-match"><div class="rl-col">${left.map((w) => `<button type="button" data-l="${esc(w.w)}">${esc(w.pair.left)}<small>${esc(w.pair.zh)}</small></button>`).join("")}</div>
      <div class="rl-col">${right.map((w) => `<button type="button" data-r="${esc(w)}">${esc(w)}</button>`).join("")}</div></div><div id="rl-fb" class="rl-fb"></div>`;
    const L = [...q("rl-body").querySelectorAll("[data-l]")],
      Rb = [...q("rl-body").querySelectorAll("[data-r]")];
    L.forEach((b) => (b.onclick = () => {
      if (!live(c) || b.disabled) return;
      L.forEach((x) => x.classList.toggle("on", x === b));
      c.picked = b.dataset.l;
    }));
    Rb.forEach((b) => (b.onclick = () => {
      if (!live(c) || !c.picked || b.disabled) return;
      const w = words.find((x) => x.w === c.picked),
        ok = b.dataset.r === w.w,
        lb = L.find((x) => x.dataset.l === w.w);
      record(w, 3, ok, { qtype: "word:match", item: "w" });
      if (ok) {
        lb.disabled = b.disabled = true;
        lb.classList.add("right");
        b.classList.add("right");
        lb.classList.remove("on");
        c.pairs[w.w] = true;
        R.me++;
        moveRunners(true);
        R.bot += 0.85;
        moveRunners();
        q("rl-fb").innerHTML = `<b class="good">✓ ${esc(w.pair.left.replace("___", w.w))}</b>`;
        say(w.pair.left.replace("___", w.w), "");
        c.picked = null;
        if (Object.keys(c.pairs).length === words.length) {
          c.done = true;
          setTimeout(() => live(c) && next(), 900);
        }
      } else {
        b.classList.add("wrong");
        setTimeout(() => b.classList.remove("wrong"), 600);
        support(w, () => {}, true);
      }
    }));
    startClock(c);
  }
  /* station 3b: spell a short word by tapping letters (long words are never cut into guessed syllables) */
  function spellQ(c) {
    const w = c.w.w,
      tiles = shuffle([...w]);
    c.built = "";
    q("rl-body").innerHTML = `<p class="rl-ask">🔤 拼出「${esc(c.w.zh)}」</p><button type="button" class="rl-say" id="rl-replay">🔊 聽這個字</button>
      <p class="rl-built" id="rl-built" aria-live="polite">${"＿ ".repeat(w.length).trim()}</p>
      <div class="rl-tiles">${tiles.map((t, i) => `<button type="button" data-t="${i}">${esc(t)}</button>`).join("")}</div>
      <div class="rl-row"><button type="button" id="rl-undo">⌫ 退一格</button></div><div id="rl-fb" class="rl-fb"></div>`;
    q("rl-replay").onclick = () => say(w, audioOf(w));
    const paint = () => (q("rl-built").textContent = (c.built + "＿".repeat(w.length - c.built.length)).split("").join(" "));
    const used = [];
    q("rl-body").querySelectorAll("[data-t]").forEach((b) => (b.onclick = () => {
      if (!live(c) || c.done || b.disabled) return;
      c.built += tiles[+b.dataset.t];
      b.disabled = true;
      used.push(b);
      paint();
      if (c.built.length === w.length) answer(c, c.built === w, null, { qtype: "word:spell", item: "w" });
    }));
    q("rl-undo").onclick = () => {
      if (c.done || !used.length) return;
      used.pop().disabled = false;
      c.built = c.built.slice(0, -1);
      paint();
    };
    say(w, audioOf(w)).then(() => live(c) && startClock(c));
  }

  /* ---------- answering ---------- */
  // first answer per word and station is the record; a practice repeat records nothing new
  function record(w, st, ok, how, kind) {
    const k = w.w + "|" + st;
    if (R.cur.practice || R.first[k]) return;
    R.first[k] = kind === "timeout" ? "timeout" : R.cur.hint ? "hint" : ok ? "right" : "wrong";
    if (typeof Ability !== "undefined") {
      const qd = how.item === "s" ? { recK: "s", item: { en: w.gap.en } } : { recK: "w", item: { w: w.w } };
      Ability.log(qd, { result: kind === "timeout" ? "timeout" : ok ? "correct" : "wrong", qtype: how.qtype, ctx: "relay:" + R.round.id, via: "relay", hint: R.cur.hint, ...(how.item === "s" ? { links: { word: "w:" + w.w } } : {}) });
    }
    // card book / XP: the first independent try of station 1 only (Learn.grade keeps its own cool-down)
    if (st === 1 && !R.cur.hint && kind !== "timeout" && typeof Learn !== "undefined") {
      const v = vocabOf(w.w);
      if (v) Learn.grade({ kind: "w", recK: "w", item: v, ctx: "relay:" + R.round.id }, ok, "quest");
    }
  }
  function answer(c, ok, btn, how, kind) {
    if (!live(c) || c.done) return;
    c.done = true;
    stopClock();
    record(c.w, c.kind === "spell" ? "3s" : c.st, ok, how, kind); // spelling is its own first answer, apart from matching
    el.querySelectorAll("#rl-body [data-o], #rl-body .rl-hint").forEach((b) => (b.disabled = true));
    R.bot += 0.85; // the pacer moves on every question at the same speed, whatever happens
    if (ok) {
      if (btn) btn.classList.add("right");
      R.me++;
      moveRunners(true);
      q("rl-fb").innerHTML = `<b class="good">✓ ${esc(c.w.w)}：${esc(c.w.zh)}</b>${c.hint ? "<small>用了提示：這題記為輔助練習。</small>" : ""}${c.practice ? "<small>再練一次：不另外計分。</small>" : ""}`;
      Promise.resolve(how.then ? how.then() : null).then(() => setTimeout(() => live(c) && next(), 700));
    } else {
      if (btn) btn.classList.add("wrong");
      moveRunners();
      // the word comes back once later as practice
      if (!c.practice && !R.retried.has(c.w.w + "|" + c.st)) {
        R.retried.add(c.w.w + "|" + c.st);
        R.retryQ.push({ st: c.st, w: c.w, kind: c.kind, practice: true, after: 2 });
      }
      support(c.w, () => next(), false, kind === "timeout");
    }
  }
  /* the bilingual support card: the word, its meaning, a reviewed sentence; back on the route afterwards */
  function support(w, cont, inline, timeout) {
    stopClock();
    const box = document.createElement("div");
    box.className = "rl-support";
    box.innerHTML = `<b>${timeout ? "時間到（不算答錯）" : "沒關係，先看清楚這個字"}</b>
      <p><span class="rl-key">${esc(w.w)}</span>：${esc(w.zh)}</p>
      <p class="rl-line">${esc(w.intro.en)}</p><small>${esc(w.intro.zh)}</small>
      <div class="rl-row"><button type="button" data-sw>🔊 ${esc(w.w)}</button><button type="button" data-ss>🔊 整句</button>${inline ? "" : '<button type="button" class="rl-go" data-back>回到路線</button>'}</div>
      <small>${inline ? "再找一次對的字。" : "這個字等一下會再練一次，不另外計分。"}</small>`;
    box.querySelector("[data-sw]").onclick = () => say(w.w, audioOf(w.w));
    box.querySelector("[data-ss]").onclick = () => say(w.intro.en, "");
    const back = box.querySelector("[data-back]");
    if (back) back.onclick = () => { stopSound(); cont(); };
    const fb = q("rl-fb");
    fb.innerHTML = "";
    fb.appendChild(box);
    if (back) back.focus({ preventScroll: true });
  }

  /* ---------- optional countdown: starts only after the sound, pauses when hidden ---------- */
  function startClock(c) {
    stopClock();
    if (!R || !R.timer || c.done) return;
    R.clock = { left: Q_SEC, c };
    q("rl-clock").hidden = false;
    const paint = () => {
      q("rl-clock-bar").style.width = (R.clock.left / Q_SEC) * 100 + "%";
      q("rl-clock-n").textContent = Math.ceil(R.clock.left) + " 秒";
    };
    paint();
    R.clock.iv = setInterval(() => {
      if (!R || !R.clock || !live(c) || c.done) return stopClock();
      if (document.visibilityState === "hidden") return;
      R.clock.left = Math.max(0, R.clock.left - 0.1);
      paint();
      if (R.clock.left <= 0) {
        stopClock();
        if (c.kind === "match") return; // the board has no single answer to time out
        answer(c, false, null, { qtype: c.st === 2 ? "sent:blank" : c.kind === "spell" ? "word:spell" : "word:listen", item: c.st === 2 ? "s" : "w" }, "timeout");
      }
    }, 100);
  }
  function stopClock() {
    if (R && R.clock) clearInterval(R.clock.iv);
    if (R) R.clock = null;
    if (el) q("rl-clock").hidden = true;
  }

  /* ---------- result ---------- */
  function results() {
    stopClock();
    const r = R.round,
      words = r.words.map((w) => w.w);
    // independent = every first try of the word (all its stations) right, without a hint
    const firsts = (w) => Object.entries(R.first).filter(([k]) => k.split("|")[0] === w).map(([, v]) => v);
    const indep = words.filter((w) => {
      const f = firsts(w);
      return f.length && f.every((v) => v === "right");
    });
    const again = words.filter((w) => !indep.includes(w));
    const store = ls.get(),
      prev = store.rounds[r.id] || { plays: 0, best: 0, badge: false },
      newBadge = !prev.badge;
    store.rounds[r.id] = { plays: prev.plays + 1, best: Math.max(prev.best, indep.length), badge: true, lastAt: Date.now() };
    ls.set(store);
    q("rl-station").textContent = "終點！";
    q("rl-body").innerHTML = `<div class="rl-end"><h3>🏁 接力完成</h3>
      <p>接觸 <b>${words.length}</b> 詞／獨立答對 <b>${indep.length}</b> 詞／需再練 <b>${again.length}</b> 詞</p>
      ${again.length ? `<p class="rl-small">需再練：${again.map(esc).join("、")}</p>` : ""}
      <p class="rl-small">「獨立答對」＝這個字每一站的第一次作答都對、沒有用提示。重試、提示和速度都不算熟練；過幾天換句子再測才算數。電腦訓練對手只是固定配速。</p>
      ${newBadge ? '<p class="rl-badge">🎖️ 得到「機場接力」徽章</p>' : '<p class="rl-small">這一輪的徽章已經拿過了。</p>'}
      <div class="rl-row"><button type="button" class="rl-go" id="rl-again">再跑一次</button><button type="button" id="rl-done">回到遊戲</button></div></div>`;
    // missed words (a wrong first answer, not a hint or timeout) can get the bilingual cards
    if (typeof Bilingual !== "undefined") {
      words.filter((w) => firsts(w).includes("wrong")).forEach((w) => Bilingual.noteWord(w, "relay:" + r.id));
      if (Bilingual.pending()) {
        const bb = document.createElement("button");
        bb.type = "button";
        bb.id = "rl-bilingual";
        bb.textContent = `🧩 錯詞小卡（${Bilingual.pending()} 張，可略過）`;
        bb.onclick = () => { bb.disabled = true; Bilingual.open(() => bb.remove()); };
        q("rl-body").querySelector(".rl-end .rl-row").prepend(bb);
      }
    }
    q("rl-again").onclick = () => { const o = R.onClose; R = null; open({ round: r.id, onClose: o }); };
    q("rl-done").onclick = close;
    R.result = { met: words.length, independent: indep.slice(), again: again.slice(), newBadge };
  }

  return {
    open, close, load,
    get isOpen() { return !!R && !!el && !el.hidden; },
    get state() { return R && { first: { ...R.first }, me: R.me, bot: R.bot, total: R.total, cur: R.cur && { st: R.cur.st, w: R.cur.w && R.cur.w.w, kind: R.cur.kind, practice: !!R.cur.practice, hint: R.cur.hint, opts: R.cur.opts }, result: R.result, timer: R.timer, clock: R.clock && R.clock.left }; },
    get saved() { return ls.get(); },
  };
})();
if (typeof module !== "undefined") module.exports = Relay;
