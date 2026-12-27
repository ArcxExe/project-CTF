import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deliver, receive, notification } from '../tgcloud/lib/chat.js';

const origin = 'https://school.example';
const item = { messageId: 6, studentId: 'student', chatId: 42, fullName: 'Иванов Иван Иванович',
  studyYear: 2, groupName: 'ИВТ', pairNumber: 1, body: 'Мой вопрос' };
const chat = { id: 42, type: 'private' };
const reply = { chat, from: { id: 42 }, message_id: 11, text: 'Ответ',
  reply_to_message: { chat, message_id: 10, from: { is_bot: true } } };

test('private reply uses Telegram IDs, never student IDs from message text', async () => {
  const calls = [];
  const post = async (...args) => calls.push(args);
  assert.equal(await receive({ ...reply, chat: { ...chat, type: 'group' } }, post), undefined);
  assert.equal(await receive({ ...reply, from: { id: 7 } }, post), undefined);
  await receive({ ...reply, reply_to_message: null }, post);
  await receive({ ...reply, text: 'x'.repeat(3001) }, post);
  assert.match(await receive(reply, post), /сохранён/);
  assert.deepEqual(calls, [['reply', { chatId: 42, telegramMessage: 11, replyTo: 10, body: 'Ответ' }]]);
  assert.match(await receive(reply, async () => { throw Error(); }), /Нет подтверждения/);
});

test('a reply containing the word рассылка is delivered as text, including in a draft', async () => {
  const calls = [];
  const post = async (action, data) => { calls.push([action, data.body]); return { label: '104', count: 2 }; };
  await receive({ ...reply, text: 'Рассылка' }, post);
  await receive({ ...reply, text: 'рассылка', reply_to_message: { ...reply.reply_to_message,
    text: '📣 Рассылка · 104\n#11111111-1111-4111-8111-111111111111' } }, post);
  assert.deepEqual(calls, [['reply','Рассылка'], ['broadcast','рассылка']]);
});

test('single-use link and matching chat number', async () => {
  const token = '11111111-1111-4111-8111-111111111111';
  const result = await receive({ chat, from: { id: 42 }, text: '/start ' + token }, async (method, data) => {
    assert.equal(method, 'start');
    assert.deepEqual(data, { chatId: 42, token });
  });
  assert.match(result, /42/);
});

test('notification contains the profile, group, question and direct link; privacy switches remove text', () => {
  const result = notification(item, origin);
  assert.match(result.text, /Иванов Иван Иванович · 2 курс · ИВТ · Пара 1\n\nМой вопрос/);
  assert.equal(result.reply_markup.inline_keyboard[0][0].url, origin + '/admin/messages?student=student');
  assert.equal(notification({ ...item, fullName: null, body: null }, origin).text, '💬 Новое сообщение от студента');
});

test('lost platform receipt is retried without resending the Telegram notification', async () => {
  let sent = 0, ack = 0;
  const kv = new Map();
  const api = { sendMessage: async () => ({ message_id: ++sent }) };
  const post = async (action, data) => {
    if (action === 'claim') return [item];
    assert.equal(action, 'ack');
    assert.deepEqual(data, { chatId: 42, telegramMessage: 1, messageId: 6 });
    if (++ack === 1) throw Error();
  };
  await assert.rejects(deliver(post, api, kv, origin));
  await deliver(post, api, kv, origin);
  assert.equal(sent, 1);
  assert.equal(ack, 2);
});

test('deliver drops permanent 403/400 errors and rethrows 429 rate limits', async () => {
  const actions = [];
  const post = async (action, data) => {
    if (action === 'claim') return [item];
    actions.push([action, data]);
  };
  for (const [code, reason] of [[403, 'blocked'], [400, 'chat_not_found']]) {
    const api = { sendMessage: async () => { throw Object.assign(new Error('err'), { code }); } };
    await deliver(post, api, new Map(), origin);
    assert.deepEqual(actions.pop(), ['drop', { messageId: item.messageId, chatId: item.chatId, reason }]);
  }
  const limited = { sendMessage: async () => { throw Object.assign(new Error('429'), { code: 429, retryAfter: 7 }); } };
  await assert.rejects(deliver(post, limited, new Map(), origin), err => err.code === 429 && err.retryAfter === 7);
});
