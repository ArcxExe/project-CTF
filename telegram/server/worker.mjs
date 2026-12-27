import { setTimeout as delay } from 'node:timers/promises';
import { telegramClient, pollOnce, deliverLocal, LocalError } from '../local-adapter.mjs';
import { deliver } from '../tgcloud/lib/chat.js';
import { publicStatus, candidate } from './settings.mjs';
import { transport } from './transport.mjs';

export function worker({ store, username, post, origin, makeTransport = transport }) {
  let config = store.read();
  let active;
  let updating = false;
  let offset;
  let pollingError = '', deliveryError = '';
  const cache = new Map();
  const receipts = {
    get: key => cache.get(key),
    set(key, value, { ttl }) {
      cache.set(key, value);
      delay(ttl * 1000, null, { ref: false }).then(() => cache.delete(key));
    },
  };
  function install(next) {
    if (next.token && next.username !== username) throw new LocalError('Проверьте имя бота в настройках сервера.');
    const lifetime = new AbortController();
    const client = next.token && !next.paused ? {
      lifetime, call: telegramClient(next.token, makeTransport(next.proxy, lifetime.signal)), id: next.id,
    } : undefined;
    active?.lifetime.abort();
    if (next.id !== config.id) { cache.clear(); offset = undefined; }
    active = client;
    config = next;
    pollingError = deliveryError = '';
  }
  install(config);

  function state() {
    return { ...publicStatus(config,username), warning: pollingError || deliveryError };
  }
  async function change(input) {
    if (updating) throw new LocalError('Дождитесь завершения проверки.');
    updating = true;
    try {
      const next = await candidate(config, input, username, makeTransport);
      if (input.action !== 'test') {
        store.write(next);
        install(next);
      }
      return state();
    } finally { updating = false; }
  }

  // Exactly one loop of each kind. A switch aborts the old long poll without creating competing getUpdates calls.
  async function loop(poll) {
    for (;;) {
      const client = active;
      if (!client || (!poll && pollingError)) { await delay(1000); continue; }
      try {
        if (poll) {
          const next = await pollOnce(client.call, post, client.id, offset);
          if (active === client) { offset = next; pollingError = ''; }
        } else {
          if (origin) await deliver(post, { sendMessage: data => client.call('sendMessage',data) }, receipts, origin);
          else await deliverLocal(post,client.call,receipts);
          if (active === client) deliveryError = '';
          await delay(3000);
        }
      } catch (err) {
        if (active !== client) continue;
        if (poll) pollingError = err instanceof LocalError ? err.message : 'Нет связи с Telegram. Проверьте прокси.';
        else deliveryError = 'Не удалось доставить уведомление. Проверьте платформу и прокси.';
        await delay(5000);
      }
    }
  }
  return { state, change, run: () => Promise.all([loop(true), loop(false)]) };
}
