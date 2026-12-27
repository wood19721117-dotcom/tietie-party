import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createTietieServer } from '../server.js';

const quietLogger = { log() {}, warn() {}, error() {} };

function seededRandom(seed = 2026) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return state / 0x100000000;
  };
}

class SseClient {
  constructor(base, code, playerId) {
    this.url = `${base}/api/events?room=${encodeURIComponent(code)}&playerId=${encodeURIComponent(playerId)}`;
    this.events = [];
    this.waiters = new Set();
    this.buffer = '';
    this.status = 0;
    this.closed = false;
    this.req = null;
    this.res = null;
  }

  connect() {
    return new Promise((resolveConnect, rejectConnect) => {
      this.req = http.get(this.url, (res) => {
        this.res = res;
        this.status = res.statusCode || 0;
        res.setEncoding('utf8');
        res.on('data', (chunk) => this.#onData(chunk));
        res.on('end', () => {
          this.closed = true;
          this.#notify();
        });
        res.on('error', () => {
          this.closed = true;
          this.#notify();
        });
        resolveConnect();
      });
      this.req.on('error', (error) => {
        this.closed = true;
        this.#notify();
        rejectConnect(error);
      });
    });
  }

  #onData(chunk) {
    this.buffer += chunk.replace(/\r\n/g, '\n');
    let boundary = this.buffer.indexOf('\n\n');
    while (boundary !== -1) {
      const block = this.buffer.slice(0, boundary);
      this.buffer = this.buffer.slice(boundary + 2);
      let event = 'message';
      const dataLines = [];
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
      }
      if (dataLines.length) {
        const raw = dataLines.join('\n');
        let json = null;
        try {
          json = JSON.parse(raw);
        } catch {
          json = null;
        }
        this.events.push({ event, json, raw });
        this.#notify();
      }
      boundary = this.buffer.indexOf('\n\n');
    }
  }

  #notify() {
    for (const waiter of [...this.waiters]) waiter();
  }

  waitFor(predicate, { from = 0, timeout = 3500, label = 'event' } = {}) {
    const immediate = this.events.slice(from).find(predicate);
    if (immediate) return Promise.resolve(immediate);
    return new Promise((resolveWait, rejectWait) => {
      let settled = false;
      const check = () => {
        if (settled) return;
        const found = this.events.slice(from).find(predicate);
        if (!found) return;
        settled = true;
        clearTimeout(timer);
        this.waiters.delete(check);
        resolveWait(found);
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.waiters.delete(check);
        const seen = this.events.slice(from).map((entry) => ({
          event: entry.event,
          status: entry.json?.status,
          round: entry.json?.round,
          hostId: entry.json?.hostId,
          code: entry.json?.code,
        }));
        rejectWait(new Error(`Timed out waiting for ${label}; saw ${JSON.stringify(seen)}`));
      }, timeout);
      this.waiters.add(check);
      check();
    });
  }

  close() {
    this.closed = true;
    try {
      this.req?.destroy();
    } catch {
      /* ignore */
    }
    this.#notify();
  }
}

async function apiCall(base, method, path, body) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { status: response.status, data };
}

