import { setTimeout as delay } from 'node:timers/promises';
import { receive, deliver, deliverEvents } from './tgcloud/lib/chat.js';
import { broadcastCallback, sendResponse } from './tgcloud/lib/broadcast.js';

export class LocalError extends Error {}

export class TelegramApiError extends Error {
  constructor(message, code, retryAfter = 0, permanentRecipient = false) {
    super(message);
    this.code = code;
    this.retryAfter = retryAfter;
    this.permanentRecipient = permanentRecipient;
  }
}

export const BRIDGE_SECRET_PATTERN = /^[A-Za-z0-9_+=/.-]{32,128}$/;

export function createReceiptCache(maxSize = 5000) {
  const entries = new Map();
  function sweep(now) {
    for (const [k, entry] of entries) {
      if (entry.expiresAt <= now) entries.delete(k);
    }
  }
  return {
    get(key) {
      const now = Date.now();
      const entry = entries.get(key);
      if (!entry) return undefined;
      if (entry.expiresAt <= now) {
        entries.delete(key);
        return undefined;
      }
      return entry.value;
    },
    set(key, value, { ttl = 90000 } = {}) {
      const now = Date.now();
      if (entries.size >= maxSize) {
        sweep(now);
      }
      while (entries.size >= maxSize) {
        const oldestKey = entries.keys().next().value;
        if (oldestKey === undefined) break;
        entries.delete(oldestKey);
      }
      entries.set(key, { value, expiresAt: now + ttl * 1000 });
    },
    clear() {
      entries.clear();
    },
    get size() {
      return entries.size;
    },
  };
}

// Never print a fetch error or a Telegram response. Both can contain secrets.
export function telegramClient(token, send = fetch) {
  if (!/^\d+:[A-Za-z0-9_-]{25,}$/.test(token)) {
    throw new LocalError('Нужен токен Bot API из BotFather, проверьте формат.');
  }
  return async (method, data = {}) => {
    let result;
    try {
      const options = {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data), redirect: 'error',
      };
      if (send === fetch) options.signal = AbortSignal.timeout(40000);
      const response = await send('https://api.telegram.org/bot' + token + '/' + method, options);
      result = await response.json();
    } catch {
      throw new Error('Telegram недоступен');
    }
    if (result.error_code === 401 || result.error_code === 404) throw new LocalError('Telegram отклонил токен.');
    if (result.error_code === 409) throw new LocalError('Бот уже подключён к webhook или запущен в другом процессе.');
    if (result.error_code === 429) {
      throw new TelegramApiError('Превышен лимит запросов Telegram.', 429, Number(result.parameters?.retry_after) || 5);
    }
    if (result.error_code === 403) {
      throw new TelegramApiError('Telegram отклонил доставку сообщения.', 403, 0, true);
    }
    if (result.error_code === 400) {
      const permanent = /chat not found|user is deactivated|chat_id is empty|bot can't initiate conversation/i
        .test(String(result.description ?? ''));
      throw new TelegramApiError('Telegram отклонил доставку сообщения.', 400, 0, permanent);
    }
    if (!result.ok) throw new TelegramApiError('Ошибка Telegram', result.error_code);
    return result.result;
  };
}

export function platformClient(key, port = '3000', send = fetch) {
  if (!/^\d{1,5}$/.test(port) || !BRIDGE_SECRET_PATTERN.test(key ?? '')) {
    throw new LocalError('Проверьте номер порта и локальный ключ платформы.');
  }
  return bridgeClient(key, 'http://127.0.0.1:' + port, send);
}

const RETRYABLE_ACTIONS = new Set(['reply', 'ack', 'ack-event', 'drop', 'drop-event']);
const MESSAGE_ERROR_ACTIONS = new Set(['reply', 'start', 'broadcast']);

async function readSafePlatformMessage(response) {
  try {
    const contentType = response.headers?.get?.('content-type') ?? '';
    if (!contentType.includes('json')) {
      await response.body?.cancel().catch(() => {});
      return '';
    }
    const payload = await response.json();
    const message = typeof payload?.message === 'string' ? payload.message.trim() : '';
    if (!message || message.length > 300) return '';
    return message;
  } catch {
    return '';
  }
}

