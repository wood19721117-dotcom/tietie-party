/**
 * 生成 README 与交付用截图。需要服务与调试端口已启动：
 *   node test/capture-screenshots.mjs
 */
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { CdpBrowser, sleep } from './cdp.mjs';

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:8787';
const CDP_PORT = Number(process.env.CDP_PORT || 9333);
const OUT = process.env.SCREENSHOT_DIR || 'screenshots';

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

async function seedRoom(players, packId) {
  const created = await call('POST', '/api/rooms', {
    name: players[0].name,
    avatar: `preset:${players[0].avatar}`,
    packId,
  });
  const ids = [created.playerId];
  for (const player of players.slice(1)) {
    const joined = await call('POST', `/api/rooms/${created.roomCode}/join`, {
      name: player.name,
      avatar: `preset:${player.avatar}`,
    });
    ids.push(joined.playerId);
  }
  return { code: created.roomCode, ids, hostId: ids[0] };
}

async function openPlayer(browser, { roomCode, playerId, player, width = 390, height = 844, mobile = true }) {
  const page = await browser.newPage({ width, height, deviceScaleFactor: 1, mobile });
  const profile = JSON.stringify({ name: player.name, avatar: `preset:${player.avatar}` });
  const session = JSON.stringify({ roomCode, playerId });
  await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `try { if (location.origin === ${JSON.stringify(BASE_URL)}) { localStorage.setItem('tietie.profile.v1', ${JSON.stringify(profile)}); localStorage.setItem('tietie.session.v1', ${JSON.stringify(session)}); } } catch (error) {}`,
  });
  await page.goto(`${BASE_URL}/?room=${roomCode}`);
  await page.waitForFunction("!!document.querySelector('.lobby, .game')", { timeout: 12000 });
  return page;
}

async function waitAllOnline(page, count) {
  await page.waitForFunction(
    `document.querySelectorAll('.seat, .lobby-seat:not(.lobby-seat--empty)').length === ${count} && document.querySelectorAll('.seat.is-offline, .lobby-seat.is-offline').length === 0`,
    { timeout: 15000, label: `all ${count} online` },
  );
}

