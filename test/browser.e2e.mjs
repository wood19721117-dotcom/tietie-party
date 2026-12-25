/**
 * 浏览器端到端验收：真实点击首页、创建/加入房间、开局、按灭词板、猜词和结算。
 *
 * 用法：
 *   1. 先 npm start
 *   2. 启动带 --remote-debugging-port=9333 的 Chrome
 *   3. node test/browser.e2e.mjs
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { CdpBrowser, sleep } from './cdp.mjs';

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:8787';
const CDP_PORT = Number(process.env.CDP_PORT || 9333);
const ARTIFACT_DIR = process.env.ARTIFACT_DIR || '.visual/e2e';

async function waitForText(page, selector, text, timeout = 6000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await page.evaluate(`(document.querySelector(${JSON.stringify(selector)})?.innerText || '').includes(${JSON.stringify(text)})`)) {
      return;
    }
    await sleep(80);
  }
  throw new Error(`Timed out waiting for text "${text}" in ${selector}`);
}

async function clickWord(page, word) {
  await page.click(`.word-tile[data-word="${word}"]`);
}

const browser = await CdpBrowser.connect({ debugPort: CDP_PORT });
mkdirSync(ARTIFACT_DIR, { recursive: true });
let host;
let guest;

try {
  host = await browser.newPage({ width: 390, height: 844, mobile: true });
  await host.goto(`${BASE_URL}/`);
  await host.fill('#name-input', '阿橘');
  // 从相册选头像：在微信里就是从微信头像/相册里挑一张图
  await host.setFileInputFiles('#avatar-file', [resolve('test/fixtures/avatar-test.jpg')]);
  await host.waitForFunction("!!document.querySelector('.avatar-picker .avatar--photo img')", { label: 'uploaded avatar preview' });
  await waitForText(host, '#toast-root', '头像换好啦');
  await host.screenshot(`${ARTIFACT_DIR}/home-mobile-uploaded-avatar.png`, { fullPage: true });
  await host.click('#entry-form button[type="submit"]');
  await host.waitForFunction("!!document.querySelector('.lobby')", { label: 'host lobby' });

  const code = (await host.text('.code-poster-code')).trim();
  assert.match(code, /^[A-Z0-9]{4}$/);
  assert.equal(await host.evaluate("document.querySelectorAll('.lobby-seat:not(.lobby-seat--empty)').length"), 1);
  assert.equal(await host.evaluate("document.querySelector('[data-action=\"start-game\"]').disabled"), true);

  guest = await browser.newPage({ width: 390, height: 844, mobile: true });
  await guest.goto(`${BASE_URL}/?room=${code}`);
  await guest.waitForFunction("!!document.querySelector('.home')", { label: 'guest entry after invite link' });
  assert.equal(await guest.evaluate("document.querySelector('.home .entry-tab.is-active').dataset.tab"), 'join');
  assert.equal(await guest.evaluate("document.querySelector('#code-input').value"), code);
  await guest.fill('#name-input', '小鹿');
  await guest.click('#entry-form button[type="submit"]');
  await guest.waitForFunction("!!document.querySelector('.lobby')", { label: 'guest lobby' });

  // 两位玩家的在线状态通过 SSE 同步
  await host.waitForFunction("document.querySelectorAll('.lobby-seat:not(.lobby-seat--empty)').length === 2", { label: 'host sees guest' });
  await host.waitForFunction("document.querySelectorAll('.lobby-seat.is-offline').length === 0", { label: 'both online on host' });
  await guest.waitForFunction("document.querySelectorAll('.lobby-seat:not(.lobby-seat--empty)').length === 2", { label: 'guest sees host' });
  assert.equal(await guest.evaluate("!!document.querySelector('.lobby-wait')"), true);
  assert.equal(await host.evaluate("document.querySelector('[data-action=\"start-game\"]').disabled"), false);
  assert.equal(
    await guest.evaluate("document.querySelectorAll('.lobby-seat .avatar--photo img').length"),
    1,
    '客人在大厅就能看到房主从相册选的微信头像',
  );
  await host.screenshot(`${ARTIFACT_DIR}/lobby-mobile-host.png`, { fullPage: true });
  await guest.screenshot(`${ARTIFACT_DIR}/lobby-mobile-guest.png`, { fullPage: true });

  // 房主换主题，客人实时看到
  const packBefore = await guest.evaluate("document.querySelector('.pack-tile.is-selected .pack-name').innerText");
  await host.click('.pack-tile[data-pack="kitchen"]');
  await guest.waitForFunction("document.querySelector('.pack-tile.is-selected .pack-name').innerText.includes('厨房')", { label: 'guest sees pack change' });
  assert.notEqual(packBefore, '厨房大乱斗');
  assert.equal(await guest.evaluate("document.querySelectorAll('.pack-tile:not([disabled])').length"), 0, '客人不能改词库');

  // 开局
  await host.click('[data-action="start-game"]');
  await host.waitForFunction("!!document.querySelector('.word-grid')", { label: 'host game screen' });
  await guest.waitForFunction("!!document.querySelector('.word-grid')", { label: 'guest game screen' });
  await sleep(300);

  assert.equal(await host.evaluate("document.querySelectorAll('.word-tile').length"), 24);
  assert.equal(await guest.evaluate("document.querySelectorAll('.word-tile').length"), 24);
  assert.equal(await host.evaluate("!!document.querySelector('.seat--self .head-card')"), false, '自己的座位没有词卡');
  assert.equal(await guest.evaluate("!!document.querySelector('.seat--self .head-card')"), false, '自己的座位没有词卡');
  const hostAnswer = (await guest.text('.seat:not(.seat--self) .head-card-text')).trim();
  const guestAnswer = (await host.text('.seat:not(.seat--self) .head-card-text')).trim();
  assert.ok(hostAnswer && guestAnswer && hostAnswer !== guestAnswer);
  assert.equal(await host.evaluate(`document.body.innerText.includes(${JSON.stringify(hostAnswer)})`), true, '答案会出现在词板里，但不在自己的座位上');
  assert.equal(await host.evaluate("(document.querySelector('.seat--self')?.innerText || '').includes(" + JSON.stringify(hostAnswer) + ")"), false, '自己的座位区域不能出现自己的词');
  assert.equal(
    await guest.evaluate("document.querySelectorAll('.seat .avatar--photo img').length"),
    1,
    '牌桌上显示房主的相册头像',
  );
  await host.screenshot(`${ARTIFACT_DIR}/game-mobile-2p-start.png`, { fullPage: true });

  // 按灭、点亮、再按灭；词板是各自的，客人的词板不受影响
  const wrongWord = await host.evaluate(`(() => {
    const answer = ${JSON.stringify(hostAnswer)};
    return [...document.querySelectorAll('.word-tile')].map((el) => el.dataset.word).find((word) => word !== answer);
  })()`);
  await clickWord(host, wrongWord);
  await host.waitForFunction("document.querySelectorAll('.word-tile.is-off').length === 1", { label: 'one tile off' });
  assert.equal(
    await guest.evaluate("document.querySelector('.board-count').innerText.includes('24/24')"),
    true,
    '客人的词板进度属于自己，不会被房主的排除操作改变',
  );
  assert.equal(await host.evaluate(`document.querySelector('.word-tile[data-word="${wrongWord}"]').getAttribute('aria-pressed')`), 'true');
  await clickWord(host, wrongWord);
  await host.waitForFunction("document.querySelectorAll('.word-tile.is-off').length === 0", { label: 'tile relit' });
  assert.equal(await host.evaluate("document.querySelector('.board-count').innerText.includes('24/24')"), true);
  await clickWord(host, wrongWord);
  await host.waitForFunction("document.querySelectorAll('.word-tile.is-off').length === 1", { label: 'tile off again' });

  // 刷新不丢座：同一浏览器刷新后自动回到牌桌，排除记录和身份都保留
  await host.reload();
  await host.waitForFunction("!!document.querySelector('.game .word-grid')", { label: 'host restored after reload' });
  await host.waitForFunction("document.querySelectorAll('.word-tile.is-off').length === 1", { label: 'exclusion persisted after reload' });
  assert.equal(await host.evaluate("!!document.querySelector('.seat--self .head-card')"), false);
  assert.equal(await host.evaluate("!!document.querySelector('.seat--self .seat-badge--crown')"), true);
  await guest.waitForFunction("document.querySelectorAll('.seat.is-offline').length === 0", { label: 'host online again after reload' });
  await host.waitForFunction("!!document.querySelector('.seat .avatar--photo img')", { label: 'uploaded avatar persists after reload' });

  // 打开猜词弹层看看
  await host.click('[data-action="open-guess"]');
  await host.waitForFunction("!!document.querySelector('.guess-sheet')", { label: 'guess sheet open' });
  assert.equal(await host.evaluate("document.querySelectorAll('.guess-chip').length"), 23);
  await host.screenshot(`${ARTIFACT_DIR}/guess-sheet-mobile.png`);
  await host.click('[data-action="close-modal"]');
  await host.waitForFunction("!document.querySelector('.guess-sheet')", { label: 'guess sheet closed' });

  // 猜错一次：自动按灭并提示
  await host.click('[data-action="open-guess"]');
  await host.waitForFunction("!!document.querySelector('.guess-sheet')");
  const wrongChip = await host.evaluate(`(() => {
    const answer = ${JSON.stringify(hostAnswer)};
    const wrong = ${JSON.stringify(wrongWord)};
    const buttons = [...document.querySelectorAll('.guess-chip')];
    return buttons.findIndex((el) => el.innerText.trim() !== answer && el.innerText.trim() !== wrong);
  })()`);
  assert.ok(wrongChip >= 0);
  await host.click(`.guess-chip[data-index="${wrongChip}"]`);
  await host.waitForFunction("document.querySelector('[data-action=\"confirm-guess\"]').innerText.includes('就是')", { label: 'guess confirmed selection' });
  await host.click('[data-action="confirm-guess"]');
  await host.waitForFunction("!document.querySelector('.guess-sheet')", { label: 'guess sheet closed after wrong' });
  await host.waitForFunction("document.querySelectorAll('.word-tile.is-off').length === 2", { label: 'wrong guess tile auto-off' });
  await waitForText(host, '#toast-root', '按灭');
  assert.equal(await host.evaluate("!!document.querySelector('.result-card')"), false);
  await waitForText(guest, '#toast-root', '没中');
  assert.equal(
    await guest.evaluate("document.querySelectorAll('.word-tile.is-off').length"),
    0,
    '猜错只按灭猜词者自己的牌',
  );
  await host.screenshot(`${ARTIFACT_DIR}/game-mobile-2p-excluded.png`, { fullPage: true });

  // 猜对：结算，自己的答案这才出现
  await host.click('[data-action="open-guess"]');
  await host.waitForFunction("!!document.querySelector('.guess-sheet')");
  const answerIndex = await host.evaluate(`[...document.querySelectorAll('.guess-chip')].findIndex((el) => el.innerText.trim() === ${JSON.stringify(hostAnswer)})`);
  assert.ok(answerIndex >= 0);
  await host.click(`.guess-chip[data-index="${answerIndex}"]`);
  await host.click('[data-action="confirm-guess"]');
  await host.waitForFunction("!!document.querySelector('.result-card')", { label: 'host result card' });
  await waitForText(host, '.result-card', '猜中啦');
  await waitForText(host, '.result-card', hostAnswer);
  await guest.waitForFunction("!!document.querySelector('.result-card')", { label: 'guest result card' });
  await waitForText(guest, '.result-card', '阿橘 先猜中了');
  await waitForText(guest, '.result-card', guestAnswer);
  assert.equal(await host.evaluate("!!document.querySelector('.result-card .result-actions')"), true);
  assert.equal(await guest.evaluate("!!document.querySelector('.result-card .result-wait')"), true);
  assert.equal(await host.evaluate("!!document.querySelector('.board--inactive')"), true);
  assert.equal(await host.evaluate("document.querySelectorAll('.word-tile:not([disabled])').length"), 0);
  await host.screenshot(`${ARTIFACT_DIR}/result-mobile-host.png`, { fullPage: true });
  await guest.screenshot(`${ARTIFACT_DIR}/result-mobile-guest.png`, { fullPage: true });

  // 下一轮：词板重置，自己的词重新隐藏
  await host.click('[data-action="next-round"]');
  await host.waitForFunction("document.querySelectorAll('.word-tile.is-off').length === 0 && !document.querySelector('.result-card')", { label: 'host next round' });
  await guest.waitForFunction("document.querySelectorAll('.word-tile.is-off').length === 0 && !document.querySelector('.result-card')", { label: 'guest next round' });
  assert.equal(await host.evaluate("document.querySelectorAll('.word-tile').length"), 24);
  await host.waitForFunction("!document.querySelector('.word-tile[disabled]')", { label: 'board active again' });
  assert.equal(await host.evaluate("!!document.querySelector('.seat--self .head-card')"), false);

  // 邀请弹层：链接里带房间码
  await guest.click('[data-action="open-share"]');
  await guest.waitForFunction("!!document.querySelector('.share-sheet')", { label: 'share sheet' });
  const shareLink = await guest.evaluate("document.querySelector('#share-link').value");
  assert.equal(shareLink, `${BASE_URL}/?room=${code}`);
  await guest.screenshot(`${ARTIFACT_DIR}/share-sheet-mobile.png`);
  await guest.click('.share-sheet [data-action="close-modal"]');
  await guest.waitForFunction("!document.querySelector('.share-sheet')");

  // 房主离开：确认后回到首页，客人自动成为房主
  await host.click('[data-action="ask-leave"]');
  await host.waitForFunction("!!document.querySelector('.leave-sheet')");
  await host.click('[data-action="confirm-leave"]');
  await host.waitForFunction("!!document.querySelector('.home')", { label: 'host back home' });
  await guest.waitForFunction("!!document.querySelector('.seat--self .seat-badge--crown')", { label: 'guest becomes host' });
  await waitForText(guest, '#toast-root', '房主');

  // 剩下的玩家也离开，回到首页
  await guest.click('[data-action="ask-leave"]');
  await guest.waitForFunction("!!document.querySelector('.leave-sheet')");
  await guest.click('[data-action="confirm-leave"]');
  await guest.waitForFunction("!!document.querySelector('.home')", { label: 'guest back home' });

  assert.deepEqual(host.consoleErrors, [], 'host console errors');
  assert.deepEqual(guest.consoleErrors, [], 'guest console errors');
  console.log('Browser E2E passed: create -> join -> lobby -> start -> toggle -> wrong guess -> correct -> result -> next round -> leave/host transfer.');
  console.log(`Screenshots: ${ARTIFACT_DIR}`);
} finally {
  await host?.close().catch(() => {});
  await guest?.close().catch(() => {});
  await browser.close();
}
