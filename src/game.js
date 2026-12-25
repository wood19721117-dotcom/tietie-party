import {
  randomBytes,
  randomInt,
} from 'node:crypto';
import {
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
  existsSync,
} from 'node:fs';
import { dirname } from 'node:path';
import {
  DEFAULT_PACK_ID,
  PACK_MAP,
  getPack,
  listPackSummaries,
  packSummary,
} from './words.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export const MAX_NAME_LENGTH = 12;
export const MAX_AVATAR_LENGTH = 120_000;
export const ONLINE_TTL_MS = 20_000;
export const OFFLINE_ROOM_TTL_MS = 30 * 60 * 1000;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const PRESET_AVATAR_IDS = ['panda', 'fox', 'bunny', 'bear', 'frog', 'cat', 'penguin', 'chick'];

const DEFAULT_AVATAR = 'preset:panda';
const PLAYING = 'playing';
const FINISHED = 'finished';
const LOBBY = 'lobby';

export class GameError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'GameError';
    this.code = code;
    this.status = status;
  }
}

export class GameStore {
  /**
   * @param {object} [options]
   * @param {string | null} [options.persistPath] JSON 快照路径；传 null 则只保存在内存
   * @param {(roomCode: string) => void | null} [options.onChange] 房主变更等后台变化后的通知钩子
   * @param {() => number} [options.now]
   * @param {() => number} [options.random]
   * @param {number} [options.hostGraceMs] 房主掉线后保留房主身份的宽限时间
   * @param {number} [options.onlineTtlMs]
   */
  constructor({
    persistPath = null,
    onChange = null,
    now = () => Date.now(),
    random = Math.random,
    hostGraceMs = 6_000,
    onlineTtlMs = ONLINE_TTL_MS,
    offlineRoomTtlMs = OFFLINE_ROOM_TTL_MS,
  } = {}) {
    this.persistPath = persistPath;
    this.onChange = onChange;
    this.now = now;
    this.random = random;
    this.hostGraceMs = hostGraceMs;
    this.onlineTtlMs = onlineTtlMs;
    this.offlineRoomTtlMs = offlineRoomTtlMs;

    /** @type {Map<string, any>} */
    this.rooms = new Map();
    /** @type {Map<string, Map<string, number>>} roomCode -> playerId -> SSE 连接数 */
    this.connections = new Map();
    /** @type {Map<string, Map<string, number>>} roomCode -> playerId -> 最近一次轮询时间 */
    this.seen = new Map();
    /** @type {Map<string, ReturnType<typeof setTimeout>>} */
    this.hostTimers = new Map();

    if (this.persistPath) this.load();
  }

  // ---------------------------------------------------------------- 房间生命周期

  createRoom({ name, avatar, packId = DEFAULT_PACK_ID } = {}) {
    const pack = getPack(packId);
    if (!pack) throw new GameError('INVALID_PACK', '没有这个主题词库，换一个试试吧');

    const clean = cleanPlayerFields({ name, avatar });
    const player = this.#newPlayer(clean.name, clean.avatar);
    const room = {
      code: this.#newRoomCode(),
      hostId: player.id,
      status: LOBBY,
      packId: pack.id,
      round: 0,
      players: [player],
      assignments: {},
      words: [],
      roundStartedAt: null,
      result: null,
      rev: 0,
      createdAt: this.now(),
      updatedAt: this.now(),
      lastActivity: this.now(),
    };
    this.rooms.set(room.code, room);
    this.#touch(room);
    this.save();
    return { room, player };
  }

  joinRoom(code, { name, avatar, playerId } = {}) {
    const room = this.#requireRoom(code);

    if (playerId) {
      const existing = room.players.find((player) => player.id === playerId);
      if (!existing) {
        throw new GameError('PLAYER_NOT_FOUND', '原来的座位已经收起来了，重新入座吧', 404);
      }
      this.#touch(room);
      this.save();
      return { room, player: existing, resumed: true };
    }

    const clean = cleanPlayerFields({ name, avatar });
    if (room.players.length >= MAX_PLAYERS) {
      throw new GameError('ROOM_FULL', '这一桌已经坐满 8 个人啦，换一桌吧', 409);
    }
    const player = this.#newPlayer(clean.name, clean.avatar);
    // 只要不是在大厅入座（进行中 / 刚结束），都先候场，等下一轮一起拿词。
    player.waiting = room.status !== LOBBY;
    room.players.push(player);
    this.#touch(room);
    this.save();
    return { room, player, resumed: false };
  }

