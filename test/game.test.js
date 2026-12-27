import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  GameStore,
  cleanAvatar,
  cleanClientId,
  cleanName,
  normalizeRoomCode,
} from '../src/game.js';
import { PACKS, PACK_MAP, ROUND_WORD_COUNT } from '../src/words.js';

function seededRandom(seed = 123456789) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function setup(options = {}) {
  let clock = 1_000_000;
  const store = new GameStore({
    persistPath: null,
    now: () => clock,
    random: seededRandom(42),
    ...options,
  });
  const advance = (ms) => { clock += ms; };
  const host = store.createRoom({ name: '阿橘', avatar: 'preset:fox' });
  const guest = store.joinRoom(host.room.code, { name: '小鹿', avatar: 'preset:panda' });
  return {
    store,
    advance,
    code: host.room.code,
    host: host.player,
    guest: guest.player,
    room: host.room,
  };
}

test('全部主题固定 24 个不重复的词，能铺满一块词板', () => {
  assert.ok(PACKS.length >= 6);
  for (const pack of PACKS) {
    assert.equal(pack.words.length, ROUND_WORD_COUNT, pack.id);
    assert.equal(new Set(pack.words).size, ROUND_WORD_COUNT, pack.id);
    assert.ok(pack.name && pack.icon && pack.blurb && pack.tone && pack.soft);
  }
  assert.equal(new Set(PACK_MAP.keys()).size, PACKS.length);
});

test('创建、加入与默认房主', () => {
  const { store, code, host, guest } = setup();
  const room = store.getRoom(code);
  assert.equal(room.status, 'lobby');
  assert.equal(room.hostId, host.id);
  assert.equal(room.packId, 'animals');
  assert.equal(room.players.length, 2);
  assert.equal(room.players[1].id, guest.id);
  assert.match(code, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);

  const hostState = store.getStateFor(code, host.id);
  const guestState = store.getStateFor(code, guest.id);
  assert.equal(hostState.players.find((p) => p.isViewer).isHost, true);
  assert.equal(guestState.players.find((p) => p.isViewer).isHost, false);
  assert.equal(hostState.viewer.word, null);
  assert.equal(guestState.viewer.word, null);
  assert.deepEqual(hostState.words, []);
});

test('重复入座不会产生第二个座位：同 clientId 幂等、playerId 刷新恢复、老座位补绑', () => {
  const store = new GameStore({ persistPath: null, random: seededRandom(7) });
  const host = store.createRoom({ name: '阿橘', avatar: 'preset:fox', clientId: 'host-client-123456' });
  const code = host.room.code;
  assert.equal(host.player.clientId, 'host-client-123456');
  const first = store.joinRoom(code, { name: '小鹿', avatar: 'preset:panda', clientId: 'guest-client-123456' });
  assert.equal(first.resumed, false);
  assert.equal(first.room.players.length, 2);

  // 模拟“服务端已入座但响应丢了”：浏览器用同一个 clientId 再发一次加入。
  const retry = store.joinRoom(code, { name: '小鹿', avatar: 'preset:panda', clientId: 'guest-client-123456' });
  assert.equal(retry.resumed, true);
  assert.equal(retry.player.id, first.player.id);
  assert.equal(retry.room.players.length, 2, '重试后仍然是 2 个人，不是 3 个');

  // 模拟刷新：带 session 里的 playerId 和 clientId 回来，还是原座位、原名字/头像。
  const refreshed = store.joinRoom(code, { playerId: first.player.id, clientId: 'guest-client-123456' });
  assert.equal(refreshed.resumed, true);
  assert.equal(refreshed.player.id, first.player.id);
  assert.equal(refreshed.player.name, '小鹿');
  assert.equal(refreshed.room.players.length, 2);

  // 即使 session 里的 playerId 过期，凭同一个 clientId 也能找回原座位。
  const recovered = store.joinRoom(code, { playerId: 'stale-player-id', clientId: 'guest-client-123456' });
  assert.equal(recovered.resumed, true);
  assert.equal(recovered.player.id, first.player.id);

  // 换个浏览器（新 clientId）仍是新玩家，不会被误当成同一个人。
  const other = store.joinRoom(code, { name: '新朋友', avatar: 'preset:cat', clientId: 'other-client-123456' });
  assert.equal(other.resumed, false);
  assert.notEqual(other.player.id, first.player.id);
  assert.equal(other.room.players.length, 3);

  // clientId 只在服务端内部用来找回座位，不能出现在玩家可见的 state 里。
  const viewerState = store.getStateFor(code, first.player.id);
  assert.equal(viewerState.players.some((player) => 'clientId' in player), false);
  assert.equal('clientId' in viewerState.viewer, false);

  // 升级前的老座位没有 clientId：带 playerId 回来时补绑。
  const legacy = new GameStore({ persistPath: null, random: seededRandom(8) });
  const oldHost = legacy.createRoom({ name: '旧房主', avatar: 'preset:bear' });
  assert.equal(oldHost.player.clientId, null);
  const bound = legacy.joinRoom(oldHost.room.code, { playerId: oldHost.player.id, clientId: 'legacy-client-123456' });
  assert.equal(bound.resumed, true);
  assert.equal(bound.player.id, oldHost.player.id);
  assert.equal(bound.player.clientId, 'legacy-client-123456');

  // 非法 clientId 会被丢弃；没有 playerId/clientId 的老客户端照旧可以新建座位。
  assert.equal(cleanClientId('short'), '');
  assert.equal(cleanClientId('bad id with spaces'), '');
  assert.equal(cleanClientId('legacy-client-123456'), 'legacy-client-123456');
  const plain = legacy.joinRoom(oldHost.room.code, { name: '老客户端', avatar: 'preset:cat' });
  assert.equal(plain.resumed, false);
  assert.equal(plain.player.clientId, null);
  assert.equal(plain.room.players.length, 2);
});

