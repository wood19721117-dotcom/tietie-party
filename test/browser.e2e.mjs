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

  // 开桌设置：轮数和多个题库由房主设置，客人实时看到且不能改。
  assert.equal(await host.evaluate("document.querySelectorAll('.round-option').length"), 4);
  assert.equal(await host.evaluate("document.querySelector('.round-option.is-selected').innerText.trim()"), '4 轮');
  assert.equal(await guest.evaluate("document.querySelectorAll('.round-option:not([disabled])').length"), 0);
  assert.equal(await host.evaluate("document.querySelectorAll('.pack-tile.is-selected').length"), 1);
  await host.click('.round-option[data-rounds="3"]');
  await guest.waitForFunction("document.querySelector('.round-option.is-selected').innerText.includes('3 轮')", { label: 'guest sees round count change' });
  assert.equal(await host.evaluate("document.querySelectorAll('.round-option.is-selected').length"), 1);
  await host.click('.round-option[data-rounds="4"]');
  await guest.waitForFunction("document.querySelector('.round-option.is-selected').innerText.includes('4 轮')", { label: 'guest sees round count restored' });

  await host.click('.pack-tile[data-pack="kitchen"]');
  await host.click('.pack-tile[data-pack="jobs"]');
  await guest.waitForFunction("document.querySelectorAll('.pack-tile.is-selected').length === 3", { label: 'guest sees multi-pack selection' });
  assert.equal(await guest.evaluate("document.querySelector('.pack-tile.is-selected .pack-check')?.innerText.trim()"), '✓');
  // 取消默认的动物题库后仍保留已选的厨房和职业两个题库。
  await host.click('.pack-tile[data-pack="animals"]');
  await guest.waitForFunction("document.querySelectorAll('.pack-tile.is-selected').length === 2 && !document.querySelector('.pack-tile[data-pack=\"animals\"]').classList.contains('is-selected')", { label: 'guest sees pack deselected' });
  assert.equal(await host.evaluate("document.querySelector('.config-label span').innerText.includes('共 4 轮')"), true);
  assert.equal(await guest.evaluate("document.querySelector('.score-rule').innerText.includes('先猜中 +2')"), true);
  assert.equal(await guest.evaluate("document.querySelectorAll('.pack-tile:not([disabled])').length"), 0, '客人不能改词库');
  await host.screenshot(`${ARTIFACT_DIR}/lobby-config-mobile-host.png`, { fullPage: true });

  // 开局
  await host.click('[data-action="start-game"]');
  await host.waitForFunction("!!document.querySelector('.word-grid')", { label: 'host game screen' });
  await guest.waitForFunction("!!document.querySelector('.word-grid')", { label: 'guest game screen' });
  await sleep(300);

  assert.equal(await host.evaluate("document.querySelectorAll('.word-tile').length"), 24);
  assert.equal(await guest.evaluate("document.querySelectorAll('.word-tile').length"), 24);
  assert.equal(await host.evaluate("!!document.querySelector('.seat--self.seat--active')"), true, '房主先手，自己的头像高亮');
  assert.equal(await guest.evaluate("!!document.querySelector('.seat--self.seat--active')"), false, '客人还没轮到自己');
  assert.equal(await host.evaluate("document.querySelector('.seat--self .seat-badge--turn')?.innerText.trim()"), '轮到你');
  assert.equal(await guest.evaluate("document.querySelector('.seat--active:not(.seat--self) .seat-badge--turn')?.innerText.trim()"), '轮到TA');
  assert.equal(await host.evaluate("document.querySelectorAll('.skip-btn').length"), 1, '只有当前回合玩家看到跳过按钮');
  assert.equal(await guest.evaluate("document.querySelectorAll('.skip-btn').length"), 0);
  assert.equal(await host.evaluate("document.querySelectorAll('.word-tile:not([disabled])').length"), 24);
  assert.equal(await guest.evaluate("document.querySelectorAll('.word-tile[disabled]').length"), 24, '没轮到时词板不可操作');
  assert.equal(await host.evaluate("!!document.querySelector('.scoreboard')"), true, '手机端实时积分榜在牌桌上方');
  assert.equal(await host.evaluate("document.querySelector('.scoreboard').innerText.includes('第 1 / 4 轮')"), true);
  assert.equal(await host.evaluate("document.querySelector('.round-hint').innerText"), '轮到你');
  await waitForText(host, '.board-hint', '本轮还能猜 2 次');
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
  assert.equal(await host.evaluate("!!document.querySelector('.seat--self.seat--active')"), true, '刷新后仍在自己的回合');
  assert.equal(await host.evaluate("document.querySelectorAll('.skip-btn').length"), 1);
  assert.equal(await host.evaluate("document.querySelectorAll('.score-row').length"), 2);
  await guest.waitForFunction("document.querySelectorAll('.seat.is-offline').length === 0", { label: 'host online again after reload' });
  await host.waitForFunction("!!document.querySelector('.seat .avatar--photo img')", { label: 'uploaded avatar persists after reload' });

  // 打开猜词弹层看看
  await host.click('[data-action="open-guess"]');
  await host.waitForFunction("!!document.querySelector('.guess-sheet')", { label: 'guess sheet open' });
  assert.equal(await host.evaluate("document.querySelectorAll('.guess-chip').length"), 23);
  await waitForText(host, '.guess-sheet', '本轮还剩 2 次猜词机会');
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

  // 猜错后自动轮到小鹿：小鹿头像高亮、出现“跳过”按钮，阿橘的词板锁定。
  await host.waitForFunction("!document.querySelector('.seat--self.seat--active') && document.querySelectorAll('.skip-btn').length === 0", { label: 'host turn passed to guest' });
  await guest.waitForFunction("!!document.querySelector('.seat--self.seat--active') && !!document.querySelector('.skip-btn')", { label: 'guest active with skip button' });
  assert.equal(await host.evaluate("document.querySelector('.round-hint').innerText"), '轮到 小鹿');
  assert.equal(await guest.evaluate("document.querySelector('.round-hint').innerText"), '轮到你');
  await waitForText(guest, '.board-hint', '本轮还能猜 2 次');
  assert.equal(await host.evaluate("document.querySelector('[data-action=\"open-guess\"]').disabled"), true, '不是自己的回合不能猜');
  assert.equal(await guest.evaluate("document.querySelector('[data-action=\"open-guess\"]').disabled"), false);
  assert.equal(await host.evaluate("document.querySelectorAll('.word-tile[disabled]').length"), 24);
  await guest.screenshot(`${ARTIFACT_DIR}/turn-guest-mobile.png`, { fullPage: true });

  // 小鹿跳过不消耗机会：回合回到阿橘，阿橘还剩 1 次猜词机会。
  await guest.click('[data-action="skip-turn"]');
  await host.waitForFunction("!!document.querySelector('.seat--self.seat--active') && !!document.querySelector('.skip-btn')", { label: 'host active again after guest skip' });
  await guest.waitForFunction("!document.querySelector('.seat--self.seat--active') && document.querySelectorAll('.skip-btn').length === 0", { label: 'guest turn ended' });
  assert.equal(await host.evaluate("document.querySelector('.round-hint').innerText"), '轮到你');
  await waitForText(host, '.board-hint', '本轮还能猜 1 次');
  assert.equal(await host.evaluate("document.querySelectorAll('.word-tile[disabled]').length"), 0);
  assert.equal(await guest.evaluate("document.querySelectorAll('.word-tile[disabled]').length"), 24);
  await waitForText(host, '.scoreboard', '第 1 / 4 轮');

  // 阿橘第二次猜词猜中：+2 分，立即上积分榜；本轮继续，等小鹿也猜。
  await host.click('[data-action="open-guess"]');
  await host.waitForFunction("!!document.querySelector('.guess-sheet')");
  const answerIndex = await host.evaluate(`[...document.querySelectorAll('.guess-chip')].findIndex((el) => el.innerText.trim() === ${JSON.stringify(hostAnswer)})`);
  assert.ok(answerIndex >= 0);
  await host.click(`.guess-chip[data-index="${answerIndex}"]`);
  await host.click('[data-action="confirm-guess"]');
  await host.waitForFunction("!!document.querySelector('.seat--self .seat-badge--solved')", { label: 'host solved badge' });
  await guest.waitForFunction("!!document.querySelector('.seat--self.seat--active')", { label: 'guest turn after host solved' });
  assert.equal(await host.evaluate("!!document.querySelector('.result-card')"), false, '有人先猜中后本轮不立刻结束');
  await waitForText(host, '.scoreboard', '2');
  assert.equal(await host.evaluate("document.querySelector('.score-row--leader .score-points').innerText.replace(/\\s/g, '')"), '2分+2');
  assert.equal(await guest.evaluate("document.querySelector('.score-row--leader .score-name').innerText.includes('阿橘')"), true);
  assert.equal(await host.evaluate("!!document.querySelector('.board--inactive')"), true);
  assert.equal(await guest.evaluate("document.querySelectorAll('.word-tile[disabled]').length"), 0);
  await waitForText(guest, '#toast-root', '阿橘 猜中');
  await host.screenshot(`${ARTIFACT_DIR}/game-mobile-first-solved.png`, { fullPage: true });

  // 小鹿第二个猜中 +1 分：本轮结算，双方都看到自己的词和本轮得分。
  await guest.click('[data-action="open-guess"]');
  await guest.waitForFunction("!!document.querySelector('.guess-sheet')");
  const guestAnswerIndex = await guest.evaluate(`[...document.querySelectorAll('.guess-chip')].findIndex((el) => el.innerText.trim() === ${JSON.stringify(guestAnswer)})`);
  assert.ok(guestAnswerIndex >= 0);
  await guest.click(`.guess-chip[data-index="${guestAnswerIndex}"]`);
  await guest.click('[data-action="confirm-guess"]');
  await host.waitForFunction("!!document.querySelector('.result-card')", { label: 'host result card' });
  await guest.waitForFunction("!!document.querySelector('.result-card')", { label: 'guest result card' });
  await waitForText(host, '.result-card', '阿橘 先猜中，+2 分！');
  await waitForText(host, '.result-card', '本轮得分：阿橘 +2 · 小鹿 +1');
  await waitForText(host, '.result-card', hostAnswer);
  await waitForText(guest, '.result-card', '阿橘 先猜中，+2 分！');
  await waitForText(guest, '.result-card', '本轮得分：阿橘 +2 · 小鹿 +1');
  await waitForText(guest, '.result-card', guestAnswer);
  assert.equal(await host.evaluate("!!document.querySelector('.result-card .result-actions')"), true);
  assert.equal(await guest.evaluate("!!document.querySelector('.result-card .result-wait')"), true);
  assert.equal(await host.evaluate("!!document.querySelector('.board--inactive')"), true);
  assert.equal(await guest.evaluate("!!document.querySelector('.board--inactive')"), true);
  assert.equal(await host.evaluate("document.querySelectorAll('.word-tile:not([disabled])').length"), 0);
  assert.equal(await guest.evaluate("document.querySelectorAll('.word-tile:not([disabled])').length"), 0);
  assert.equal(await host.evaluate("[...document.querySelectorAll('.score-row')].map((row) => row.querySelector('.score-points').innerText.replace(/\\s/g, '')).join(',')"), '2分,1分');
  assert.equal(await guest.evaluate("[...document.querySelectorAll('.score-row')].map((row) => row.querySelector('.score-name').innerText.replace(/\\s/g, '')).join(',')"), '阿橘,小鹿你');
  await host.screenshot(`${ARTIFACT_DIR}/result-mobile-host.png`, { fullPage: true });
  await guest.screenshot(`${ARTIFACT_DIR}/result-mobile-guest.png`, { fullPage: true });

  // 下一轮：轮到房主，词板和机会重置；累计分数保留。
  await host.click('[data-action="next-round"]');
  await host.waitForFunction("document.querySelectorAll('.word-tile.is-off').length === 0 && !document.querySelector('.result-card')", { label: 'host next round' });
  await guest.waitForFunction("document.querySelectorAll('.word-tile.is-off').length === 0 && !document.querySelector('.result-card')", { label: 'guest next round' });
  await host.waitForFunction("!!document.querySelector('.seat--self.seat--active')", { label: 'host starts next round' });
  assert.equal(await host.evaluate("document.querySelector('.round-hint').innerText"), '轮到你');
  assert.equal(await host.evaluate("document.querySelectorAll('.word-tile').length"), 24);
  assert.equal(await host.evaluate("document.querySelectorAll('.word-tile:not([disabled])').length"), 24);
  assert.equal(await guest.evaluate("document.querySelectorAll('.word-tile[disabled]').length"), 24);
  assert.equal(await host.evaluate("document.querySelector('.scoreboard').innerText.includes('第 2 / 4 轮')"), true);
  assert.equal(await host.evaluate("[...document.querySelectorAll('.score-row')].map((row) => row.querySelector('.score-points').innerText.replace(/\\s/g, '')).join(',')"), '2分,1分');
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