test('HTTP 与 SSE：私密视图、实时同步、猜错通知、结算和房主迁移', { timeout: 15_000 }, async (t) => {
  const app = createTietieServer({
    port: 0,
    host: '127.0.0.1',
    persistPath: null,
    hostGraceMs: 90,
    onlineTtlMs: 70,
    sseHeartbeatMs: 60_000,
    logger: quietLogger,
    random: seededRandom(99),
  });
  const { port } = await app.listen();
  const base = `http://127.0.0.1:${port}`;
  let a = null;
  let b = null;

  t.after(async () => {
    a?.close();
    b?.close();
    await app.close();
  });

  // 首页、安全响应头、配置接口
  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-type') || '', /text\/html/);
  assert.match(home.headers.get('content-security-policy') || '', /default-src 'self'/);
  assert.match(await home.text(), /贴贴猜词/);

  const config = await apiCall(base, 'GET', '/api/config');
  assert.equal(config.status, 200);
  assert.equal(config.data.wechatOAuth, false);
  assert.equal(config.data.publicUrl, null);

  // 创建房间 + 朋友入座
  const created = await apiCall(base, 'POST', '/api/rooms', {
    name: '阿橘',
    avatar: 'preset:fox',
  });
  assert.equal(created.status, 201);
  const code = created.data.roomCode;
  const hostId = created.data.playerId;
  const hostStateAtCreation = created.data.state;
  assert.equal(hostStateAtCreation.viewer.id, hostId);

  const joined = await apiCall(base, 'POST', `/api/rooms/${code}/join`, {
    name: '小鹿',
    avatar: 'preset:panda',
  });
  assert.equal(joined.status, 200);
  const guestId = joined.data.playerId;

  a = new SseClient(base, code, hostId);
  await a.connect();
  assert.equal(a.status, 200);
  assert.match(a.res.headers['content-type'] || '', /text\/event-stream/);
  await a.waitFor((e) => e.event === 'state', { label: 'host initial SSE state' });

  b = new SseClient(base, code, guestId);
  await b.connect();
  assert.equal(b.status, 200);
  await b.waitFor((e) => e.event === 'state', { label: 'guest initial SSE state' });

  const lobbyA = await a.waitFor(
    (e) => e.event === 'state' && e.json.players.every((p) => p.online),
    { label: 'both online' },
  );
  assert.equal(lobbyA.json.status, 'lobby');
  assert.equal(lobbyA.json.hostId, hostId);

  // 客人不能开局，房主可以
  const guestStart = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: guestId,
    type: 'start',
  });
  assert.equal(guestStart.status, 403);
  assert.equal(guestStart.data.error.code, 'NOT_HOST');

  const fromA = a.events.length;
  const fromB = b.events.length;
  const started = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: hostId,
    type: 'start',
  });
  assert.equal(started.status, 200);
  assert.equal(started.data.state.status, 'playing');
  assert.equal(started.data.state.viewer.word, null);

  const playingA = await a.waitFor(
    (e) => e.event === 'state' && e.json.status === 'playing' && e.json.round === 1,
    { from: fromA, label: 'host playing state' },
  );
  const playingB = await b.waitFor(
    (e) => e.event === 'state' && e.json.status === 'playing' && e.json.round === 1,
    { from: fromB, label: 'guest playing state' },
  );

  const hostAnswer = playingB.json.players.find((p) => p.id === hostId).word;
  const guestAnswer = playingA.json.players.find((p) => p.id === guestId).word;
  assert.ok(hostAnswer && guestAnswer && hostAnswer !== guestAnswer);
  assert.equal(playingA.json.players.find((p) => p.id === hostId).word, null);
  assert.equal(playingA.json.viewer.word, null);
  assert.equal(playingB.json.players.find((p) => p.id === guestId).word, null);
  assert.equal(playingB.json.viewer.word, null);
  assert.equal(playingA.json.words.length, 24);
  assert.ok(playingA.json.words.includes(hostAnswer));
  assert.ok(playingA.json.words.includes(guestAnswer));

  // 按灭 / 点亮，双方实时看到
  const toggleFromA = a.events.length;
  const toggleFromB = b.events.length;
  const tile = playingA.json.words.find((word) => word !== hostAnswer);
  const toggled = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: hostId,
    type: 'toggle',
    word: tile,
  });
  assert.equal(toggled.status, 200);
  assert.equal(toggled.data.excluded, true);
  assert.deepEqual(toggled.data.state.viewer.excluded, [tile]);
  assert.equal(toggled.data.state.viewer.word, null);

  const aToggled = await a.waitFor(
    (e) => e.event === 'state' && e.json.viewer.excluded.includes(tile),
    { from: toggleFromA, label: 'host toggled state' },
  );
  const bToggled = await b.waitFor(
    (e) => e.event === 'state' && e.json.players.find((p) => p.id === hostId).excludedCount === 1,
    { from: toggleFromB, label: 'guest sees host exclusion' },
  );
  assert.equal(aToggled.json.viewer.word, null);
  assert.equal(bToggled.json.viewer.excluded.length, 0);
  assert.equal(bToggled.json.viewer.word, null);

  // 非当前回合的客人也能划自己的词板：只影响自己的排除，不会推进回合。
  const guestTile = playingB.json.words.find((word) => word !== guestAnswer);
  const guestToggle = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: guestId,
    type: 'toggle',
    word: guestTile,
  });
  assert.equal(guestToggle.status, 200);
  assert.equal(guestToggle.data.excluded, true);
  assert.deepEqual(guestToggle.data.state.viewer.excluded, [guestTile]);
  assert.equal(guestToggle.data.state.turnPlayerId, hostId, '客人划词不会抢走回合');
  assert.deepEqual(toggled.data.state.viewer.excluded, [tile], '房主的词板不受客人划词影响');

  // 猜错：自己按灭，朋友收到提示，不泄题
  const fromNoticeB = b.events.length;
  const fromWrongA = a.events.length;
  const wrongFromA = a.events.length;
  const wrongGuess = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: hostId,
    type: 'guess',
    word: tile,
  });
  // tile 已经在自己的词板上被按灭，服务端应当拒绝
  assert.equal(wrongGuess.status, 409);
  assert.equal(wrongGuess.data.error.code, 'WORD_EXCLUDED');

  const anotherWrong = playingA.json.words.find(
    (word) => word !== hostAnswer && word !== tile && word !== guestAnswer,
  );
  const wrong = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: hostId,
    type: 'guess',
    word: anotherWrong,
  });
  assert.equal(wrong.status, 200);
  assert.equal(wrong.data.correct, false);
  assert.equal(wrong.data.state.status, 'playing');
  assert.equal(wrong.data.state.viewer.word, null);
  assert.ok(wrong.data.state.viewer.excluded.includes(anotherWrong));
  assert.equal(wrong.data.state.turnPlayerId, guestId);
  assert.equal(wrong.data.state.viewer.isTurn, false);
  assert.equal(wrong.data.state.viewer.guessesRemaining, 1);

  const noticeB = await b.waitFor(
    (e) => e.event === 'notice' && e.json.type === 'wrong' && e.json.word === anotherWrong,
    { from: fromNoticeB, label: 'guest wrong-guess notice' },
  );
  assert.equal(noticeB.json.name, '阿橘');
  await a.waitFor(
    (e) => e.event === 'state' && e.json.viewer.excluded.includes(anotherWrong),
    { from: wrongFromA, label: 'host state after wrong guess' },
  );
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(
    a.events.slice(fromNoticeB).some((e) => e.event === 'notice' && e.json.type === 'wrong'),
    false,
    '猜错的人不应收到给自己的广播 notice',
  );

  // 不是自己的回合不能再猜；小鹿点“跳过”后轮到阿橘。
  const anotherWrong2 = playingA.json.words.find(
    (word) => word !== hostAnswer && word !== tile && word !== anotherWrong && word !== guestAnswer,
  );
  const outOfTurn = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: hostId,
    type: 'guess',
    word: anotherWrong2,
  });
  assert.equal(outOfTurn.status, 409);
  assert.equal(outOfTurn.data.error.code, 'NOT_YOUR_TURN');

  const fromSkipA = a.events.length;
  const skipped = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: guestId,
    type: 'skip',
  });
  assert.equal(skipped.status, 200);
  assert.equal(skipped.data.state.status, 'playing');
  assert.equal(skipped.data.state.turnPlayerId, hostId);
  assert.equal(skipped.data.state.viewer.guessesUsed, 0, '跳过不消耗猜词机会');
  await a.waitFor(
    (e) => e.event === 'state' && e.json.turnPlayerId === hostId,
    { from: fromSkipA, label: 'host sees turn after guest skip' },
  );

  // 猜对：第一名 +2 分，本轮继续；等第二名小鹿猜完才结算。
  const fromCorrectA = a.events.length;
  const fromCorrectB = b.events.length;
  const correct = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: hostId,
    type: 'guess',
    word: hostAnswer,
  });
  assert.equal(correct.status, 200);
  assert.equal(correct.data.correct, true);
  assert.equal(correct.data.points, 2);
  assert.equal(correct.data.roundRank, 1);
  assert.equal(correct.data.state.status, 'playing');
  assert.equal(correct.data.state.turnPlayerId, guestId);
  assert.equal(correct.data.state.viewer.word, null, '本轮还没结束时仍不揭晓自己的词');
  assert.equal(correct.data.state.viewer.word === null, true);
  assert.equal(correct.data.state.players.find((p) => p.id === hostId).score, 2);

  const solvedNoticeB = await b.waitFor(
    (e) => e.event === 'notice' && e.json.type === 'solved' && e.json.playerId === hostId,
    { from: fromCorrectB, label: 'guest solved notice' },
  );
  assert.equal(solvedNoticeB.json.points, 2);

  const secondCorrect = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: guestId,
    type: 'guess',
    word: guestAnswer,
  });
  assert.equal(secondCorrect.status, 200);
  assert.equal(secondCorrect.data.correct, true);
  assert.equal(secondCorrect.data.points, 1);
  assert.equal(secondCorrect.data.roundRank, 2);
  assert.equal(secondCorrect.data.state.status, 'finished');
  assert.equal(secondCorrect.data.state.viewer.word, guestAnswer);
  assert.equal(secondCorrect.data.state.winnerId, hostId);
  assert.equal(secondCorrect.data.state.rankings.length, 2);
  assert.deepEqual(
    secondCorrect.data.state.rankings.map((item) => [item.name, item.points]),
    [['阿橘', 2], ['小鹿', 1]],
  );
  assert.equal(secondCorrect.data.state.players.find((p) => p.id === hostId).score, 2);
  assert.equal(secondCorrect.data.state.players.find((p) => p.id === guestId).score, 1);

  const finishedA = await a.waitFor(
    (e) => e.event === 'state' && e.json.status === 'finished' && e.json.round === 1,
    { from: fromCorrectA, label: 'host finished state' },
  );
  const finishedB = await b.waitFor(
    (e) => e.event === 'state' && e.json.status === 'finished' && e.json.round === 1,
    { from: fromCorrectB, label: 'guest finished state' },
  );
  assert.equal(finishedA.json.viewer.word, hostAnswer);
  assert.equal(finishedB.json.viewer.word, guestAnswer);
  assert.equal(finishedB.json.winnerName, '阿橘');
  assert.equal(finishedB.json.players.find((p) => p.id === hostId).word, hostAnswer);
  assert.equal(finishedB.json.players.find((p) => p.id === guestId).guessesRemaining, 2);

  // 房主断线 → 另一位在线玩家在宽限期后接手，并能开下一轮
  const dropFromB = b.events.length;
  a.close();
  a = null;
  await b.waitFor(
    (e) => e.event === 'state' && e.json.players.find((p) => p.id === hostId)?.online === false,
    { from: dropFromB, label: 'guest sees host offline' },
  );
  const migrated = await b.waitFor(
    (e) => e.event === 'state' && e.json.hostId === guestId,
    { from: dropFromB, label: 'guest becomes host', timeout: 2500 },
  );
  assert.equal(migrated.json.hostId, guestId);

  const nextRound = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: guestId,
    type: 'start',
  });
  assert.equal(nextRound.status, 200);
  assert.equal(nextRound.data.state.status, 'playing');
  assert.equal(nextRound.data.state.round, 2);
  assert.equal(nextRound.data.state.viewer.word, null);

  // 主动离桌的人座位被收起；离线但还留着座位的房主仍然保留房间
  const left = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: guestId,
    type: 'leave',
  });
  assert.equal(left.status, 200);
  const afterLeave = await apiCall(base, 'GET', `/api/rooms/${code}?playerId=${guestId}`);
  assert.equal(afterLeave.status, 404);
  assert.equal(app.store.getRoom(code).players.length, 1);
  assert.equal(app.store.getRoom(code).players[0].id, hostId);

  // 最后一位玩家也离开，房间才被收起来
  const leftLast = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: hostId,
    type: 'leave',
  });
  assert.equal(leftLast.status, 200);
  assert.equal(app.store.rooms.size, 0);
});