test('少于 2 人不能开局，非房主不能开局或换词库', () => {
  const store = new GameStore({ persistPath: null, random: seededRandom(1) });
  const solo = store.createRoom({ name: '一个人', avatar: 'preset:panda' });
  assert.throws(
    () => store.startRound(solo.room.code, solo.player.id),
    (error) => error.code === 'NOT_ENOUGH_PLAYERS' && error.status === 409,
  );

  const guest = store.joinRoom(solo.room.code, { name: '朋友', avatar: 'preset:fox' });
  assert.throws(
    () => store.startRound(solo.room.code, guest.player.id),
    (error) => error.code === 'NOT_HOST' && error.status === 403,
  );
  assert.throws(
    () => store.setPack(solo.room.code, guest.player.id, 'kitchen'),
    (error) => error.code === 'NOT_HOST' && error.status === 403,
  );
  assert.throws(
    () => store.startRound(solo.room.code, solo.player.id, { packId: 'not-a-pack' }),
    (error) => error.code === 'INVALID_PACK',
  );
});

test('开局后自己看不到自己的词，但能看到其他每个人的词', () => {
  const { store, code, host, guest, room } = setup();
  store.startRound(code, host.id);
  assert.equal(room.status, 'playing');
  assert.equal(room.round, 1);
  assert.equal(room.words.length, ROUND_WORD_COUNT);

  const hostState = store.getStateFor(code, host.id);
  const guestState = store.getStateFor(code, guest.id);
  const hostWord = room.assignments[host.id];
  const guestWord = room.assignments[guest.id];
  assert.ok(hostWord && guestWord);
  assert.notEqual(hostWord, guestWord);

  assert.equal(hostState.players.find((p) => p.id === host.id).word, null);
  assert.equal(hostState.players.find((p) => p.id === guest.id).word, guestWord);
  assert.equal(hostState.viewer.word, null);
  assert.equal(hostState.viewer.id, host.id);

  assert.equal(guestState.players.find((p) => p.id === guest.id).word, null);
  assert.equal(guestState.players.find((p) => p.id === host.id).word, hostWord);
  assert.equal(guestState.viewer.word, null);
  assert.ok(hostState.words.includes(hostWord));
  assert.ok(guestState.words.includes(guestWord));
});

test('发牌与词板排列各自独立随机：两人答案不会固定落在词板前两位', () => {
  const hostPositions = [];
  const guestPositions = [];
  const boardOrders = [];

  for (let seed = 1; seed <= 16; seed += 1) {
    let clock = 1_000_000;
    const store = new GameStore({
      persistPath: null,
      now: () => clock,
      random: seededRandom(seed),
    });
    clock += 1;
    const host = store.createRoom({ name: '阿橘', avatar: 'preset:fox' });
    const guest = store.joinRoom(host.room.code, { name: '小鹿', avatar: 'preset:panda' });
    store.startRound(host.room.code, host.player.id);
    const room = host.room;
    const hostAnswer = room.assignments[host.player.id];
    const guestAnswer = room.assignments[guest.player.id];
    assert.ok(hostAnswer && guestAnswer && hostAnswer !== guestAnswer);
    const hostAt = room.words.indexOf(hostAnswer);
    const guestAt = room.words.indexOf(guestAnswer);
    assert.ok(hostAt >= 0 && guestAt >= 0 && hostAt !== guestAt);
    hostPositions.push(hostAt);
    guestPositions.push(guestAt);
    boardOrders.push(room.words.join('|'));
  }

  assert.ok(new Set(hostPositions).size >= 5, '房主答案在词板上的位置会随机变化');
  assert.ok(new Set(guestPositions).size >= 5, '客人答案在词板上的位置会随机变化');
  assert.ok(hostPositions.some((position) => position >= 2), '房主答案不只出现在词板前两位');
  assert.ok(guestPositions.some((position) => position >= 2), '客人答案不只出现在词板前两位');
  assert.ok(new Set(boardOrders).size >= 10, '词板排列本身也在随机变化');
});

test('词板可以按灭，再点一下点亮；只影响自己的排除记录', () => {
  const { store, code, host, guest, room } = setup();
  store.startRound(code, host.id);
  const first = room.words[0];
  const second = room.words[1];

  const off = store.toggleWord(code, host.id, first);
  assert.equal(off.excluded, true);
  assert.deepEqual(store.getStateFor(code, host.id).viewer.excluded, [first]);
  assert.equal(store.getStateFor(code, guest.id).viewer.excluded.length, 0);
  assert.equal(
    store.getStateFor(code, guest.id).players.find((p) => p.id === host.id).excludedCount,
    1,
  );
  assert.equal(store.getStateFor(code, host.id).players.find((p) => p.id === host.id).word, null);

  store.toggleWord(code, host.id, second);
  assert.equal(store.getStateFor(code, host.id).viewer.excluded.length, 2);

  const on = store.toggleWord(code, host.id, first);
  assert.equal(on.excluded, false);
  assert.deepEqual(store.getStateFor(code, host.id).viewer.excluded, [second]);

  assert.throws(
    () => store.toggleWord(code, host.id, '不存在的词'),
    (error) => error.code === 'INVALID_WORD',
  );
  assert.throws(
    () => store.toggleWord(code, 'not-a-player', second),
    (error) => error.code === 'PLAYER_NOT_FOUND',
  );
});

