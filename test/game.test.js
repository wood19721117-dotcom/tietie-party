import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  GameStore,
  cleanAvatar,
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

test('先猜对的人结束本轮；结算后才把答案告诉本人', () => {
  const { store, code, host, guest, room } = setup();
  store.startRound(code, host.id);
  const answer = room.assignments[host.id];
  const wrong = room.words.find((word) => word !== answer);

  const failed = store.guessWord(code, host.id, wrong);
  assert.equal(failed.correct, false);
  assert.equal(room.status, 'playing');
  assert.equal(room.players[0].wrongCount, 1);
  assert.ok(room.players[0].excluded.has(wrong));
  assert.throws(
    () => store.guessWord(code, host.id, wrong),
    (error) => error.code === 'WORD_EXCLUDED',
  );

  const right = store.guessWord(code, host.id, answer);
  assert.equal(right.correct, true);
  assert.equal(room.status, 'finished');
  assert.equal(room.result.winnerId, host.id);
  assert.equal(room.result.winnerName, '阿橘');
  assert.equal(room.result.winnerWord, answer);

  const hostState = store.getStateFor(code, host.id);
  const guestState = store.getStateFor(code, guest.id);
  assert.equal(hostState.viewer.word, answer);
  assert.equal(hostState.winnerId, host.id);
  assert.equal(hostState.winnerName, '阿橘');
  assert.equal(hostState.winnerWord, answer);
  assert.equal(guestState.viewer.word, room.assignments[guest.id]);
  assert.equal(guestState.players.find((p) => p.id === host.id).word, answer);

  assert.throws(
    () => store.toggleWord(code, guest.id, room.words[0]),
    (error) => error.code === 'ROUND_NOT_PLAYING',
  );
  assert.throws(
    () => store.guessWord(code, guest.id, room.assignments[guest.id]),
    (error) => error.code === 'ROUND_NOT_PLAYING',
  );

  store.startRound(code, host.id);
  assert.equal(room.status, 'playing');
  assert.equal(room.round, 2);
  assert.equal(room.players[0].excluded.size, 0);
  assert.equal(room.players[0].wrongCount, 0);
  assert.equal(store.getStateFor(code, host.id).viewer.word, null);
  assert.equal(new Set(Object.values(room.assignments)).size, 2);
});

test('进行中加入的人先候场，下一轮才拿到词和词板', () => {
  const { store, code, host, room } = setup();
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
  assert.equal(room.status, 'finished');
  store.backToLobby(code, host.id);
  assert.equal(room.status, 'lobby');
  assert.equal(room.words.length, 0);
  assert.equal(room.result, null);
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
