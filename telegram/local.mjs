import { readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { LocalError, platformClient, telegramClient, verifyBot, run } from './local-adapter.mjs';
import { promptToken } from './prompt.mjs';

function report(message) {
  console.log(message);
  writeFileSync(new URL('./.local-status', import.meta.url), message + '\n');
}

try {
  const settings = parseEnv(readFileSync(new URL('../.env.chat-local', import.meta.url), 'utf8'));
  const post = platformClient(settings.CHAT_BRIDGE_SECRET, process.env.FRONTEND_PORT);
  process.on('SIGINT', () => { report('Бот остановлен.'); process.exit(0); });
  console.log('Откройте ссылку на этом компьютере для подключения Telegram.');
  const { call, id } = await promptToken(settings.CHAT_BOT_USERNAME, async token => {
    const call = telegramClient(token);
    return { call, id: await verifyBot(call, settings.CHAT_BOT_USERNAME) };
  }, report);
  report('Telegram подключён. Привяжите бота в настройках сообщений. Для остановки нажмите Ctrl+C.');
  await run(call, post, id, report);
} catch (error) {
  report(error instanceof LocalError ? error.message : 'Не удалось запустить бота. Проверьте .env.chat-local и доступ к Telegram.');
  process.exit(1);
}