export function bridgeClient(key, origin, send = fetch) {
  return async (action, data = {}) => {
    const request = () => send(origin + '/api/messages/bridge/' + action, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Chat-Key': key },
      body: JSON.stringify(data), redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    // Retry idempotent reply/ack/drop actions on transient network/502-504 errors.
    let response;
    if (RETRYABLE_ACTIONS.has(action)) {
      for (let attempt = 0; ; attempt++) {
        try {
          response = await request();
          if (attempt === 2 || ![502, 503, 504].includes(response.status)) break;
          await response.body?.cancel().catch(() => {});
        } catch (error) {
          if (attempt === 2) throw error;
        }
        await delay(500 * (attempt + 1));
      }
    } else response = await request();
    if (action === 'claim' && response.status === 403) {
      await response.body?.cancel().catch(() => {});
      throw new LocalError('Платформа отклонила ключ. Проверьте настройки Docker Compose.');
    }
    if (action === 'reply' && response.status === 429) {
      await response.body?.cancel().catch(() => {});
      throw new LocalError('Слишком много сообщений. Подождите минуту.');
    }
    if (!response.ok) {
      if (MESSAGE_ERROR_ACTIONS.has(action) && [400, 403, 409].includes(response.status)) {
        const message = await readSafePlatformMessage(response);
        if (message) throw new LocalError(message);
      } else {
        await response.body?.cancel().catch(() => {});
      }
      throw new Error('Ошибка платформы');
    }
    if (action === 'claim' || action === 'claim-events' || action === 'broadcast' || action === 'status') {
      return response.json();
    }
    await response.body?.cancel().catch(() => {});
  };
}

export async function inspectBot(call, username = '') {
  const me = await call('getMe');
  if (username && me.username?.toLowerCase() !== username.toLowerCase()) {
    throw new LocalError('Этот токен принадлежит другому боту.');
  }
  if (!me.username || !/^[a-z0-9_]{2,29}bot$/i.test(me.username)) {
    throw new LocalError('Telegram не вернул корректное имя бота.');
  }
  if ((await call('getWebhookInfo')).url) {
    throw new LocalError('У бота активен webhook. Отключите его перед запуском через getUpdates.');
  }
  return { id: me.id, username: me.username };
}

export async function verifyBot(call, username) {
  return (await inspectBot(call, username)).id;
}

export async function pollOnce(call, post, botId, offset, onOffset) {
  const api = {
    sendMessage: data => call('sendMessage', data),
    answerCallbackQuery: data => call('answerCallbackQuery', data),
    editMessageReplyMarkup: data => call('editMessageReplyMarkup', data),
  };
  const updates = await call('getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'callback_query'] });
  for (const { update_id, message, callback_query: query } of updates) {
    let shouldAdvance = true;
    try {
      if (query?.message?.from?.id === botId) {
        await broadcastCallback(query, post, api);
      } else if (message && (!message.reply_to_message || message.reply_to_message.from?.id === botId)) {
        await sendResponse(api, message.chat.id, await receive(message, post));
      }
    } catch (error) {
      if (error instanceof LocalError) throw error;
      if (error instanceof TelegramApiError && error.permanentRecipient) {
        shouldAdvance = true;
      } else {
        shouldAdvance = false;
        console.warn('Не удалось отправить подтверждение в Telegram. Повторим при следующем опросе.');
      }
    }
    if (!shouldAdvance) break;
    offset = update_id + 1;
    onOffset?.(offset);
  }
  return offset;
}

export async function deliverLocal(post, call, receipts) {
  // A phone's localhost is the phone itself. Keep replies, omit web buttons in local mode.
  const api = { sendMessage: ({ reply_markup, ...notification }) => call('sendMessage', notification) };
  return deliver(post, api, receipts, '');
}

export async function deliverEventsLocal(post, call, receipts) {
  const api = { sendMessage: ({ reply_markup, ...notification }) => call('sendMessage', notification) };
  return deliverEvents(post, api, receipts, '');
}

export async function run(call, post, botId, report) {
  let offset;
  const receipts = createReceiptCache();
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
        const waitMs = error instanceof TelegramApiError && error.code === 429
          ? Math.min(Math.max(error.retryAfter || 5, 1), 300) * 1000
          : 5000;
        await delay(waitMs);
      }
    }
  }
  await Promise.all([
    repeat(async () => {
      offset = await pollOnce(call, post, botId, offset, next => { offset = next; });
    }, 'Telegram недоступен. Повтор через 5 секунд.', 0),
    repeat(async () => {
      await deliverLocal(post, call, receipts);
      await deliverEventsLocal(post, call, receipts);
    }, 'Ошибка доставки. Проверьте платформу и доступ к Telegram.', 1000),
  ]);
}
