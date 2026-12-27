import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const username = process.argv[2]?.replace(/^@/, '');
if (!username || !/^[a-z0-9_]{2,29}bot$/i.test(username)) {
  throw new Error('Укажите имя тестового бота, например node telegram/setup-local.mjs @MyTestBot');
}
const file = new URL('../.env.chat-local', import.meta.url);
const settings = [
  'CHAT_BOT_USERNAME=' + username,
  'CHAT_BRIDGE_SECRET=' + randomBytes(32).toString('base64url'),
];
writeFileSync(file, settings.join('\n') + '\n', { flag: 'wx', mode: 0o600 });
console.log('Созданы локальные настройки .env.chat-local для @' + username);
