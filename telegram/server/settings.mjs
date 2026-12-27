import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { BRIDGE_SECRET_PATTERN, LocalError, telegramClient, inspectBot } from '../local-adapter.mjs';
import { parsePlatformOrigin, proxySettings, transport } from './transport.mjs';

export function settingsFile(file, secret) {
  if (!BRIDGE_SECRET_PATTERN.test(secret ?? '')) throw new LocalError('Проверьте CHAT_BRIDGE_SECRET.');
  const key = hkdfSync('sha256', secret, '', 'ctf/telegram/settings/v1', 32);
  return {
    read() {
      let raw;
      try { raw = readFileSync(file); }
      catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
      const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0,12));
      decipher.setAuthTag(raw.subarray(12,28));
      return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8'));
    },
    write(data) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, nonce);
      const ciphertext = Buffer.concat([cipher.update(JSON.stringify(data)), cipher.final()]);
      writeFileSync(file + '.tmp', Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]), { mode: 0o600, flush: true });
      renameSync(file + '.tmp', file);
    },
  };
}

export function publicStatus(config, pinnedUsername = '', defaultOrigin = '') {
  const { type, ip, port, serverName, login } = config.proxy ?? {};
  return {
    username: pinnedUsername || config.username || '',
    usernamePinned: !!pinnedUsername,
    direct: !!config.direct,
    proxy: config.proxy ? { type, ip, port, serverName, authenticated: !!login } : null,
    platformUrl: config.platformUrl || defaultOrigin || '',
    connected: !!config.token,
    paused: !!config.paused,
  };
}

// Test the proposed settings before replacing the working ones. The browser cannot supply a destination URL.
export async function candidate(current, input, pinnedUsername = '', makeTransport = transport) {
  const next = { ...current };
  if (input.action === 'disconnect') {
    return { proxy: current.proxy ?? null, direct: !!current.direct, platformUrl: current.platformUrl ?? '' };
  }
  if (input.action === 'pause' && current.token) return { ...next, paused: true };
  if (input.action === 'platform') {
    if (input.platformUrl !== undefined && input.platformUrl !== null && typeof input.platformUrl !== 'string') {
      throw new LocalError('Укажите корректный публичный HTTPS-адрес сайта без пути и параметров.');
    }
    const parsed = parsePlatformOrigin(String(input.platformUrl ?? '').trim());
    if (parsed === null) {
      throw new LocalError('Укажите корректный публичный HTTPS-адрес сайта без пути и параметров.');
    }
    next.platformUrl = parsed;
    return next;
  }
  if (input.action === 'proxy') {
    next.proxy = proxySettings(input);
    next.direct = false;
  } else if (input.action === 'direct') {
    next.direct = true;
    next.proxy = null;
  } else if (input.action === 'connect') {
    if (typeof input.token !== 'string' || !input.token.trim()) throw new LocalError('Введите токен Bot API.');
    next.token = input.token.trim();
    next.paused = false;
  } else if (input.action === 'resume' && current.token) {
    next.paused = false;
  } else if (input.action !== 'test') {
    throw new LocalError('Неизвестное действие.');
  }
  if (!next.direct && !next.proxy) {
    throw new LocalError('Сначала выберите прямое подключение или настройте прокси.');
  }
  const send = makeTransport(next.direct ? { direct: true } : next.proxy, undefined, true);
  if (next.token) {
    const info = await inspectBot(telegramClient(next.token, send), pinnedUsername);
    if (current.id && current.id !== info.id) throw new LocalError('Токен принадлежит другому боту.');
    next.id = info.id;
    next.username = pinnedUsername || info.username;
  } else {
    const result = await send('https://api.telegram.org/');
    if (result.status < 200 || result.status >= 400) {
      throw new LocalError(next.direct
        ? 'Telegram недоступен при прямом подключении.'
        : 'Telegram недоступен через этот прокси.');
    }
    if (pinnedUsername) next.username = pinnedUsername;
  }
  return next;
}