test('猜词只属于当前回合玩家；划词不要求轮到本人，猜错一次就结束自己的回合', () => {
  const { store, code, host, guest, room } = setup();
  store.startRound(code, host.id);
  const answer = room.assignments[host.id];
  const guestAnswer = room.assignments[guest.id];

  assert.equal(room.totalRounds, 4);
  assert.equal(room.turnPlayerId, host.id);
  assert.equal(store.getStateFor(code, host.id).viewer.isTurn, true);
  assert.equal(store.getStateFor(code, guest.id).viewer.isTurn, false);

  // 还没轮到的客人也能先划自己的词板：只改自己的排除，不推进回合、不影响房主。
  const guestOffWord = room.words.find((word) => word !== guestAnswer);
  const guestOff = store.toggleWord(code, guest.id, guestOffWord);
  assert.equal(guestOff.excluded, true);
  assert.deepEqual(store.getStateFor(code, guest.id).viewer.excluded, [guestOffWord]);
  assert.deepEqual(store.getStateFor(code, host.id).viewer.excluded, []);
  assert.equal(room.turnPlayerId, host.id);
  assert.equal(store.getStateFor(code, host.id).viewer.isTurn, true);
  assert.throws(
    () => store.guessWord(code, guest.id, guestAnswer),
    (error) => error.code === 'NOT_YOUR_TURN' && error.status === 409,
  );

  // 轮到阿橘猜，一次猜错就自动轮到小鹿。
  const wrong = room.words.find((word) => word !== answer);
  const failed = store.guessWord(code, host.id, wrong);
  assert.equal(failed.correct, false);
  assert.equal(room.status, 'playing');
  assert.equal(room.turnPlayerId, guest.id);
  assert.equal(room.players[0].wrongCount, 1);
  assert.equal(room.players[0].guessesUsed, 1);
  assert.ok(room.players[0].excluded.has(wrong));
  assert.equal(store.getStateFor(code, host.id).viewer.guessesRemaining, 1);
  assert.throws(
    () => store.guessWord(code, host.id, room.words.find((word) => word !== answer && word !== wrong)),
    (error) => error.code === 'NOT_YOUR_TURN',
  );

  // 已经轮到别人，阿橘仍能继续划词（不能猜）。
  const hostOffWord = room.words.find((word) => word !== answer && word !== wrong);
  const hostOff = store.toggleWord(code, host.id, hostOffWord);
  assert.equal(hostOff.excluded, true, '别人的回合里也能按灭自己的词板');
  assert.equal(room.turnPlayerId, guest.id);
  assert.equal(room.players[0].guessesUsed, 1, '划词不消耗猜词机会');
  const hostOn = store.toggleWord(code, host.id, hostOffWord);
  assert.equal(hostOn.excluded, false, '别人的回合里也能再点亮');
  assert.equal(room.status, 'playing');

  // 小鹿跳过不消耗机会，回合转回阿橘；同一张已按灭的牌不能再猜。
  store.skipTurn(code, guest.id);
  assert.equal(room.turnPlayerId, host.id);
  assert.equal(room.players[1].guessesUsed, 0);
  assert.equal(store.getStateFor(code, guest.id).viewer.guessesRemaining, 2);
  // 跳过之后、还没轮回来时，小鹿仍然可以继续划自己的词板，但不能猜。
  assert.equal(store.getStateFor(code, guest.id).viewer.isTurn, false);
  const guestAfterSkip = room.words.find((word) => word !== guestAnswer && word !== guestOffWord);
  assert.equal(store.toggleWord(code, guest.id, guestAfterSkip).excluded, true);
  assert.throws(
    () => store.guessWord(code, guest.id, guestAnswer),
    (error) => error.code === 'NOT_YOUR_TURN',
  );
  assert.throws(
    () => store.guessWord(code, host.id, wrong),
    (error) => error.code === 'WORD_EXCLUDED',
  );
});

test('猜中或机会用完后词板才锁住：已猜中、机会用完的人不能再划词', () => {
  // 猜中后：本轮还在等别人，已猜中的人不能再划。
  const solvedCase = setup();
  let room = solvedCase.room;
  solvedCase.store.startRound(solvedCase.code, solvedCase.host.id);
  solvedCase.store.skipTurn(solvedCase.code, solvedCase.host.id);
  assert.equal(room.turnPlayerId, solvedCase.guest.id);
  // 房主（非当前回合、还有机会）依然能划。
  assert.equal(solvedCase.store.toggleWord(solvedCase.code, solvedCase.host.id, room.words[0]).excluded, true);
  const guestAnswer = room.assignments[solvedCase.guest.id];
  const solved = solvedCase.store.guessWord(solvedCase.code, solvedCase.guest.id, guestAnswer);
  assert.equal(solved.correct, true);
  assert.equal(room.status, 'playing');
  assert.equal(solvedCase.store.getStateFor(solvedCase.code, solvedCase.guest.id).viewer.solved, true);
  assert.throws(
    () => solvedCase.store.toggleWord(solvedCase.code, solvedCase.guest.id, room.words.find((word) => word !== guestAnswer)),
    (error) => error.code === 'ALREADY_SOLVED',
  );
  assert.equal(solvedCase.store.toggleWord(solvedCase.code, solvedCase.host.id, room.words[1]).excluded, true, '猜中的人锁住后，其他人照常能划');

  // 机会用完：本轮仍在进行，但用完的人不能再划。
  const exhaustedCase = setup();
  room = exhaustedCase.room;
  const third = exhaustedCase.store.joinRoom(exhaustedCase.code, { name: '第三人', avatar: 'preset:cat' });
  exhaustedCase.store.startRound(exhaustedCase.code, exhaustedCase.host.id);
  const hostAnswer = room.assignments[exhaustedCase.host.id];
  const hostWrongs = room.words.filter((word) => word !== hostAnswer).slice(0, 2);
  exhaustedCase.store.guessWord(exhaustedCase.code, exhaustedCase.host.id, hostWrongs[0]);
  assert.equal(room.turnPlayerId, exhaustedCase.guest.id);
  // 别人回合里、还有机会时能划。
  const hostExtraWord = room.words.find((word) => word !== hostAnswer && !hostWrongs.includes(word));
  assert.equal(exhaustedCase.store.toggleWord(exhaustedCase.code, exhaustedCase.host.id, hostExtraWord).excluded, true);
  exhaustedCase.store.skipTurn(exhaustedCase.code, exhaustedCase.guest.id);
  assert.equal(room.turnPlayerId, third.player.id);
  exhaustedCase.store.skipTurn(exhaustedCase.code, third.player.id);
  assert.equal(room.turnPlayerId, exhaustedCase.host.id);
  exhaustedCase.store.guessWord(exhaustedCase.code, exhaustedCase.host.id, hostWrongs[1]);
  assert.equal(room.players.find((player) => player.id === exhaustedCase.host.id).guessesUsed, 2);
  assert.equal(room.status, 'playing', '其他人还有机会，本轮继续');
  assert.equal(room.turnPlayerId, exhaustedCase.guest.id);
  assert.throws(
    () => exhaustedCase.store.toggleWord(exhaustedCase.code, exhaustedCase.host.id, hostExtraWord),
    (error) => error.code === 'NO_GUESSES_LEFT',
  );
});

