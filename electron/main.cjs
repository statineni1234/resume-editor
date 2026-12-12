// Desktop shell: runs the app and its LaTeX compile server locally, in a native window.
// PDF compiling uses the machine's pdflatex if TeX Live / MacTeX / MiKTeX is installed,
// and falls back to the in-browser engine if not.
const { app, BrowserWindow, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

async function createWindow() {
  const { startServer, createStore } = await import(pathToFileURL(path.join(__dirname, '..', 'server', 'server.mjs')).href);
  // Saved work lives in the page's localStorage, which is tied to the address (including the port),
  // so use the same port every launch. Fall back to any free port only if it is taken.
  const staticDir = path.join(__dirname, '..', 'dist');
  // Saved work goes to the app's own folder (e.g. ~/Library/Application Support/<app>/data on a Mac).
  const store = createStore(path.join(app.getPath('userData'), 'data'));
  const server = await startServer({ port: 47615, host: '127.0.0.1', staticDir, store })
    .catch(() => startServer({ port: 0, host: '127.0.0.1', staticDir, store }));
  const { port } = server.address();

  const win = new BrowserWindow({
    width: 1500,
    height: 1000,
    title: 'Resume Playground',
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  // The window only ever shows the app: links that would navigate away open in the system browser
  // (web links only), and pages get no camera, microphone, location or notification permissions.
  const appOrigin = `http://127.0.0.1:${port}`;
  win.webContents.on('will-navigate', (e, url) => {
    if (new URL(url).origin === appOrigin) return;
    e.preventDefault();
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
  });
  win.webContents.session.setPermissionRequestHandler((_wc, permission, done) => done(permission === 'clipboard-sanitized-write'));
  win.loadURL(`http://127.0.0.1:${port}/`);
  win.webContents.setWindowOpenHandler(({ url }) => {
    // Only web links go to the system browser (not file: or other schemes that launch programs).
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});
app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit());
