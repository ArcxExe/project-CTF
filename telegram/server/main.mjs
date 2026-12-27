import { timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { isIPv4 } from 'node:net';
import ipaddr from 'ipaddr.js';
import { LocalError, bridgeClient } from '../local-adapter.mjs';
import { worker } from './worker.mjs';
import { settingsFile } from './settings.mjs';

export function parsePlatformOrigin(raw) {
  if (!raw) return '';
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.includes(':')) {
    return null;
  }
  if (isIPv4(host)) {
    if (ipaddr.parse(host).range() !== 'unicast') return null;
  } else if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/i.test(host)) {
    return null;
  }
  return url.origin;
}

const { CHAT_BRIDGE_SECRET: secret, CHAT_BOT_USERNAME: username, CHAT_PLATFORM_URL: rawOrigin } = process.env;
if (process.env.CHAT_SERVER_BOT !== 'true' || !secret || !username) {
  console.log('Серверный бот не настроен.');
  // Stay idle in installations without Telegram (restart policy is unless-stopped).
  const idle = setInterval(() => {}, 3600000);
  const shutdown = () => {
    clearInterval(idle);
    process.exit(0);
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
  await new Promise(() => {});
}
const origin = parsePlatformOrigin(rawOrigin);
if (!/^[a-z0-9_]{2,29}bot$/i.test(username) || origin === null) {
  throw new Error('Проверьте CHAT_BOT_USERNAME и CHAT_PLATFORM_URL.');
}
let bot;
try {
  bot = worker({ store: settingsFile('/data/settings.bin', secret), username, origin,
    post: bridgeClient(secret, 'http://backend:8080') });
} catch (err) {
  throw new Error(err instanceof LocalError
    ? err.message
    : 'Не удалось загрузить настройки Telegram. Проверьте доступ к тому, имя бота и исходный ключ.');
}

// Private Compose network only, no published ports. Never log request bodies or upstream errors.
const expected = Buffer.from(secret);
const server = createServer(async (req,res) => {
  const key = Buffer.from(String(req.headers['x-chat-key'] ?? ''));
  if (req.url !== '/settings' || key.length !== expected.length || !timingSafeEqual(key,expected)) {
    res.writeHead(403).end();
    return;
  }
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type','application/json');
  try {
    if (req.method === 'GET') return res.end(JSON.stringify(bot.state()));
    if (req.method !== 'PUT') return res.writeHead(405).end();
    req.setEncoding('utf8');
    let input = '';
    for await (const data of req) {
      input += data;
      if (input.length > 4096) {
        res.writeHead(413).end();
        req.destroy();
        return;
      }
    }
    let parsed;
    try { parsed = JSON.parse(input); } catch {
      throw new LocalError('Некорректный формат запроса.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new LocalError('Некорректный формат запроса.');
    }
    res.end(JSON.stringify(await bot.change(parsed)));
  } catch (err) {
    const error = err instanceof LocalError ? err.message : 'Проверка не пройдена. Проверьте прокси, его логин и пароль и доступ к Telegram.';
    res.end(JSON.stringify({ ...bot.state(), error }));
  }
});

let shuttingDown = false;
const shutdown = async () => {
  if (shuttingDown) return;
  shuttingDown = true;
  const forceExit = setTimeout(() => process.exit(0), 8000);
  forceExit.unref();
  server.close();
  server.closeIdleConnections?.();
  await bot.stop();
  process.exit(0);
};
process.once('SIGTERM', () => { void shutdown(); });
process.once('SIGINT', () => { void shutdown(); });

server.listen(8787,'0.0.0.0');
await bot.run();
