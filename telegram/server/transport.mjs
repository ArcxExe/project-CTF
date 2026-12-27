import { Agent, request } from 'node:https';
import { isIPv4 } from 'node:net';
import ipaddr from 'ipaddr.js';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { SocksProxyAgent } from 'socks-proxy-agent';
import { LocalError } from '../local-adapter.mjs';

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

export function proxySettings({ type, ip, port, login, password, serverName }) {
  login ??= '';
  password ??= '';
  serverName ??= '';
  if (!['http', 'https', 'socks5'].includes(type)) throw new LocalError('Выберите тип прокси.');
  if (!isIPv4(ip) || ipaddr.parse(ip).range() !== 'unicast') {
    throw new LocalError('Укажите публичный IPv4-адрес прокси.');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new LocalError('Порт должен быть от 1 до 65535.');
  for (const value of [login, password]) {
    if (typeof value !== 'string' || Buffer.byteLength(value) > 255 || /[\0\r\n]/.test(value)) {
      throw new LocalError('Проверьте учётные данные прокси.');
    }
  }
  if (!!login !== !!password || login.includes(':')) throw new LocalError('Укажите логин и пароль либо оставьте оба поля пустыми.');
  if (serverName && (type !== 'https' || typeof serverName !== 'string' ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/i.test(serverName) || serverName.length > 253)) {
    throw new LocalError('Укажите имя сервера из сертификата HTTPS-прокси.');
  }
  return { type, ip, port, login, password, serverName };
}

export function proxyAgent(settings, testing = false) {
  const { type, ip, port, login, password, serverName } = proxySettings(settings);
  const timeout = testing ? 8500 : 40000;
  const url = new URL((type === 'socks5' ? 'socks5h' : type) + '://' + ip + ':' + port);
  // Both proxy agents decode the userinfo, including literal percent signs.
  url.username = encodeURIComponent(login);
  url.password = encodeURIComponent(password);
  // Resolve api.telegram.org at the proxy, including for SOCKS5.
  return type === 'socks5'
    ? new SocksProxyAgent(url, { timeout })
    : new HttpsProxyAgent(url, { timeout, rejectUnauthorized: true, ...(serverName ? { servername: serverName } : {}) });
}

// No redirects, implicit agents, HTTP_PROXY/NO_PROXY or direct retries on proxy failure.
// Explicit direct mode is used only when settings.direct === true.
export function transport(settings, lifetime, testing = false) {
  const timeoutMs = testing ? 8500 : 40000;
  const agent = settings?.direct === true
    ? new Agent({ keepAlive: false, timeout: timeoutMs })
    : proxyAgent(settings, testing);
  lifetime?.addEventListener('abort', () => agent.destroy(), { once: true });
  return (address, options = {}) => new Promise((resolve, reject) => {
    let settled = false;
    const done = fn => value => {
      if (settled) return;
      settled = true;
      fn(value);
    };
    const safeResolve = done(resolve);
    const safeReject = done(reject);

    const url = new URL(address);
    if (url.origin !== 'https://api.telegram.org' || url.username || url.password) {
      safeReject(new Error('Unexpected API origin'));
      return;
    }
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = lifetime ? AbortSignal.any([lifetime, timeout]) : timeout;
    const fail = () => safeReject(new Error('Telegram transport failed'));
    const req = request(url, {
      agent, signal, method: options.method ?? 'GET', headers: options.headers,
      rejectUnauthorized: true, servername: 'api.telegram.org',
    }, response => {
      response.on('error', fail);
      response.on('close', () => {
        if (!response.complete) fail();
      });
      if (!response.socket?.authorized) {
        response.destroy();
        fail();
        return;
      }
      const chunks = [];
      let length = 0;
      response.on('data', chunk => {
        length += chunk.length;
        if (length > 8 * 1024 * 1024) { response.destroy(); fail(); }
        else chunks.push(chunk);
      });
      response.on('end', () => safeResolve({
        status: response.statusCode, json: () => JSON.parse(Buffer.concat(chunks).toString('utf8')),
      }));
    });
    req.on('error', fail);
    req.end(options.body);
  });
}
