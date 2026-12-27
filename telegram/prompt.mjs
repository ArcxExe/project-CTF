import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { LocalError } from './local-adapter.mjs';

// One local form, one successful POST. Reject cross-origin requests and DNS rebinding.
export function promptToken(username, connect, report) {
  return new Promise((resolve, reject) => {
    if (!/^[a-z0-9_]{2,29}bot$/i.test(username)) throw new LocalError('Проверьте имя бота.');
    const nonce = randomBytes(24).toString('hex');
    const html = readFileSync(new URL('./prompt.html', import.meta.url), 'utf8')
      .replaceAll('NONCE', nonce).replace('BOT_NAME', username);
    let origin;
    let busy = false;
    const server = createServer(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; connect-src 'self'; style-src 'nonce-" + nonce + "'; script-src 'nonce-" + nonce + "'");
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if ('http://' + req.headers.host !== origin || req.url !== '/') return res.writeHead(404).end();
      if (req.method === 'GET') return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
      if (req.method !== 'POST' || req.headers.origin !== origin || req.headers['x-form-key'] !== nonce) {
        return res.writeHead(403).end();
      }
      if (req.method === 'POST') req.setEncoding('utf8');
      if (busy) return res.writeHead(409, { 'Content-Type': 'text/plain; charset=utf-8', Connection: 'close' }).end('Подождите окончания проверки.');
      busy = true;
      try {
        let token = '';
        for await (const chunk of req) {
          token += chunk.toString();
          if (token.length > 200) throw new LocalError('Неверная длина токена.');
        }
        const bot = await connect(token);
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', Connection: 'close' }).end('Бот подключён. Можно закрыть эту вкладку.');
        server.close();
        server.closeIdleConnections?.();
        resolve(bot);
      } catch (err) {
        busy = false;
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', Connection: 'close' })
          .end(err instanceof LocalError ? err.message : 'Нет связи с Telegram. Попробуйте ещё раз.');
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      origin = 'http://127.0.0.1:' + server.address().port;
      report(origin + '/');
    });
  });
}
