/**
 * Runs the built page in Firefox and in WebKit, the engine of Safari: [FIREFOX=copy/Firefox.app] npx tsx scripts/engines.ts
 * Neither can be driven like Chrome, so the page gets a script that plays by itself and reports back.
 * macOS only. Uses a throwaway Firefox profile and leaves Safari alone.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';

const PLAYER = `<script>
const problems = [];
addEventListener('error', (e) => problems.push(String(e.message)));
addEventListener('unhandledrejection', (e) => problems.push(String(e.reason)));
for (const kind of ['error', 'warn']) {
  const original = console[kind];
  console[kind] = (...args) => { problems.push(kind + ': ' + args.join(' ')); original(...args); };
}
// The poster is kept instead of saved.
let poster = null;
const { createObjectURL } = URL;
URL.createObjectURL = (blob) => { if (blob.type === 'image/png') poster = blob; return createObjectURL.call(URL, blob); };
const { click } = HTMLAnchorElement.prototype;
HTMLAnchorElement.prototype.click = function () { if (!this.download) click.call(this); };
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
(async () => {
  const t0 = performance.now();
  while (!window.marbleduct?.isPlayable() && performance.now() - t0 < 40000) await wait(100);
  const ready = performance.now() - t0;
  window.marbleduct?.drop(20, 0.2);
  await wait(3000);
  const { stage } = window.marbleduct ?? {};
  let frames = 0;
  const began = performance.now();
  await new Promise((done) => {
    setTimeout(done, 6000);
    const tick = () => { frames++; performance.now() - began < 3000 ? requestAnimationFrame(tick) : done(); };
    requestAnimationFrame(tick);
  });
  const fps = frames / 3;
  const picture = stage ? await stage.snapshot() : new Uint8Array();
  const status = document.getElementById('status').textContent;
  document.getElementById('picture').click();
  for (let i = 0; i < 100 && !poster; i++) await wait(100);
  if (poster) await fetch('/poster', { method: 'POST', body: poster });
  await fetch('/report', { method: 'POST', headers: { 'x-report': encodeURIComponent(JSON.stringify({
    status, ready, fps, problems, poster: poster?.size, ratio: stage?.stats.pixelRatio, sharpest: devicePixelRatio, gpu: stage?.stats.gpu, agent: navigator.userAgent, visible: document.visibilityState })) }, body: picture });
})();
</script>`;

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

const SWIFT = `
import Cocoa
import WebKit
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let window = NSWindow(contentRect: NSRect(x: 40, y: 40, width: 1200, height: 750), styleMask: [.titled], backing: .buffered, defer: false)
window.title = "Marbleduct in WebKit"
let view = WKWebView(frame: window.contentView!.bounds)
// Draw even when nobody is looking.
let occlusion = NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")
typealias Setter = @convention(c) (AnyObject, Selector, Bool) -> Void
if view.responds(to: occlusion) { unsafeBitCast(view.method(for: occlusion), to: Setter.self)(view, occlusion, false) }
window.contentView!.addSubview(view)
window.orderFrontRegardless()
view.load(URLRequest(url: URL(string: CommandLine.arguments[1])!))
DispatchQueue.main.asyncAfter(deadline: .now() + 90) { exit(1) }
app.run()
`;

async function visit(
  name: string,
  start: (url: string, folder: string) => ReturnType<typeof spawn>,
) {
  const folder = mkdtempSync(join(tmpdir(), 'marbleduct-'));
  const root = resolve('dist');
  let report: (text: string) => void = () => {};
  const reported = new Promise<string>((done) => {
    report = done;
  });
  const server = createServer((request, response) => {
    if (request.url === '/report' || request.url === '/poster') {
      const chunks: Buffer[] = [];
      request.on('data', (c) => chunks.push(c));
      request.on('end', () => {
        const last = request.url === '/report';
        writeFileSync(`out/engine-${name}${last ? '' : '-poster'}.png`, Buffer.concat(chunks));
        if (last) report(decodeURIComponent(String(request.headers['x-report'])));
        response.end();
      });
      return;
    }
    const path = join(root, new URL(request.url ?? '/', 'http://x').pathname);
    const file = path.endsWith('/') ? join(path, 'index.html') : path;
    try {
      const data = readFileSync(file);
      response.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
      response.end(
        file.endsWith('index.html') ? data.toString().replace('<head>', `<head>${PLAYER}`) : data,
      );
    } catch {
      response.statusCode = 404;
      response.end();
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const browser = start(`http://127.0.0.1:${port}/#w=marbleduct&s=l`, folder);
  const late = new Promise<string>((done) => setTimeout(() => done('no report'), 100_000));
  console.log(name, await Promise.race([reported, late]));
  browser.kill();
  server.close();
  setTimeout(() => rmSync(folder, { recursive: true, force: true }), 500);
}

// Starting an installed Firefox can set off an update that has been waiting. Give the path of a copy
// with updates switched off: FIREFOX=/path/to/copy/Firefox.app
const { FIREFOX } = process.env;
if (FIREFOX)
  await visit('firefox', (url, folder) =>
    spawn(
      `${FIREFOX}/Contents/MacOS/firefox`,
      ['--headless', '--no-remote', '--profile', folder, url],
      { stdio: 'ignore' },
    ),
  );
await visit('webkit', (url, folder) => {
  writeFileSync(join(folder, 'view.swift'), SWIFT);
  return spawn('swift', [join(folder, 'view.swift'), url], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
});
process.exit(0);
