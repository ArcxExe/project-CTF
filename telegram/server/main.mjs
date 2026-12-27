import { timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { LocalError, bridgeClient } from '../local-adapter.mjs';
import { worker } from './worker.mjs';
import { settingsFile } from './settings.mjs';

const { CHAT_BRIDGE_SECRET: secret, CHAT_BOT_USERNAME: username, CHAT_PLATFORM_URL: origin } = process.env;
if (process.env.CHAT_SERVER_BOT !== 'true' || !secret || !username) {
  console.log('Серверный бот не настроен.');
  // Stay idle in installations without Telegram (restart policy is unless-stopped).
  setInterval(() => {}, 3600000);
  await new Promise(() => {});
}
if (!/^[a-z0-9_]{2,29}bot$/i.test(username) || (origin && !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin))) {
  throw new Error('Проверьте CHAT_BOT_USERNAME и CHAT_PLATFORM_URL.');
}
let bot;
try {
  bot = worker({ store: settingsFile('/data/settings.bin', secret), username, origin,
    post: bridgeClient(secret, 'http://backend:8080') });
} catch {
  throw new Error('Не удалось загрузить настройки Telegram. Проверьте доступ к тому, имя бота и исходный ключ.');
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
      if (input.length > 4096) return res.writeHead(413).end();
    }
    res.end(JSON.stringify(await bot.change(JSON.parse(input))));
  } catch (err) {
    const error = err instanceof LocalError ? err.message : 'Проверка не пройдена. Проверьте прокси, его логин и пароль и доступ к Telegram.';
    res.end(JSON.stringify({ ...bot.state(), error }));
  }
});
server.listen(8787,'0.0.0.0');
await bot.run();
