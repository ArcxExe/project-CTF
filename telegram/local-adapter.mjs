import { setTimeout as delay } from 'node:timers/promises';
import { receive, deliver } from './tgcloud/lib/chat.js';
import { broadcastCallback, sendResponse } from './tgcloud/lib/broadcast.js';

export class LocalError extends Error {}

// Never print a fetch error or a Telegram response. Both can contain secrets.
export function telegramClient(token, send = fetch) {
  if (!/^\d+:[A-Za-z0-9_-]{25,}$/.test(token)) {
    throw new LocalError('Нужен токен Bot API из BotFather, проверьте формат.');
  }
  return async (method, data = {}) => {
    let result;
    try {
      const response = await send('https://api.telegram.org/bot' + token + '/' + method, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data), redirect: 'error', signal: AbortSignal.timeout(40000),
      });
      result = await response.json();
    } catch {
      throw new Error('Telegram недоступен');
    }
    if (result.error_code === 401 || result.error_code === 404) throw new LocalError('Telegram отклонил токен.');
    if (result.error_code === 409) throw new LocalError('Бот уже подключён к webhook или запущен в другом процессе.');
    if (!result.ok) throw new Error('Ошибка Telegram');
    return result.result;
  };
}

export function platformClient(key, port = '3000', send = fetch) {
  if (!/^\d{1,5}$/.test(port) || !/^[a-zA-Z0-9_-]{32,128}$/.test(key ?? '')) {
    throw new LocalError('Проверьте номер порта и локальный ключ платформы.');
  }
  return bridgeClient(key, 'http://127.0.0.1:' + port, send);
}

export function bridgeClient(key, origin, send = fetch) {
  return async (action, data = {}) => {
    const request = () => send(origin + '/api/messages/bridge/' + action, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Chat-Key': key },
      body: JSON.stringify(data), redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    // A reply is deduplicated by (telegram_chat, telegram_message) on the platform.
    // Retrying a menu action or a one-time link could consume the wrong state.
    let response;
    if (action === 'reply') {
      for (let attempt = 0; ; attempt++) {
        try {
          response = await request();
          if (attempt === 2 || ![502, 503, 504].includes(response.status)) break;
          await response.body?.cancel();
        } catch (error) {
          if (attempt === 2) throw error;
        }
        await delay(500 * (attempt + 1));
      }
    } else response = await request();
    if (action === 'claim' && response.status === 403) {
      throw new LocalError('Платформа отклонила ключ. Проверьте настройки Docker Compose.');
    }
    if (!response.ok) throw new Error('Ошибка платформы');
    if (action === 'claim' || action === 'broadcast') return response.json();
  };
}

export async function verifyBot(call, username) {
  const me = await call('getMe');
  if (me.username?.toLowerCase() !== username.toLowerCase()) {
    throw new LocalError('Этот токен принадлежит другому боту.');
  }
  if ((await call('getWebhookInfo')).url) {
    throw new LocalError('У бота активен webhook. Отключите его перед запуском через getUpdates.');
  }
  return me.id;
}

export async function pollOnce(call, post, botId, offset) {
  const api = {
    sendMessage: data => call('sendMessage', data),
    answerCallbackQuery: data => call('answerCallbackQuery', data),
    editMessageReplyMarkup: data => call('editMessageReplyMarkup', data),
  };
  const updates = await call('getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'callback_query'] });
  for (const { update_id, message, callback_query: query } of updates) {
    try {
      if (query?.message?.from?.id === botId) {
        await broadcastCallback(query, post, api);
      } else if (message && (!message.reply_to_message || message.reply_to_message.from?.id === botId)) {
        await sendResponse(api, message.chat.id, await receive(message, post));
      }
    } catch (error) {
      if (error instanceof LocalError) throw error;
      console.warn('Не удалось отправить подтверждение в Telegram. Проверьте результат на платформе.');
    }
    offset = update_id + 1;
  }
  return offset;
}

export async function deliverLocal(post, call, receipts) {
  // A phone's localhost is the phone itself. Keep replies, omit web buttons in local mode.
  const api = { sendMessage: ({ reply_markup, ...notification }) => call('sendMessage', notification) };
  await deliver(post, api, receipts, '');
}

export async function run(call, post, botId, report) {
  let offset;
  const cache = new Map();
  const receipts = {
    get: key => cache.get(key),
    set(key, value, { ttl }) {
      cache.set(key, value);
      delay(ttl * 1000, null, { ref: false }).then(() => cache.delete(key));
    },
  };
  async function repeat(action, warning, interval) {
    let failed = false;
    for (;;) {
      try {
        await action();
        if (failed) report('Связь восстановлена.');
        failed = false;
        if (interval) await delay(interval);
      } catch (error) {
        if (error instanceof LocalError) throw error;
        if (!failed) report(warning);
        failed = true;
        await delay(5000);
      }
    }
  }
  await Promise.all([
    repeat(async () => { offset = await pollOnce(call, post, botId, offset); },
      'Telegram недоступен. Повтор через 5 секунд.', 0),
    repeat(() => deliverLocal(post, call, receipts),
      'Ошибка доставки. Проверьте платформу и доступ к Telegram.', 3000),
  ]);
}
