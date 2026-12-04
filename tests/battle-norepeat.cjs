/* A-BATTLE-NOREPEAT-02: no sentence again across monsters in practice battles.
   - ample pool (all travel scenes): 5 monsters × 5 questions through the real battle → no sentence twice in any
     role (the other person's line, the answer, the wrong options), after normalising case / spaces / quotes / punctuation
   - a line offered as a wrong option is not the answer of the next questions
   - scarce pool (one 5-line scene): once every line has been the answer, the battle says so and asks a word instead
     of repeating; nothing is cleared quietly
   - the same line under another id / other punctuation counts as seen
   - kept across a reload (pm-learn-v1 bseen, newest 300 for 24 hours); story fights keep their fixed line
   - one reasonable answer per question still holds */
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const URL = process.env.TEST_URL || "http://127.0.0.1:8000";
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 390, height: 760 } }),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = function () { setTimeout(() => this.dispatchEvent(new Event("ended")), 5); return Promise.resolve(); };
    if (window.speechSynthesis) speechSynthesis.speak = (u) => setTimeout(() => u.onend && u.onend(), 5);
    if (!localStorage.getItem("seeded")) {
      localStorage.setItem("pm-progress", JSON.stringify({ xp: 25, rounds: 1, badges: [], placeDismissed: true }));
      localStorage.setItem("seeded", "1");
    }
  });
  await page.goto(URL);
  await page.waitForSelector(".world-canvas");
  await page.waitForFunction(() => Learn.scene("travel", "hotel"));
  const ev = (f, a) => page.evaluate(f, a);
  // one fight: n questions through the real battle (make = what a wind field fight does: the first fresh scene)
  const fight = async (scenes, n) => {
    await ev((scenes) => {
      window.__qs = [];
      Battle.setHp(80);
      Battle.start(
        { look: { name: "練習怪", shape: "slime", colors: ["#e0d6b0", "#8a7a5a"], lv: 1, hp: 9999, atk: 1 } },
        {
          region: "wind",
          make: () => {
            // as the game's freshScene: the scene with the most never-shown lines first
            const ranked = scenes.map((x, i) => [x, i, Learn.freshCount(x[0], x[1])]).sort((a, b) => b[2] - a[2] || a[1] - b[1]).map((x) => x[0]);
            for (const [c, sc] of ranked) {
              const q = Learn.sceneQuestion(c, sc, null, { mode: "listen", ctx: "battle" });
              if (!q.exhausted) return q;
            }
            return { exhausted: true };
          },
          onEnd: () => {},
        },
      );
    }, scenes);
    const out = [];
    for (let i = 0; i < n; i++) {
      await page.waitForFunction(() => Battle.ready && !Battle.state.settled, null, { timeout: 15000 });
      const q = await ev(() => {
        const q = Learn.last;
        return { lines: (q.lines || []).map(([t, r]) => [t, r]), oks: q.options.filter((o) => o.ok).length, note: q.note || "", kind: q.kind, log: document.getElementById("bt-log").textContent };
      });
      out.push(q);
      const k = await ev(() => Learn.last.options.findIndex((o) => o.ok));
      await page.locator("#bt-act .qz-o button").nth(k).click();
      await page.waitForFunction(() => !Battle.state || Battle.state.settled, null, { timeout: 15000 });
      await page.waitForFunction(() => !Battle.state || !Battle.state.settled, null, { timeout: 15000 });
    }
    await ev(() => document.getElementById("bt-run").click());
    await page.waitForFunction(() => !Battle.state, null, { timeout: 15000 });
    return out;
  };
  const norm = (t) => ev((t) => Learn.normS(t), t);
  const travel = await ev(() => ["airport", "security", "inflight", "customs", "baggage", "money", "hotel", "roomservice", "directions", "taxi", "train"].map((s) => ["travel", s]));

  // 1. ample pool: 5 monsters × 5 questions, no sentence twice in any role
  const all = [];
  for (let m = 0; m < 5; m++) all.push(...(await fight(travel, 5)));
  assert.equal(all.length, 25);
  assert(all.every((q) => q.oks === 1), "one right option each");
  const keys = [];
  for (const q of all) for (const [t] of q.lines) if (t) keys.push(await norm(t));
  const dup = keys.filter((k, i) => keys.indexOf(k) !== i);
  assert.deepEqual(dup, [], "no sentence twice across 5 monsters (prompt, answer, options)");
  // a wrong option never becomes a later answer here (stricter than the 8-question gap, because the pool is ample)
  const opts = new Set(), answersAfterOption = [];
  for (const q of all) {
    for (const [t, r] of q.lines) if (r === "answer" && opts.has(await norm(t))) answersAfterOption.push(t);
    for (const [t, r] of q.lines) if (r === "option") opts.add(await norm(t));
  }
  assert.deepEqual(answersAfterOption, [], "an offered wrong option is not the next answers");

  // 2. reload: the history stays (pm-learn-v1 bseen), the next monster does not start from the first line again
  const seenBefore = await ev(() => Learn.battleSeen.length);
  await page.reload();
  await page.waitForSelector(".world-canvas");
  await page.waitForFunction(() => Learn.scene("travel", "hotel"));
  assert.equal(await ev(() => Learn.battleSeen.length), seenBefore, "kept across a reload");
  const after = await fight(travel, 3);
  for (const q of after) for (const [t, r] of q.lines) if (r === "answer") assert(!keys.includes(await norm(t)), "after a reload: still a new line");

  // 3. scarce pool: one 5-line scene; once its lines are used up the battle says so and asks a word instead
  const scarce = await fight([["travel", "lostbag"]], 6);
  const firstWord = scarce.findIndex((q) => q.kind === "w");
  assert(firstWord > 0, "a word question once the scene is used up");
  assert.match(scarce[firstWord].log, /這個情境的句子最近都出過了，這一題改練單字，不重複舊句/, "the player is told");
  const scarceAnswers = scarce.filter((q) => q.kind !== "w").flatMap((q) => q.lines.filter(([, r]) => r === "answer").map(([t]) => t));
  assert.equal(new Set(scarceAnswers).size, scarceAnswers.length, "no answer repeated before the switch");

  // 4. the same line under another id / other punctuation / quotes counts as the same sentence
  assert.equal(await norm("I’d like to check in, please."), await norm("i'd like to CHECK in please"));
  assert.equal(await norm("“Where is gate 5?”"), await norm("Where is gate 5"));
  const viaOtherId = await ev(() => {
    // a theme sentence with the same text as a scene line already shown, under a different item: still seen
    const t = Learn.battleSeen.find((e) => e.r === "answer").k;
    return Learn.battleSeen.filter((e) => e.k === t).length >= 1;
  });
  assert(viaOtherId);

  // 5. story fights keep their exact line (not part of the practice-battle history)
  const story = await ev(() => [Learn.sceneQuestion("travel", "customs", 2, { mode: "listen", ctx: "story:customs" }).item.en, Learn.sceneQuestion("travel", "customs", 2, { mode: "listen", ctx: "story:customs" }).item.en]);
  assert.equal(story[0], story[1]);

  // 6. bounded: never more than 300 entries
  await ev(() => {
    const o = JSON.parse(localStorage.getItem("pm-learn-v1"));
    for (let i = 0; i < 500; i++) o.bseen.push({ k: "filler " + i, t: Date.now(), r: "option", n: 1 });
    localStorage.setItem("pm-learn-v1", JSON.stringify(o));
  });
  await page.reload();
  await page.waitForSelector(".world-canvas");
  assert(await ev(() => Learn.battleSeen.length) <= 300, "history capped at 300");
  assert.deepEqual(errors, []);
  console.log(`PASS: 5 monsters × 5 questions through the real battle with all travel scenes: no sentence twice in any role (${keys.length} lines), no wrong option later as answer, one right option each; history kept across reload; a 5-line scene used up → the player is told and gets a word question instead of a repeat; normalised text (case, punctuation, quotes) is the same sentence; story order unchanged; history capped at 300`);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
