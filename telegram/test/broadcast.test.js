import { test } from 'node:test';
import assert from 'node:assert/strict';
import { receive } from '../tgcloud/lib/chat.js';
import { broadcastCallback } from '../tgcloud/lib/broadcast.js';
import { pollOnce } from '../local-adapter.mjs';

const chat = { type: 'private', id: 42 };
const from = { id: 42 };
const bot = { id: 99, is_bot: true };
const id = 'ca2df295-8fc3-4d4a-a9a1-817aeea09f9c';
const target = 'g:' + id;
const query = data => ({ data, from, id: 'click', message: { chat, from: bot, message_id: 22 } });
const buttons = value => value.reply_markup.inline_keyboard.flat();

test('broadcast menu, group selection, reply and explicit confirmation stay within the linked chat', async () => {
  const log = [], sent = [];
  const post = async (path, data) => {
    assert.equal(path, 'broadcast');
    assert.equal(data.chatId, chat.id);
    log.push(data);
    if (data.action === 'menu') return [
      { key: 'all', count: 7, label: 'Студенты всех групп' },
      { key: target, count: 3, label: 'Группа 104' },
      { key: 'p:' + id + ':1', count: 2, label: '104 · Пара 1' },
    ];
    if (data.action === 'send') return { delivered: 3 };
    return { id, label: 'Группа 104', count: 3 };
  };
  const api = { sendMessage: x => sent.push(x), answerCallbackQuery: () => {}, editMessageReplyMarkup: () => {} };
  const menu = await receive({ chat, from, text: '/broadcast' }, post);
  assert.equal(buttons(menu)[0].callback_data, 'bc:select:all');
  assert.equal(buttons(menu)[2].text, 'По паре');
  await broadcastCallback(query(buttons(menu)[1].callback_data), post, api);
  assert.equal(buttons(sent[0])[0].text, 'Группа 104 · 3');
  await broadcastCallback(query(buttons(sent[0])[0].callback_data), post, api);
  assert.equal(log.at(-1).target, target);
  assert.ok(sent[1].reply_markup.force_reply);
  const preview = await receive({ chat, from, text: 'Встречаемся в 10:00',
    reply_to_message: { chat, from: bot, text: sent[1].text } }, post);
  assert.match(preview.text, /Группа 104 · получателей: 3/);
  assert.equal(log.at(-1).body, 'Встречаемся в 10:00');
  assert.ok(!log.some(x => x.action === 'send'));
  await broadcastCallback(query(buttons(preview)[0].callback_data), post, api);
  assert.deepEqual(log.at(-1), { chatId: chat.id, action: 'send', id });
  assert.match(sent.at(-1).text, /Получателей: 3/);
});

test('ignores other chats, forged senders and unrelated buttons', async () => {
  let calls = 0;
  const post = async () => { calls++; };
  const data = 'bc:send:' + id;
  await broadcastCallback({ ...query(data), from: { id: 51 } },post,{});
  await broadcastCallback({ ...query(data), message: { chat: { ...chat, type: 'group' } } },post,{});
  await broadcastCallback(query('other'),post,{});
  await receive({ chat: { ...chat, type: 'group' }, from, text: '/broadcast' },post);
  assert.equal(calls,0);
});

test('local polling acknowledges buttons and supports cancelling a preview', async () => {
  const methods = [], actions = [];
  const call = async (method, data) => {
    methods.push(method);
    if (method === 'getUpdates') {
      assert.ok(data.allowed_updates.includes('callback_query'));
      return [{ update_id: 20, callback_query: query('bc:cancel:' + id) }];
    }
    if (method === 'sendMessage') assert.match(data.text, /отменена/);
  };
  const offset = await pollOnce(call, async (_,data) => { actions.push(data.action); }, bot.id, 20);
  assert.equal(offset,21);
  assert.deepEqual(actions,['cancel']);
  assert.deepEqual(methods,['getUpdates','answerCallbackQuery','editMessageReplyMarkup','sendMessage']);
});
