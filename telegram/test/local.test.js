import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TelegramApiError, createReceiptCache, deliverEventsLocal, deliverLocal, inspectBot, platformClient, pollOnce, telegramClient, verifyBot } from '../local-adapter.mjs';
import { promptToken } from '../prompt.mjs';

test('loopback form rejects foreign requests, permits retries and closes after success', async () => {
  const address = Promise.withResolvers();
  let calls = 0;
  const result = promptToken('demo_bot', async value => {
    calls++;
    if (value !== 'test-value') throw Error('sensitive upstream error');
    return 'connected';
  }, address.resolve);
  const url = await address.promise;
  const page = await fetch(url);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  const html = await page.text();
  assert.match(html, /@demo_bot/);
  const key = html.match(/'X-Form-Key': '([a-f0-9]+)'/)[1];
  const send = (origin, body, formKey = key) => fetch(url, {
    method: 'POST', headers: { origin, 'X-Form-Key': formKey, connection: 'close' }, body,
  });
  const origin = new URL(url).origin;
  assert.equal((await send('https://elsewhere.test', 'test-value')).status, 403);
  assert.equal((await send(origin, 'test-value', 'bad-key')).status, 403);
  assert.equal(calls, 0);
  const invalid = await send(origin, 'bad-value');
  assert.equal(invalid.status, 400);
  assert.doesNotMatch(await invalid.text(), /sensitive|bad-value/);
  assert.equal((await send(origin, 'test-value')).status, 200);
  assert.equal(await result, 'connected');
  assert.equal(calls, 2);
  await assert.rejects(fetch(url));
});

test('checks identity and refuses an active webhook without modifying it', async () => {
  const methods = [];
  const call = async method => {
    methods.push(method);
    return method === 'getMe' ? { id: 9, username: 'demo_bot' } : { url: 'https://example.test' };
  };
  await assert.rejects(verifyBot(call, 'other_bot'), /другому/);
  await assert.rejects(verifyBot(call, 'Demo_Bot'), /webhook/);
  assert.deepEqual(methods, ['getMe', 'getMe', 'getWebhookInfo']);
  assert.equal(await verifyBot(async method => method === 'getMe' ? { id: 9, username: 'demo_bot' } : { url: '' }, 'demo_bot'), 9);
  assert.deepEqual(await inspectBot(async method => method === 'getMe' ? { id: 12, username: 'auto_teacher_bot' } : { url: '' }, ''), {
    id: 12,
    username: 'auto_teacher_bot',
  });
  await assert.rejects(inspectBot(async () => ({ id: 12, username: 'invalid' }), ''), /корректное имя бота/);
});

test('local platform transport is loopback-only, authenticated and refuses redirects', async () => {
  const key = 'a'.repeat(43);
  assert.throws(() => platformClient(key, '3000@elsewhere.test'));
  const post = platformClient(key, '3000', async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:3000/api/messages/bridge/claim');
    assert.equal(options.headers['X-Chat-Key'], key);
    assert.equal(options.redirect, 'error');
    return Response.json([]);
  });
  assert.deepEqual(await post('claim'), []);
});

test('a brief platform outage retries only the idempotent reply with the same Telegram IDs', async () => {
  const attempts = [];
  const post = platformClient('a'.repeat(43), '3000', async (url, options) => {
    attempts.push([url,options.body]);
    return new Response(null, {status: attempts.length === 1 ? 503 : 200});
  });
  const data = { chatId: 1, telegramMessage: 2, replyTo: 3, body: 'Ответ' };
  await post('reply',data);
  assert.equal(attempts.length,2);
  assert.deepEqual(attempts[0],attempts[1]);
  for (const [action,status] of [['reply',403],['broadcast',503],['start',503]]) {
    let count = 0;
    const denied = platformClient('a'.repeat(43),'3000',async () => { count++; return new Response(null,{status}); });
    await assert.rejects(denied(action,data));
    assert.equal(count,1);
  }
});

test('Telegram errors cannot leak token-bearing request URLs', async () => {
  const token = '123456:' + 'a'.repeat(35);
  const call = telegramClient(token, async url => { throw new Error(url); });
  await assert.rejects(call('getMe'), { message: 'Telegram недоступен' });
});

