import { randomBytes } from 'node:crypto';
import { cleanAvatar, cleanName } from './game.js';

const STATE_TTL_MS = 10 * 60 * 1000;
const TICKET_TTL_MS = 2 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8_000;
const MAX_REMOTE_AVATAR_BYTES = 400_000;

/**
 * 微信网页授权（公众号 OAuth）适配层。
 *
 * 只有配置了 WECHAT_APP_ID / WECHAT_APP_SECRET / PUBLIC_URL 才会启用；
 * 未配置时，玩家仍然可以自己从手机相册选择头像。
 */
export class WechatOAuth {
  constructor({ appId, appSecret, publicUrl } = {}) {
    this.appId = appId || '';
    this.appSecret = appSecret || '';
    this.publicUrl = publicUrl ? publicUrl.replace(/\/+$/, '') : '';
    this.states = new Map();
    this.tickets = new Map();
  }

  get enabled() {
    return Boolean(this.appId && this.appSecret && this.publicUrl);
  }

  get callbackUrl() {
    return `${this.publicUrl}/auth/wechat/callback`;
  }

  authorizeUrl(next = '/') {
    if (!this.enabled) throw new Error('WeChat OAuth is not configured');
    this.#sweep();
    const state = randomBytes(18).toString('base64url');
    this.states.set(state, { next: safeNext(next), expiresAt: Date.now() + STATE_TTL_MS });
    const params = new URLSearchParams({
      appid: this.appId,
      redirect_uri: this.callbackUrl,
      response_type: 'code',
      scope: 'snsapi_userinfo',
      state,
    });
    return `https://open.weixin.qq.com/connect/oauth2/authorize?${params.toString()}#wechat_redirect`;
  }

  async handleCallback(code, state) {
    if (!this.enabled) throw new Error('WeChat OAuth is not configured');
    if (typeof code !== 'string' || !code) throw new Error('Missing OAuth code');
    const entry = this.states.get(String(state || ''));
    this.states.delete(String(state || ''));
    if (!entry || entry.expiresAt < Date.now()) throw new Error('OAuth state expired');

    const tokenParams = new URLSearchParams({
      appid: this.appId,
      secret: this.appSecret,
      code,
      grant_type: 'authorization_code',
    });
    const token = await fetchJson(
      `https://api.weixin.qq.com/sns/oauth2/access_token?${tokenParams.toString()}`,
    );
    if (!token.access_token || !token.openid) {
      throw new Error(`WeChat token exchange failed: ${token.errmsg || token.errcode || 'unknown error'}`);
    }

    const infoParams = new URLSearchParams({
      access_token: token.access_token,
      openid: token.openid,
      lang: 'zh_CN',
    });
    const info = await fetchJson(`https://api.weixin.qq.com/sns/userinfo?${infoParams.toString()}`);
    if (!info.openid) {
      throw new Error(`WeChat userinfo failed: ${info.errmsg || info.errcode || 'unknown error'}`);
    }

    const profile = {
      name: normalizeWechatName(info.nickname),
      avatar: await downloadAvatarAsDataUrl(info.headimgurl),
      source: 'wechat',
    };

    this.#sweep();
    const ticket = randomBytes(24).toString('base64url');
    this.tickets.set(ticket, { profile, expiresAt: Date.now() + TICKET_TTL_MS });
    return { next: entry.next, ticket };
  }

  redeem(ticket) {
    if (typeof ticket !== 'string' || !ticket) return null;
    const entry = this.tickets.get(ticket);
    this.tickets.delete(ticket);
    if (!entry || entry.expiresAt < Date.now()) return null;
    return entry.profile;
  }

  #sweep() {
    const now = Date.now();
    for (const [key, value] of this.states) {
      if (value.expiresAt < now) this.states.delete(key);
    }
    for (const [key, value] of this.tickets) {
      if (value.expiresAt < now) this.tickets.delete(key);
    }
  }
}

export function safeNext(value) {
  const raw = String(value ?? '/');
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return '/';
  if (/[\r\n]/.test(raw)) return '/';
  return raw.slice(0, 512);
}

export function normalizeWechatName(nickname) {
  const raw = String(nickname ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(raw);
  const limited = chars.slice(0, 12).join('') || '微信好友';
  try {
    return cleanName(limited);
  } catch {
    return '微信好友';
  }
}

async function fetchJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`WeChat API returned HTTP ${response.status}`);
  return response.json();
}

async function downloadAvatarAsDataUrl(url) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return cleanAvatar('preset:panda');
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`avatar HTTP ${response.status}`);
    const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const mime = type === 'image/png' ? 'image/png' : type === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const length = Number(response.headers.get('content-length') || 0);
    if (length > MAX_REMOTE_AVATAR_BYTES) throw new Error('avatar too large');
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length === 0 || buffer.length > MAX_REMOTE_AVATAR_BYTES) throw new Error('avatar size out of range');
    return cleanAvatar(`data:${mime};base64,${buffer.toString('base64')}`);
  } catch (error) {
    console.warn('[tietie] could not download WeChat avatar, using a preset:', error.message);
    return cleanAvatar('preset:panda');
  }
}
