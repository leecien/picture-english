/* AUDIO-INCIDENT-01 end to end in the game page: the real audio-practice engine (0.2.1) + the real practice screen.
   Recording is real (Chromium fake microphone playing a speech file → getUserMedia → MediaRecorder → level meter);
   SpeechRecognition is a stand-in that returns no text (no-speech) while recording, the incident's pattern.
   NOT a device test: what a phone's recogniser really does still needs the player's phone. */
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");
const URL = (process.env.TEST_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const WAV = path.join(__dirname, "../modules/audio-practice/tests/fixtures/speech.wav");
function mockSR() {
  // window.__sr.mode: "no-speech" (error, then end) or "ok" (a final result)
  window.__sr = { mode: "no-speech", alts: ["I can do the research part"], starts: [] };
  class FakeSR {
    start() {
      const cfg = window.__sr, me = this;
      cfg.starts.push(cfg.mode);
      const fire = (n, e) => me["on" + n] && me["on" + n](e || {});
      setTimeout(() => {
        fire("start"); fire("audiostart");
        if (cfg.mode === "ok") {
          fire("soundstart"); fire("speechstart");
          setTimeout(() => { const a = [{ transcript: cfg.alts[0], confidence: 0.9 }]; a.isFinal = true; fire("result", { results: [a] }); fire("end"); }, 1200);
        } else setTimeout(() => { fire("error", { error: cfg.mode }); fire("end"); }, 1500);
      }, 20);
    }
    stop() { setTimeout(() => this.onend && this.onend({}), 20); }
    abort() { setTimeout(() => { this.onerror && this.onerror({ error: "aborted" }); this.onend && this.onend({}); }, 10); }
  }
  window.SpeechRecognition = window.webkitSpeechRecognition = FakeSR;
  speechSynthesis.speak = (u) => setTimeout(() => u.onend && u.onend(), 30);
}
(async () => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${WAV}`, "--autoplay-policy=no-user-gesture-required"],
  });
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["microphone"] });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(mockSR);
    await page.addInitScript(() => localStorage.setItem("pm-progress", JSON.stringify({ xp: 40, rounds: 1, badges: [], placeDismissed: true })));
    await page.goto(URL + "/");
    await page.waitForSelector(".world-canvas");
    assert.equal(await page.evaluate(() => AudioPractice.VERSION), "0.2.1", "the game loads engine 0.2.1");
    const before = await page.evaluate(() => ({ p: localStorage.getItem("pm-progress"), c: localStorage.getItem("pm-cards"), a: localStorage.getItem("pm-ability-v1") }));
    const results = [];
    await page.exposeFunction("__onResult", (r) => results.push(r));
    await page.evaluate(() => AudioSession.open({ items: [{ id: "x", en: "I can do the research part.", zh: "我可以負責資料研究的部分。" }], label: "跟讀", onResult: (r) => window.__onResult(r) }));
    await page.locator("#as-demo").click();
    await page.waitForFunction(() => !document.querySelector("#as-start").disabled, null, { timeout: 15000 });
    const msg = () => page.locator("#as-message").textContent();

    // 1. recording + recognition together; recognition returns no text; the fake microphone really recorded speech
    await page.locator("#as-start").click();
    await page.waitForTimeout(2600);
    await page.locator("#as-stop").click().catch(() => {});
    await page.waitForFunction(() => !document.querySelector("#as-start").disabled, null, { timeout: 15000 });
    const m1 = await msg();
    assert.match(m1, /錄音已保留，但未辨識到文字；可重播或重試，這次不計分/, "the incident case gets the right wording: " + m1);
    assert.doesNotMatch(m1, /沒有聽到說話/);
    assert(await page.locator("#as-replay").isVisible(), "the round's own recording can be played back");
    assert(await page.locator("#as-sr-only").isVisible(), "one recognition-only retry offered");
    assert(await page.locator(".aus-token-pending").count() > 0);
    assert.equal(await page.locator(".aus-token-unsure, .aus-token-missing, .aus-token-different").count(), 0, "no word judged");
    await page.locator("#as-diag summary").click();
    const d1 = await page.locator("#as-diag-body").textContent();
    assert.match(d1, /引擎 0\.2\.1/);
    assert.match(d1, /錯誤 recognition-empty/);
    assert.match(d1, /錄音 有・\d+ bytes/);
    assert.match(d1, /引擎事件：第 \d+ 次｜辨識支援｜麥克風權限 \w+｜同時錄音 是｜事件 .*error:no-speech@\d+ms.*｜錯誤 recognition-empty（瀏覽器：no-speech）/);

    // 2. the stated recognition-only retry: no recording this time, recognition gives text → a real word-by-word result
    await page.evaluate(() => (window.__sr.mode = "ok"));
    await page.locator("#as-sr-only").click();
    assert.match(await msg(), /這次只做辨識，本次未保留錄音/);
    assert(await page.locator("#as-replay").isHidden(), "the previous round's recording is not offered as this round's");
    await page.waitForFunction(() => !document.querySelector("#as-start").disabled, null, { timeout: 15000 });
    assert.match(await msg(), /逐字辨識吻合/);
    assert(await page.locator(".aus-token-heard").count() >= 5);
    assert.match(await page.locator("#as-diag-body").textContent(), /同時錄音 否/);
    assert(await page.locator("#as-sr-only").isHidden(), "offered once");

    // 3. nothing scored by the failure or by shadowing; saves untouched
    assert.equal(results.length, 0, "shadowing never reports completion");
    assert.deepEqual(await page.evaluate(() => ({ p: localStorage.getItem("pm-progress"), c: localStorage.getItem("pm-cards"), a: localStorage.getItem("pm-ability-v1") })), before, "no XP, card or ability write");
    assert.deepEqual(errors, []);
    console.log("PASS: game page + engine 0.2.1 + real fake-mic recording, recognition returning no text → 錄音已保留／尚未評分／不計分 with the round's recording playable, engine event timeline in the diagnostic summary; the stated recognition-only retry records nothing and gives a word-by-word result; no XP, card or ability write (recogniser simulated, not a device test)");
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