  leaveRoom(code, playerId) {
    const room = this.#requireRoom(code);
    const index = room.players.findIndex((player) => player.id === playerId);
    if (index === -1) throw new GameError('PLAYER_NOT_FOUND', '你不在这一桌上了', 404);

    const [left] = room.players.splice(index, 1);
    this.#forgetPresence(code, left.id);

    if (room.players.length === 0) {
      this.rooms.delete(code);
      const timer = this.hostTimers.get(code);
      if (timer) clearTimeout(timer);
      this.hostTimers.delete(code);
      this.save();
      return { room: null, left, newHostId: null };
    }

    if (room.hostId === left.id) {
      const next =
        room.players.find((player) => !player.waiting && this.isOnline(code, player.id)) ||
        room.players.find((player) => !player.waiting) ||
        room.players[0];
      room.hostId = next.id;
    }
    this.#touch(room);
    this.save();
    return { room, left, newHostId: room.hostId };
  }

  // ---------------------------------------------------------------- 大厅与回合

  /** 只读取房间是否存在，不抛错。 */
  getRoom(code) {
    return this.rooms.get(normalizeRoomCode(code)) || null;
  }

  setPack(code, playerId, packId) {
    const room = this.#requireHost(code, playerId);
    if (room.status !== LOBBY) throw new GameError('NOT_IN_LOBBY', '这一轮开始后就不能换词库啦');
    const pack = getPack(packId);
    if (!pack) throw new GameError('INVALID_PACK', '没有这个主题词库，换一个试试吧');
    if (room.packId !== pack.id) {
      room.packId = pack.id;
      this.#touch(room);
      this.save();
    }
    return { room };
  }

  startRound(code, playerId, { packId } = {}) {
    const room = this.#requireHost(code, playerId);
    if (room.status === PLAYING) {
      throw new GameError('ROUND_IN_PROGRESS', '这一轮还在进行中，等它结束再开下一轮', 409);
    }

    if (packId !== undefined) {
      const pack = getPack(packId);
      if (!pack) throw new GameError('INVALID_PACK', '没有这个主题词库，换一个试试吧');
      room.packId = pack.id;
    }

    if (room.players.length < MIN_PLAYERS) {
      throw new GameError('NOT_ENOUGH_PLAYERS', '至少需要 2 位玩家才能开局，先把朋友喊进来吧', 409);
    }

    const pack = PACK_MAP.get(room.packId);
    const words = shuffle([...pack.words], this.random);
    const assignments = {};

    room.players.forEach((player, index) => {
      player.waiting = false;
      player.excluded = new Set();
      player.wrongCount = 0;
      player.solvedAt = null;
      assignments[player.id] = words[index % words.length];
    });

    room.assignments = assignments;
    room.words = words;
    room.status = PLAYING;
    room.round += 1;
    room.roundStartedAt = this.now();
    room.result = null;
    this.#touch(room);
    this.save();
    return { room };
  }

  backToLobby(code, playerId) {
    const room = this.#requireHost(code, playerId);
    if (room.status === LOBBY) return { room };
    if (room.status !== FINISHED) {
      throw new GameError('ROUND_IN_PROGRESS', '这一轮还在进行中，结束后才能回大厅', 409);
    }

    room.status = LOBBY;
    room.assignments = {};
    room.words = [];
    room.roundStartedAt = null;
    room.result = null;
    for (const player of room.players) {
      player.waiting = false;
      player.excluded = new Set();
      player.wrongCount = 0;
      player.solvedAt = null;
    }
    this.#touch(room);
    this.save();
    return { room };
  }

  // ---------------------------------------------------------------- 玩家操作

  toggleWord(code, playerId, word) {
    const room = this.#requireRoom(code);
    const player = this.#requireActivePlayer(room, playerId);
    if (!room.words.includes(word)) {
      throw new GameError('INVALID_WORD', '这张牌不在本轮的词板里');
    }
    const wasExcluded = player.excluded.has(word);
    if (wasExcluded) player.excluded.delete(word);
    else player.excluded.add(word);
    this.#touch(room);
    this.save();
    return { room, excluded: !wasExcluded, word };
  }

