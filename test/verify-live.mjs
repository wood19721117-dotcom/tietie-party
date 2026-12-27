/**
 * 上线后验收脚本：对任意已部署的网址跑一遍最小可玩闭环。
 *
 * 用法：
 *   node test/verify-live.mjs https://xxx.zeabur.app
 *   BASE_URL=https://xxx.zeabur.app node test/verify-live.mjs
 *
 * 它会创建一个临时房间、模拟两位玩家开局、检查 SSE、按灭词板、猜错与猜中，最后两位玩家都离桌。
 */
import assert from 'node:assert/strict';

const argUrl = process.argv[2] || process.env.BASE_URL;
if (!argUrl) {
  console.error('用法: node test/verify-live.mjs https://你的公网地址');
  process.exit(2);
}
const base = argUrl.replace(/\/+$/, '');

async function request(path, { method = 'GET', body, timeout = 15000 } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
  const text = await response.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  return { response, text, data };
}

async function api(path, options = {}) {
  const { response, text, data } = await request(path, options);
  if (!response.ok) {
    throw new Error(`${options.method || 'GET'} ${path} -> HTTP ${response.status}: ${text.slice(0, 300)}`);
  }
  if (response.headers.get('content-type')?.includes('application/json')) return data;
  return text;
}

async function readFirstSseState(path, timeout = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(`${base}${path}`, {
      headers: { Accept: 'text/event-stream' },
      signal: controller.signal,
    });
    assert.equal(response.status, 200, `SSE status (${response.status})`);
    assert.match(response.headers.get('content-type') || '', /text\/event-stream/);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let sawComment = false;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      if (buffer.includes(': keep-alive')) sawComment = true;
      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        if (block.includes('event: state')) {
          const dataLines = block
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trimStart());
          if (dataLines.length) {
            await reader.cancel().catch(() => {});
            return JSON.parse(dataLines.join('\n'));
          }
        }
        boundary = buffer.indexOf('\n\n');
      }
    }
    throw new Error(`SSE 流提前结束，没收到 state 事件${sawComment ? '（只收到保活注释）' : ''}`);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

console.log(`\n检查线上地址：${base}\n`);

// 1. 健康检查、首页与安全头
const health = await api('/api/health');
assert.equal(health.ok, true, 'health.ok');
assert.ok(Number.isInteger(health.rooms), 'health.rooms');
console.log(`✓ 健康检查通过（当前 ${health.rooms} 个房间）`);

const home = await request('/');
assert.equal(home.response.status, 200);
assert.match(home.response.headers.get('content-type') || '', /text\/html/);
assert.match(home.text, /贴贴猜词/);
assert.match(home.response.headers.get('content-security-policy') || '', /default-src 'self'/);
assert.equal(home.response.headers.get('x-content-type-options'), 'nosniff');
console.log('✓ 首页可访问，CSP 与安全响应头正常');

const config = await api('/api/config');
assert.equal(typeof config.wechatOAuth, 'boolean');
if (config.publicUrl) {
  assert.equal(
    config.publicUrl.replace(/\/+$/, ''),
    base,
    'PUBLIC_URL 应与实际访问地址一致（可在平台环境变量里修正后重新部署）',
  );
  console.log(`✓ PUBLIC_URL 配置正确：${config.publicUrl}`);
} else {
  console.log('· 未设置 PUBLIC_URL（不影响基础游玩；邀请链接会用浏览器当前地址）');
}

// 2. 建房、二人入座与 SSE
const created = await api('/api/rooms', {
  method: 'POST',
  body: { name: '上线验收-甲', avatar: 'preset:fox', packId: 'kitchen', clientId: 'verify-host-client-123456' },
});
const code = created.roomCode;
const hostId = created.playerId;
assert.match(code, /^[A-Z0-9]{4}$/);
assert.equal(created.state.status, 'lobby');
console.log(`✓ 创建房间成功：${code}`);

const joined = await api(`/api/rooms/${code}/join`, {
  method: 'POST',
  body: { name: '上线验收-乙', avatar: 'preset:panda', clientId: 'verify-guest-client-123456' },
});
const guestId = joined.playerId;
assert.equal(joined.resumed, false);
assert.equal(joined.state.players.length, 2);
console.log('✓ 第二位玩家通过接口入座成功');

// 入座幂等：同一浏览器重试加入、或者刷新时带 playerId 回来，都还是同一个玩家 ID，不会多出第二个座位。
const retriedJoin = await api(`/api/rooms/${code}/join`, {
  method: 'POST',
  body: { name: '上线验收-乙', avatar: 'preset:panda', clientId: 'verify-guest-client-123456' },
});
assert.equal(retriedJoin.playerId, guestId);
assert.equal(retriedJoin.resumed, true);
assert.equal(retriedJoin.state.players.length, 2, '重试入座后仍然是 2 人');
const refreshedJoin = await api(`/api/rooms/${code}/join`, {
  method: 'POST',
  body: { playerId: guestId, clientId: 'verify-guest-client-123456' },
});
assert.equal(refreshedJoin.playerId, guestId);
assert.equal(refreshedJoin.resumed, true);
assert.equal(refreshedJoin.state.viewer.id, guestId);
assert.equal(refreshedJoin.state.players.length, 2);
console.log('✓ 重试 / 刷新入座仍是同一个玩家 ID，没有新增重复座位');

