import { setTimeout as delay } from 'node:timers/promises';
import { createReceiptCache, telegramClient, pollOnce, deliverLocal, LocalError, TelegramApiError } from '../local-adapter.mjs';
import { deliver, deliverEvents } from '../tgcloud/lib/chat.js';
import { publicStatus, candidate } from './settings.mjs';
import { transport } from './transport.mjs';

export function worker({ store, username = '', post, origin = '', makeTransport = transport }) {
  let config = store.read();
  let active;
  let updating = false;
  let stopped = false;
  let runPromise;
  const stopController = new AbortController();
  let offset;
  let pollingError = '', fatalPollingError = '', deliveryError = '';
  const receipts = createReceiptCache();

  const sleep = ms => delay(ms, null, { signal: stopController.signal }).catch(() => {});

  function install(next, startup = false) {
    if (username && next.token && next.username?.toLowerCase() !== username.toLowerCase()) {
      if (startup) {
        active?.lifetime.abort();
        active = undefined;
        config = { ...next, paused: true };
        pollingError = fatalPollingError = 'Имя бота в настройках сервера изменилось. Удалите старый токен или подключите новый.';
        deliveryError = '';
        return;
      }
      throw new LocalError('Проверьте имя бота в настройках сервера.');
    }
    const lifetime = new AbortController();
    const client = next.token && !next.paused && (next.direct || next.proxy) ? {
      lifetime,
      call: telegramClient(next.token, makeTransport(next.direct ? { direct: true } : next.proxy, lifetime.signal)),
      id: next.id,
    } : undefined;
    active?.lifetime.abort();
    if (next.id !== config.id) { receipts.clear(); offset = undefined; }
    active = client;
    config = next;
    pollingError = fatalPollingError = deliveryError = '';
  }
  install(config, true);

  function state() {
    return { ...publicStatus(config, username, origin), warning: fatalPollingError || pollingError || deliveryError };
  }
  async function change(input) {
    if (updating) throw new LocalError('Дождитесь завершения проверки.');
    updating = true;
    try {
      const next = await candidate(config, input, username, makeTransport);
      if (input.action !== 'test') {
        store.write(next);
        install(next, false);
      }
      return state();
    } finally { updating = false; }
  }

  // Exactly one loop of each kind. A switch aborts the old long poll without creating competing getUpdates calls.
  async function loop(poll) {
    while (!stopped) {
      const client = active;
      if (!client || (!poll && fatalPollingError)) { await sleep(1000); continue; }
      try {
        if (poll) {
          const next = await pollOnce(client.call, post, client.id, offset, val => {
            if (active === client) offset = val;
          });
          if (active === client) {
            offset = next;
            pollingError = '';
            fatalPollingError = '';
          }
        } else {
          const effectiveOrigin = config.platformUrl || origin;
          const sendApi = { sendMessage: data => client.call('sendMessage', data) };
          if (effectiveOrigin) {
            await deliver(post, sendApi, receipts, effectiveOrigin);
            await deliverEvents(post, sendApi, receipts, effectiveOrigin);
          } else {
            await deliverLocal(post, client.call, receipts);
            await deliverEvents(post, sendApi, receipts, '');
          }
          if (active === client) deliveryError = '';
          await sleep(3000);
        }
      } catch (err) {
        if (stopped || active !== client) continue;
        if (poll) {
          if (err instanceof LocalError) {
            fatalPollingError = err.message;
            pollingError = err.message;
          } else {
            pollingError = 'Нет связи с Telegram. Проверьте прокси.';
          }
        } else {
          deliveryError = err instanceof LocalError
            ? err.message
            : 'Не удалось доставить уведомление. Проверьте платформу и прокси.';
        }
        const waitMs = err instanceof TelegramApiError && err.code === 429
          ? Math.min(Math.max(err.retryAfter || 5, 1), 300) * 1000
          : 5000;
        await sleep(waitMs);
      }
    }
  }

  function run() {
    if (!runPromise) {
      runPromise = Promise.all([loop(true), loop(false)]);
    }
    return runPromise;
  }

  async function stop() {
    stopped = true;
    stopController.abort();
    active?.lifetime.abort();
    if (runPromise) await runPromise;
  }

  return { state, change, run, stop };
}
