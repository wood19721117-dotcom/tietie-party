import http from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  GameError,
  GameStore,
  normalizeRoomCode,
} from './src/game.js';
import { listPackSummaries } from './src/words.js';
import { WechatOAuth, safeNext } from './src/wechat.js';

const __filename = fileURLToPath(import.meta.url);
const ROOT_DIR = dirname(__filename);
const PUBLIC_DIR = join(ROOT_DIR, 'public');
const MAX_BODY_BYTES = 256 * 1024;

const MIME_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml; charset=utf-8'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.ico', 'image/x-icon'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json; charset=utf-8'],
]);

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': [
    "default-src 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "font-src 'self'",
  ].join('; '),
};

export function createTietieServer({
  port = 8787,
  host = '0.0.0.0',
  publicDir = PUBLIC_DIR,
  persistPath = join(ROOT_DIR, 'data', 'rooms.json'),
  hostGraceMs = 6_000,
  onlineTtlMs = 20_000,
  offlineRoomTtlMs = 30 * 60 * 1000,
  sseHeartbeatMs = 15_000,
  now,
  random,
  publicUrl = process.env.PUBLIC_URL || '',
  wechat = null,
  logger = console,
} = {}) {
  publicDir = resolve(publicDir);
  const store = new GameStore({
    persistPath,
    now,
    random,
    hostGraceMs,
    onlineTtlMs,
    offlineRoomTtlMs,
    onChange: (code) => broadcastRoom(code),
  });
  if (wechat === null) {
    wechat = new WechatOAuth({
      appId: process.env.WECHAT_APP_ID || '',
      appSecret: process.env.WECHAT_APP_SECRET || '',
      publicUrl,
    });
  }
  const cleanPublicUrl = publicUrl ? publicUrl.replace(/\/+$/, '') : '';
  /** @type {Map<string, Set<any>>} */
  const hub = new Map();
  const cleanupTimer = setInterval(() => {
    try {
      store.cleanup();
    } catch (error) {
      logger.warn?.('[tietie] room cleanup failed:', error.message);
    }
  }, 5 * 60 * 1000);
  cleanupTimer.unref?.();

  // ------------------------------------------------------------------ SSE

  function getRoomClients(code) {
    let clients = hub.get(code);
    if (!clients) {
      clients = new Set();
      hub.set(code, clients);
    }
    return clients;
  }

  function writeEvent(res, event, data) {
    if (res.writableEnded || res.destroyed) return;
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch (error) {
      logger.warn?.('[tietie] SSE write failed:', error.message);
    }
  }

  function retireClient(client) {
    if (client.closed) return;
    client.closed = true;
    if (client.heartbeat) clearInterval(client.heartbeat);
    const clients = hub.get(client.code);
    if (clients) {
      clients.delete(client);
      if (clients.size === 0) hub.delete(client.code);
    }
    try {
      client.res.end();
    } catch {
      /* already closed */
    }
  }

  function broadcastRoom(code) {
    const clients = hub.get(code);
    if (!clients || clients.size === 0) return;
    for (const client of [...clients]) {
      if (client.closed) continue;
      try {
        const state = store.getStateFor(code, client.playerId);
        writeEvent(client.res, 'state', state);
      } catch (error) {
        if (error instanceof GameError && error.status === 404) {
          writeEvent(client.res, 'gone', { code, reason: error.code, message: error.message });
          retireClient(client);
        } else {
          logger.error?.('[tietie] broadcast failed:', error);
        }
      }
    }
  }

  function broadcastNotice(code, payload, excludePlayerId = null) {
    const clients = hub.get(code);
    if (!clients) return;
    for (const client of [...clients]) {
      if (client.closed || client.playerId === excludePlayerId) continue;
      writeEvent(client.res, 'notice', payload);
    }
  }

  function handleEvents(req, res, url) {
    const code = normalizeRoomCode(url.searchParams.get('room'));
    const playerId = String(url.searchParams.get('playerId') || '').trim();
    try {
      if (!store.getRoom(code)) {
        throw new GameError('ROOM_NOT_FOUND', '没有找到这个房间，检查一下房间码吧', 404);
      }
      store.getStateFor(code, playerId);
    } catch (error) {
      sendError(res, error);
      return;
    }

    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 2000\n\n');

    const client = {
      code,
      playerId,
      res,
      closed: false,
      heartbeat: null,
    };
    getRoomClients(code).add(client);
    client.heartbeat = setInterval(() => {
      if (client.closed || res.writableEnded) return;
      try {
        res.write(': keep-alive\n\n');
      } catch {
        /* close handler cleans up */
      }
    }, sseHeartbeatMs);
    client.heartbeat.unref?.();

    store.connect(code, playerId);
    broadcastRoom(code);

    res.on('close', () => {
      if (client.closed) return;
      client.closed = true;
      if (client.heartbeat) clearInterval(client.heartbeat);
      const clients = hub.get(code);
      if (clients) {
        clients.delete(client);
        if (clients.size === 0) hub.delete(code);
      }
      const result = store.disconnect(code, playerId);
      if (result.changed) broadcastRoom(code);
    });
  }

  // ------------------------------------------------------------------ HTTP helpers

  function makeBaseHeaders(extra = {}) {
    return { ...SECURITY_HEADERS, ...extra };
  }

  function sendJson(res, status, payload) {
    const body = Buffer.from(JSON.stringify(payload), 'utf8');
    res.writeHead(status, makeBaseHeaders({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Length': body.length,
    }));
    res.end(body);
  }

  function sendError(res, error) {
    if (res.headersSent) {
      try {
        res.end();
      } catch {
        /* ignore */
      }
      return;
    }
    if (error instanceof GameError) {
      sendJson(res, error.status || 400, { error: { code: error.code, message: error.message } });
      return;
    }
    logger.error?.('[tietie] unexpected error:', error);
    sendJson(res, 500, { error: { code: 'INTERNAL_ERROR', message: '服务器打了个盹，请稍后再试' } });
  }

  async function readJson(req) {
    return new Promise((resolveJson, rejectJson) => {
      let size = 0;
      let tooLarge = false;
      const chunks = [];
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) {
          tooLarge = true;
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (tooLarge) {
          rejectJson(new GameError('PAYLOAD_TOO_LARGE', '头像或请求内容太大啦，换一张小一点的头像吧', 413));
          return;
        }
        if (!chunks.length) {
          resolveJson({});
          return;
        }
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            rejectJson(new GameError('BAD_REQUEST', '请求格式不正确'));
            return;
          }
          resolveJson(parsed);
        } catch {
          rejectJson(new GameError('BAD_REQUEST', '请求格式不正确'));
        }
      });
      req.on('error', (error) => rejectJson(error));
    });
  }

  function bodyString(body, key) {
    return typeof body[key] === 'string' ? body[key] : '';
  }

  function serveStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: '不支持的请求方式' } });
      return;
    }
    let relative;
    try {
      relative = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.replace(/^\/+/, ''));
    } catch {
      res.writeHead(400, makeBaseHeaders({ 'Content-Type': 'text/plain; charset=utf-8' }));
      res.end('Bad request');
      return;
    }
    if (relative === 'index.html') relative = 'index.html';
    const absolute = resolve(publicDir, relative);
    if (absolute !== publicDir && !absolute.startsWith(publicDir + sep)) {
      res.writeHead(403, makeBaseHeaders({ 'Content-Type': 'text/plain; charset=utf-8' }));
      res.end('Forbidden');
      return;
    }
    if (!existsSync(absolute) || !statSync(absolute).isFile()) {
      res.writeHead(404, makeBaseHeaders({ 'Content-Type': 'text/plain; charset=utf-8' }));
      res.end('Not found');
      return;
    }
    const ext = extname(absolute).toLowerCase();
    const data = readFileSync(absolute);
    res.writeHead(200, makeBaseHeaders({
      'Content-Type': MIME_TYPES.get(ext) || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'no-cache',
      'Content-Length': data.length,
    }));
    if (req.method === 'HEAD') res.end();
    else res.end(data);
  }

  // ------------------------------------------------------------------ API 路由

  async function handleApi(req, res, url, pathname) {
    const segments = pathname.split('/').filter(Boolean); // ['api', ...]

    if (req.method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, {
        ok: true,
        rooms: store.rooms.size,
        connections: [...hub.values()].reduce((sum, clients) => sum + clients.size, 0),
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/config') {
      sendJson(res, 200, {
        wechatOAuth: Boolean(wechat?.enabled),
        publicUrl: cleanPublicUrl || null,
        appName: '贴贴猜词',
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/packs') {
      sendJson(res, 200, { packs: listPackSummaries() });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/events') {
      handleEvents(req, res, url);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/wechat/profile') {
      if (!wechat?.enabled) {
        sendJson(res, 404, { error: { code: 'WECHAT_DISABLED', message: '当前没有开启微信授权' } });
        return;
      }
      const body = await readJson(req);
      const profile = wechat.redeem(bodyString(body, 'ticket'));
      if (!profile) {
        throw new GameError('WECHAT_TICKET_INVALID', '微信授权已过期，请重新授权一次', 400);
      }
      sendJson(res, 200, { profile });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/rooms') {
      const body = await readJson(req);
      const { room, player } = store.createRoom({
        name: bodyString(body, 'name'),
        avatar: bodyString(body, 'avatar') || undefined,
        packId: bodyString(body, 'packId') || undefined,
        clientId: bodyString(body, 'clientId') || undefined,
      });
      store.markSeen(room.code, player.id);
      sendJson(res, 201, {
        roomCode: room.code,
        playerId: player.id,
        state: store.getStateFor(room.code, player.id),
      });
      return;
    }

    if (segments[0] === 'api' && segments[1] === 'rooms' && segments[2]) {
      const code = normalizeRoomCode(decodeURIComponent(segments[2]));

      if (segments.length === 3 && req.method === 'GET') {
        const playerId = String(url.searchParams.get('playerId') || '').trim();
        const wasOnline = store.isOnline(code, playerId);
        const seenResult = store.markSeen(code, playerId);
        const state = store.getStateFor(code, playerId);
        sendJson(res, 200, { state });
        if (!wasOnline || seenResult?.hostChanged) broadcastRoom(code);
        return;
      }

      if (segments.length === 4 && segments[3] === 'join' && req.method === 'POST') {
        const body = await readJson(req);
        const result = store.joinRoom(code, {
          name: bodyString(body, 'name'),
          avatar: bodyString(body, 'avatar') || undefined,
          playerId: bodyString(body, 'playerId') || undefined,
          clientId: bodyString(body, 'clientId') || undefined,
        });
        store.markSeen(result.room.code, result.player.id);
        sendJson(res, 200, {
          roomCode: result.room.code,
          playerId: result.player.id,
          resumed: Boolean(result.resumed),
          state: store.getStateFor(result.room.code, result.player.id),
        });
        return;
      }

      if (segments.length === 4 && segments[3] === 'action' && req.method === 'POST') {
        const body = await readJson(req);
        const playerId = bodyString(body, 'playerId');
        const type = bodyString(body, 'type');
        await handleAction(res, code, playerId, type, body);
        return;
      }
    }

    sendJson(res, 404, { error: { code: 'NOT_FOUND', message: '接口不存在' } });
  }

  async function handleAction(res, code, playerId, type, body) {
    if (!playerId) throw new GameError('BAD_REQUEST', '缺少玩家身份，请重新进入房间');

    switch (type) {
      case 'setPack': {
        const { room } = store.setPack(code, playerId, bodyString(body, 'packId'));
        broadcastRoom(room.code);
        sendJson(res, 200, { state: store.getStateFor(room.code, playerId) });
        return;
      }
      case 'setPacks': {
        const packIds = Array.isArray(body.packIds) ? body.packIds : [];
        const { room } = store.setPacks(code, playerId, packIds);
        broadcastRoom(room.code);
        sendJson(res, 200, { state: store.getStateFor(room.code, playerId) });
        return;
      }
      case 'setRounds': {
        const { room } = store.setRounds(code, playerId, body.rounds);
        broadcastRoom(room.code);
        sendJson(res, 200, { state: store.getStateFor(room.code, playerId) });
        return;
      }
      case 'start': {
        const { room } = store.startRound(code, playerId, {
          packId: bodyString(body, 'packId') || undefined,
        });
        broadcastRoom(room.code);
        sendJson(res, 200, { state: store.getStateFor(room.code, playerId) });
        return;
      }
      case 'toLobby': {
        const { room } = store.backToLobby(code, playerId);
        broadcastRoom(room.code);
        sendJson(res, 200, { state: store.getStateFor(room.code, playerId) });
        return;
      }
      case 'toggle': {
        const word = bodyString(body, 'word');
        const { room, excluded } = store.toggleWord(code, playerId, word);
        broadcastRoom(room.code);
        sendJson(res, 200, { state: store.getStateFor(room.code, playerId), excluded });
        return;
      }
      case 'skip': {
        const { room } = store.skipTurn(code, playerId);
        broadcastRoom(room.code);
        sendJson(res, 200, { state: store.getStateFor(room.code, playerId) });
        return;
      }
      case 'guess': {
        const word = bodyString(body, 'word');
        const { room, correct, points = 0, roundRank = null } = store.guessWord(code, playerId, word);
        const player = room.players.find((item) => item.id === playerId);
        if (correct) {
          broadcastNotice(
            room.code,
            {
              type: 'solved',
              playerId,
              name: player?.name || '有人',
              word,
              points,
              roundRank,
            },
            playerId,
          );
        } else {
          broadcastNotice(
            room.code,
            {
              type: 'wrong',
              playerId,
              name: player?.name || '有人',
              word,
            },
            playerId,
          );
        }
        broadcastRoom(room.code);
        sendJson(res, 200, {
          correct,
          points,
          roundRank,
          state: store.getStateFor(room.code, playerId),
        });
        return;
      }
      case 'leave': {
        store.leaveRoom(code, playerId);
        // 主动离桌：把离桌者还挂着的 SSE 连接收起来；无需再触发一次掉线迁移。
        const clients = hub.get(code);
        if (clients) {
          for (const client of [...clients]) {
            if (client.playerId !== playerId) continue;
            retireClient(client);
          }
        }
        const remaining = store.rooms.get(code);
        if (remaining) broadcastRoom(code);
        sendJson(res, 200, { ok: true });
        return;
      }
      default:
        throw new GameError('UNKNOWN_ACTION', '不支持的操作');
    }
  }

  // ------------------------------------------------------------------ 微信网页授权

  function handleWechatAuthorize(req, res, url) {
    if (!wechat?.enabled) {
      res.writeHead(404, makeBaseHeaders({ 'Content-Type': 'text/plain; charset=utf-8' }));
      res.end('WeChat OAuth is not configured.');
      return;
    }
    const next = safeNext(url.searchParams.get('next') || '/');
    res.writeHead(302, makeBaseHeaders({ Location: wechat.authorizeUrl(next), 'Cache-Control': 'no-store' }));
    res.end();
  }

  async function handleWechatCallback(req, res, url) {
    if (!wechat?.enabled) {
      res.writeHead(404, makeBaseHeaders({ 'Content-Type': 'text/plain; charset=utf-8' }));
      res.end('WeChat OAuth is not configured.');
      return;
    }
    let target = '/';
    try {
      const { next, ticket } = await wechat.handleCallback(
        url.searchParams.get('code') || '',
        url.searchParams.get('state') || '',
      );
      target = safeNext(next);
      const redirect = new URL(target, cleanPublicUrl || `http://${req.headers.host || 'localhost'}`);
      redirect.searchParams.set('wechat_ticket', ticket);
      res.writeHead(302, makeBaseHeaders({ Location: redirect.toString(), 'Cache-Control': 'no-store' }));
      res.end();
    } catch (error) {
      logger.warn?.('[tietie] WeChat OAuth callback failed:', error.message);
      const redirect = new URL(target, cleanPublicUrl || `http://${req.headers.host || 'localhost'}`);
      redirect.searchParams.set('wechat_error', '1');
      res.writeHead(302, makeBaseHeaders({ Location: redirect.toString(), 'Cache-Control': 'no-store' }));
      res.end();
    }
  }

  // ------------------------------------------------------------------ 请求入口

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const pathname = url.pathname;

      if (pathname === '/auth/wechat' && req.method === 'GET') {
        handleWechatAuthorize(req, res, url);
        return;
      }
      if (pathname === '/auth/wechat/callback' && req.method === 'GET') {
        await handleWechatCallback(req, res, url);
        return;
      }
      if (pathname.startsWith('/api/')) {
        await handleApi(req, res, url, pathname);
        return;
      }
      if (pathname === '/favicon.ico') {
        res.writeHead(302, makeBaseHeaders({ Location: '/assets/favicon.svg', 'Cache-Control': 'no-cache' }));
        res.end();
        return;
      }
      serveStatic(req, res, pathname);
    } catch (error) {
      sendError(res, error);
    }
  });

  return {
    server,
    store,
    hub,
    broadcastRoom,
    broadcastNotice,
    options: { port, host, publicUrl: cleanPublicUrl },
    async listen() {
      await new Promise((resolveListen, rejectListen) => {
        server.once('error', rejectListen);
        server.listen(port, host, () => {
          server.off('error', rejectListen);
          resolveListen();
        });
      });
      const address = server.address();
      return { port: typeof address === 'object' && address ? address.port : port, host };
    },
    async close() {
      clearInterval(cleanupTimer);
      for (const clients of [...hub.values()]) {
        for (const client of [...clients]) retireClient(client);
      }
      hub.clear();
      store.dispose();
      await new Promise((resolveClose) => {
        server.close(() => resolveClose());
        server.closeAllConnections?.();
      });
    },
  };
}

async function main() {
  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || '0.0.0.0';
  const app = createTietieServer({
    port,
    host,
    persistPath: process.env.DATA_FILE || undefined,
  });
  const { port: actualPort } = await app.listen();
  console.log(`[tietie] 贴贴猜词已启动：http://localhost:${actualPort}`);
  if (app.options.publicUrl) console.log(`[tietie] 对外地址：${app.options.publicUrl}`);
  else console.log('[tietie] 公网部署时请设置 PUBLIC_URL，好友才能用邀请链接打开。');

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    try {
      await app.close();
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

const isEntrypoint = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (isEntrypoint) {
  main().catch((error) => {
    console.error('[tietie] failed to start:', error);
    process.exit(1);
  });
}