  guessWord(code, playerId, word) {
    const room = this.#requireRoom(code);
    const player = this.#requireActivePlayer(room, playerId);
    if (!room.words.includes(word)) {
      throw new GameError('INVALID_WORD', '这张牌不在本轮的词板里');
    }
    if (player.excluded.has(word)) {
      throw new GameError('WORD_EXCLUDED', '这张牌已经被你按灭了，先点亮它再猜', 409);
    }

    const answer = room.assignments[player.id];
    if (answer === word) {
      player.solvedAt = this.now();
      room.status = FINISHED;
      room.result = {
        winnerId: player.id,
        winnerName: player.name,
        winnerWord: word,
        finishedAt: this.now(),
      };
      this.#touch(room);
      this.save();
      return { room, correct: true, word };
    }

    player.wrongCount += 1;
    player.excluded.add(word);
    this.#touch(room);
    this.save();
    return { room, correct: false, word };
  }

  // ---------------------------------------------------------------- 私密视图

  /**
   * 每个连接拿到的房间视图都是单独组装的：
   * 自己的词在「进行中」永远不会下发给自己的客户端。
   */
  getStateFor(code, viewerId) {
    const room = this.#requireRoom(code);
    const viewer = room.players.find((player) => player.id === viewerId);
    if (!viewer) throw new GameError('PLAYER_NOT_FOUND', '你不在这一桌上了', 404);

    const playing = room.status === PLAYING;
    const finished = room.status === FINISHED;
    const pack = PACK_MAP.get(room.packId);

    return {
      code: room.code,
      hostId: room.hostId,
      status: room.status,
      packId: room.packId,
      pack: packSummary(pack),
      packs: listPackSummaries(),
      round: room.round,
      words: [...room.words],
      roundStartedAt: room.roundStartedAt,
      winnerId: room.result?.winnerId ?? null,
      winnerName: room.result?.winnerName ?? null,
      winnerWord: room.result?.winnerWord ?? null,
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
      players: room.players.map((player) => ({
        id: player.id,
        name: player.name,
        avatar: player.avatar,
        isHost: player.id === room.hostId,
        isViewer: player.id === viewerId,
        online: player.id === viewerId ? true : this.isOnline(room.code, player.id),
        // 进行中和刚结束的这一刻都保留候场标记；下一轮开始时才会清掉。
        waiting: Boolean(player.waiting),
        excludedCount: player.excluded.size,
        solved: player.solvedAt !== null,
        wrongCount: player.wrongCount,
        // 关键：只把别人的词放进这个人的客户端。
        word: player.id === viewerId ? null : (room.assignments[player.id] ?? null),
      })),
      viewer: {
        id: viewer.id,
        excluded: [...viewer.excluded],
        waiting: Boolean(viewer.waiting),
        solved: viewer.solvedAt !== null,
        wrongCount: viewer.wrongCount,
        // 只有本轮结束后，才把自己的答案告诉本人。
        word: finished ? (room.assignments[viewer.id] ?? null) : null,
      },
      updatedAt: room.updatedAt,
      rev: room.rev,
      serverTime: this.now(),
    };
  }

  // ---------------------------------------------------------------- 在线状态与房主迁移

  /** SSE 建立连接时调用。 */
  connect(code, playerId) {
    const room = this.rooms.get(code);
    if (!room || !room.players.some((player) => player.id === playerId)) return { changed: false };
    const existingTimer = this.hostTimers.get(code);
    if (room.hostId === playerId && existingTimer) {
      clearTimeout(existingTimer);
      this.hostTimers.delete(code);
    }

    let conns = this.connections.get(code);
    if (!conns) {
      conns = new Map();
      this.connections.set(code, conns);
    }
    conns.set(playerId, (conns.get(playerId) || 0) + 1);
    this.#seenFor(code).delete(playerId);

    let hostChanged = false;
    if (room.hostId !== playerId) {
      const hostStillHere = this.isOnline(code, room.hostId);
      if (!hostStillHere) {
        room.hostId = playerId;
        hostChanged = true;
        this.#touch(room);
        this.save();
      }
    }
    return { changed: true, hostChanged };
  }

