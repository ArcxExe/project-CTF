import { writeFileSync } from 'node:fs';

const { CHAT_PLATFORM_URL, CHAT_BRIDGE_SECRET } = process.env;
const url = new URL(CHAT_PLATFORM_URL);
if (url.protocol !== 'https:' || url.origin !== CHAT_PLATFORM_URL.replace(/\/$/, '')) {
  throw new Error('CHAT_PLATFORM_URL должен содержать только HTTPS-адрес сайта');
}
if (!/^[A-Za-z0-9_-]{32,128}$/.test(CHAT_BRIDGE_SECRET ?? '')) {
  throw new Error('Задайте CHAT_BRIDGE_SECRET из 32–128 символов Base64URL');
}
writeFileSync(new URL('./tgcloud/lib/config.js', import.meta.url),
  'export const origin = ' + JSON.stringify(url.origin) + ';\nexport const key = ' +
  JSON.stringify(CHAT_BRIDGE_SECRET) + ';\n', { mode: 0o600 });
