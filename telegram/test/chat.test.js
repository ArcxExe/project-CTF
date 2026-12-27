import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deliver, deliverEvents, eventNotification, receive, notification } from '../tgcloud/lib/chat.js';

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
    const api = { sendMessage: async () => { throw Object.assign(new Error('err'), { code, permanentRecipient: true }); } };
    await deliver(post, api, new Map(), origin);
    assert.deepEqual(actions.pop(), ['drop', { messageId: item.messageId, chatId: item.chatId, reason }]);
  }
  const limited = { sendMessage: async () => { throw Object.assign(new Error('429'), { code: 429, retryAfter: 7 }); } };
  await assert.rejects(deliver(post, limited, new Map(), origin), err => err.code === 429 && err.retryAfter === 7);
});

test('teacher reply, broadcast and event notifications format cleanly and fallback without buttons on 400', async () => {
  const teacherReply = notification({
    messageId: 7, chatId: 99, fromTeacher: true, broadcast: false, authorName: 'Иван Сергеевич', body: 'Зачтено!',
  }, origin);
  assert.match(teacherReply.text, /Ответ преподавателя\n\nИван Сергеевич\n\nЗачтено!/);
  assert.equal(teacherReply.reply_markup.inline_keyboard[0][0].url, origin + '/participant/messages');

  const broadcastMsg = notification({
    messageId: 8, chatId: 99, fromTeacher: true, broadcast: true, authorName: 'Анна', body: 'Пара перенесена',
  }, '');
  assert.match(broadcastMsg.text, /Объявление от преподавателя/);
  assert.equal(broadcastMsg.reply_markup, undefined);

  const event = eventNotification({
    id: 1, chatId: 99, type: 'LAB_UPDATED', title: 'ЛР 1 проверена <ok>', body: 'Зачтено & 14 из 15', link: '/participant/rating?tab=labs',
  }, origin);
  assert.equal(event.parse_mode, 'HTML');
  assert.equal(event.text, '<b>🧪 ЛР 1 проверена &lt;ok&gt;</b>\n\nЗачтено &amp; 14 из 15');
  assert.equal(event.reply_markup.inline_keyboard[0][0].text, 'Открыть лабораторные');
  assert.equal(event.reply_markup.inline_keyboard[0][0].url, origin + '/participant/rating?tab=labs');

  const testOpened = eventNotification({
    id: 3, chatId: 99, type: 'TEST_OPENED', title: 'Открыт тест: КТ-2', body: 'Лимит 45 мин', link: '/participant/test/t1',
  }, origin);
  assert.equal(testOpened.text, '<b>📝 Открыт тест: КТ-2</b>\n\nЛимит 45 мин');
  assert.equal(testOpened.reply_markup.inline_keyboard[0][0].text, 'Перейти к тесту');

  const quizReviewed = eventNotification({
    id: 4, chatId: 99, type: 'QUIZ_REVIEWED', title: 'Тест проверен: КТ-2', body: '22 из 25', link: '/participant/test/t1',
  }, origin);
  assert.equal(quizReviewed.text, '<b>✅ Тест проверен: КТ-2</b>\n\n22 из 25');
  assert.equal(quizReviewed.reply_markup.inline_keyboard[0][0].text, 'Посмотреть разбор');

  const ctfSoon = eventNotification({
    id: 5, chatId: 99, type: 'COMPETITION_STARTING_SOON', title: 'Через 1 час старт CTF', body: 'Начало: 18:00', link: '/participant/competitions/c1',
  }, origin);
  assert.equal(ctfSoon.text, '<b>⏰ Через 1 час старт CTF</b>\n\nНачало: 18:00');
  assert.equal(ctfSoon.reply_markup.inline_keyboard[0][0].text, 'Открыть соревнование');

  const ktEvent = eventNotification({
    id: 6, chatId: 99, type: 'KT_SCORE_UPDATED', title: 'КТ1: 18 → 21', body: '', link: '/participant/profile',
  }, origin);
  assert.equal(ktEvent.text, '<b>📊 КТ1: 18 → 21</b>');
  assert.equal(ktEvent.reply_markup.inline_keyboard[0][0].text, 'Открыть профиль');

  // Non-recipient 400 (e.g. BUTTON_URL_INVALID) retries once without reply_markup
  const payloads = [];
  const api = {
    sendMessage: async data => {
      payloads.push(data);
      if (data.reply_markup) throw Object.assign(new Error('400'), { code: 400, permanentRecipient: false });
      return { message_id: 55 };
    },
  };
  const actions = [];
  const post = async (action, data) => {
    if (action === 'claim-events') {
      return [{ id: 1, chatId: 99, type: 'COMPETITION_OPENED', title: 'CTF открыт', body: 'Старт!', link: '/participant/ctf' }];
    }
    actions.push([action, data]);
  };
  const deliveredCount = await deliverEvents(post, api, new Map(), origin);
  assert.equal(deliveredCount, 1);
  assert.equal(payloads.length, 2);
  assert.ok(payloads[0].reply_markup);
  assert.equal(payloads[1].reply_markup, undefined);
  assert.deepEqual(actions, [['ack-event', { id: 1, chatId: 99 }]]);

  const examEvent = eventNotification({
    id: 2, chatId: 99, type: 'EXAM_GRADE_UPDATED', title: 'Оценка за экзамен: 5', body: 'Обновлено', link: '/participant/profile',
  }, origin);
  assert.equal(examEvent.text, '<b>🎓 Оценка за экзамен: 5</b>\n\nОбновлено');

  const wrappedEvent = eventNotification({
    id: 7, chatId: 42, type: 'WRAPPED_SUMMARY', title: 'Итоги семестра — Осень 2026', body: '<b>test</b>', link: '/participant/wrapped',
  }, origin);
  assert.equal(wrappedEvent.parse_mode, 'HTML');
  assert.equal(wrappedEvent.text, '<b>✨ Итоги семестра — Осень 2026</b>\n\n&lt;b&gt;test&lt;/b&gt;');
  assert.equal(wrappedEvent.reply_markup.inline_keyboard[0][0].text, 'Открыть итоги семестра');
  assert.equal(wrappedEvent.reply_markup.inline_keyboard[0][0].url, origin + '/participant/wrapped');
});
