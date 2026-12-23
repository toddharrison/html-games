#!/usr/bin/env node
// A stand-in for the headless shell, named by CHROME_HEADLESS in the tests, so the browser's whole path
// (launch, the DevTools socket, the page's setup, close, and the kill on exit) runs where no browser is
// installed (CI). It prints what the real one prints on stderr, answers every DevTools call with what
// `openBrowser` reads from it, and waits. It writes its process id and its flags to STANDIN_REPORT.
//
// The WebSocket is the least of RFC 6455 a DevTools client needs: text frames, masked from the client.

import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';

writeFileSync(process.env.STANDIN_REPORT ?? '/dev/null', JSON.stringify({ pid: process.pid, args: process.argv.slice(2) }));

/** What the real browser answers to the calls `openBrowser` reads a result from. */
const RESULTS = {
  'Target.createTarget': { targetId: 'standin-target' },
  'Target.attachToTarget': { sessionId: 'standin-session' },
};

function frame(text) {
  const body = Buffer.from(text);
  const head = body.length < 126 ? Buffer.from([0x81, body.length]) : Buffer.from([0x81, 126, body.length >> 8, body.length & 255]);
  return Buffer.concat([head, body]);
}

const server = createServer();
server.on('upgrade', (req, socket) => {
  const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  let buf = Buffer.alloc(0);
  socket.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    for (;;) {
      if (buf.length < 2) return;
      const op = buf[0] & 15;
      let len = buf[1] & 127;
      let at = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        at = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        len = Number(buf.readBigUInt64BE(2));
        at = 10;
      }
      if (buf.length < at + 4 + len) return;
      const mask = buf.subarray(at, at + 4);
      const body = Buffer.from(buf.subarray(at + 4, at + 4 + len)).map((b, i) => b ^ mask[i % 4]);
      buf = buf.subarray(at + 4 + len);
      if (op === 8) return socket.end();
      if (op !== 1) continue;
      const { id, method } = JSON.parse(body.toString());
      socket.write(frame(JSON.stringify({ id, result: RESULTS[method] ?? {} })));
    }
  });
  socket.on('error', () => {});
});
server.listen(0, '127.0.0.1', () => {
  process.stderr.write(`\nDevTools listening on ws://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/devtools/browser/standin\n`);
});

// If a test goes wrong, the stand-in still doesn't run on for days.
setTimeout(() => process.exit(0), 60000);
