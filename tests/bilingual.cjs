/* A-BILINGUAL-REVIEW-01 錯詞雙語支援卡, through the real battle:
   - a first answer wrong on a sentence with "schedule" → after the victory an optional 「🧩 錯詞小卡」 button
   - card: ① mixed memory line (今天的 schedule 排得很滿。) + full Chinese, tap the word for its meaning
           ② full English with the key word marked (colour + underline) and the noun note
           ③ one gap: recorded as practice (revealed), the bilingual hint as assisted
   - the retest: in a later battle, some questions on, a different reviewed sentence with nothing played first →
     an independent event (no revealed / hint) linking the word; never in the battle where the word was missed
   - next time the verb sense (schedule a meeting) comes, not the same card again within 3 days
   - skipping records nothing; a missed word without a reviewed card is listed as missing; KK fights add nothing;
     pm-bilingual-v1 is in the app backup */
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const URL = process.env.TEST_URL || "http://127.0.0.1:8000";
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } }),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.__plays = [];
    HTMLMediaElement.prototype.play = function () { window.__plays.push(this.src); setTimeout(() => this.dispatchEvent(new Event("ended")), 20); return Promise.resolve(); };
    if (window.speechSynthesis) speechSynthesis.speak = (u) => { window.__plays.push("tts:" + u.text); setTimeout(() => u.onend && u.onend(), 20); };
    if (!localStorage.getItem("seeded")) {
      localStorage.setItem("pm-progress", JSON.stringify({ xp: 25, rounds: 1, badges: [], placeDismissed: true }));
      localStorage.setItem("seeded", "1");
    }
  });
  await page.goto(URL);
  await page.waitForSelector(".world-canvas");
  await page.waitForFunction(() => Learn.scene("work", "meeting") && Bilingual.entries.length === 6);
  const ev = (f, a) => page.evaluate(f, a);
  // a battle whose questions are given by `kind`: "schedule" (the meeting line with schedule) or "word"
  const fight = (plan, hp) =>
    ev(({ plan, hp }) => {
      window.__plan = plan.slice();
      Battle.setHp(80);
      Battle.start({ look: { name: "練習怪", shape: "slime", colors: ["#e0d6b0", "#8a7a5a"], lv: 1, hp: hp || 900, atk: 1 } }, {
        region: "wind",
        make: () => {
          const k = window.__plan.shift() || "word";
          if (k === "schedule") {
            const sc = Learn.scene("work", "meeting");
            return Learn.sceneQuestion("work", "meeting", sc.items.findIndex((x) => /schedule/.test(x.en)), { mode: "zh", ctx: "story:test" });
          }
          return Learn.wordQuestion(null, null, "battle");
        },
        onEnd: (r) => (window.__ended = r),
      });
    }, { plan, hp });
  const answer = async (ok) => {
    await page.waitForFunction(() => Battle.ready, null, { timeout: 15000 });
    const i = await ev((ok) => Learn.last.options.findIndex((o) => !!o.ok === ok), ok);
    await page.locator("#bt-act .qz-o button").nth(i).click();
    if (!ok) {
      await page.waitForSelector("#bt-next");
      await page.locator("#bt-next").click();
    }
  };
  const n0 = await ev(() => Ability.events.length);

  // 1. a missed "schedule" sentence, then a win → the card button on the victory screen
  await fight(["schedule", "word"], 1);
  await answer(false);
  await answer(true);
  await page.waitForSelector("#bt-bilingual");
  assert.match(await page.locator("#bt-bilingual").innerText(), /錯詞小卡（1 張，可略過）/);
  await page.locator("#bt-bilingual").click();
  await page.waitForSelector("#bl-cards:not([hidden])");
  // ① mixed line + full Chinese; the word shows its meaning
  assert.match(await page.locator("#bl-body").innerText(), /今天的\s*schedule\s*排得很滿。[\s\S]*完整中文：我今天的行程排得很滿。[\s\S]*不是最後要說的英文/);
  await page.locator("#bl-word").click();
  assert.match(await page.locator("#bl-mean").innerText(), /schedule（名詞）：行程（表）/);
  await page.locator("#bl-next").click();
  // ② full English, key word marked by colour and underline, the noun note
  assert.match(await page.locator(".bl-en").innerText(), /My schedule is full today\./);
  const key = await ev(() => { const k = document.querySelector(".bl-en .bl-key"); const cs = getComputedStyle(k); return { t: k.textContent, u: cs.textDecorationLine }; });
  assert.equal(key.t.replace(/[^a-z]/gi, ""), "schedule");
  assert.match(key.u, /underline/, "not colour alone");
  assert.match(await page.locator(".bl-note").innerText(), /my schedule（單數）[\s\S]*不說 many schedules/);
  await page.locator("#bl-next").click();
  // ③ one gap, with the bilingual hint → practice, assisted
  await page.locator("#bl-hint").click();
  const k3 = await ev(() => [...document.querySelectorAll("#bl-body [data-o]")].findIndex((b) => b.textContent === "schedule"));
  await page.locator("#bl-body [data-o]").nth(k3).click();
  assert.match(await page.locator("#bl-fb").innerText(), /換一句再考一次[\s\S]*才算獨立答對/);
  await page.locator("#bl-more").click();
  assert(await page.locator("#bl-cards").isHidden());
  let evs = await ev((n) => Ability.events.slice(n), n0);
  const cardEv = evs.find((e) => e.ctx === "bilingual:card");
  assert(cardEv && cardEv.revealed && cardEv.hint && cardEv.links.word === "w:schedule" && cardEv.item === "s:My schedule is full today.", "card gap = practice (revealed), hint recorded, linked to the word");
  assert.equal((await ev(() => Bilingual.saved)).retests.length, 1, "a retest is scheduled");
  await page.locator("#bt-claim").click();
  await page.waitForFunction(() => !Battle.state);

  // 2. the retest: a later battle, 5 questions on, a different reviewed sentence, nothing played first
  await fight(["word", "word", "word", "word", "word", "word", "word"]);
  let retest = null;
  for (let i = 0; i < 6 && !retest; i++) {
    await page.waitForFunction(() => Battle.ready, null, { timeout: 15000 });
    const q = await ev(() => ({ ctx: Learn.last.ctx, prompt: document.querySelector("#bt-act .qz-p").innerText, t: Battle.state.turn }));
    if (q.ctx === "bilingual:retest") retest = q;
    else await answer(true);
  }
  assert(retest, "the retest came");
  assert.equal(retest.t, 5, "after 5 questions");
  assert.match(retest.prompt, /之前的錯詞，換一句再試[\s\S]*你明天的行程是什麼？[\s\S]*What's your ＿＿＿ for tomorrow\?/);
  assert(!(await ev(() => window.__plays.some((p) => /schedule for tomorrow/.test(p)))), "nothing played before answering");
  await answer(true);
  evs = await ev((n) => Ability.events.slice(n), n0);
  const rt = evs.find((e) => e.ctx === "bilingual:retest");
  assert(rt && rt.result === "correct" && !rt.revealed && !rt.hint && rt.links.word === "w:schedule" && rt.item === "s:What's your schedule for tomorrow?", "the retest is an independent event");
  assert.equal((await ev(() => Bilingual.saved)).retests.length, 0);
  await ev(() => document.getElementById("bt-run").click());
  await page.waitForFunction(() => !Battle.state);

  // 3. missed again: the verb sense now (the noun card waits 3 days); skipping records nothing
  await fight(["schedule", "word"], 1);
  await answer(false);
  await answer(true);
  await page.locator("#bt-bilingual").click();
  assert.match(await page.locator("#bl-body").innerText(), /我想\s*schedule\s*一場明天下午的會議。/, "the verb sense this time");
  const before = await ev(() => Ability.events.length);
  await page.locator("#bl-skip").click();
  assert(await page.locator("#bl-cards").isHidden());
  assert.equal(await ev(() => Ability.events.length), before, "skipping records nothing");
  assert.equal((await ev(() => Bilingual.saved)).shown["schedule-v"], undefined, "a skipped card is not marked shown");
  await page.locator("#bt-claim").click();

  // 4. a missed word with no reviewed card → listed as missing, never invented
  await ev(() => Bilingual.noteWord("zebra", "test"));
  assert.equal((await ev(() => Bilingual.saved)).missing.zebra, 1);
  assert.equal(await ev(() => Bilingual.pending()), 0);
  // 5. KK sound questions never feed it
  await ev(() => Bilingual.noteMiss({ recK: "w", item: { w: "passport" }, reveal: "right-only", kind: "sound", answer: { en: "passport" } }, "kk"));
  assert.equal(await ev(() => Bilingual.pending()), 0);
  // 6. backup
  assert(await ev(() => Platform.saveKeys.includes("pm-bilingual-v1")));
  assert.deepEqual(errors, []);
  console.log("PASS: missed 'schedule' sentence → optional card after the win: mixed memory line + full Chinese, tap for meaning, full English with the key word coloured AND underlined, noun note (my schedule, not many schedules), one gap = practice (revealed, hint = assisted, linked word); retest in a later battle after 5 questions with a different reviewed sentence, nothing played first, independent event; missed again → the verb sense, skipping records nothing; no reviewed card → listed missing; KK questions excluded; pm-bilingual-v1 backed up");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
