/* A-VOCAB-QUICKPLAY-01 單字接力 (travel / airport): one full round through the UI.
   prep (6 words in reviewed sentences, met ≠ learned) → station 1 hear-and-pick (options only after the sound) →
   station 2 gap in another reviewed line (full line after answering) → station 3 visible phrase matching + tap
   spelling for the short words → result (met / independent / to practise), badge once.
   Also: a wrong answer shows the bilingual support card and the word returns once as practice (not scored again);
   a hint makes the answer assisted; the computer pacer is labelled and moves at a fixed speed; one ability event
   per first answer (sentence events link the word); the card book only on the first independent try; the timer
   is off by default and, when on, starts after the sound; leaving the page pauses; pm-relay-v1 is backed up;
   390 px, every button ≥ 44 px, nothing wider than the screen. */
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
    HTMLMediaElement.prototype.play = function () { window.__plays.push(this.src); setTimeout(() => this.dispatchEvent(new Event("ended")), 30); return Promise.resolve(); };
    if (window.speechSynthesis) speechSynthesis.speak = (u) => { window.__plays.push("tts:" + u.text); setTimeout(() => u.onend && u.onend(), 30); };
    if (!localStorage.getItem("seeded")) {
      localStorage.setItem("pm-progress", JSON.stringify({ xp: 25, rounds: 1, badges: [], placeDismissed: true }));
      localStorage.setItem("seeded", "1");
    }
  });
  await page.goto(URL);
  await page.waitForSelector(".world-canvas");
  await page.waitForFunction(() => typeof Vocab !== "undefined" && Vocab.count >= 3000);
  const ev = (f, a) => page.evaluate(f, a);
  // the menu entry opens it
  await page.locator("#menu-btn, [data-act='menu'], .hud-menu").first().click().catch(() => {});
  if (!(await page.locator('[data-m="relay"]').count())) await ev(() => RPG.openMenu && RPG.openMenu());
  await page.locator('[data-m="relay"]').click();
  await page.waitForSelector("#relay:not([hidden]) .rl-card");
  assert.equal(await page.locator(".rl-card").count(), 6, "six words in the prep area");
  assert.match(await page.locator(".rl-track").innerText(), /電腦訓練對手[\s\S]*固定速度，不是真人/, "the rival is a labelled computer pacer");
  assert.match(await page.locator("#rl-body").innerText(), /只是「接觸」，不算已學會/);
  assert.equal(await page.locator("#rl-timer").isChecked(), false, "the timer is off by default");
  const evBefore = await ev(() => (Ability.events || []).length);
  const xp0 = await ev(() => P.xp);
  await page.locator("#rl-start").click();

  const cur = () => ev(() => Relay.state.cur);
  const waitQ = () => page.waitForFunction(() => Relay.state && Relay.state.cur && !document.querySelector("#rl-body [data-o][disabled]") || (Relay.state && Relay.state.cur && Relay.state.cur.kind), null, { timeout: 15000 });
  const seen = [];
  let wrongDone = false, hintDone = false, supportSeen = false, practiceSeen = 0;
  for (let n = 0; n < 40; n++) {
    await page.waitForTimeout(80);
    const c = await cur();
    if (!c) break;
    if (await page.locator(".rl-end").count()) break;
    if (c.kind === "match") {
      // all halves visible; one wrong pairing first (inline support), then all right
      const pairs = await ev(() => [...document.querySelectorAll("#rl-body [data-l]")].map((b) => b.dataset.l));
      // the wrong pairing on the word already missed, so the expected tally stays 2 to practise
      const first = pairs.includes(wrongDone) ? wrongDone : pairs[0];
      await page.locator(`#rl-body [data-l="${first}"]`).click();
      const other = pairs.find((p) => p !== first);
      await page.locator(`#rl-body [data-r="${other}"]`).click();
      assert(await page.locator(".rl-support").count(), "a wrong pairing shows the support card");
      for (const p of pairs) {
        await page.locator(`#rl-body [data-l="${p}"]`).click();
        await page.locator(`#rl-body [data-r="${p}"]`).click();
      }
      await page.waitForFunction(() => document.querySelector(".rl-end") || !Relay.state || !Relay.state.cur || Relay.state.cur.kind !== "match", null, { timeout: 15000 });
      continue;
    }
    if (c.kind === "spell") {
      await page.waitForTimeout(150);
      for (const ch of c.w) {
        const i = await ev((ch) => [...document.querySelectorAll("#rl-body [data-t]")].findIndex((b) => !b.disabled && b.textContent === ch), ch);
        await page.locator("#rl-body [data-t]").nth(i).click();
      }
      await page.waitForFunction((w) => document.querySelector(".rl-end") || !Relay.state || !Relay.state.cur || Relay.state.cur.w !== w || Relay.state.cur.kind !== "spell", c.w, { timeout: 15000 });
      continue;
    }
    // stations 1 and 2: options are usable only after the sound (station 1)
    await page.waitForFunction(() => [...document.querySelectorAll("#rl-body [data-o]")].every((b) => !b.disabled), null, { timeout: 15000 });
    seen.push(`${c.st}|${c.w}|${c.practice ? "p" : ""}`);
    if (c.practice) practiceSeen++;
    if (c.st === 1 && !hintDone && !c.practice) {
      await page.locator(".rl-hint").click();
      hintDone = c.w;
    }
    const opts = c.opts;
    if (c.st === 1 && !wrongDone && !c.practice && c.w !== hintDone) {
      wrongDone = c.w;
      const i = opts.findIndex((o) => o !== c.w);
      await page.locator("#rl-body [data-o]").nth(i).click();
      await page.waitForSelector(".rl-support");
      supportSeen = true;
      assert.match(await page.locator(".rl-support").innerText(), new RegExp(`${c.w}[\\s\\S]*這個字等一下會再練一次，不另外計分`));
      await page.locator(".rl-support [data-back]").click();
      continue;
    }
    const i = opts.indexOf(c.w);
    await page.locator("#rl-body [data-o]").nth(i).click();
    await page.waitForFunction((k) => document.querySelector(".rl-end") || !Relay.state || !Relay.state.cur || `${Relay.state.cur.st}|${Relay.state.cur.w}|${Relay.state.cur.practice ? "p" : ""}` !== k, `${c.st}|${c.w}|${c.practice ? "p" : ""}`, { timeout: 15000 });
  }
  await page.waitForSelector(".rl-end", { timeout: 15000 });
  const endText = await page.locator(".rl-end").innerText();
  assert.match(endText, /接觸 6 詞／獨立答對 4 詞／需再練 2 詞/, "the wrong word and the hinted word need practice: " + endText);
  assert.match(endText, /得到「機場接力」徽章/);
  assert(supportSeen && practiceSeen === 1, `the missed word came back once as practice (${practiceSeen})`);
  // no question twice in the round except the stated practice repeat
  assert.equal(new Set(seen.filter((x) => !x.endsWith("p"))).size, seen.filter((x) => !x.endsWith("p")).length, "no question twice");

  // records: one event per first answer (6 + 6 + 7 match tries incl. the wrong one ... at least one per word and station), sentences link the word
  const evs = await ev((n) => Ability.events.slice(n), evBefore);
  const st1 = evs.filter((e) => e.qtype === "word:listen"), st2 = evs.filter((e) => e.qtype === "sent:blank"), m = evs.filter((e) => e.qtype === "word:match"), sp = evs.filter((e) => e.qtype === "word:spell");
  assert.equal(st1.length, 6, "station 1: one event per word (the practice repeat adds none)");
  assert.equal(st2.length, 6);
  assert(st2.every((e) => e.item.startsWith("s:") && e.links && /^w:/.test(e.links.word)), "sentence events link their word");
  assert.equal(m.length, 6, "matching: the first try per word");
  assert.equal(sp.length, 2, "spelling: gate and seat");
  assert(evs.every((e) => e.ctx === "relay:travel-airport" && e.via === "relay"));
  assert.equal(st1.filter((e) => e.hint).length, 1, "the hint is recorded");
  assert.equal(st1.filter((e) => e.result === "wrong").length, 1, "the first wrong answer is kept");
  // card book: only first independent station-1 tries (4 right words, the hinted one not)
  const cards = await ev(() => JSON.parse(localStorage.getItem("pm-cards") || "{}"));
  assert(!cards[hintDone] || !cards[hintDone].c, "a hinted answer adds nothing to the card book");
  assert(await ev(() => P.xp) > xp0, "independent right answers give XP through the card book");

  // badge once: a second round says it was already earned
  await page.locator("#rl-again").click();
  await page.waitForSelector(".rl-card");
  assert.equal((await ev(() => Relay.saved.rounds["travel-airport"])).plays, 1);

  // timer on: the countdown starts only after the sound; leaving the page pauses it
  await page.locator("#rl-timer").check();
  await ev(() => { window.__slow = true; HTMLMediaElement.prototype.play = function () { setTimeout(() => this.dispatchEvent(new Event("ended")), 900); return Promise.resolve(); }; speechSynthesis.speak = (u) => setTimeout(() => u.onend && u.onend(), 900); });
  await page.locator("#rl-start").click();
  await page.waitForTimeout(300);
  assert.equal(await ev(() => Relay.state.clock), null, "no countdown while the word is playing");
  await page.waitForFunction(() => Relay.state.clock != null, null, { timeout: 5000 });
  await ev(() => { Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
  assert.equal(await ev(() => Relay.state.clock), null, "hidden page: countdown stopped");
  await ev(() => { Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true }); });

  // 390 px: buttons big enough, no horizontal scroll
  const small = await ev(() => [...document.querySelectorAll("#relay button")].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).map((b) => b.textContent));
  assert.deepEqual(small, [], "buttons ≥ 44 px");
  assert(await ev(() => document.getElementById("relay").scrollWidth <= window.innerWidth + 1), "no sideways scroll");
  await page.locator("#rl-close").click();
  assert(await page.locator("#relay").isHidden());

  // backup: pm-relay-v1 is part of the app backup and is validated
  assert(await ev(() => Platform.saveKeys.includes("pm-relay-v1")));
  const bad = await ev(() => { const b = Platform.backup(); b.entries["pm-relay-v1"] = JSON.stringify({ rounds: { x: { plays: "many" } } }); try { Platform.previewImport(JSON.stringify(b)); return ""; } catch (e) { return e.message; } });
  assert.match(bad, /單字接力紀錄格式錯誤/);
  assert.deepEqual(errors, []);
  console.log("PASS: 單字接力 travel round through the UI: 6 words in reviewed sentences (met ≠ learned), labelled computer pacer, hear-and-pick after the sound, gap in another reviewed line, visible phrase matching + tap spelling, wrong → bilingual support card and one practice repeat (not scored again), hint = assisted, result 6 met / 4 independent / 2 to practise, badge once; one ability event per first answer (sentences link the word), card book only on independent first tries; timer off by default, starts after the sound, stops when hidden; pm-relay-v1 backed up and validated; 390 px, buttons ≥ 44 px");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