test('每人本轮两次机会用完就退出轮转；先猜中 +2，第二个猜中 +1，分数跨轮累计', () => {
  const { store, code, host, guest, room } = setup();
  store.startRound(code, host.id);
  const hostAnswer = room.assignments[host.id];
  const guestAnswer = room.assignments[guest.id];
  const hostWrongs = room.words.filter((word) => word !== hostAnswer).slice(0, 2);

  // 阿橘猜错两次：第一次后轮到小鹿，小鹿跳过后再轮到阿橘。
  store.guessWord(code, host.id, hostWrongs[0]);
  store.skipTurn(code, guest.id);
  store.guessWord(code, host.id, hostWrongs[1]);
  assert.equal(room.players[0].guessesUsed, 2);
  assert.equal(guest.id, room.turnPlayerId, '阿橘用完机会后只轮还 eligible 的小鹿');

  // 只剩小鹿有猜词机会：进入最后一次机会，只能猜一次、不能跳过。
  const guestLastChance = store.getStateFor(code, guest.id);
  assert.equal(guestLastChance.viewer.lastChance, true);
  assert.equal(guestLastChance.viewer.guessesRemaining, 1, '原本还剩两次，最后一人也只算一次');
  assert.throws(
    () => store.skipTurn(code, guest.id),
    (error) => error.code === 'LAST_CHANCE' && error.status === 409,
  );
  assert.equal(room.turnPlayerId, guest.id);
  assert.equal(room.status, 'playing');

  // 小鹿成为第一个猜中的人，+2 分；本轮没有其他可继续的人，结算。
  const first = store.guessWord(code, guest.id, guestAnswer);
  assert.equal(first.correct, true);
  assert.equal(first.points, 2);
  assert.equal(first.roundRank, 1);
  assert.equal(room.status, 'finished');
  assert.equal(room.result.outcome, 'win');
  assert.equal(room.result.winnerId, guest.id);
  assert.equal(room.result.rankings.length, 1);
  assert.equal(room.result.rankings[0].points, 2);
  assert.equal(room.players[0].score, 0);
  assert.equal(room.players[1].score, 2);

  const hostState = store.getStateFor(code, host.id);
  const guestState = store.getStateFor(code, guest.id);
  assert.equal(hostState.viewer.word, hostAnswer);
  assert.equal(hostState.winnerId, guest.id);
  assert.equal(guestState.viewer.word, guestAnswer);
  assert.equal(guestState.winnerName, '小鹿');
  assert.equal(hostState.gameOver, false);
  assert.throws(
    () => store.toggleWord(code, guest.id, room.words[0]),
    (error) => error.code === 'ROUND_NOT_PLAYING',
  );

  // 下一轮分数保留、机会重置；先猜中 +2，本轮继续给小鹿猜。
  store.startRound(code, host.id);
  assert.equal(room.status, 'playing');
  assert.equal(room.round, 2);
  assert.equal(room.turnPlayerId, host.id);
  assert.equal(room.players[0].score, 0);
  assert.equal(room.players[1].score, 2);
  assert.equal(room.players.every((p) => p.guessesUsed === 0 && p.solvedAt === null), true);
  assert.equal(store.getStateFor(code, host.id).viewer.word, null);

  const hostSecondRoundAnswer = room.assignments[host.id];
  const guestSecondRoundAnswer = room.assignments[guest.id];
  const second = store.guessWord(code, host.id, hostSecondRoundAnswer);
  assert.equal(second.points, 2);
  assert.equal(second.roundRank, 1);
  assert.equal(room.status, 'playing', '有人先猜中后，本轮还要等其他人继续');
  assert.equal(room.turnPlayerId, guest.id);
  assert.equal(room.players[0].score, 2);
  assert.equal(store.getStateFor(code, guest.id).viewer.lastChance, true, '先猜中后，剩下的小鹿进入最后一次机会');
  assert.equal(store.getStateFor(code, guest.id).viewer.guessesRemaining, 1);

  const third = store.guessWord(code, guest.id, guestSecondRoundAnswer);
  assert.equal(third.points, 1);
  assert.equal(third.roundRank, 2);
  assert.equal(room.status, 'finished');
  assert.deepEqual(
    room.result.rankings.map((item) => [item.name, item.points, item.rank]),
    [['阿橘', 2, 1], ['小鹿', 1, 2]],
  );
  assert.equal(room.players[0].score, 2);
  assert.equal(room.players[1].score, 3);
});

test('收尾规则：两人里一人猜中后，最后一人只剩一次猜词、不能跳过，猜错直接结算', () => {
  const { store, code, host, guest, room } = setup();
  store.startRound(code, host.id);
  const hostAnswer = room.assignments[host.id];
  const guestAnswer = room.assignments[guest.id];

  // 开局两个人都还在猜：没有最后机会，各有两次机会。
  assert.equal(store.getStateFor(code, guest.id).lastChancePlayerId, null);
  assert.equal(store.getStateFor(code, guest.id).viewer.lastChance, false);
  assert.equal(store.getStateFor(code, guest.id).viewer.guessesRemaining, 2);

  const solved = store.guessWord(code, host.id, hostAnswer);
  assert.equal(solved.correct, true);
  assert.equal(room.status, 'playing', '还有人没猜，本轮继续');
  assert.equal(room.turnPlayerId, guest.id);

  const guestView = store.getStateFor(code, guest.id);
  assert.equal(guestView.lastChancePlayerId, guest.id);
  assert.equal(guestView.viewer.lastChance, true);
  assert.equal(guestView.viewer.isTurn, true);
  assert.equal(guestView.viewer.guessesRemaining, 1, '最后一人哪怕原本有两次机会，也只能猜这一次');
  assert.equal(guestView.players.find((player) => player.id === guest.id).lastChance, true);
  assert.equal(guestView.players.find((player) => player.id === host.id).lastChance, false);
  assert.throws(
    () => store.skipTurn(code, guest.id),
    (error) => error.code === 'LAST_CHANCE',
  );
  assert.equal(room.turnPlayerId, guest.id, '拒绝跳过后回合不变');

  const wrongWord = room.words.find((word) => word !== guestAnswer);
  const wrong = store.guessWord(code, guest.id, wrongWord);
  assert.equal(wrong.correct, false);
  assert.equal(room.status, 'finished', '最后一次猜错直接结算，不会再转回给最后一人');
  assert.equal(room.players.find((player) => player.id === guest.id).guessesUsed, 2);
  assert.equal(store.getStateFor(code, guest.id).viewer.guessesRemaining, 0);
  assert.deepEqual(room.result.rankings.map((item) => item.name), ['阿橘']);
});

