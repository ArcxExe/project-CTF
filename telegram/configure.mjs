import { writeFileSync } from 'node:fs';
import { BRIDGE_SECRET_PATTERN } from './local-adapter.mjs';

const { CHAT_PLATFORM_URL, CHAT_BRIDGE_SECRET } = process.env;
if (!CHAT_PLATFORM_URL) {
  throw new Error('Задайте CHAT_PLATFORM_URL с HTTPS-адресом сайта');
}
let url;
try { url = new URL(CHAT_PLATFORM_URL); } catch {
  throw new Error('CHAT_PLATFORM_URL должен содержать корректный HTTPS-адрес сайта');
}
if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
  throw new Error('CHAT_PLATFORM_URL должен содержать только HTTPS-адрес сайта');
}
if (!BRIDGE_SECRET_PATTERN.test(CHAT_BRIDGE_SECRET ?? '')) {
  throw new Error('Задайте CHAT_BRIDGE_SECRET длиной 32–128 символов');
}
writeFileSync(new URL('./tgcloud/lib/config.js', import.meta.url),
  'export const origin = ' + JSON.stringify(url.origin) + ';\nexport const key = ' +
  JSON.stringify(CHAT_BRIDGE_SECRET) + ';\n', { mode: 0o600 });