// 3. 开局、私密视图、回合限制、跳过、两次机会和 2/1 计分
const started = await api(`/api/rooms/${code}/action`, {
  method: 'POST',
  body: { playerId: hostId, type: 'start' },
});
assert.equal(started.state.status, 'playing');
assert.equal(started.state.words.length, 24);
assert.equal(started.state.totalRounds, 4);
assert.equal(started.state.turnPlayerId, hostId);
assert.equal(started.state.viewer.isTurn, true);
assert.equal(started.state.players.find((player) => player.id === hostId).word, null);
assert.equal(started.state.viewer.word, null);
console.log('✓ 开局成功：4 轮积分赛，房主先手，头像回合与私密视图正常');

const guestView = await api(`/api/rooms/${code}?playerId=${guestId}`);
const hostWord = guestView.state.players.find((player) => player.id === hostId).word;
const guestWordAsSeenByHost = started.state.players.find((player) => player.id === guestId).word;
assert.ok(hostWord && guestWordAsSeenByHost && hostWord !== guestWordAsSeenByHost);
assert.equal(guestView.state.viewer.isTurn, false);
assert.equal(guestView.state.viewer.guessesRemaining, 2);
console.log('✓ 双方都能看到对方的词');

// 划词不要求轮到自己：还没轮到的客人也能按灭/点亮自己的词板，只影响自己、不改变回合。
const guestToggleWord = started.state.words.find((word) => word !== guestWordAsSeenByHost);
const guestTooEarly = await request(`/api/rooms/${code}/action`, {
  method: 'POST',
  body: { playerId: guestId, type: 'toggle', word: guestToggleWord },
});
assert.equal(guestTooEarly.response.status, 200);
assert.equal(guestTooEarly.data.excluded, true);
assert.ok(guestTooEarly.data.state.viewer.excluded.includes(guestToggleWord));
assert.equal(guestTooEarly.data.state.turnPlayerId, hostId, '客人划词不会改变回合');
const guestRelit = await api(`/api/rooms/${code}/action`, {
  method: 'POST',
  body: { playerId: guestId, type: 'toggle', word: guestToggleWord },
});
assert.equal(guestRelit.excluded, false);
assert.ok(!guestRelit.state.viewer.excluded.includes(guestToggleWord));
console.log('✓ 非当前回合的玩家也能点亮/点灭自己的词板，回合不变');

// 猜词仍然只属于当前回合玩家：还没轮到的客人不能猜。
const guestGuessTooEarly = await request(`/api/rooms/${code}/action`, {
  method: 'POST',
  body: { playerId: guestId, type: 'guess', word: guestWordAsSeenByHost },
});
assert.equal(guestGuessTooEarly.response.status, 409);
assert.equal(guestGuessTooEarly.data.error.code, 'NOT_YOUR_TURN');
console.log('✓ 非当前回合玩家仍然不能猜词');

const wrongWord = started.state.words.find((word) => word !== hostWord);
const toggledOff = await api(`/api/rooms/${code}/action`, {
  method: 'POST',
  body: { playerId: hostId, type: 'toggle', word: wrongWord },
});
assert.equal(toggledOff.excluded, true);
assert.ok(toggledOff.state.viewer.excluded.includes(wrongWord));
const toggledOn = await api(`/api/rooms/${code}/action`, {
  method: 'POST',
  body: { playerId: hostId, type: 'toggle', word: wrongWord },
});
assert.equal(toggledOn.excluded, false);
assert.ok(!toggledOn.state.viewer.excluded.includes(wrongWord));
console.log('✓ 词板按灭后能重新点亮');

const secondWrong = started.state.words.find(
  (word) => word !== hostWord && word !== guestWordAsSeenByHost && word !== wrongWord,
);
const wrongGuess = await api(`/api/rooms/${code}/action`, {
  method: 'POST',
  body: { playerId: hostId, type: 'guess', word: secondWrong },
});
assert.equal(wrongGuess.correct, false);
assert.equal(wrongGuess.state.status, 'playing');
assert.ok(wrongGuess.state.viewer.excluded.includes(secondWrong));
assert.equal(wrongGuess.state.turnPlayerId, guestId, '猜错后自动轮到下一位');
assert.equal(wrongGuess.state.viewer.guessesRemaining, 1, '第一次猜错后剩 1 次机会');
assert.equal(wrongGuess.state.viewer.isTurn, false);
console.log('✓ 猜错会自动按灭并轮到下一位，本轮还剩 1 次机会');

