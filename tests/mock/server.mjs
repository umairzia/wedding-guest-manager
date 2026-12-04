// Local test server.
//  - Serves the app from the repository folder (like GitHub Pages).
//  - Runs the real apps-script/Code.gs (through gas.mjs) at /exec on a
//    second port, so the browser makes the same cross-site requests it makes
//    to Google. Answers with Access-Control-Allow-Origin: * like Apps Script.
//  - /__ endpoints let tests reset, inspect and edit the "sheet".
//
// Run on its own: node tests/mock/server.mjs  (app on :8080, script on :8081)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGas } from './gas.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml'
};
export const PASSCODE = 'sample-passcode-123';

export function startServers({ appPort = 8080, apiPort = 8081, quiet = true } = {}) {
  let gas;
  const control = { latency: 0, down: false, calls: 0 };
  const reset = () => {
    gas = createGas();
    gas.context.setup();
    gas.props.set('PASSCODE', PASSCODE);
  };
  reset();

  const app = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end('Not found'); return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });

  const api = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const send = (code, text, type = 'application/json') => {
        res.writeHead(code, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*' });
        res.end(text);
      };
      if (url.pathname === '/__reset') { reset(); return send(200, '{"ok":true}'); }
      if (url.pathname === '/__dump') {
        const out = {};
        for (const s of gas.ss.sheets) out[s.name] = s.records();
        return send(200, JSON.stringify(out));
      }
      if (url.pathname === '/__type') {
        // Simulates a person editing a cell in the Google Sheet.
        const { sheet, match, header, value } = JSON.parse(body);
        const sh = gas.sheet(sheet);
        const recs = sh.records();
        const i = recs.findIndex((r) => Object.entries(match).every(([k, v]) => String(r[k]) === String(v)));
        if (i < 0) return send(404, '{"ok":false}');
        sh.typeInto(i + 2, header, value);
        return send(200, '{"ok":true}');
      }
      if (url.pathname === '/__control') { Object.assign(control, JSON.parse(body || '{}')); return send(200, JSON.stringify(control)); }
      if (url.pathname === '/__drive') return send(200, JSON.stringify({ files: gas.drive.files.size }));
      if (url.pathname !== '/exec') return send(404, 'Not found', 'text/plain');
      if (control.down) { req.socket.destroy(); return; }
      control.calls++;
      setTimeout(() => {
        if (req.method === 'GET') return send(200, gas.context.doGet().getContent());
        if (process.env.WGM_SERVER_LOG) {
          let info = '';
          try { const j = JSON.parse(body); info = j.action + ' ' + j.device + ' ops=' + (j.ops || []).map((o) => o.op + ':' + (o.table || '') + ':' + (o.key || '')).join(','); } catch (e) { info = 'bad json'; }
          fs.appendFileSync(process.env.WGM_SERVER_LOG, new Date().toISOString() + ' START ' + body.length + ' ' + info + '\n');
        }
        const out = gas.context.doPost({ postData: { contents: body, type: 'text/plain' } });
        if (process.env.WGM_SERVER_LOG) fs.appendFileSync(process.env.WGM_SERVER_LOG, new Date().toISOString() + ' END ' + out.getContent().length + ' ' + out.getContent().slice(0, 300) + '\n');
        send(200, out.getContent());
      }, control.latency);
    });
  });

  return new Promise((resolve) => {
    app.listen(appPort, () => api.listen(apiPort, () => {
      if (!quiet) console.log(`App: http://localhost:${appPort}/  Script URL: http://localhost:${apiPort}/exec  Passcode: ${PASSCODE}`);
      resolve({
        appUrl: `http://localhost:${appPort}/`, apiUrl: `http://localhost:${apiPort}/exec`, control,
        gas: () => gas, close: () => Promise.all([new Promise((r) => app.close(r)), new Promise((r) => api.close(r))])
      });
    }));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) startServers({ quiet: false });
