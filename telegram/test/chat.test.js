import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deliver, deliverEvents, eventNotification, receive, notification } from '../tgcloud/lib/chat.js';
import { markdownToTelegramHtml } from '../tgcloud/lib/markdown.js';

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

  const classScheduled = eventNotification({
    id: 10, chatId: 99, type: 'CLASS_SCHEDULED', title: 'Назначена практика: SQLi', body: 'Практика №3 · 30 дек, 10:00–11:30', link: '/participant/schedule?session=s1',
  }, origin);
  assert.equal(classScheduled.text, '<b>🗓️ Назначена практика: SQLi</b>\n\nПрактика №3 · 30 дек, 10:00–11:30');
  assert.equal(classScheduled.reply_markup.inline_keyboard[0][0].text, 'Открыть расписание');
  assert.equal(classScheduled.reply_markup.inline_keyboard[0][0].url, origin + '/participant/schedule?session=s1');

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

test('markdownToTelegramHtml converts Markdown safely and preserves code and snake_case', () => {
  const input = [
    '# Заголовок',
    '**Жирный** *курсив* _ещё_ ~~зачёркнутый~~ `a < b & **no**`',
    'snake_case_var и CTF{flag_name}',
    '> Цитата 1',
    '> Цитата 2',
    '- пункт один',
    '- [x] готово',
    '- [ ] не готово',
    '[**Документация**](https://example.com/a_b?x=1&y=2)',
    '[опасно](javascript:alert(1))',
    '<script>alert(1)</script>',
    '```js',
    'const x = "**not bold**" && y < 3;',
    '```',
  ].join('\n');

  const html = markdownToTelegramHtml(input);
  assert.match(html, /<b>Заголовок<\/b>/);
  assert.match(html, /<b>Жирный<\/b> <i>курсив<\/i> <i>ещё<\/i> <s>зачёркнутый<\/s>/);
  assert.match(html, /<code>a &lt; b &amp; \*\*no\*\*<\/code>/);
  assert.match(html, /snake_case_var и CTF\{flag_name\}/);
  assert.match(html, /<blockquote>Цитата 1\nЦитата 2<\/blockquote>/);
  assert.match(html, /• пункт один/);
  assert.match(html, /☑ готово/);
  assert.match(html, /☐ не готово/);
  assert.match(html, /<a href="https:\/\/example\.com\/a_b\?x=1&amp;y=2"><b>Документация<\/b><\/a>/);
  assert.doesNotMatch(html, /javascript:/);
  assert.match(html, /опасно/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /<pre><code class="language-js">const x = "\*\*not bold\*\*" &amp;&amp; y &lt; 3;<\/code><\/pre>/);
});

test('chat notification renders Markdown as HTML, escapes metadata, and falls back to plain text on overflow or 400', async () => {
  const mdMsg = notification({
    messageId: 12, chatId: 99, fromTeacher: true, broadcast: false,
    authorName: 'Иван <A>', body: '**Привет**, смотри `ls -la` и [ссылку](https://example.com)',
  }, origin);
  assert.equal(mdMsg.parse_mode, 'HTML');
  assert.match(mdMsg.text, /Иван &lt;A&gt;\n\n<b>Привет<\/b>, смотри <code>ls -la<\/code> и <a href="https:\/\/example\.com">ссылку<\/a>/);

  // Overflowing HTML (>4096 chars from escaped entities) falls back cleanly to plain text
  const hugeBody = '<'.repeat(1200);
  const overflow = notification({
    messageId: 13, chatId: 99, fromTeacher: true, broadcast: false,
    authorName: 'Иван', body: hugeBody,
  }, origin);
  assert.equal(overflow.parse_mode, undefined);
  assert.ok(overflow.text.length <= 3800);

  // Parse entity error retries without parse_mode while keeping reply_markup
  const sent = [];
  const apiParseFallback = {
    sendMessage: async data => {
      sent.push(data);
      if (data.parse_mode) {
        throw Object.assign(new Error("Bad Request: can't parse entities"), { code: 400, permanentRecipient: false });
      }
      return { message_id: 77 };
    },
  };
  const post = async action => action === 'claim'
    ? [{ ...item, body: '**bold** text' }]
    : undefined;
  await deliver(post, apiParseFallback, new Map(), origin);
  assert.equal(sent.length, 2);
  assert.equal(sent[0].parse_mode, 'HTML');
  assert.equal(sent[1].parse_mode, undefined);
  assert.ok(sent[1].reply_markup);
  assert.match(sent[1].text, /\*\*bold\*\* text/);

  // Combined button + parse error retries cleanly to bare plain text
  const sentBoth = [];
  const apiBothFail = {
    sendMessage: async data => {
      sentBoth.push(data);
      if (data.parse_mode || data.reply_markup) {
        throw Object.assign(new Error('Bad Request: invalid'), { code: 400, permanentRecipient: false });
      }
      return { message_id: 88 };
    },
  };
  await deliver(post, apiBothFail, new Map(), origin);
  assert.equal(sentBoth.length, 3);
  assert.equal(sentBoth[2].parse_mode, undefined);
  assert.equal(sentBoth[2].reply_markup, undefined);
});
