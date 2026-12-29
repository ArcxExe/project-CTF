import { test } from 'node:test';
import assert from 'node:assert/strict';
import { receive, deliverEvents } from '../tgcloud/lib/chat.js';
import { broadcastCallback } from '../tgcloud/lib/broadcast.js';
import { worker } from '../server/worker.mjs';

const chat = { type: 'private', id: 42 };
const from = { id: 42 };
const bot = { id: 99, is_bot: true };
const id = 'ca2df295-8fc3-4d4a-a9a1-817aeea09f9c';

test('/help returns bot usage summary', async () => {
  const reply = await receive({ chat, from, text: '/help' }, async () => {
    throw new Error('should not call bridge');
  });
  assert.match(reply, /\/status/);
  assert.match(reply, /\/broadcast/);
});

test('/status formats linked and unlinked states', async () => {
  const unlinked = await receive({ chat, from, text: '/status' }, async (path, data) => {
    assert.equal(path, 'status');
    assert.equal(data.chatId, 42);
    return { linked: false };
  });
  assert.match(unlinked, /не привязан/i);

  const linked = await receive({ chat, from, text: '/status' }, async () => ({
    linked: true,
    role: 'STUDENT',
    displayName: 'Иван',
    enabled: false,
    deliveryError: 'blocked',
  }));
  assert.match(linked, /подключён/i);
  assert.match(linked, /заблокирован/i);
});

test('bare /start acknowledges already-linked account', async () => {
  const reply = await receive({ chat, from, text: '/start' }, async (path) => {
    assert.equal(path, 'status');
    return { linked: true, role: 'STUDENT', displayName: 'Иван', enabled: true };
  });
  assert.match(reply, /подключён/i);
});

test('deliverEvents passes permanent error reason to drop-event', async () => {
  const dropped = [];
  const post = async (action, data) => {
    if (action === 'claim-events') {
      return [{ id: 1, chatId: 100, type: 'LAB_UPDATED', title: 'ЛР 1', body: 'Оценена', link: '/participant/rating' }];
    }
    if (action === 'drop-event') dropped.push(data);
  };
  const api = {
    sendMessage: async () => {
      const err = new Error('Forbidden');
      err.code = 403;
      throw err;
    },
  };
  const kv = { get: async () => undefined, set: async () => {} };
  await deliverEvents(post, api, kv, 'https://ctf.example.com');
  assert.deepEqual(dropped, [{ id: 1, chatId: 100, reason: 'blocked' }]);
});

test('broadcast preview includes edit button and edit action prompts for new text', async () => {
  const calls = [];
  const sent = [];
  const post = async (path, data) => {
    calls.push({ path, data });
    return { id, label: 'Группа 104', count: 3 };
  };
  const api = { sendMessage: x => sent.push(x), answerCallbackQuery: () => {}, editMessageReplyMarkup: () => {} };
  const preview = await receive({
    chat,
    from,
    text: 'Старый текст',
    reply_to_message: { chat, from: bot, text: '📣 Рассылка · Группа 104\n#' + id },
  }, post);
  const editBtn = preview.reply_markup.inline_keyboard.flat().find(b => b.callback_data === 'bc:edit:' + id);
  assert.ok(editBtn);
  assert.equal(editBtn.text, 'Изменить текст');

  await broadcastCallback({
    id: 'q1',
    from,
    data: 'bc:edit:' + id,
    message: { chat, from: bot, message_id: 22 },
  }, post, api);
  assert.equal(calls.at(-1).data.action, 'edit');
  assert.ok(sent[0].reply_markup.force_reply);
  assert.match(sent[0].text, new RegExp('#' + id));
});

test('worker state warns when active bot has no platformUrl/origin', () => {
  const store = {
    read: () => ({
      token: '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef',
      paused: false,
      direct: true,
      id: 1,
      username: 'ctf_test_bot',
      platformUrl: '',
    }),
    write: () => {},
  };
  const w = worker({ store, username: 'ctf_test_bot', post: async () => [], origin: '' });
  assert.match(w.state().warning, /HTTPS-адрес платформы/);
});
