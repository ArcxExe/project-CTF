import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import net from 'node:net';
import tls from 'node:tls';
import https from 'node:https';
import { once } from 'node:events';
import { transport } from '../server/transport.mjs';
import { telegramClient } from '../local-adapter.mjs';

// This test process never opens an external connection. Exercise the actual proxy agents and TLS verification.
test('real HTTP CONNECT, HTTPS CONNECT and SOCKS5 handshakes with isolated loopback fixtures', async t => {
  const gitSSL = 'C:/Program Files/Git/usr/bin/openssl.exe';
  const openssl = existsSync(gitSSL) ? gitSSL : 'openssl';
  if (!tls.setDefaultCACertificates) return t.skip('Requires Node 24 or Node 22.19+');
  const dir = mkdtempSync(join(tmpdir(),'ctf-proxy-test-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const key = join(dir,'key.pem'), cert = join(dir,'cert.pem');
  try {
    execFileSync(openssl,['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,
      '-days','1','-subj','/CN=proxy.test','-addext','subjectAltName=DNS:proxy.test,DNS:api.telegram.org'],
      { stdio: 'pipe', env: { ...process.env, OPENSSL_CONF: undefined } });
  } catch (err) { if (err.code === 'ENOENT') return t.skip('Requires OpenSSL'); throw err; }
  const credentials = { key: readFileSync(key), cert: readFileSync(cert) };
  const original = tls.getCACertificates();
  tls.setDefaultCACertificates([credentials.cert.toString()]);
  t.after(() => tls.setDefaultCACertificates(original));
  const api = https.createServer(credentials, (req,res) => {
    req.resume();
    assert.equal(req.headers.host,'api.telegram.org');
    assert.equal(req.headers['proxy-authorization'],undefined);
    res.end(JSON.stringify({ok:true,result:{id:10}}));
  });
  let port;
  const attempts = [];
  const connect = net.Socket.prototype.connect;
  t.mock.method(net.Socket.prototype,'connect',function (...args) {
    const opts = Array.isArray(args[0]) ? args[0][0] : args[0];
    attempts.push(opts.host);
    assert.equal(opts.host,'1.2.3.4');
    assert.equal(opts.port,port);
    return connect.call(this,port,'127.0.0.1',typeof args.at(-1) === 'function' ? args.at(-1) : undefined);
  });
  for (const type of ['http','https','socks5']) {
    const login = 'proxy', password = 'a:b%20!@';
    let accepted = false;
    const tunnel = async socket => {
      const read = async () => (await once(socket,'data'))[0];
      if (type === 'socks5') {
        assert.equal((await read())[0],5);
        socket.write(Buffer.from([5,2]));
        const auth = await read();
        assert.equal(auth.subarray(2,2+login.length).toString(),login);
        assert.equal(auth.subarray(3+login.length).toString(),password);
        socket.write(Buffer.from([1,0]));
        const req = await read();
        assert.equal(req.subarray(5,-2).toString(),'api.telegram.org');
        assert.equal(req.readUInt16BE(req.length-2),443);
        socket.write(Buffer.from([5,0,0,1,127,0,0,1,0,0]));
      } else {
        const header = (await read()).toString();
        assert.match(header,/^CONNECT api\.telegram\.org:443 /);
        assert.ok(header.includes('Basic ' + Buffer.from(login + ':' + password).toString('base64')));
        socket.write('HTTP/1.1 200 Connection established\r\n\r\n');
      }
      accepted = true;
      api.emit('connection',socket);
    };
    const proxy = type === 'https' ? tls.createServer(credentials,tunnel) : net.createServer(tunnel);
    proxy.listen(0,'127.0.0.1');
    await once(proxy,'listening');
    port = proxy.address().port;
    const settings = { type, ip:'1.2.3.4', port, login, password, serverName: type === 'https' ? 'proxy.test' : '' };
    const call = telegramClient('123456:' + 'x'.repeat(35),transport(settings,undefined,true));
    try {
      assert.deepEqual(await call('getMe'),{ id: 10 });
      assert.ok(accepted);
    } finally { proxy.close(); }
    // A failed proxy must never trigger a direct connection.
    await assert.rejects(call('getMe'), /Telegram недоступен/);
    assert.deepEqual(attempts.splice(0), ['1.2.3.4', '1.2.3.4']);
  }
});
