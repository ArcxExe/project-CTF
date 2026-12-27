import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { proxyAgent, proxySettings, transport } from '../server/transport.mjs';
import { settingsFile, candidate } from '../server/settings.mjs';
import { worker } from '../server/worker.mjs';
import { telegramClient } from '../local-adapter.mjs';

const proxy = { type: 'https', ip: '1.2.3.4', port: 8123, login: 'demo', password: 'a:#@/!%$' };
const token = '111222:' + 't'.repeat(35);
const username = 'demo_bot';

test('only public IP proxies with valid ports and complete credentials can be configured', () => {
  for (const ip of ['localhost', '10.0.0.1', '127.0.0.1', '192.168.1.1', '169.254.169.254', '0.0.0.0',
    '100.64.0.1', '::1', '127.1', '1.2.3.4/abc', '1.2.3.4@evil.test']) {
    assert.throws(() => proxySettings({ ...proxy, ip }));
  }
  for (const bad of [{ type: 'direct' }, { port: 0 }, { port: 65536 }, { port: 1.3 },
    { password: '' }, { login: '' }, { login: 'bad:name' }, { serverName: 'https://example.org' }]) {
    assert.throws(() => proxySettings({ ...proxy, ...bad }));
  }
  assert.equal(proxySettings({ ...proxy, login: '', password: '' }).ip, proxy.ip);
});

test('HTTP CONNECT and HTTPS proxy agents preserve credentials, SOCKS5 resolves the destination remotely', async () => {
  for (const type of ['http', 'https']) {
    const agent = proxyAgent({ ...proxy, type });
    assert.equal(agent.proxy.protocol, type + ':');
    assert.equal(agent.connectOpts.host, proxy.ip);
    assert.equal(decodeURIComponent(agent.proxy.password), proxy.password);
  }
  const socks = proxyAgent({ ...proxy, type: 'socks5' });
  assert.equal(socks.shouldLookup, false);
  assert.equal(socks.proxy.password, proxy.password);
  assert.equal(socks.proxy.type, 5);
  await assert.rejects(transport(proxy)('https://example.org/'));
});

test('encrypted settings survive restarts and a wrong key does not silently reset them', t => {
  const folder = mkdtempSync(join(tmpdir(), 'ctf-telegram-settings-'));
  t.after(() => rmSync(folder,{ recursive: true }));
  const path = join(folder,'test.bin');
  const store = settingsFile(path,'a'.repeat(43));
  assert.deepEqual(store.read(),{});
  store.write({ proxy, token });
  const data = readFileSync(path);
  assert.ok(!data.includes(proxy.password) && !data.includes(token));
  store.write({ proxy, token });
  assert.notDeepEqual(readFileSync(path),data);
  assert.deepEqual(settingsFile(path,'a'.repeat(43)).read(),{ proxy, token });
  assert.throws(() => settingsFile(path,'b'.repeat(43)).read());
});

test('proxy first, then bot; changes are atomic and failures preserve the current credentials', async () => {
  let saved = {};
  const store = { read: () => saved, write: config => { saved = config; } };
  const requests = [];
  const sessions = [];
  const makeTransport = (settings, signal) => {
    if (signal) sessions.push(signal);
    return async url => {
      requests.push([settings.type,new URL(url).pathname.split('/').at(-1)]);
      if (settings.ip === '1.2.3.5') throw new Error('network');
      return { status: 302, json: () => ({ ok: true, result: { id: 4, username, url: '' } }) };
    };
  };
  const bot = worker({ store, username, makeTransport });
  await assert.rejects(bot.change({ action: 'connect',token }), /Сначала/);
  assert.equal(requests.length,0);
  await bot.change({ action: 'proxy', ...proxy });
  assert.equal(bot.state().connected,false);
  await bot.change({ action: 'connect',token });
  assert.deepEqual(requests,[['https',''],['https','getMe'],['https','getWebhookInfo']]);
  await assert.rejects(bot.change({ action: 'proxy', ...proxy, ip: '1.2.3.5' }));
  assert.equal(saved.proxy.ip,proxy.ip);
  assert.equal(sessions[0].aborted,false);
  await bot.change({ action: 'proxy', ...proxy, type: 'socks5' });
  assert.equal(sessions[0].aborted,true);
  assert.equal(saved.token,token);
  assert.deepEqual(requests.slice(-2),[['socks5','getMe'],['socks5','getWebhookInfo']]);
  assert.doesNotMatch(JSON.stringify(bot.state()), /token|password|login|ttttttt/);
  await bot.change({ action: 'pause' });
  assert.equal(bot.state().paused,true);
  await bot.change({ action: 'resume' });
  assert.equal(bot.state().paused,false);
  await bot.change({ action: 'disconnect' });
  assert.equal(saved.token,undefined);
  assert.equal(saved.proxy.type,'socks5');
});