test('HTTP 校验、轮询在线和 3 人候场流转', { timeout: 12_000 }, async (t) => {
  const app = createTietieServer({
    port: 0,
    host: '127.0.0.1',
    persistPath: null,
    hostGraceMs: 90,
    onlineTtlMs: 70,
    sseHeartbeatMs: 60_000,
    logger: quietLogger,
  });
  const { port } = await app.listen();
  const base = `http://127.0.0.1:${port}`;

  t.after(async () => app.close());

  const bad = await apiCall(base, 'POST', '/api/rooms', { name: '   ' });
  assert.equal(bad.status, 400);
  assert.equal(bad.data.error.code, 'INVALID_NAME');

  const created = await apiCall(base, 'POST', '/api/rooms', {
    name: '一号',
    avatar: 'data:text/html;base64,PHNjcmlwdD4=',
  });
  assert.equal(created.status, 201);
  const code = created.data.roomCode;
  const hostId = created.data.playerId;
  assert.equal(created.data.state.players.find((p) => p.id === hostId).avatar, 'preset:panda', '非法头像会被清洗成默认头像');

  const second = await apiCall(base, 'POST', `/api/rooms/${code}/join`, {
    name: '二号',
    avatar: 'preset:cat',
  });
  const guestId = second.data.playerId;
  const started = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: hostId,
    type: 'start',
  });
  assert.equal(started.status, 200);

  // 第三个人在轮中入座，先候场
  const late = await apiCall(base, 'POST', `/api/rooms/${code}/join`, {
    name: '三号',
    avatar: 'preset:frog',
  });
  assert.equal(late.status, 200);
  assert.equal(late.data.state.viewer.waiting, true);
  const lateId = late.data.playerId;

  const waitingToggle = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: lateId,
    type: 'toggle',
    word: started.data.state.words[0],
  });
  assert.equal(waitingToggle.status, 409);
  assert.equal(waitingToggle.data.error.code, 'WAITING_PLAYER');

  // 原房主连续两次猜错用完了本轮机会和回合：先猜错 → 二号跳过 → 再猜错。
  const roundNow = app.store.getRoom(code);
  const hostWord = roundNow.assignments[hostId];
  const guestWord = roundNow.assignments[guestId];
  const hostWrongs = roundNow.words.filter((word) => word !== hostWord).slice(0, 2);
  const hostWrong1 = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: hostId,
    type: 'guess',
    word: hostWrongs[0],
  });
  assert.equal(hostWrong1.status, 200);
  assert.equal(hostWrong1.data.state.turnPlayerId, guestId);
  const guestSkip = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: guestId,
    type: 'skip',
  });
  assert.equal(guestSkip.status, 200);
  assert.equal(guestSkip.data.state.turnPlayerId, hostId);
  const hostWrong2 = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: hostId,
    type: 'guess',
    word: hostWrongs[1],
  });
  assert.equal(hostWrong2.status, 200);
  assert.equal(hostWrong2.data.state.turnPlayerId, guestId);
  assert.equal(hostWrong2.data.state.viewer.guessesRemaining, 0);
  assert.equal(hostWrong2.data.state.players.find((p) => p.id === hostId).guessesRemaining, 0);

  // 纯轮询模式：房主不再轮询、在线 TTL 过期后，仍在轮询的二号接任房主
  await new Promise((resolve) => setTimeout(resolve, 110));
  const poll = await apiCall(base, 'GET', `/api/rooms/${code}?playerId=${guestId}`);
  assert.equal(poll.status, 200);
  assert.equal(poll.data.state.hostId, guestId, '轮询中的玩家会接任已经离线的房主');
  assert.equal(app.store.getRoom(code).hostId, guestId);
  assert.equal(app.store.isOnline(code, hostId), false);

  const inProgressStart = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: guestId,
    type: 'start',
  });
  assert.equal(inProgressStart.status, 409);
  assert.equal(inProgressStart.data.error.code, 'ROUND_IN_PROGRESS');

  // 新房东先替这一轮收尾：猜中自己的词，+2；原房主已用完机会、三号候场，所以本轮结束。
  const guestAnswer = guestWord;
  const finishedRound1 = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: guestId,
    type: 'guess',
    word: guestAnswer,
  });
  assert.equal(finishedRound1.status, 200);
  assert.equal(finishedRound1.data.correct, true);
  assert.equal(finishedRound1.data.points, 2);
  assert.equal(finishedRound1.data.state.status, 'finished');
  assert.equal(finishedRound1.data.state.viewer.word, guestAnswer);

  const round2 = await apiCall(base, 'POST', `/api/rooms/${code}/action`, {
    playerId: guestId,
    type: 'start',
  });
  assert.equal(round2.status, 200);
  assert.equal(round2.data.state.round, 2);
  assert.equal(round2.data.state.viewer.word, null);
  assert.equal(round2.data.state.players.length, 3);
  assert.equal(round2.data.state.players.find((p) => p.id === lateId).waiting, false);
  assert.ok(app.store.getRoom(code).assignments[lateId]);
  assert.equal(new Set(Object.values(app.store.getRoom(code).assignments)).size, 3);

  // 缺参数、不存在接口、错误请求体
  const actionMissing = await apiCall(base, 'POST', `/api/rooms/${code}/action`, { playerId: guestId });
  assert.equal(actionMissing.status, 400);
  assert.equal(actionMissing.data.error.code, 'UNKNOWN_ACTION');
  const missing = await apiCall(base, 'GET', '/api/does-not-exist');
  assert.equal(missing.status, 404);

  const badJson = await fetch(`${base}/api/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{bad json',
  });
  assert.equal(badJson.status, 400);
});

test('HTTP 入座幂等：重试/刷新/只丢 session 都用同一个玩家 ID，不新增重复座位', { timeout: 10_000 }, async (t) => {
  const app = createTietieServer({
    port: 0,
    host: '127.0.0.1',
    persistPath: null,
    logger: quietLogger,
    random: seededRandom(321),
  });
  const { port } = await app.listen();
  const base = `http://127.0.0.1:${port}`;
  t.after(async () => { await app.close(); });

  const created = await apiCall(base, 'POST', '/api/rooms', {
    name: '阿橘',
    avatar: 'preset:fox',
    clientId: 'http-host-client-123456',
  });
  assert.equal(created.status, 201);
  const code = created.data.roomCode;
  const hostId = created.data.playerId;

  const joinBody = { name: '小鹿', avatar: 'preset:panda', clientId: 'http-guest-client-123456' };
  const joined = await apiCall(base, 'POST', `/api/rooms/${code}/join`, joinBody);
  assert.equal(joined.status, 200);
  assert.equal(joined.data.resumed, false);
  assert.equal(joined.data.state.players.length, 2);
  const guestId = joined.data.playerId;
  assert.equal(joined.data.state.players.some((player) => 'clientId' in player), false, 'clientId 不暴露在 state 里');

  // 模拟响应丢了之后用同一个 clientId 重发（浏览器重试/刷新自动入座）。
  const retried = await apiCall(base, 'POST', `/api/rooms/${code}/join`, joinBody);
  assert.equal(retried.status, 200);
  assert.equal(retried.data.playerId, guestId);
  assert.equal(retried.data.resumed, true);
  assert.equal(retried.data.state.players.length, 2, '重复入座仍然是 2 人');

  // 刷新时带 session 里的 playerId + clientId。
  const refreshed = await apiCall(base, 'POST', `/api/rooms/${code}/join`, {
    playerId: guestId,
    clientId: joinBody.clientId,
  });
  assert.equal(refreshed.status, 200);
  assert.equal(refreshed.data.playerId, guestId);
  assert.equal(refreshed.data.resumed, true);
  assert.equal(refreshed.data.state.viewer.id, guestId);
  assert.equal(retried.data.state.players.length, 2);

  // session 里的 playerId 已经过期，但同一个浏览器仍有 clientId → 找回原座位。
  const recoveredByClient = await apiCall(base, 'POST', `/api/rooms/${code}/join`, {
    playerId: 'stale-player-id',
    clientId: joinBody.clientId,
  });
  assert.equal(recoveredByClient.status, 200);
  assert.equal(recoveredByClient.data.playerId, guestId);
  assert.equal(recoveredByClient.data.resumed, true);
  assert.equal(recoveredByClient.data.state.players.length, 2);

  // 换一个浏览器（新 clientId）才允许成为新玩家。
  const another = await apiCall(base, 'POST', `/api/rooms/${code}/join`, {
    name: '新朋友',
    avatar: 'preset:cat',
    clientId: 'http-other-client-123456',
  });
  assert.equal(another.status, 200);
  assert.equal(another.data.resumed, false);
  assert.notEqual(another.data.playerId, guestId);
  assert.notEqual(another.data.playerId, hostId);
  assert.equal(another.data.state.players.length, 3);
});