test('收尾规则：对手用完机会也会让最后一人只剩一次；还剩两人时照旧可以跳过', () => {
  // 三个人时，一人猜中后还剩两人：不算最后机会，两人照旧各有两次、可以跳过。
  const three = setup();
  const third = three.store.joinRoom(three.code, { name: '第三人', avatar: 'preset:cat' });
  three.store.startRound(three.code, three.host.id);
  three.store.guessWord(three.code, three.host.id, three.room.assignments[three.host.id]);
  assert.equal(three.room.status, 'playing');
  assert.equal(three.store.getStateFor(three.code, three.guest.id).viewer.lastChance, false);
  assert.equal(three.store.getStateFor(three.code, third.player.id).viewer.lastChance, false);
  assert.equal(three.store.getStateFor(three.code, three.guest.id).viewer.guessesRemaining, 2);
  assert.equal(three.store.getStateFor(three.code, third.player.id).viewer.guessesRemaining, 2);
  assert.equal(three.room.turnPlayerId, three.guest.id);
  three.store.skipTurn(three.code, three.guest.id);
  assert.equal(three.room.turnPlayerId, third.player.id, '还剩两人时照旧可以跳过');

  // 两个人时，房主把两次机会都猜错用完：轮到小鹿时同样触发最后机会。
  const { store, code, host, guest, room } = setup();
  store.startRound(code, host.id);
  const hostAnswer = room.assignments[host.id];
  const hostWrongs = room.words.filter((word) => word !== hostAnswer).slice(0, 2);
  store.guessWord(code, host.id, hostWrongs[0]);
  assert.equal(room.turnPlayerId, guest.id);
  assert.equal(store.getStateFor(code, guest.id).viewer.lastChance, false, '两人都还有机会时不算最后机会');
  store.skipTurn(code, guest.id);
  assert.equal(room.turnPlayerId, host.id);
  assert.equal(store.getStateFor(code, host.id).viewer.lastChance, false);

  store.guessWord(code, host.id, hostWrongs[1]);
  assert.equal(room.players.find((player) => player.id === host.id).guessesUsed, 2);
  assert.equal(room.turnPlayerId, guest.id);
  const guestView = store.getStateFor(code, guest.id);
  assert.equal(guestView.viewer.lastChance, true, '对手用完机会后，最后一人同样只剩最后一次');
  assert.equal(guestView.viewer.guessesRemaining, 1);
  assert.throws(
    () => store.skipTurn(code, guest.id),
    (error) => error.code === 'LAST_CHANCE',
  );
  const solved = store.guessWord(code, guest.id, room.assignments[guest.id]);
  assert.equal(solved.correct, true);
  assert.equal(solved.points, 2);
  assert.equal(room.status, 'finished');
});

test('没人猜中不加分；四次机会都猜错后自动结算；4 轮后总榜、再来一局分数清零', () => {
  const { store, code, host, guest, room } = setup();

  function missAllFourGuesses() {
    const hostAnswer = room.assignments[host.id];
    const guestAnswer = room.assignments[guest.id];
    const hostWrongs = room.words.filter((word) => word !== hostAnswer).slice(0, 2);
    const guestWrongs = room.words.filter((word) => word !== guestAnswer).slice(0, 2);
    assert.equal(room.turnPlayerId, host.id);
    assert.equal(store.guessWord(code, host.id, hostWrongs[0]).correct, false);
    assert.equal(room.turnPlayerId, guest.id);
    assert.equal(store.guessWord(code, guest.id, guestWrongs[0]).correct, false);
    assert.equal(room.turnPlayerId, host.id);
    assert.equal(store.guessWord(code, host.id, hostWrongs[1]).correct, false);
    assert.equal(room.turnPlayerId, guest.id);
    const last = store.guessWord(code, guest.id, guestWrongs[1]);
    assert.equal(last.correct, false);
    assert.equal(room.status, 'finished');
    assert.equal(room.result.outcome, 'no_winner');
    assert.deepEqual(room.result.rankings, []);
    assert.equal(room.result.winnerId, null);
    assert.equal(room.players[0].score, 0);
    assert.equal(room.players[1].score, 0);
  }

  for (let round = 1; round <= 4; round += 1) {
    store.startRound(code, host.id);
    assert.equal(room.round, round);
    missAllFourGuesses();
    assert.equal(store.getStateFor(code, host.id).gameOver, round === 4);
  }

  assert.equal(room.status, 'finished');
  assert.equal(store.getStateFor(code, guest.id).gameOver, true);
  assert.equal(store.getStateFor(code, guest.id).totalRounds, 4);
  assert.equal(store.getStateFor(code, guest.id).winnerId, null);
  assert.equal(room.players.every((player) => player.guessesUsed === 2 && player.score === 0), true);

  // 第 4 轮结束后的“再来一局”：轮次和累计分都清零。
  store.startRound(code, host.id);
  assert.equal(room.status, 'playing');
  assert.equal(room.round, 1);
  assert.equal(room.players[0].score, 0);
  assert.equal(room.players[1].score, 0);
  assert.equal(room.players.every((player) => player.guessesUsed === 0 && player.roundPoints === 0), true);
  assert.equal(store.getStateFor(code, host.id).gameOver, false);
});

