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
  assert.equal(await guest.evaluate("document.querySelectorAll('.word-tile:not([disabled])').length"), 24, '没轮到时也可以划自己的词板');
  assert.equal(await guest.evaluate("document.querySelector('[data-action=\"open-guess\"]').disabled"), true, '没轮到时不能猜');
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
  // 等开局提示消失再截图，避免 toast 盖住大字词卡的“知道了”按钮。
  await host.waitForFunction("!document.querySelector('#toast-root .toast')", { label: 'start toast gone' });

  // 模拟系统字号很大：头上的词被省略号截断时，点一下能打开大字词卡看全。
  await host.evaluate(`(() => {
    const style = document.createElement('style');
    style.id = 'large-font-sim';
    style.textContent = '.head-card-text{font-size:48px !important}.head-card{max-width:90px !important}';
    document.head.append(style);
  })()`);
  await host.waitForFunction("(() => { const el = document.querySelector('.seat:not(.seat--self) .head-card-text'); return !!el && el.scrollWidth > el.clientWidth; })()", { label: 'simulated large font truncates head word' });
  assert.equal(await host.evaluate("!!document.querySelector('.seat--self .head-card')"), false, '自己的座位上没有可点的词卡');
  await host.click('.seat:not(.seat--self) [data-action="open-word"]');
  await host.waitForFunction("!!document.querySelector('.word-sheet')", { label: 'word zoom sheet open' });
  assert.equal((await host.text('.word-sheet .word-zoom-text')).trim(), guestAnswer, '大字词卡完整显示客人头上的词');
  assert.equal(await host.evaluate("document.querySelector('.word-sheet .sheet-kicker').innerText.includes('小鹿')"), true);
  await host.screenshot(`${ARTIFACT_DIR}/word-zoom-large-font-mobile.png`);
  await host.click('.word-sheet .sheet-foot [data-action="close-modal"]');
  await host.waitForFunction("!document.querySelector('.word-sheet')", { label: 'word zoom sheet closed' });
  await host.evaluate("document.getElementById('large-font-sim')?.remove()");

  // 客人在房主回合就能先划词：只影响客人自己的排除，不会抢走回合，也不能猜。
  const guestPracticeWord = await guest.evaluate(`(() => {
    const answer = ${JSON.stringify(guestAnswer)};
    return [...document.querySelectorAll('.word-tile')].map((el) => el.dataset.word).find((word) => word !== answer);
  })()`);
  await clickWord(guest, guestPracticeWord);
  await guest.waitForFunction("document.querySelectorAll('.word-tile.is-off').length === 1", { label: 'guest toggles tile out of turn' });
  assert.equal(await host.evaluate("document.querySelectorAll('.word-tile.is-off').length"), 0, '客人划词不影响房主的词板');
  assert.equal(await host.evaluate("document.querySelector('.round-hint').innerText"), '轮到你', '客人划词不改变回合');
  assert.equal(await guest.evaluate("document.querySelector('[data-action=\"open-guess\"]').disabled"), true, '客人划词后仍然不能猜');
  await clickWord(guest, guestPracticeWord);
  await guest.waitForFunction("document.querySelectorAll('.word-tile.is-off').length === 0", { label: 'guest relights tile out of turn' });
  await waitForText(host, '.round-hint', '轮到你');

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

  // 客人普通刷新：也回到同一个座位、同一个玩家 ID，不会多出一个“自己”。
  const guestIdBeforeReload = await guest.evaluate("JSON.parse(localStorage.getItem('tietie.session.v1')).playerId");
  assert.equal(await guest.evaluate("JSON.parse(localStorage.getItem('tietie.client.v1'))"), await guest.evaluate("document.cookie.match(/tietie_client=([^;]+)/)?.[1]"), 'clientId 同时存了 localStorage 和 cookie 兜底');
  await guest.reload();
  await guest.waitForFunction("!!document.querySelector('.game .word-grid')", { label: 'guest restored after reload' });
  assert.equal(await guest.evaluate("JSON.parse(localStorage.getItem('tietie.session.v1')).playerId"), guestIdBeforeReload, '客人刷新后还是同一个玩家 ID');
  assert.equal(await guest.evaluate("document.querySelectorAll('.seat').length"), 2, '刷新后仍只有 2 个座位');
  assert.equal(await guest.evaluate("!!document.querySelector('.seat--self.seat--active')"), false, '刷新没有改变回合');
  await host.waitForFunction("document.querySelectorAll('.seat.is-offline').length === 0", { label: 'guest online again after reload' });

  // 模拟 localStorage 被整个清掉（cookie 里的 clientId 还在）：重新打开邀请链接要填名字，
  // 提交后凭 clientId 接回原来的座位，而不是变成第 3 个人 / 新 ID。
  await guest.evaluate("localStorage.clear()");
  await guest.reload();
  await guest.waitForFunction("!!document.querySelector('.home')", { label: 'guest home after storage cleared' });
  assert.equal(await guest.evaluate("document.querySelector('#code-input').value"), code);
  assert.equal(await guest.evaluate("document.querySelector('.home .entry-tab.is-active').dataset.tab"), 'join');
  await guest.fill('#name-input', '小鹿');
  await guest.click('#entry-form button[type="submit"]');
  await guest.waitForFunction("!!document.querySelector('.game .word-grid')", { label: 'guest seated again by clientId' });
  assert.equal(await guest.evaluate("JSON.parse(localStorage.getItem('tietie.session.v1')).playerId"), guestIdBeforeReload, '清掉 localStorage 后凭 clientId 仍接回原玩家 ID');
  assert.equal(await guest.evaluate("document.querySelectorAll('.seat').length"), 2, '没有产生重复座位');
  await host.waitForFunction("document.querySelectorAll('.seat.is-offline').length === 0 && document.querySelectorAll('.seat:not(.seat--self)').length === 1", { label: 'host sees exactly one guest after recovery' });

  // 打开猜词弹层看看
  await host.click('[data-action="open-guess"]');
  await host.waitForFunction("!!document.querySelector('.guess-sheet')", { label: 'guess sheet open' });
  assert.equal(await host.evaluate("document.querySelectorAll('.guess-chip').length"), 23);
  await waitForText(host, '.guess-sheet', '本轮还剩 2 次猜词机会');
  await waitForText(host, '.chance-banner', '还有两次机会');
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

  // 猜错后自动轮到小鹿：小鹿头像高亮、出现“跳过”按钮；阿橘不能再猜，但还能继续划词。
  await host.waitForFunction("!document.querySelector('.seat--self.seat--active') && document.querySelectorAll('.skip-btn').length === 0", { label: 'host turn passed to guest' });
  await guest.waitForFunction("!!document.querySelector('.seat--self.seat--active') && !!document.querySelector('.skip-btn')", { label: 'guest active with skip button' });
  assert.equal(await host.evaluate("document.querySelector('.round-hint').innerText"), '轮到 小鹿');
  assert.equal(await guest.evaluate("document.querySelector('.round-hint').innerText"), '轮到你');
  await waitForText(guest, '.board-hint', '本轮还能猜 2 次');
  assert.equal(await host.evaluate("document.querySelector('[data-action=\"open-guess\"]').disabled"), true, '不是自己的回合不能猜');
  assert.equal(await guest.evaluate("document.querySelector('[data-action=\"open-guess\"]').disabled"), false);
  assert.equal(await host.evaluate("document.querySelector('[data-action=\"open-guess\"]').innerText.includes('还没轮到你')"), true, '不是自己的回合按钮显示还没轮到你');
  assert.equal(await host.evaluate("document.querySelectorAll('.word-tile[disabled]').length"), 0, '不是自己的回合也能继续划词');
  await waitForText(host, '.board-hint', '词板随时可以划');
  await guest.screenshot(`${ARTIFACT_DIR}/turn-guest-mobile.png`, { fullPage: true });

  // 小鹿跳过不消耗机会：回合回到阿橘，阿橘还剩 1 次猜词机会。
  await guest.click('[data-action="skip-turn"]');
  await host.waitForFunction("!!document.querySelector('.seat--self.seat--active') && !!document.querySelector('.skip-btn')", { label: 'host active again after guest skip' });
  await guest.waitForFunction("!document.querySelector('.seat--self.seat--active') && document.querySelectorAll('.skip-btn').length === 0", { label: 'guest turn ended' });
  assert.equal(await host.evaluate("document.querySelector('.round-hint').innerText"), '轮到你');
  await waitForText(host, '.board-hint', '本轮还能猜 1 次');
  assert.equal(await host.evaluate("document.querySelectorAll('.word-tile[disabled]').length"), 0);
  assert.equal(await guest.evaluate("document.querySelectorAll('.word-tile[disabled]').length"), 0, '跳过之后仍然可以继续划自己的词板');
  assert.equal(await guest.evaluate("document.querySelector('[data-action=\"open-guess\"]').disabled"), true, '跳过之后不能马上猜');
  await waitForText(guest, '#toast-root', '已跳过，轮到 阿橘 了');
  assert.equal(await guest.evaluate("document.querySelector('[data-action=\"open-guess\"]').innerText.includes('还没轮到你')"), true);
  await waitForText(host, '.scoreboard', '第 1 / 4 轮');

  // 阿橘第二次猜词猜中：+2 分，立即上积分榜；本轮继续，等小鹿也猜。
  await host.click('[data-action="open-guess"]');
  await host.waitForFunction("!!document.querySelector('.guess-sheet')");
  await waitForText(host, '.chance-banner', '最后一次机会啦');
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
  assert.equal(await host.evaluate("document.querySelectorAll('.word-tile[disabled]').length"), 24, '猜中之后词板锁定');
  assert.equal(await guest.evaluate("document.querySelectorAll('.word-tile[disabled]').length"), 0);
  // 阿橘猜中后，小鹿成为最后一人：只剩一次机会、不能跳过、醒目提示。
  await waitForText(guest, '#toast-root', '这是你的最后一次机会了');
  await waitForText(guest, '.board-hint', '这是你的最后一次机会了');
  assert.equal(await guest.evaluate("document.querySelector('.round-hint').innerText"), '最后一次机会');
  assert.equal(await guest.evaluate("document.querySelectorAll('.skip-btn').length"), 0, '最后一人没有跳过按钮');
  assert.equal(await guest.evaluate("document.querySelector('[data-action=\"open-guess\"]').innerText.includes('最后一次猜词')"), true);
  assert.equal(await guest.evaluate("!!document.querySelector('.board-hint--last-chance')"), true);
  await guest.screenshot(`${ARTIFACT_DIR}/last-chance-turn-mobile.png`, { fullPage: true });
  await host.screenshot(`${ARTIFACT_DIR}/game-mobile-first-solved.png`, { fullPage: true });

  // 小鹿第二个猜中 +1 分：本轮结算，双方都看到自己的词和本轮得分。
  await guest.click('[data-action="open-guess"]');
  await guest.waitForFunction("!!document.querySelector('.guess-sheet')");
  await waitForText(guest, '.chance-banner', '这是你的最后一次机会了');
  await guest.screenshot(`${ARTIFACT_DIR}/last-chance-guess-sheet-mobile.png`);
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
  assert.equal(await guest.evaluate("document.querySelectorAll('.word-tile:not([disabled])').length"), 24, '新的一轮没轮到时也能先划词');
  assert.equal(await guest.evaluate("document.querySelector('[data-action=\"open-guess\"]').disabled"), true, '新的一轮没轮到时仍然不能猜');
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