async function toggleWords(code, hostId, words) {
  for (const word of words) {
    await call('POST', `/api/rooms/${code}/action`, { playerId: hostId, type: 'toggle', word });
  }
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

mkdirSync(OUT, { recursive: true });
for (const file of readdirSync(OUT)) {
  if (file.endsWith('.png')) rmSync(`${OUT}/${file}`, { force: true });
}

const browser = await CdpBrowser.connect({ debugPort: CDP_PORT });
const openPages = [];

try {
  // 首页
  const homeMobile = await browser.newPage({ width: 390, height: 844, mobile: true });
  await homeMobile.goto(`${BASE_URL}/`);
  await sleep(200);
  await homeMobile.screenshot(`${OUT}/home-mobile.png`, { fullPage: true });
  await homeMobile.screenshot(`${OUT}/home-mobile-viewport.png`);
  await homeMobile.close();

  const homeDesktop = await browser.newPage({ width: 1440, height: 960, mobile: false });
  await homeDesktop.goto(`${BASE_URL}/`);
  await sleep(200);
  await homeDesktop.screenshot(`${OUT}/home-desktop.png`);
  await homeDesktop.close();

  // 5 人大厅（手机）
  {
    const { code, ids } = await seedRoom(FIVE, 'beijing');
    const pages = [];
    for (let i = 0; i < FIVE.length; i += 1) {
      const page = await openPlayer(browser, { roomCode: code, playerId: ids[i], player: FIVE[i] });
      pages.push(page);
      openPages.push(page);
    }
    await waitAllOnline(pages[0], 5);
    await sleep(250);
    await pages[0].screenshot(`${OUT}/lobby-mobile.png`);
    for (const page of pages) await page.close();
    openPages.splice(0, openPages.length);
  }

  // 5 人牌桌：手机 + 桌面 + 猜词弹层 + 结算
  {
    const { code, ids, hostId } = await seedRoom(FIVE, 'beijing');
    await call('POST', `/api/rooms/${code}/action`, { playerId: hostId, type: 'start' });
    const pages = [];
    for (let i = 0; i < FIVE.length; i += 1) {
      const page = await openPlayer(browser, { roomCode: code, playerId: ids[i], player: FIVE[i] });
      pages.push(page);
      openPages.push(page);
    }
    const hostPage = pages[0];
    await hostPage.waitForFunction("!!document.querySelector('.word-grid')");
    await waitAllOnline(hostPage, 5);

    const guestState = (await call('GET', `/api/rooms/${code}?playerId=${ids[1]}`)).state;
    const hostWord = guestState.players.find((player) => player.id === hostId).word;
    const exclude = guestState.words.filter((word) => word !== hostWord).slice(0, 7);
    await toggleWords(code, hostId, exclude);
    await hostPage.waitForFunction("document.querySelectorAll('.word-tile.is-off').length === 7");
    await sleep(300);
    await hostPage.screenshot(`${OUT}/game-mobile-5p.png`);

    await hostPage.click('[data-action="open-guess"]');
    await hostPage.waitForFunction("!!document.querySelector('.guess-sheet')");
    await sleep(260);
    await hostPage.screenshot(`${OUT}/guess-sheet-mobile.png`);
    await hostPage.click('.guess-sheet [data-action="close-modal"]');
    await hostPage.waitForFunction("!document.querySelector('.guess-sheet')");

    // 桌面宽度
    await hostPage.setViewport({ width: 1440, height: 960, mobile: false, deviceScaleFactor: 1 });
    await hostPage.setTouch(false);
    await sleep(320);
    await hostPage.screenshot(`${OUT}/game-desktop-5p.png`);

    // 回到手机宽度后猜中，截取结算
    await hostPage.setViewport({ width: 390, height: 844, mobile: true, deviceScaleFactor: 1 });
    await hostPage.setTouch(true);
    await sleep(260);
    const guessed = await call('POST', `/api/rooms/${code}/action`, {
      playerId: hostId,
      type: 'guess',
      word: hostWord,
    });
    assert.equal(guessed.correct, true);
    await hostPage.waitForFunction("!!document.querySelector('.result-card')");
    await sleep(350);
    await hostPage.screenshot(`${OUT}/result-mobile.png`, { fullPage: true });

    for (const page of pages) await page.close();
    openPages.splice(0, openPages.length);
  }

  // 8 人牌桌：手机 + 桌面矮屏
  {
    const { code, ids, hostId } = await seedRoom(EIGHT, 'animals');
    await call('POST', `/api/rooms/${code}/action`, { playerId: hostId, type: 'start' });
    const pages = [];
    for (let i = 0; i < EIGHT.length; i += 1) {
      const page = await openPlayer(browser, { roomCode: code, playerId: ids[i], player: EIGHT[i] });
      pages.push(page);
      openPages.push(page);
    }
    const hostPage = pages[0];
    await hostPage.waitForFunction("!!document.querySelector('.word-grid')");
    await waitAllOnline(hostPage, 8);

    const guestState = (await call('GET', `/api/rooms/${code}?playerId=${ids[1]}`)).state;
    const hostWord = guestState.players.find((player) => player.id === hostId).word;
    const exclude = guestState.words.filter((word) => word !== hostWord).slice(0, 11);
    await toggleWords(code, hostId, exclude);
    await hostPage.waitForFunction("document.querySelectorAll('.word-tile.is-off').length === 11");
    await sleep(300);
    await hostPage.screenshot(`${OUT}/game-mobile-8p.png`);

    await hostPage.setViewport({ width: 1366, height: 768, mobile: false, deviceScaleFactor: 1 });
    await hostPage.setTouch(false);
    await sleep(320);
    await hostPage.screenshot(`${OUT}/game-desktop-8p.png`);

    for (const page of pages) await page.close();
    openPages.splice(0, openPages.length);
  }

  console.log(`Screenshots saved to ${OUT}`);
} finally {
  for (const page of openPages) await page.close().catch(() => {});
  await browser.close();
}