const hostOutOfTurn = await request(`/api/rooms/${code}/action`, {
  method: 'POST',
  body: { playerId: hostId, type: 'guess', word: secondWrong },
});
assert.equal(hostOutOfTurn.response.status, 409);
assert.equal(hostOutOfTurn.data.error.code, 'NOT_YOUR_TURN');

const skipped = await api(`/api/rooms/${code}/action`, {
  method: 'POST',
  body: { playerId: guestId, type: 'skip' },
});
assert.equal(skipped.state.status, 'playing');
assert.equal(skipped.state.turnPlayerId, hostId);
assert.equal(skipped.state.viewer.guessesUsed, 0);
console.log('✓ 跳过自己的回合不会消耗猜词机会，自动轮到下一位');

const correctGuess = await api(`/api/rooms/${code}/action`, {
  method: 'POST',
  body: { playerId: hostId, type: 'guess', word: hostWord },
});
assert.equal(correctGuess.correct, true);
assert.equal(correctGuess.points, 2);
assert.equal(correctGuess.roundRank, 1);
assert.equal(correctGuess.state.status, 'playing', '先猜中后，本轮要继续等其他玩家');
assert.equal(correctGuess.state.turnPlayerId, guestId);
assert.equal(correctGuess.state.viewer.word, null, '本轮未结束时不揭晓自己的词');
assert.equal(correctGuess.state.players.find((player) => player.id === hostId).score, 2);
console.log('✓ 第一个猜中 +2 分，积分榜实时更新，本轮继续');

// 只剩最后一个人还有猜词机会：进入最后一次机会，只算 1 次、不能跳过。
const guestLastChance = await api(`/api/rooms/${code}?playerId=${guestId}`);
assert.equal(guestLastChance.state.viewer.lastChance, true);
assert.equal(guestLastChance.state.viewer.guessesRemaining, 1, '最后一人原本剩 2 次也只算 1 次');
assert.equal(guestLastChance.state.lastChancePlayerId, guestId);
const skipLastChance = await request(`/api/rooms/${code}/action`, {
  method: 'POST',
  body: { playerId: guestId, type: 'skip' },
});
assert.equal(skipLastChance.response.status, 409);
assert.equal(skipLastChance.data.error.code, 'LAST_CHANCE');
console.log('✓ 只剩最后一人时进入最后一次机会：只算 1 次猜词，不能跳过');

const guestGuess = await api(`/api/rooms/${code}/action`, {
  method: 'POST',
  body: { playerId: guestId, type: 'guess', word: guestWordAsSeenByHost },
});
assert.equal(guestGuess.correct, true);
assert.equal(guestGuess.points, 1);
assert.equal(guestGuess.roundRank, 2);
assert.equal(guestGuess.state.status, 'finished');
assert.equal(guestGuess.state.viewer.word, guestWordAsSeenByHost);
assert.equal(guestGuess.state.winnerName, '上线验收-甲');
assert.equal(guestGuess.state.gameOver, false);
assert.deepEqual(
  guestGuess.state.rankings.map((item) => [item.name, item.points]),
  [['上线验收-甲', 2], ['上线验收-乙', 1]],
);
assert.equal(guestGuess.state.players.find((player) => player.id === guestId).score, 1);
console.log('✓ 第二个猜中 +1 分；本轮结算才揭晓自己的词');

const round2 = await api(`/api/rooms/${code}/action`, {
  method: 'POST',
  body: { playerId: hostId, type: 'start' },
});
assert.equal(round2.state.status, 'playing');
assert.equal(round2.state.round, 2);
assert.equal(round2.state.turnPlayerId, hostId);
assert.equal(round2.state.viewer.guessesRemaining, 2);
assert.equal(round2.state.players.find((player) => player.id === hostId).score, 2);
assert.equal(round2.state.players.find((player) => player.id === guestId).score, 1);
console.log('✓ 下一轮机会重置、回合重置，累计分数保留');

// SSE 放到最后快速检查：此处主动取消 SSE 会触发房主宽限期迁移，不影响前面按 hostId 的开局/下一轮。
const sseState = await readFirstSseState(`/api/events?room=${code}&playerId=${hostId}`);
assert.equal(sseState.code, code);
assert.equal(sseState.status, 'playing');
assert.equal(sseState.players.length, 2);
assert.equal(sseState.viewer.id, hostId);
assert.equal(sseState.turnPlayerId, hostId);
console.log('✓ SSE 实时连接正常，收到房间状态广播');

// 4. 收尾：验收用的两位玩家主动离桌
await api(`/api/rooms/${code}/action`, {
  method: 'POST',
  body: { playerId: guestId, type: 'leave' },
});
await api(`/api/rooms/${code}/action`, {
  method: 'POST',
  body: { playerId: hostId, type: 'leave' },
});
console.log('✓ 验收房间已清理');
console.log('\n全部通过：这个公网地址可以发给朋友试玩了。\n');