test('token verification refuses a wrong bot, an existing webhook and non-API errors', async () => {
  const send = result => () => async () => ({ json: () => ({ ok: true,result }) });
  const change = { action: 'connect', token };
  await assert.rejects(candidate({proxy},change,username,send({ username: 'different_bot' })), /другому/);
  await assert.rejects(candidate({proxy},change,username,send({ username, url: 'https://example.org' })), /webhook/);
  await assert.rejects(telegramClient(token,async () => { throw Error(token); })('getUpdates'), /Telegram недоступен/);
});

test('unified secrets, punycode serverName, case-insensitive username, paused mismatch and graceful stop', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'ctf-telegram-unified-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const path = join(folder, 'settings.bin');
  const b64Secret = 'abc+def/ghi=0123456789-_ABCDEFGH';
  const store = settingsFile(path, b64Secret);
  store.write({ proxy, token, username: 'DEMO_BOT', id: 4 });
  assert.equal(settingsFile(path, b64Secret).read().username, 'DEMO_BOT');

  assert.equal(proxySettings({ ...proxy, serverName: 'proxy.xn--p1ai' }).serverName, 'proxy.xn--p1ai');
  assert.throws(() => proxySettings({ ...proxy, serverName: '-bad.example.com' }));

  const mismatchBot = worker({
    store,
    username: 'other_bot',
    makeTransport: () => async () => ({ status: 200, json: () => ({ ok: true, result: { id: 4, username: 'other_bot', url: '' } }) }),
  });
  assert.equal(mismatchBot.state().paused, true);
  assert.match(mismatchBot.state().warning, /Имя бота/);
  mismatchBot.run();
  await mismatchBot.stop();

  const sameBot = worker({
    store,
    username: 'demo_bot',
    post: async () => [],
    makeTransport: () => async () => ({ status: 200, json: () => ({ ok: true, result: [] }) }),
  });
  assert.equal(sameBot.state().paused, false);
  sameBot.run();
  await sameBot.stop();
});

test('zero-config mode supports direct connection, auto-discovered bot username and platformUrl', async () => {
  let saved = {};
  const store = { read: () => saved, write: config => { saved = config; } };
  let botInfo = { id: 101, username: 'auto_first_bot', url: '' };
  const modes = [];
  const makeTransport = settings => {
    modes.push(settings);
    return async url => {
      if (url === 'https://api.telegram.org/') return { status: 200 };
      return { status: 200, json: () => ({ ok: true, result: botInfo }) };
    };
  };
  const bot = worker({ store, makeTransport });
  assert.equal(bot.state().username, '');
  assert.equal(bot.state().usernamePinned, false);
  assert.equal(bot.state().direct, false);

  await assert.rejects(bot.change({ action: 'connect', token }), /прямое подключение или настройте прокси/);
  await bot.change({ action: 'direct' });
  assert.equal(bot.state().direct, true);
  assert.equal(bot.state().proxy, null);
  assert.deepEqual(modes.at(-1), { direct: true });

  await bot.change({ action: 'connect', token });
  assert.equal(bot.state().connected, true);
  assert.equal(bot.state().username, 'auto_first_bot');

  await assert.rejects(bot.change({ action: 'platform', platformUrl: 'http://school.example' }), /HTTPS/);
  await assert.rejects(bot.change({ action: 'platform', platformUrl: 'https://localhost' }), /HTTPS/);
  await bot.change({ action: 'platform', platformUrl: 'https://school.example/' });
  assert.equal(bot.state().platformUrl, 'https://school.example');

  await bot.change({ action: 'disconnect' });
  assert.equal(bot.state().connected, false);
  assert.equal(bot.state().username, '');
  assert.equal(bot.state().direct, true);
  assert.equal(bot.state().platformUrl, 'https://school.example');

  botInfo = { id: 202, username: 'auto_second_bot', url: '' };
  await bot.change({ action: 'connect', token });
  assert.equal(bot.state().username, 'auto_second_bot');
  await assert.rejects(transport({ direct: true })('https://example.org/'));
});

test('wake() triggers immediate delivery without waiting for idle polling interval', async () => {
  let saved = { proxy, token, username, id: 4 };
  const store = { read: () => saved, write: config => { saved = config; } };
  let eventClaims = 0;
  let resolveSecondClaim;
  const secondClaimPromise = new Promise(resolve => { resolveSecondClaim = resolve; });
  const post = async action => {
    if (action === 'claim-events') {
      eventClaims++;
      if (eventClaims === 2) resolveSecondClaim();
    }
    return [];
  };
  const bot = worker({
    store,
    username,
    post,
    makeTransport: (_settings, signal) => async url => {
      if (url.endsWith('/getUpdates')) {
        await new Promise(resolve => {
          if (signal?.aborted) return resolve();
          signal?.addEventListener('abort', resolve, { once: true });
        });
      }
      return { status: 200, json: () => ({ ok: true, result: [] }) };
    },
  });
  bot.run();
  try {
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(eventClaims, 1);
    const start = Date.now();
    bot.wake();
    await secondClaimPromise;
    const elapsed = Date.now() - start;
    assert.ok(elapsed < 400, `Expected immediate wakeup (<400ms), got ${elapsed}ms`);
  } finally {
    await bot.stop();
  }
});