test('三人局按人数计分：第 1、2、3 个猜中分别得 3、2、1 分，全部完成后才结算', () => {
  const { store, code, host, guest, room } = setup();
  const third = store.joinRoom(code, { name: '团子', avatar: 'preset:bunny' });
  store.startRound(code, host.id);
  assert.equal(room.turnPlayerId, host.id);

  const first = store.guessWord(code, host.id, room.assignments[host.id]);
  assert.deepEqual([first.points, first.roundRank], [3, 1]);
  assert.equal(room.status, 'playing');
  assert.equal(room.turnPlayerId, guest.id);

  const second = store.guessWord(code, guest.id, room.assignments[guest.id]);
  assert.deepEqual([second.points, second.roundRank], [2, 2]);
  assert.equal(room.status, 'playing');
  assert.equal(room.turnPlayerId, third.player.id);

  const thirdPlace = store.guessWord(code, third.player.id, room.assignments[third.player.id]);
  assert.deepEqual([thirdPlace.points, thirdPlace.roundRank], [1, 3]);
  assert.equal(room.status, 'finished');
  assert.deepEqual(
    room.result.rankings.map((item) => [item.name, item.points, item.rank]),
    [['阿橘', 3, 1], ['小鹿', 2, 2], ['团子', 1, 3]],
  );
});

test('五人局按猜中顺序得 5、4、3、2、1 分；四人局按顺序得 4、3、2、1 分', () => {
  for (const count of [5, 4]) {
    const { store, code, host, room } = setup();
    const extras = Array.from({ length: count - 2 }, (_, index) => store.joinRoom(code, {
      name: `朋友${index + 1}`,
      avatar: 'preset:cat',
    }));
    store.startRound(code, host.id);
    const got = [];
    for (const playerId of room.turnOrder) {
      const result = store.guessWord(code, playerId, room.assignments[playerId]);
      assert.equal(result.correct, true);
      got.push(result.points);
    }
    assert.deepEqual(got, Array.from({ length: count }, (_, index) => count - index));
    assert.equal(room.status, 'finished');
    assert.equal(room.result.rankings.length, count);
    assert.equal(room.result.rankings[0].points, count);
    assert.equal(room.result.rankings[count - 1].points, 1);
    assert.equal(extras.length, count - 2);
  }
});

test('轮到某人时主动离桌，回合自动顺延；没人能再猜时自动结算', () => {
  const { store, code, host, guest, room } = setup();
  store.startRound(code, host.id);
  const hostAnswer = room.assignments[host.id];
  const wrong = room.words.find((word) => word !== hostAnswer);
  store.guessWord(code, host.id, wrong);
  assert.equal(room.turnPlayerId, guest.id);

  store.leaveRoom(code, guest.id);
  assert.equal(room.turnPlayerId, host.id, '当前玩家离桌后顺延到下一位');
  assert.equal(room.status, 'playing');
  const secondWrong = room.words.find((word) => word !== hostAnswer && word !== wrong);
  const last = store.guessWord(code, host.id, secondWrong);
  assert.equal(last.correct, false);
  assert.equal(room.status, 'finished');
  assert.equal(room.result.outcome, 'no_winner');
  assert.equal(room.players[0].score, 0);
});

test('开桌前可设置 3–6 轮和多选题库；只有房主能改，题库数不能超过轮数', () => {
  const { store, code, host, guest, room } = setup();
  const initial = store.getStateFor(code, host.id);
  assert.equal(initial.totalRounds, 4);
  assert.equal(initial.minRounds, 3);
  assert.equal(initial.maxRounds, 6);
  assert.deepEqual(initial.packIds, ['animals']);
  assert.throws(
    () => store.setRounds(code, guest.id, 3),
    (error) => error.code === 'NOT_HOST',
  );
  assert.throws(
    () => store.setPacks(code, guest.id, ['animals', 'kitchen']),
    (error) => error.code === 'NOT_HOST',
  );
  assert.throws(
    () => store.setRounds(code, host.id, 2),
    (error) => error.code === 'INVALID_ROUNDS',
  );
  assert.throws(
    () => store.setRounds(code, host.id, 7),
    (error) => error.code === 'INVALID_ROUNDS',
  );
  assert.throws(
    () => store.setPacks(code, host.id, []),
    (error) => error.code === 'INVALID_PACK',
  );

  store.setPacks(code, host.id, ['animals', 'kitchen', 'beijing']);
  assert.deepEqual(store.getStateFor(code, guest.id).packIds, ['animals', 'kitchen', 'beijing']);
  assert.equal(store.getStateFor(code, guest.id).packId, 'animals');

  // 已选 3 个题库时不能缩减到 2 轮；先减题库或保持足够轮数。
  assert.throws(
    () => store.setRounds(code, host.id, 2),
    (error) => error.code === 'INVALID_ROUNDS',
  );
  store.setRounds(code, host.id, 3);
  assert.equal(store.getStateFor(code, guest.id).totalRounds, 3);
  assert.throws(
    () => store.setPacks(code, host.id, ['animals', 'kitchen', 'beijing', 'campus']),
    (error) => error.code === 'TOO_MANY_PACKS',
  );
  store.setPacks(code, host.id, ['kitchen', 'beijing']);
  assert.equal(store.getStateFor(code, host.id).packId, 'kitchen');
  store.setRounds(code, host.id, 6);
  assert.equal(room.totalRounds, 6);
  store.setPacks(code, host.id, ['animals', 'kitchen', 'jobs', 'places', 'campus', 'beijing']);
  assert.equal(store.getStateFor(code, host.id).packIds.length, 6);
  assert.throws(
    () => store.setRounds(code, host.id, 5),
    (error) => error.code === 'TOO_MANY_PACKS',
  );

  // 开局后配置锁定，回大厅后保留设置。
  store.startRound(code, host.id);
  assert.throws(
    () => store.setRounds(code, host.id, 3),
    (error) => error.code === 'NOT_IN_LOBBY',
  );
  assert.throws(
    () => store.setPacks(code, host.id, ['animals']),
    (error) => error.code === 'NOT_IN_LOBBY',
  );
});

