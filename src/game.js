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
export const MAX_GUESSES_PER_ROUND = 2;
export const TOTAL_ROUNDS = 4;
export const MIN_ROUNDS = 3;
export const MAX_ROUNDS = 6;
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

/**
 * 这一轮还在猜的人：没有候场、还没猜中、并且还有猜词机会。
 * 最后收尾规则、顺延回合和旧存档兜底都用同一个判断，避免口径不一致。
 */
function isStillGuessing(player) {
  return Boolean(player)
    && !player.waiting
    && player.solvedAt === null
    && (player.guessesUsed ?? 0) < MAX_GUESSES_PER_ROUND;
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

  createRoom({ name, avatar, packId = DEFAULT_PACK_ID, clientId } = {}) {
    const pack = getPack(packId);
    if (!pack) throw new GameError('INVALID_PACK', '没有这个主题词库，换一个试试吧');

    const clean = cleanPlayerFields({ name, avatar });
    const player = this.#newPlayer(clean.name, clean.avatar, cleanClientId(clientId));
    const room = {
      code: this.#newRoomCode(),
      hostId: player.id,
      status: LOBBY,
      packId: pack.id,
      packIds: [pack.id],
      packBag: [],
      totalRounds: TOTAL_ROUNDS,
      round: 0,
      roundPlayerCount: 0,
      players: [player],
      assignments: {},
      words: [],
      roundStartedAt: null,
      turnOrder: [],
      turnPlayerId: null,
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

  joinRoom(code, { name, avatar, playerId, clientId } = {}) {
    const room = this.#requireRoom(code);
    const cleanClient = cleanClientId(clientId);

    if (playerId) {
      const existing = room.players.find((player) => player.id === playerId);
      if (existing) {
        // 升级前入座的老玩家没有 clientId：带着会话回来时补绑，之后重试也能靠它找回同一个座位。
        if (cleanClient && !existing.clientId) {
          existing.clientId = cleanClient;
        }
        this.#touch(room);
        this.save();
        return { room, player: existing, resumed: true };
      }
      // 会话里的 playerId 过期时，如果同一浏览器在这个房间还有座位，也按 clientId 接回去。
      if (cleanClient) {
        const byClient = room.players.find((player) => player.clientId === cleanClient);
        if (byClient) {
          this.#touch(room);
          this.save();
          return { room, player: byClient, resumed: true };
        }
      }
      throw new GameError('PLAYER_NOT_FOUND', '原来的座位已经收起来了，重新入座吧', 404);
    }

    // 幂等入座：同一浏览器重试、响应丢失后重发，或只丢了 session 时，都按 clientId 接回原座位。
    if (cleanClient) {
      const existing = room.players.find((player) => player.clientId === cleanClient);
      if (existing) {
        this.#touch(room);
        this.save();
        return { room, player: existing, resumed: true };
      }
    }

    const clean = cleanPlayerFields({ name, avatar });
    if (room.players.length >= MAX_PLAYERS) {
      throw new GameError('ROOM_FULL', '这一桌已经坐满 8 个人啦，换一桌吧', 409);
    }
    const player = this.#newPlayer(clean.name, clean.avatar, cleanClient);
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

    if (room.status === PLAYING) {
      const wasTheirTurn = room.turnPlayerId === left.id;
      const turnIndex = Array.isArray(room.turnOrder) ? room.turnOrder.indexOf(left.id) : -1;
      if (turnIndex !== -1) room.turnOrder.splice(turnIndex, 1);
      if (wasTheirTurn) this.#advanceTurn(room, turnIndex - 1);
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
    const pack = getPack(packId);
    if (!pack) throw new GameError('INVALID_PACK', '没有这个主题词库，换一个试试吧');
    return this.setPacks(code, playerId, [pack.id]);
  }

  setPacks(code, playerId, packIds) {
    const room = this.#requireHost(code, playerId);
    if (room.status !== LOBBY) throw new GameError('NOT_IN_LOBBY', '这一轮开始后就不能换词库啦');
    if (!Array.isArray(packIds) || packIds.length === 0) {
      throw new GameError('INVALID_PACK', '至少保留一个题库');
    }
    const unique = [];
    for (const id of packIds) {
      if (typeof id !== 'string' || !getPack(id)) {
        throw new GameError('INVALID_PACK', '没有这个主题词库，换一个试试吧');
      }
      if (!unique.includes(id)) unique.push(id);
    }
    const totalRounds = room.totalRounds || TOTAL_ROUNDS;
    if (unique.length > totalRounds) {
      throw new GameError('TOO_MANY_PACKS', `当前是 ${totalRounds} 轮，最多选 ${totalRounds} 个题库`, 409);
    }
    const same = Array.isArray(room.packIds)
      && room.packIds.length === unique.length
      && unique.every((id, index) => room.packIds[index] === id);
    if (!same) {
      room.packIds = unique;
      room.packId = unique[0];
      room.packBag = [];
      this.#touch(room);
      this.save();
    }
    return { room };
  }

  setRounds(code, playerId, rounds) {
    const room = this.#requireHost(code, playerId);
    if (room.status !== LOBBY) throw new GameError('NOT_IN_LOBBY', '这一局开始后就不能改轮数啦');
    const count = Number(rounds);
    if (!Number.isInteger(count) || count < MIN_ROUNDS || count > MAX_ROUNDS) {
      throw new GameError('INVALID_ROUNDS', `轮数只能在 ${MIN_ROUNDS} 到 ${MAX_ROUNDS} 之间选择`);
    }
    const selectedCount = (room.packIds?.length || 1);
    if (selectedCount > count) {
      throw new GameError(
        'TOO_MANY_PACKS',
        `已经选了 ${selectedCount} 个题库，先把题库减到 ${count} 个以内再改轮数`,
        409,
      );
    }
    if (room.totalRounds !== count) {
      room.totalRounds = count;
      room.packBag = [];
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
      room.packIds = [pack.id];
      room.packBag = [];
      room.packId = pack.id;
    }

    if (room.players.length < MIN_PLAYERS) {
      throw new GameError('NOT_ENOUGH_PLAYERS', '至少需要 2 位玩家才能开局，先把朋友喊进来吧', 409);
    }

    const selectedPackIds = (Array.isArray(room.packIds) ? room.packIds : [room.packId])
      .filter((id) => PACK_MAP.has(id));
    if (selectedPackIds.length === 0) selectedPackIds.push(DEFAULT_PACK_ID);
    room.packIds = selectedPackIds;
    const totalRounds = room.totalRounds || TOTAL_ROUNDS;
    const startingNewGame = room.status === LOBBY
      || (room.status === FINISHED && room.round >= totalRounds);
    if (startingNewGame) {
      room.round = 0;
      for (const player of room.players) player.score = 0;
      room.packBag = [];
    }

    // 随机袋：先把选中的题库洗牌，按轮依次取；用完一轮袋再重新洗牌。
    // 这样选中的每个题库都会轮到，也不会连续重复同一个题库。
    if (!Array.isArray(room.packBag)) room.packBag = [];
    if (room.packBag.length === 0) {
      const shuffled = shuffle([...room.packIds], this.random);
      // 跨袋边界也不让同一题库连续出现两次（只选了一个题库时当然只能重复）。
      if (!startingNewGame && shuffled.length > 1 && shuffled[0] === room.packId) {
        const swapIndex = shuffled.findIndex((id, index) => index > 0 && id !== room.packId);
        if (swapIndex > 0) {
          [shuffled[0], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[0]];
        }
      }
      room.packBag = shuffled;
    }
    const nextPackId = room.packBag.shift();
    const pack = PACK_MAP.get(nextPackId) || PACK_MAP.get(room.packIds[0]) || PACK_MAP.get(DEFAULT_PACK_ID);
    room.packId = pack.id;
    // 发牌池与词板排列各自独立洗牌：词板本身随机排列，答案从另一份随机发牌池里取。
    // 不能直接拿词板的前 N 个位置发牌，否则 2 人局的两个答案会总出现在词板前两位。
    const answerPool = shuffle([...pack.words], this.random);
    const words = shuffle([...pack.words], this.random);
    const assignments = {};

    room.players.forEach((player, index) => {
      player.waiting = false;
      player.excluded = new Set();
      player.wrongCount = 0;
      player.guessesUsed = 0;
      player.roundPoints = 0;
      player.roundRank = null;
      player.solvedAt = null;
      assignments[player.id] = answerPool[index % answerPool.length];
    });

    room.assignments = assignments;
    room.words = words;
    room.status = PLAYING;
    room.round += 1;
    room.roundStartedAt = this.now();
    room.result = null;
    room.turnOrder = room.players.map((player) => player.id);
    room.turnPlayerId = room.turnOrder[0] ?? null;
    room.roundPlayerCount = room.turnOrder.length;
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
    room.turnOrder = [];
    room.turnPlayerId = null;
    room.round = 0;
    room.roundPlayerCount = 0;
    room.packBag = [];
    room.packId = (Array.isArray(room.packIds) && room.packIds[0]) || room.packId;
    for (const player of room.players) {
      player.waiting = false;
      player.excluded = new Set();
      player.wrongCount = 0;
      player.guessesUsed = 0;
      player.roundPoints = 0;
      player.roundRank = null;
      player.score = 0;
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
    // 划词是给自己做排除记录，不再要求轮到本人：本轮还在猜的人随时都能划。
    // 已猜中 / 候场的人由 #requireActivePlayer 拒绝；机会用完的人在这里拒绝。
    if ((player.guessesUsed ?? 0) >= MAX_GUESSES_PER_ROUND) {
      throw new GameError('NO_GUESSES_LEFT', '你本轮的两次猜词机会已经用完了', 409);
    }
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
    this.#requireTurn(room, player);
    if ((player.guessesUsed ?? 0) >= MAX_GUESSES_PER_ROUND) {
      throw new GameError('NO_GUESSES_LEFT', '你本轮的两次猜词机会已经用完了', 409);
    }
    // 只剩最后一个人还有机会时，不管他原本剩 1 次还是 2 次，都只能再猜这一次。
    const lastChance = this.#isLastChance(room, player.id);
    if (!room.words.includes(word)) {
      throw new GameError('INVALID_WORD', '这张牌不在本轮的词板里');
    }
    if (player.excluded.has(word)) {
      throw new GameError('WORD_EXCLUDED', '这张牌已经被你按灭了，先点亮它再猜', 409);
    }

    const answer = room.assignments[player.id];
    if (answer === word) {
      const alreadySolved = room.players.filter((item) => item.solvedAt !== null).length;
      const roundRank = alreadySolved + 1;
      const participantCount = room.roundPlayerCount || room.players.filter((item) => !item.waiting).length;
      // 按当轮人数递减：第 1 个猜中得 N 分，第 2 个 N-1 分，最后一名 1 分。
      const points = Math.max(0, participantCount - roundRank + 1);
      player.solvedAt = this.now();
      player.roundRank = roundRank;
      player.roundPoints = points;
      player.score = (player.score ?? 0) + points;
      const turnIndex = Array.isArray(room.turnOrder) ? room.turnOrder.indexOf(player.id) : -1;
      this.#advanceTurn(room, turnIndex);
      this.#touch(room);
      this.save();
      return { room, correct: true, word, points, roundRank };
    }

    // 最后一次机会猜错：直接算用完，本轮到此为止（不会再轮回来给他猜第二次）。
    player.guessesUsed = lastChance ? MAX_GUESSES_PER_ROUND : (player.guessesUsed ?? 0) + 1;
    player.wrongCount += 1;
    player.excluded.add(word);
    const turnIndex = Array.isArray(room.turnOrder) ? room.turnOrder.indexOf(player.id) : -1;
    this.#advanceTurn(room, turnIndex);
    this.#touch(room);
    this.save();
    return { room, correct: false, word };
  }

  skipTurn(code, playerId) {
    const room = this.#requireRoom(code);
    const player = this.#requireActivePlayer(room, playerId);
    this.#requireTurn(room, player);
    if (this.#isLastChance(room, player.id)) {
      throw new GameError('LAST_CHANCE', '这是你的最后一次机会了，问完只能猜一次，不能再跳过', 409);
    }
    const turnIndex = Array.isArray(room.turnOrder) ? room.turnOrder.indexOf(player.id) : -1;
    this.#advanceTurn(room, turnIndex);
    this.#touch(room);
    this.save();
    return { room };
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
    // 只剩一个还在猜的人时，他进入“最后一次机会”：不管原本剩几次，都只算 1 次。
    const stillGuessing = playing ? room.players.filter(isStillGuessing) : [];
    const lastChancePlayerId = stillGuessing.length === 1 ? stillGuessing[0].id : null;
    const selectedPackIds = (Array.isArray(room.packIds) && room.packIds.length
      ? room.packIds
      : [room.packId || DEFAULT_PACK_ID]).filter((id) => PACK_MAP.has(id));
    const packId = PACK_MAP.has(room.packId) ? room.packId : (selectedPackIds[0] || DEFAULT_PACK_ID);
    const pack = PACK_MAP.get(packId);
    const totalRounds = room.totalRounds || TOTAL_ROUNDS;

    return {
      code: room.code,
      hostId: room.hostId,
      status: room.status,
      packId,
      pack: packSummary(pack),
      packIds: [...selectedPackIds],
      packs: listPackSummaries(),
      round: room.round,
      words: [...room.words],
      roundStartedAt: room.roundStartedAt,
      totalRounds,
      minRounds: MIN_ROUNDS,
      maxRounds: MAX_ROUNDS,
      roundPlayerCount: room.roundPlayerCount ?? 0,
      gameOver: finished && room.round >= totalRounds,
      turnPlayerId: playing ? room.turnPlayerId : null,
      lastChancePlayerId,
      maxGuessesPerRound: MAX_GUESSES_PER_ROUND,
      winnerId: room.result?.winnerId ?? null,
      winnerName: room.result?.winnerName ?? null,
      winnerWord: room.result?.winnerWord ?? null,
      outcome: room.result?.outcome ?? null,
      rankings: room.result?.rankings ? room.result.rankings.map((item) => ({ ...item })) : [],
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
        score: player.score ?? 0,
        roundPoints: player.roundPoints ?? 0,
        roundRank: player.roundRank ?? null,
        guessesUsed: player.guessesUsed ?? 0,
        guessesRemaining: lastChancePlayerId === player.id ? 1 : Math.max(0, MAX_GUESSES_PER_ROUND - (player.guessesUsed ?? 0)),
        lastChance: lastChancePlayerId === player.id,
        isTurn: playing && room.turnPlayerId === player.id,
        // 关键：只把别人的词放进这个人的客户端。
        word: player.id === viewerId ? null : (room.assignments[player.id] ?? null),
      })),
      viewer: {
        id: viewer.id,
        excluded: [...viewer.excluded],
        waiting: Boolean(viewer.waiting),
        solved: viewer.solvedAt !== null,
        wrongCount: viewer.wrongCount,
        score: viewer.score ?? 0,
        roundPoints: viewer.roundPoints ?? 0,
        roundRank: viewer.roundRank ?? null,
        guessesUsed: viewer.guessesUsed ?? 0,
        guessesRemaining: lastChancePlayerId === viewer.id ? 1 : Math.max(0, MAX_GUESSES_PER_ROUND - (viewer.guessesUsed ?? 0)),
        lastChance: lastChancePlayerId === viewer.id,
        isTurn: playing && room.turnPlayerId === viewer.id,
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
            guessesUsed: Number.isInteger(player.guessesUsed) ? player.guessesUsed : 0,
            score: Number.isFinite(player.score) ? player.score : 0,
            roundPoints: Number.isFinite(player.roundPoints) ? player.roundPoints : 0,
            roundRank: player.roundRank ?? null,
            clientId: cleanClientId(player.clientId) || null,
          })),
          assignments: saved.assignments || {},
          words: Array.isArray(saved.words) ? saved.words : [],
          totalRounds: Number.isInteger(saved.totalRounds) ? saved.totalRounds : TOTAL_ROUNDS,
          round: Number.isInteger(saved.round) ? saved.round : 0,
        };
        if (room.totalRounds < MIN_ROUNDS || room.totalRounds > MAX_ROUNDS) room.totalRounds = TOTAL_ROUNDS;
        const loadedPackIds = (Array.isArray(saved.packIds) ? saved.packIds : [])
          .filter((id) => PACK_MAP.has(id));
        const fallbackPackId = PACK_MAP.has(saved.packId) ? saved.packId : DEFAULT_PACK_ID;
        room.packIds = [...new Set(loadedPackIds.length ? loadedPackIds : [fallbackPackId])]
          .slice(0, room.totalRounds);
        if (!PACK_MAP.has(room.packId)) room.packId = room.packIds[0];
        room.packBag = Array.isArray(saved.packBag)
          ? saved.packBag.filter((id) => room.packIds.includes(id))
          : [];
        room.roundPlayerCount = Number.isInteger(saved.roundPlayerCount)
          ? saved.roundPlayerCount
          : (Array.isArray(saved.turnOrder) ? saved.turnOrder.length : 0);
        room.turnOrder = Array.isArray(room.turnOrder) ? room.turnOrder : room.players.map((player) => player.id);
        room.turnPlayerId = room.turnPlayerId ?? null;
        if (room.status === PLAYING && !room.turnPlayerId) {
          room.turnPlayerId = room.turnOrder.find((id) => {
            const player = room.players.find((item) => item.id === id);
            return isStillGuessing(player);
          }) ?? null;
        }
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

  #requireTurn(room, player) {
    if (room.turnPlayerId !== player.id) {
      const current = room.players.find((item) => item.id === room.turnPlayerId);
      throw new GameError(
        'NOT_YOUR_TURN',
        current ? `现在轮到 ${current.name}，等 TA 结束回合吧` : '还没轮到你',
        409,
      );
    }
  }

  /** 只剩这一个玩家还在猜（别人都猜中了或用完机会了），就是他的最后一次机会。 */
  #isLastChance(room, playerId) {
    if (room.status !== PLAYING) return false;
    const stillGuessing = room.players.filter(isStillGuessing);
    return stillGuessing.length === 1 && stillGuessing[0].id === playerId;
  }

  /**
   * 从 startIndex 的下一位开始，找到下一位还没猜中、且还有猜词机会的玩家。
   * 所有人都猜中或没有机会时，本轮结束。
   */
  #advanceTurn(room, startIndex = null) {
    const order = Array.isArray(room.turnOrder) ? room.turnOrder : [];
    const from = startIndex ?? order.indexOf(room.turnPlayerId);
    for (let offset = 1; offset <= order.length; offset += 1) {
      const index = ((from + offset) % order.length + order.length) % order.length;
      const next = room.players.find((player) => player.id === order[index]);
      if (isStillGuessing(next)) {
        room.turnPlayerId = next.id;
        return next;
      }
    }
    this.#finishRound(room);
    return null;
  }

  #finishRound(room) {
    const solvers = room.players
      .filter((player) => player.solvedAt !== null && player.roundRank !== null)
      .sort((a, b) => a.roundRank - b.roundRank);
    const first = solvers[0] ?? null;
    room.status = FINISHED;
    room.result = {
      winnerId: first?.id ?? null,
      winnerName: first?.name ?? null,
      winnerWord: first ? (room.assignments[first.id] ?? null) : null,
      outcome: solvers.length > 0 ? 'win' : 'no_winner',
      rankings: solvers.map((player) => ({
        playerId: player.id,
        name: player.name,
        word: room.assignments[player.id] ?? null,
        points: player.roundPoints ?? 0,
        rank: player.roundRank,
      })),
      finishedAt: this.now(),
    };
    room.turnPlayerId = null;
  }

  #newPlayer(name, avatar, clientId = '') {
    return {
      id: randomBytes(12).toString('base64url'),
      name,
      avatar,
      clientId: clientId || null,
      joinedAt: this.now(),
      waiting: false,
      excluded: new Set(),
      wrongCount: 0,
      guessesUsed: 0,
      score: 0,
      roundPoints: 0,
      roundRank: null,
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

/** 浏览器级匿名标识（只用于同一浏览器的幂等入座/找回座位，不参与鉴权，也不下发给其他玩家）。 */
export function cleanClientId(input) {
  const value = String(input ?? '').trim();
  return /^[A-Za-z0-9_-]{12,80}$/.test(value) ? value : '';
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
