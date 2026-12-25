import test from 'node:test';
import assert from 'node:assert/strict';
import { WechatOAuth, normalizeWechatName, safeNext } from '../src/wechat.js';

test('safeNext 只接受站内相对路径', () => {
  assert.equal(safeNext('/?room=ABCD'), '/?room=ABCD');
  assert.equal(safeNext('/'), '/');
  assert.equal(safeNext('https://evil.example/'), '/');
  assert.equal(safeNext('//evil.example/'), '/');
  assert.equal(safeNext('/\\evil.example'), '/');
  assert.equal(safeNext('/x\r\nLocation: https://evil.example'), '/');
});

test('微信昵称会去掉控制字符并裁剪到 12 个字', () => {
  assert.equal(normalizeWechatName('  小  明\n'), '小 明');
  assert.equal(normalizeWechatName(''), '微信好友');
  assert.equal(normalizeWechatName('一二三四五六七八九十十一十二十三'), '一二三四五六七八九十十一');
  assert.equal(normalizeWechatName('🐼'.repeat(20)), '🐼'.repeat(12));
});

test('未配置凭据时 OAuth 不启用', () => {
  const oauth = new WechatOAuth({});
  assert.equal(oauth.enabled, false);
  assert.throws(() => oauth.authorizeUrl('/'), /not configured/);
});

test('OAuth 跳转地址包含回调与 state，ticket 一次有效', async () => {
  const originalFetch = globalThis.fetch;
  const t = (url) => String(url);
  globalThis.fetch = async (url) => {
    const target = t(url);
    if (target.startsWith('https://api.weixin.qq.com/sns/oauth2/access_token')) {
      return new Response(JSON.stringify({ access_token: 'token-1', openid: 'openid-1' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (target.startsWith('https://api.weixin.qq.com/sns/userinfo')) {
      return new Response(JSON.stringify({
        openid: 'openid-1',
        nickname: '  小橘同学  ',
        headimgurl: 'https://thirdwx.qlogo.cn/avatar.jpg',
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (target === 'https://thirdwx.qlogo.cn/avatar.jpg') {
      return new Response(Buffer.from([0xff, 0xd8, 0xff, 0xd9]), {
        status: 200,
        headers: { 'content-type': 'image/jpeg' },
      });
    }
    return new Response('not found', { status: 404 });
  };

  try {
    const oauth = new WechatOAuth({
      appId: 'wx-app-id',
      appSecret: 'wx-secret',
      publicUrl: 'https://play.example.com/',
    });
    assert.equal(oauth.enabled, true);
    assert.equal(oauth.callbackUrl, 'https://play.example.com/auth/wechat/callback');

    const authorizeUrl = oauth.authorizeUrl('/?room=ABCD');
    const parsed = new URL(authorizeUrl);
    assert.equal(parsed.origin, 'https://open.weixin.qq.com');
    assert.equal(parsed.searchParams.get('appid'), 'wx-app-id');
    assert.equal(parsed.searchParams.get('scope'), 'snsapi_userinfo');
    assert.equal(parsed.searchParams.get('redirect_uri'), 'https://play.example.com/auth/wechat/callback');
    assert.equal(parsed.hash, '#wechat_redirect');
    const state = parsed.searchParams.get('state');
    assert.ok(state && state.length >= 16);

    const result = await oauth.handleCallback('code-from-wechat', state);
    assert.equal(result.next, '/?room=ABCD');
    const profile = oauth.redeem(result.ticket);
    assert.equal(profile.name, '小橘同学');
    assert.match(profile.avatar, /^data:image\/jpeg;base64,/);
    assert.equal(oauth.redeem(result.ticket), null, 'ticket 不能重复兑换');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