test('多题库：每轮先随机抽题库再随机抽词，选中题库每个都会轮到且不会连续重复', () => {
  const { store, code, host, guest, room } = setup();
  store.setRounds(code, host.id, 4);
  store.setPacks(code, host.id, ['kitchen', 'beijing']);

  function playRoundWithBothCorrect() {
    const hostAnswer = room.assignments[host.id];
    const guestAnswer = room.assignments[guest.id];
    assert.equal(store.guessWord(code, host.id, hostAnswer).correct, true);
    assert.equal(store.guessWord(code, guest.id, guestAnswer).correct, true);
    assert.equal(room.status, 'finished');
  }

  const picked = [];
  for (let round = 1; round <= 4; round += 1) {
    store.startRound(code, host.id);
    assert.equal(room.round, round);
    picked.push(room.packId);
    assert.equal(room.words.length, 24);
    for (const word of room.words) {
      assert.ok(PACK_MAP.get(room.packId).words.includes(word), `第 ${round} 轮词都来自当轮题库 ${room.packId}`);
    }
    assert.equal(store.getStateFor(code, host.id).pack.id, room.packId);
    playRoundWithBothCorrect();
  }
  assert.deepEqual(picked.slice().sort(), ['beijing', 'beijing', 'kitchen', 'kitchen']);
  for (let index = 1; index < picked.length; index += 1) {
    assert.notEqual(picked[index], picked[index - 1], '两个题库跨袋边界也不会连续重复同一个');
  }
  assert.equal(room.players[0].score, 8, '4 轮里阿橘每次都先猜中 +2');
  assert.equal(room.players[1].score, 4, '4 轮里小鹿每次都第二个猜中 +1');
  assert.equal(store.getStateFor(code, host.id).gameOver, true);

  // 第 4 轮后“再来一局”：总分和轮次重置，题库选择保留，重新从第 1 轮开始。
  store.startRound(code, host.id);
  assert.equal(room.round, 1);
  assert.equal(room.players[0].score, 0);
  assert.equal(room.players[1].score, 0);
  assert.deepEqual(store.getStateFor(code, guest.id).packIds, ['kitchen', 'beijing']);

  // 6 个题库、6 轮时，前 6 轮恰好各抽到一次（随机排列）。
  const second = setup();
  second.store.setRounds(second.code, second.host.id, 6);
  second.store.setPacks(second.code, second.host.id, ['animals', 'kitchen', 'jobs', 'places', 'campus', 'beijing']);
  const sixPicked = [];
  for (let round = 1; round <= 6; round += 1) {
    second.store.startRound(second.code, second.host.id);
    sixPicked.push(second.room.packId);
    second.store.guessWord(second.code, second.host.id, second.room.assignments[second.host.id]);
    second.store.guessWord(second.code, second.guest.id, second.room.assignments[second.guest.id]);
  }
  assert.equal(new Set(sixPicked).size, 6, '6 个题库都恰好抽到一次');
  assert.equal(second.store.getStateFor(second.code, second.host.id).gameOver, true);
});

test('进行中加入的人先候场，下一轮才拿到词和词板', () => {
  const { store, code, host, guest, room } = setup();
  store.startRound(code, host.id);
  const late = store.joinRoom(code, { name: '晚到', avatar: 'preset:cat' });
  assert.equal(late.player.waiting, true);
  assert.equal(room.players.length, 3);
  assert.equal(room.assignments[late.player.id], undefined);

  const hostState = store.getStateFor(code, host.id);
  const lateState = store.getStateFor(code, late.player.id);
  assert.equal(hostState.players.find((p) => p.id === late.player.id).word, null);
  assert.equal(lateState.viewer.waiting, true);
  assert.equal(lateState.viewer.word, null);
  assert.throws(
    () => store.toggleWord(code, late.player.id, room.words[0]),
    (error) => error.code === 'WAITING_PLAYER',
  );
  assert.throws(
    () => store.guessWord(code, late.player.id, room.words[0]),
    (error) => error.code === 'WAITING_PLAYER',
  );

  store.guessWord(code, host.id, room.assignments[host.id]);
  assert.equal(room.status, 'playing', '小鹿还在本轮里，等小鹿也猜完才结束');
  assert.equal(room.turnPlayerId, guest.id);
  store.guessWord(code, guest.id, room.assignments[guest.id]);
  assert.equal(room.status, 'finished');
  assert.equal(store.getStateFor(code, late.player.id).viewer.waiting, true, '刚结束这一刻，候场玩家仍标记为未参与本轮');
  assert.equal(store.getStateFor(code, late.player.id).viewer.word, null);

  store.startRound(code, host.id);
  assert.equal(room.players.length, 3);
  assert.ok(room.assignments[late.player.id]);
  assert.equal(room.players.find((p) => p.id === late.player.id).waiting, false);
  assert.equal(store.getStateFor(code, late.player.id).viewer.waiting, false);
  assert.equal(store.getStateFor(code, late.player.id).viewer.word, null);
  assert.equal(new Set(Object.values(room.assignments)).size, 3);
});

test('房间最多 8 人，第 9 个人会被明确拒绝', () => {
  const store = new GameStore({ persistPath: null });
  const first = store.createRoom({ name: '玩家1', avatar: 'preset:panda' });
  for (let i = 2; i <= 8; i += 1) {
    store.joinRoom(first.room.code, { name: `玩家${i}`, avatar: 'preset:bear' });
  }
  assert.equal(first.room.players.length, 8);
  assert.throws(
    () => store.joinRoom(first.room.code, { name: '玩家9', avatar: 'preset:cat' }),
    (error) => error.code === 'ROOM_FULL' && error.status === 409,
  );
});

test('主题切换与回到大厅', () => {
  const { store, code, host, guest, room } = setup();
  store.setPack(code, host.id, 'kitchen');
  assert.equal(room.packId, 'kitchen');
  store.startRound(code, host.id);
  assert.equal(store.getStateFor(code, host.id).pack.id, 'kitchen');
  store.guessWord(code, host.id, room.assignments[host.id]);
  store.guessWord(code, guest.id, room.assignments[guest.id]);
  assert.equal(room.status, 'finished');
  store.backToLobby(code, host.id);
  assert.equal(room.status, 'lobby');
  assert.equal(room.words.length, 0);
  assert.equal(room.result, null);
  assert.equal(room.round, 0);
  assert.equal(room.players.every((p) => p.score === 0 && p.roundPoints === 0 && p.roundRank === null), true);
  assert.equal(room.players.every((p) => p.excluded.size === 0 && p.solvedAt === null), true);
  assert.throws(
    () => store.setPack(code, guest.id, 'animals'),
    (error) => error.code === 'NOT_HOST',
  );
  assert.throws(
    () => store.backToLobby(code, guest.id),
    (error) => error.code === 'NOT_HOST',
  );
});