  /** SSE 关闭时调用；房主会在宽限期后自动交给下一位在线玩家。 */
  disconnect(code, playerId) {
    const conns = this.connections.get(code);
    if (!conns) return { changed: false };
    const count = conns.get(playerId) || 0;
    if (count <= 1) conns.delete(playerId);
    else conns.set(playerId, count - 1);
    if (conns.size === 0) this.connections.delete(code);

    if (count <= 1) {
      this.#seenFor(code).delete(playerId);
      const room = this.rooms.get(code);
      if (room) this.#scheduleHostTransfer(code, room.hostId);
    }
    return { changed: true };
  }

  /** 给不支持 SSE、改用轮询的客户端续在线状态。 */
  markSeen(code, playerId) {
    const room = this.rooms.get(code);
    if (!room || !room.players.some((player) => player.id === playerId)) {
      return { hostChanged: false };
    }
    this.#seenFor(code).set(playerId, this.now());
    // 轮询模式下没有「连接断开」事件：如果房主已经超过在线 TTL，由正在活动的人接手。
    if (room.hostId !== playerId && !this.isOnline(code, room.hostId)) {
      room.hostId = playerId;
      this.#touch(room);
      this.save();
      return { hostChanged: true };
    }
    return { hostChanged: false };
  }

  isOnline(code, playerId) {
    const activeConnections = this.connections.get(code)?.get(playerId) || 0;
    if (activeConnections > 0) return true;
    const last = this.seen.get(code)?.get(playerId);
    return typeof last === 'number' && this.now() - last <= this.onlineTtlMs;
  }