test('local notification and native reply use the same IDs in both directions', async () => {
  const chat = { id: 35, type: 'private' };
  const log = [];
  const post = async (action, body) => {
    if (action === 'claim') return [{ messageId: 91, chatId: chat.id, studentId: 's', fullName: 'Иванов Иван',
      groupName: 'CHAT-LOCAL', studyYear: 2, body: 'Вопрос' }];
    log.push([action, body]);
  };
  const call = async (method, data) => {
    if (method === 'getUpdates') {
      assert.equal(data.offset, 15);
      assert.equal(data.timeout, 25);
      const message = { chat, from: { id: 35 }, text: 'Ответ', message_id: 401 };
      return [
        { update_id: 15, message: { ...message, reply_to_message: { chat, message_id: 400, from: { id: 8, is_bot: true } } } },
        { update_id: 16, message: { ...message, reply_to_message: { chat, message_id: 400, from: { id: 9, is_bot: true } } } },
      ];
    }
    assert.equal(method, 'sendMessage');
    assert.equal(data.chat_id, 35);
    assert.equal(data.reply_markup, undefined);
    log.push(['send', data.text]);
    return { message_id: 400 };
  };
  await deliverLocal(post, call, new Map());
  assert.equal(await pollOnce(call, post, 9, 15), 17);
  assert.equal(log.length, 4);
  assert.match(log[0][1], /Иванов Иван · 2 курс · CHAT-LOCAL\n\nВопрос/);
  assert.deepEqual(log[1], ['ack', { messageId: 91, chatId: 35, telegramMessage: 400 }]);
  assert.deepEqual(log[2], ['reply', { chatId: 35, telegramMessage: 401, replyTo: 400, body: 'Ответ' }]);
  assert.match(log[3][1], /сохранён/);
});

test('telegramClient maps 429, 403 and 400 into typed TelegramApiError and receipt cache enforces maxSize', async () => {
  const token = '123456:' + 'a'.repeat(35);
  const limited = telegramClient(token, async () => ({
    json: async () => ({ ok: false, error_code: 429, parameters: { retry_after: 12 } }),
  }));
  await assert.rejects(limited('sendMessage'), err => err instanceof TelegramApiError && err.code === 429 && err.retryAfter === 12);

  for (const code of [403, 400]) {
    const failed = telegramClient(token, async () => ({
      json: async () => ({ ok: false, error_code: code, description: code === 400 ? 'Bad Request: chat not found' : 'Forbidden' }),
    }));
    await assert.rejects(failed('sendMessage'), err =>
      err instanceof TelegramApiError && err.code === code && err.permanentRecipient === true);
  }

  const badButton = telegramClient(token, async () => ({
    json: async () => ({ ok: false, error_code: 400, description: 'Bad Request: BUTTON_URL_INVALID' }),
  }));
  await assert.rejects(badButton('sendMessage'), err =>
    err instanceof TelegramApiError && err.code === 400 && err.permanentRecipient === false);

  const cache = createReceiptCache(2);
  cache.set('a', 1, { ttl: 60 });
  cache.set('b', 2, { ttl: 60 });
  cache.set('c', 3, { ttl: 60 });
  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.get('b'), 2);
  assert.equal(cache.get('c'), 3);
  cache.set('expired', 4, { ttl: -1 });
  assert.equal(cache.get('expired'), undefined);
  cache.clear();
  assert.equal(cache.size, 0);
});

test('deliverEventsLocal strips reply_markup and acknowledges events', async () => {
  const sent = [];
  const acks = [];
  const post = async (action, data) => {
    if (action === 'claim-events') {
      return [{ id: 10, chatId: 42, type: 'TEST_OPENED', title: 'Новый тест', body: '45 мин', link: '/participant/test/1' }];
    }
    acks.push([action, data]);
  };
  const call = async (method, data) => {
    assert.equal(method, 'sendMessage');
    sent.push(data);
    return { message_id: 77 };
  };
  const count = await deliverEventsLocal(post, call, new Map());
  assert.equal(count, 1);
  assert.equal(sent[0].reply_markup, undefined);
  assert.equal(sent[0].parse_mode, 'HTML');
  assert.deepEqual(acks, [['ack-event', { id: 10, chatId: 42 }]]);
});