test('房主离开后自动交给下一位玩家；最后一人离开房间销毁', () => {
  const { store, code, host, guest, room } = setup();
  const result = store.leaveRoom(code, host.id);
  assert.equal(result.newHostId, guest.id);
  assert.equal(room.hostId, guest.id);
  assert.equal(store.getStateFor(code, guest.id).players.length, 1);

  const last = store.leaveRoom(code, guest.id);
  assert.equal(last.room, null);
  assert.equal(store.rooms.has(code), false);
  assert.throws(() => store.getStateFor(code, guest.id), (error) => error.code === 'ROOM_NOT_FOUND');
});

test('离线、重连与在宽限期后迁移房主', async () => {
  const store = new GameStore({ persistPath: null, hostGraceMs: 25, now: () => 5_000 });
  const first = store.createRoom({ name: '房主', avatar: 'preset:panda' });
  const second = store.joinRoom(first.room.code, { name: '朋友', avatar: 'preset:fox' });
  const code = first.room.code;

  store.connect(code, first.player.id);
  store.connect(code, second.player.id);
  assert.equal(store.isOnline(code, first.player.id), true);
  assert.equal(store.getStateFor(code, second.player.id).players.find((p) => p.id === first.player.id).online, true);

  store.disconnect(code, first.player.id);
  assert.equal(store.isOnline(code, first.player.id), false);
  assert.equal(first.room.hostId, first.player.id, '宽限期内不急着换房主');

  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(first.room.hostId, second.player.id, '宽限期结束后交给在线玩家');
});

test('断线宽限期内房主重连，房主身份不被抢走', async () => {
  const store = new GameStore({ persistPath: null, hostGraceMs: 40 });
  const first = store.createRoom({ name: '房主', avatar: 'preset:panda' });
  const second = store.joinRoom(first.room.code, { name: '朋友', avatar: 'preset:fox' });
  const code = first.room.code;
  store.connect(code, first.player.id);
  store.connect(code, second.player.id);
  store.disconnect(code, first.player.id);
  await new Promise((resolve) => setTimeout(resolve, 12));
  const reconnected = store.connect(code, first.player.id);
  assert.equal(reconnected.hostChanged, false);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(first.room.hostId, first.player.id);
});

test('清理长期无人在线的旧房间，在线房间不被清理', () => {
  let clock = 10_000;
  const store = new GameStore({
    persistPath: null,
    now: () => clock,
    onlineTtlMs: 100,
    offlineRoomTtlMs: 1_000,
  });
  const first = store.createRoom({ name: '旧房间', avatar: 'preset:panda' });
  store.markSeen(first.room.code, first.player.id);
  clock += 50;
  assert.equal(store.cleanup(), 0, '有人在线时不清理');
  clock += 200;
  assert.equal(store.isOnline(first.room.code, first.player.id), false);
  assert.equal(store.cleanup(), 0, '刚离线还没到房间 TTL');

  const second = store.createRoom({ name: '新房间', avatar: 'preset:fox' });
  store.markSeen(second.room.code, second.player.id);
  clock += 1_000;
  assert.equal(store.cleanup(), 1, '只清掉无人且空闲超过 TTL 的旧房间');
  assert.equal(store.rooms.has(first.room.code), false);
  assert.equal(store.rooms.has(second.room.code), true);
});

test('JSON 持久化：重启后房间、词板和排除状态还在', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tietie-test-'));
  const file = join(dir, 'rooms.json');
  try {
    const store = new GameStore({ persistPath: file, random: seededRandom(7) });
    const host = store.createRoom({ name: '阿橘', avatar: 'preset:fox' });
    const guest = store.joinRoom(host.room.code, { name: '小鹿', avatar: 'preset:panda' });
    store.startRound(host.room.code, host.player.id);
    const word = host.room.words[0];
    store.toggleWord(host.room.code, host.player.id, word);

    const restored = new GameStore({ persistPath: file });
    const room = restored.getRoom(host.room.code);
    assert.ok(room);
    assert.equal(room.status, 'playing');
    assert.equal(room.hostId, host.player.id);
    const state = restored.getStateFor(host.room.code, host.player.id);
    assert.deepEqual(state.viewer.excluded, [word]);
    assert.equal(state.viewer.word, null);
    assert.equal(state.players.find((p) => p.id === guest.player.id).word, room.assignments[guest.player.id]);

    const errors = [];
    assert.throws(() => restored.joinRoom('ZZZZ', { name: '不存在', avatar: 'preset:cat' }), (error) => {
      errors.push(error.code);
      return true;
    });
    assert.deepEqual(errors, ['ROOM_NOT_FOUND']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('输入清洗：昵称、头像、房间码', () => {
  assert.equal(normalizeRoomCode(' k7mp '), 'K7MP');
  assert.equal(cleanName('  小  橘\n'), '小 橘');
  assert.throws(() => cleanName(''), (error) => error.code === 'INVALID_NAME');
  assert.throws(() => cleanName('一二三四五六七八九十十一十二十三'), (error) => error.code === 'INVALID_NAME');
  assert.equal(cleanAvatar('preset:fox'), 'preset:fox');
  assert.equal(cleanAvatar('preset:unknown'), 'preset:panda');
  assert.equal(cleanAvatar('javascript:alert(1)'), 'preset:panda');
  const tinyImage = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  assert.equal(cleanAvatar(tinyImage), tinyImage);
  assert.equal(cleanAvatar(`data:image/svg+xml;base64,${'A'.repeat(20)}`), 'preset:panda');
  assert.equal(cleanAvatar(`data:image/jpeg;base64,${'A'.repeat(130_000)}`), 'preset:panda');
});
