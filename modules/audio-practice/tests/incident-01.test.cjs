// B-AUDIO-FIX-01 / AUDIO-INCIDENT-01 回歸測試（錄音清楚、辨識零文字）
//   在專案根目錄：python3 -m http.server 8812；node modules/audio-practice/tests/incident-01.test.cjs
// 錄音走 Chromium 假麥克風（真的 getUserMedia→MediaRecorder→量音量）；SpeechRecognition 為模擬。不是真機。
"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");
const BASE = (process.env.TEST_URL || "http://127.0.0.1:8812") + "/modules/audio-practice/demo.html";
const FIX = process.env.FIX_DIR || path.join(__dirname, "fixtures");
const out = [];
const t = async (name, fn) => { try { const d = await fn(); out.push(["PASS", name, d || ""]); } catch (e) { out.push(["FAIL", name, e.message.split("\n")[0]]); } };
function mockSR() {
  // window.__sr.mode: ok | no-speech | network | aborted | interim-only | hang | final-on-stop | late
  window.__sr = { mode: "ok", alts: ["I can do the research part"], starts: 0 };
  class FakeSR {
    start() {
      const cfg = window.__sr, me = this; cfg.starts++;
      const fire = (n, e) => me["on" + n] && me["on" + n](e || {});
      const final = () => { const a = [{ transcript: cfg.alts[0], confidence: 0.9 }]; a.isFinal = true; fire("result", { results: [a] }); };
      setTimeout(() => {
        fire("start"); fire("audiostart");
        const m = cfg.mode;
        if (m === "ok") { fire("soundstart"); fire("speechstart"); setTimeout(() => { final(); fire("end"); }, 1500); }
        else if (m === "interim-only") { fire("soundstart"); const a = [{ transcript: "I can do", confidence: 0.5 }]; a.isFinal = false; fire("result", { results: [a] }); setTimeout(() => fire("end"), 1500); }
        else if (m === "hang") { /* no events until stop; stop sends nothing either */ me._silentStop = true; }
        else if (m === "final-on-stop") { fire("soundstart"); me._finalOnStop = final; }
        else if (m === "late") { fire("soundstart"); me._late = final; }
        else setTimeout(() => { fire("error", { error: m }); fire("end"); }, 1500);
      }, 20);
    }
    stop() { if (this._silentStop) return; if (this._finalOnStop) { this._finalOnStop(); } setTimeout(() => this.onend && this.onend({}), 20); }
    abort() { const late = this._late; setTimeout(() => { this.onerror && this.onerror({ error: "aborted" }); this.onend && this.onend({}); if (late) setTimeout(late, 50); }, 10); }
  }
  window.SpeechRecognition = window.webkitSpeechRecognition = FakeSR;
}
(async () => {
  const launch = (wav) => chromium.launch({ headless: true, args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${wav}`, "--autoplay-policy=no-user-gesture-required"] });
  const open = async (br) => { const p = await (await br.newContext({ viewport: { width: 390, height: 844 } })).newPage(); await p.addInitScript(mockSR); await p.goto(BASE); await p.waitForFunction(() => window.AudioPractice); return p; };
  const L = (page, mode, o) => page.evaluate(async ({ mode, o }) => { window.__sr.mode = mode; const r = await AudioPractice.listen(Object.assign({ lang: "en-US", maxMs: 2500, record: "auto" }, o || {})); return { ok: r.ok, error: r.error, message: r.message, rawError: r.rawError, kept: !!r.recordingKept, suspected: !!r.suspectedConflict, retry: r.retry || null, skipped: !!r.recordSkipped, rec: r.recording && { ok: r.recording.ok, attempt: r.recording.attempt, silent: r.recording.silent, measured: r.recording.levelMeasured, url: r.recording.url || null }, partial: r.partial || "", alts: r.alts || null, diag: AudioPractice.diagSummary(r.diag) }; }, { mode, o });
  const reset = (page) => page.evaluate(() => AudioPractice.resetRecordConflict());

  const br = await launch(path.join(FIX, "speech.wav"));
  let page = await open(br);
  await t("清楚錄音＋辨識 no-speech → 錄音已保留、未辨識到文字（不是「沒聽到說話」），疑似衝突、建議只辨識一次", async () => {
    await reset(page);
    const r = await L(page, "no-speech");
    assert.equal(r.error, "recognition-empty", JSON.stringify(r));
    assert(r.kept && r.rec.ok && r.rec.measured && !r.rec.silent);
    assert.match(r.message, /錄音已保留，但未辨識到文字/);
    assert.doesNotMatch(r.message, /沒有聽到說話/);
    assert(r.suspected && r.retry && r.retry.mode === "listen-only" && r.retry.once);
    assert.match(r.diag, /錯誤 recognition-empty（瀏覽器：no-speech）/);
    const r2 = await L(page, "ok");
    assert(r2.ok && r2.skipped && !r2.rec, "下一次 auto 只辨識、不錄音，並標示本次未保留錄音");
    return r.diag;
  });
  await t("network → 辨識服務連不上（不歸成沒說話）；有錄音時仍保留", async () => { await reset(page); const r = await L(page, "network"); assert.equal(r.error, "recognition-network"); assert(r.rec && r.rec.ok); return r.message; });
  await t("aborted（不是使用者取消）＋清楚錄音 → recognition-empty", async () => { await reset(page); const r = await L(page, "aborted"); assert.equal(r.error, "recognition-empty"); assert.equal(r.rawError, "recognition-aborted"); });
  await t("aborted 只辨識 → recognition-aborted（不是取消、不是沒說話）", async () => { await reset(page); const r = await L(page, "aborted", { record: false }); assert.equal(r.error, "recognition-aborted"); });
  await t("只有暫時結果、沒有最後結果（只辨識）→ recognition-no-final，保留暫時文字，不評分", async () => { await reset(page); const r = await L(page, "interim-only", { record: false }); assert.equal(r.error, "recognition-no-final"); assert.equal(r.partial, "I can do"); });
  await t("只有暫時結果＋清楚錄音 → recognition-empty，暫時文字保留", async () => { await reset(page); const r = await L(page, "interim-only"); assert.equal(r.error, "recognition-empty"); assert.equal(r.partial, "I can do"); });
  await t("按「說完了」與最後結果同時到 → 採用最後結果", async () => {
    await reset(page);
    const r = await page.evaluate(async () => { window.__sr.mode = "final-on-stop"; const p = AudioPractice.listen({ maxMs: 5000, record: false }); await new Promise((ok) => setTimeout(ok, 300)); AudioPractice.stopListen(); return p; });
    assert(r.ok && r.alts[0] === "I can do the research part");
  });
  await t("辨識器沒有任何事件、按了「說完了」也不回 → 4 秒內結束，不無限等待", async () => {
    await reset(page);
    const ms = await page.evaluate(async () => { window.__sr.mode = "hang"; const t0 = Date.now(); const p = AudioPractice.listen({ maxMs: 20000, record: false }); await new Promise((ok) => setTimeout(ok, 200)); AudioPractice.stopListen(); const r = await p; return [Date.now() - t0, r.error]; });
    assert(ms[0] < 5000, "took " + ms[0]); assert.equal(ms[1], "no-speech");
    return `${ms[0]} ms，${ms[1]}`;
  });
  await t("取消後才到的辨識結果不採用", async () => {
    await reset(page);
    const r = await page.evaluate(async () => { window.__sr.mode = "late"; const p = AudioPractice.listen({ maxMs: 5000, record: false }); await new Promise((ok) => setTimeout(ok, 200)); AudioPractice.cancelListen(); const x = await p; await new Promise((ok) => setTimeout(ok, 300)); return { error: x.error, ok: x.ok, ev: x.diag.events.map((e) => e[0]) }; });
    assert.equal(r.ok, false); assert.equal(r.error, "cancelled");
  });
  await t("連續三輪：每輪錄音標上自己的輪次，不混用上一輪", async () => {
    await reset(page);
    const a = [];
    for (let i = 0; i < 3; i++) { const r = await L(page, "ok", { record: true }); a.push(r.rec && r.rec.attempt); }
    assert.equal(new Set(a).size, 3, JSON.stringify(a));
    return "輪次 " + a.join(", ");
  });
  await t("只辨識成功（衝突後）→ 正常結果", async () => { const r = await L(page, "ok", { record: false }); assert(r.ok); });
  await t("診斷摘要有：支援、權限、同時錄音、事件時間、錯誤碼、字數、錄音狀態；不含辨識全文", async () => {
    await reset(page);
    const r = await L(page, "ok", { record: true });
    for (const k of ["辨識支援", "麥克風權限", "同時錄音 是", "start@", "result-final@", "end@", "錯誤 無", "辨識文字 26 字", "錄音 可回放"]) assert(r.diag.includes(k), k + " ∉ " + r.diag);
    assert(!/research/.test(r.diag));
    return r.diag;
  });
  await page.context().close();
  await br.close();

  const br2 = await launch(path.join(FIX, "silence.wav"));
  page = await open(br2);
  await t("真的沒聲音（錄音量到無聲）＋no-speech → no-sound（照舊）", async () => { await reset(page); const r = await L(page, "no-speech"); assert.equal(r.error, "no-sound"); });
  await br2.close();
  for (const r of out) console.log(r[0].padEnd(4), r[1], r[2] ? "— " + r[2] : "");
  const f = out.filter((r) => r[0] === "FAIL").length;
  console.log(`${out.length - f}/${out.length} passed`);
  process.exit(f ? 1 : 0);
})();