  #scheduleHostTransfer(code, expectedHostId) {
    const oldTimer = this.hostTimers.get(code);
    if (oldTimer) clearTimeout(oldTimer);
    const timer = setTimeout(() => {
      this.hostTimers.delete(code);
      const room = this.rooms.get(code);
      if (!room || room.hostId !== expectedHostId) return;
      if (this.isOnline(code, expectedHostId)) return;
      const next = room.players.find(
        (player) => player.id !== expectedHostId && this.isOnline(code, player.id),
      );
      if (!next) return;
      room.hostId = next.id;
      this.#touch(room);
      this.save();
      try {
        this.onChange?.(code);
      } catch (error) {
        console.error('[tietie] onChange hook failed:', error);
      }
    }, this.hostGraceMs);
    timer.unref?.();
    this.hostTimers.set(code, timer);
  }

  #forgetPresence(code, playerId) {
    const conns = this.connections.get(code);
    if (conns) {
      conns.delete(playerId);
      if (conns.size === 0) this.connections.delete(code);
    }
    const seen = this.seen.get(code);
    if (seen) {
      seen.delete(playerId);
      if (seen.size === 0) this.seen.delete(code);
    }
  }

  #seenFor(code) {
    let seen = this.seen.get(code);
    if (!seen) {
      seen = new Map();
      this.seen.set(code, seen);
    }
    return seen;
  }

  // ---------------------------------------------------------------- 持久化

  save() {
    if (!this.persistPath) return;
    const payload = {
      version: 1,
      savedAt: this.now(),
      rooms: [...this.rooms.values()].map(serializeRoom),
    };
    try {
      mkdirSync(dirname(this.persistPath), { recursive: true });
      const tmp = `${this.persistPath}.tmp`;
      writeFileSync(tmp, JSON.stringify(payload), 'utf8');
      try {
        renameSync(tmp, this.persistPath);
      } catch {
        writeFileSync(this.persistPath, JSON.stringify(payload), 'utf8');
      }
    } catch (error) {
      console.error('[tietie] failed to save rooms:', error);
    }
  }

  load() {
    if (!this.persistPath || !existsSync(this.persistPath)) return;
    try {
      const raw = JSON.parse(readFileSync(this.persistPath, 'utf8'));
      for (const saved of raw.rooms || []) {
        if (!saved || typeof saved.code !== 'string' || !Array.isArray(saved.players)) continue;
        const room = {
          ...saved,
          rev: Number.isInteger(saved.rev) ? saved.rev : 0,
          players: saved.players.map((player) => ({
            ...player,
            excluded: new Set(Array.isArray(player.excluded) ? player.excluded : []),
          })),
          assignments: saved.assignments || {},
          words: Array.isArray(saved.words) ? saved.words : [],
        };
        this.rooms.set(room.code, room);
      }
    } catch (error) {
      console.error('[tietie] failed to load rooms, starting fresh:', error);
    }
  }

  /** 停服清理，避免计时器悬挂；不主动删房间数据。 */
  dispose() {
    for (const timer of this.hostTimers.values()) clearTimeout(timer);
    this.hostTimers.clear();
    this.connections.clear();
    this.seen.clear();
  }

  /**
   * 清理已经没人在线的旧房间。只要房间里还有人在线，就绝不清理，避免打断正在进行的牌局。
   * @param {{offlineRoomTtlMs?: number}} [options]
   */
  cleanup({ offlineRoomTtlMs = this.offlineRoomTtlMs } = {}) {
    const now = this.now();
    let removed = 0;
    for (const [code, room] of [...this.rooms]) {
      const anyOnline = room.players.some((player) => this.isOnline(code, player.id));
      const idleSince = Math.max(room.updatedAt ?? 0, room.lastActivity ?? 0);
      if (!anyOnline && now - idleSince > offlineRoomTtlMs) {
        this.rooms.delete(code);
        this.connections.delete(code);
        this.seen.delete(code);
        const timer = this.hostTimers.get(code);
        if (timer) clearTimeout(timer);
        this.hostTimers.delete(code);
        removed += 1;
      }
    }
    if (removed > 0) this.save();
    return removed;
  }

  // ---------------------------------------------------------------- 内部工具

  #requireRoom(code) {
    const normalized = normalizeRoomCode(code);
    const room = this.rooms.get(normalized);
    if (!room) throw new GameError('ROOM_NOT_FOUND', '没有找到这个房间，检查一下房间码吧', 404);
    return room;
  }

  #requireHost(code, playerId) {
    const room = this.#requireRoom(code);
    if (room.hostId !== playerId) {
      throw new GameError('NOT_HOST', '只有房主可以操作这一步', 403);
    }
    return room;
  }

  #requireActivePlayer(room, playerId) {
    const player = room.players.find((item) => item.id === playerId);
    if (!player) throw new GameError('PLAYER_NOT_FOUND', '你不在这一桌上了', 404);
    if (room.status !== PLAYING) {
      throw new GameError('ROUND_NOT_PLAYING', '这一轮已经结束了', 409);
    }
    if (player.waiting) {
      throw new GameError('WAITING_PLAYER', '你正在候场，下一轮开始后就能一起猜啦', 409);
    }
    if (player.solvedAt !== null) {
      throw new GameError('ALREADY_SOLVED', '你已经猜中这一轮的词啦', 409);
    }
    return player;
  }

  #newPlayer(name, avatar) {
    return {
      id: randomBytes(12).toString('base64url'),
      name,
      avatar,
      joinedAt: this.now(),
      waiting: false,
      excluded: new Set(),
      wrongCount: 0,
      solvedAt: null,
    };
  }

  #newRoomCode() {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      let code = '';
      for (let i = 0; i < 4; i += 1) {
        code += ROOM_CODE_ALPHABET[randomInt(0, ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new GameError('ROOM_CODE_EXHAUSTED', '房间号暂时用完了，请稍后再试', 503);
  }

  #touch(room) {
    const now = this.now();
    room.updatedAt = now;
    room.lastActivity = now;
    room.rev = (Number.isInteger(room.rev) ? room.rev : 0) + 1;
  }
}

// -------------------------------------------------------------------- 纯函数工具

export function normalizeRoomCode(input) {
  return String(input ?? '').trim().toUpperCase();
}

export function cleanName(input) {
  const name = String(input ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const length = Array.from(name).length;
  if (length < 1 || length > MAX_NAME_LENGTH) {
    throw new GameError('INVALID_NAME', `昵称请控制在 1–${MAX_NAME_LENGTH} 个字`);
  }
  return name;
}

export function cleanAvatar(input) {
  if (typeof input !== 'string') return DEFAULT_AVATAR;
  const value = input.trim();
  if (PRESET_AVATAR_IDS.some((id) => value === `preset:${id}`)) return value;
  if (
    value.length <= MAX_AVATAR_LENGTH &&
    /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
  ) {
    return value;
  }
  return DEFAULT_AVATAR;
}

export function cleanPlayerFields({ name, avatar }) {
  return { name: cleanName(name), avatar: cleanAvatar(avatar) };
}

export function shuffle(list, random = Math.random) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function serializeRoom(room) {
  return {
    ...room,
    players: room.players.map((player) => ({
      ...player,
      excluded: [...player.excluded],
    })),
  };
}
