/**
 * 视觉验收用的多人数场景：5 人局、8 人局、桌面宽度与 5 人大厅。
 * 需要先启动服务与带调试端口的 Chrome：
 *   node test/visual-scenes.mjs
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { CdpBrowser, sleep } from './cdp.mjs';

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:8787';
const CDP_PORT = Number(process.env.CDP_PORT || 9333);
const OUT = process.env.SCENE_DIR || '.visual/scenes';

async function call(method, path, body) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`${method} ${path} -> ${response.status}: ${JSON.stringify(data)}`);
  return data;
}

async function seedRoom(players, packId = 'beijing') {
  const created = await call('POST', '/api/rooms', {
    name: players[0].name,
    avatar: `preset:${players[0].avatar}`,
    packId,
  });
  const code = created.roomCode;
  const ids = [created.playerId];
  for (const player of players.slice(1)) {
    const joined = await call('POST', `/api/rooms/${code}/join`, {
      name: player.name,
      avatar: `preset:${player.avatar}`,
    });
    ids.push(joined.playerId);
  }
  return { code, ids, hostId: ids[0] };
}

async function openPlayer(browser, { roomCode, playerId, player, width = 390, height = 844, mobile = true }) {
  const page = await browser.newPage({ width, height, deviceScaleFactor: 1, mobile });
  const profile = JSON.stringify({ name: player.name, avatar: `preset:${player.avatar}` });
  const session = JSON.stringify({ roomCode, playerId });
  await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `try { if (location.origin === ${JSON.stringify(BASE_URL)}) { localStorage.setItem('tietie.profile.v1', ${JSON.stringify(profile)}); localStorage.setItem('tietie.session.v1', ${JSON.stringify(session)}); } } catch (error) {}`,
  });
  await page.goto(`${BASE_URL}/?room=${roomCode}`);
  await page.waitForFunction("!!document.querySelector('.lobby, .game')", { label: 'player room loaded', timeout: 10000 });
  return page;
}

async function waitAllOnline(page, count) {
  await page.waitForFunction(
    `document.querySelectorAll('.seat, .lobby-seat:not(.lobby-seat--empty)').length === ${count} && document.querySelectorAll('.seat.is-offline, .lobby-seat.is-offline').length === 0`,
    { label: `all ${count} players online`, timeout: 12000 },
  );
}

async function auditLayout(page, label) {
  const report = await page.evaluate(`JSON.stringify({
    innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    scrollHeight: document.documentElement.scrollHeight,
    bodyText: document.body.innerText.length,
    tileCount: document.querySelectorAll('.word-tile').length,
    offCount: document.querySelectorAll('.word-tile.is-off').length,
    seatCount: document.querySelectorAll('.seat').length,
    selfHasCard: !!document.querySelector('.seat--self .head-card'),
    selfWordShown: (() => {
      const seat = document.querySelector('.seat--self');
      return seat ? (seat.innerText || '').replace(/\\s+/g, ' ').trim() : '';
    })(),
    roundPill: document.querySelector('.round-pill')?.innerText || '',
    boardHead: document.querySelector('.board-head')?.innerText || '',
  })`);
  const data = JSON.parse(report);
  assert.ok(data.scrollWidth <= data.innerWidth, `${label}: no horizontal overflow (${data.scrollWidth} > ${data.innerWidth})`);
  assert.equal(data.selfHasCard, false, `${label}: own seat has no head-card`);
  console.log(label, JSON.stringify(data));
  return data;
}

const FIVE = [
  { name: '阿橘', avatar: 'fox' },
  { name: '小鹿', avatar: 'panda' },
  { name: '团子', avatar: 'bunny' },
  { name: '栗子', avatar: 'bear' },
  { name: '蛙蛙', avatar: 'frog' },
];
const EIGHT = [
  ...FIVE,
  { name: '咪咪', avatar: 'cat' },
  { name: '阿企', avatar: 'penguin' },
  { name: '啾啾', avatar: 'chick' },
];

const browser = await CdpBrowser.connect({ debugPort: CDP_PORT });
mkdirSync(OUT, { recursive: true });
const pages = [];

try {
  // ------------------------------------------------------------ 5 人大厅（手机）
  {
    const { code, ids } = await seedRoom(FIVE, 'beijing');
    const roomPages = [];
    for (let i = 0; i < FIVE.length; i += 1) {
      const page = await openPlayer(browser, { roomCode: code, playerId: ids[i], player: FIVE[i] });
      roomPages.push(page);
      pages.push(page);
    }
    await waitAllOnline(roomPages[0], 5);
    const hostPage = roomPages[0];
    await hostPage.waitForFunction("document.querySelectorAll('.lobby-seat:not(.lobby-seat--empty)').length === 5");
    assert.equal(await hostPage.evaluate("document.querySelectorAll('.lobby-seat--empty').length"), 3);
    await auditLayout(hostPage, 'lobby-5p-mobile');
    await hostPage.screenshot(`${OUT}/lobby-5p-mobile.png`, { fullPage: true });
    await hostPage.screenshot(`${OUT}/lobby-5p-mobile-viewport.png`);
    await hostPage.setViewport({ width: 1280, height: 960, deviceScaleFactor: 1, mobile: false });
    await hostPage.setTouch(false);
    await sleep(250);
    await hostPage.screenshot(`${OUT}/lobby-5p-desktop.png`, { fullPage: true });
    for (const page of roomPages) await page.close();
    pages.splice(0, pages.length);
  }

  // ------------------------------------------------------------ 5 人牌桌
  {
    const { code, ids, hostId } = await seedRoom(FIVE, 'beijing');
    await call('POST', `/api/rooms/${code}/action`, { playerId: hostId, type: 'start' });
    const roomPages = [];
    for (let i = 0; i < FIVE.length; i += 1) {
      const page = await openPlayer(browser, { roomCode: code, playerId: ids[i], player: FIVE[i] });
      roomPages.push(page);
      pages.push(page);
    }
    const hostPage = roomPages[0];
    await hostPage.waitForFunction("!!document.querySelector('.word-grid')");
    await waitAllOnline(hostPage, 5);

    // 从另一位玩家视角取房主的词，挑 7 个不是答案的词按灭
    const guestState = (await call('GET', `/api/rooms/${code}?playerId=${ids[1]}`)).state;
    const hostWord = guestState.players.find((player) => player.id === hostId).word;
    const words = guestState.words;
    const exclude = words.filter((word) => word !== hostWord).slice(0, 7);
    for (const word of exclude) {
      await call('POST', `/api/rooms/${code}/action`, { playerId: hostId, type: 'toggle', word });
    }
    await hostPage.waitForFunction("document.querySelectorAll('.word-tile.is-off').length === 7", { label: '5p exclusions applied' });
    await sleep(350);
    const report = await auditLayout(hostPage, 'game-5p-mobile');
    assert.equal(report.tileCount, 24);
    assert.equal(report.offCount, 7);
    assert.equal(report.seatCount, 5);
    assert.ok(!report.selfWordShown.includes(hostWord), '5p mobile: host answer is not written in own seat');
    await hostPage.screenshot(`${OUT}/game-5p-mobile.png`);
    await hostPage.screenshot(`${OUT}/game-5p-mobile-full.png`, { fullPage: true });

    // 同一位玩家切到桌面宽度
    await hostPage.setViewport({ width: 1280, height: 960, deviceScaleFactor: 1, mobile: false });
    await hostPage.setTouch(false);
    await sleep(300);
    const desktopReport = await auditLayout(hostPage, 'game-5p-desktop');
    assert.equal(desktopReport.tileCount, 24);
    await hostPage.screenshot(`${OUT}/game-5p-desktop.png`, { fullPage: true });

    for (const page of roomPages) await page.close();
    pages.splice(0, pages.length);
  }

  // ------------------------------------------------------------ 8 人牌桌（手机）
  {
    const { code, ids, hostId } = await seedRoom(EIGHT, 'animals');
    await call('POST', `/api/rooms/${code}/action`, { playerId: hostId, type: 'start' });
    const roomPages = [];
    for (let i = 0; i < EIGHT.length; i += 1) {
      const page = await openPlayer(browser, { roomCode: code, playerId: ids[i], player: EIGHT[i] });
      roomPages.push(page);
      pages.push(page);
    }
    const hostPage = roomPages[0];
    await hostPage.waitForFunction("!!document.querySelector('.word-grid')");
    await waitAllOnline(hostPage, 8);

    const guestState = (await call('GET', `/api/rooms/${code}?playerId=${ids[1]}`)).state;
    const hostWord = guestState.players.find((player) => player.id === hostId).word;
    const exclude = guestState.words.filter((word) => word !== hostWord).slice(0, 11);
    for (const word of exclude) {
      await call('POST', `/api/rooms/${code}/action`, { playerId: hostId, type: 'toggle', word });
    }
    await hostPage.waitForFunction("document.querySelectorAll('.word-tile.is-off').length === 11", { label: '8p exclusions applied' });
    await sleep(350);
    const report = await auditLayout(hostPage, 'game-8p-mobile');
    assert.equal(report.tileCount, 24);
    assert.equal(report.offCount, 11);
    assert.equal(report.seatCount, 8);
    assert.ok(!report.selfWordShown.includes(hostWord), '8p mobile: host answer is not written in own seat');
    await hostPage.screenshot(`${OUT}/game-8p-mobile.png`);
    await hostPage.screenshot(`${OUT}/game-8p-mobile-full.png`, { fullPage: true });

    await hostPage.setViewport({ width: 1280, height: 960, deviceScaleFactor: 1, mobile: false });
    await hostPage.setTouch(false);
    await sleep(300);
    await auditLayout(hostPage, 'game-8p-desktop');
    await hostPage.screenshot(`${OUT}/game-8p-desktop.png`, { fullPage: true });

    for (const page of roomPages) await page.close();
    pages.splice(0, pages.length);
  }

  const errors = pages.flatMap((page) => page.consoleErrors);
  assert.deepEqual(errors, [], 'no console errors');
  console.log(`Visual scenes complete: ${OUT}`);
} finally {
  for (const page of pages) await page.close().catch(() => {});
  await browser.close();
}
