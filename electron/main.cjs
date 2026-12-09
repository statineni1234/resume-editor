// Desktop shell: runs the app and its LaTeX compile server locally, in a native window.
// PDF compiling uses the machine's pdflatex if TeX Live / MacTeX / MiKTeX is installed,
// and falls back to the in-browser engine if not.
const { app, BrowserWindow, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

async function createWindow() {
  const { startServer } = await import(pathToFileURL(path.join(__dirname, '..', 'server', 'server.mjs')).href);
  // Port 0: let the OS pick a free port; bind to this machine only.
  const server = await startServer({ port: 0, host: '127.0.0.1', staticDir: path.join(__dirname, '..', 'dist') });
  const { port } = server.address();

  const win = new BrowserWindow({
    width: 1500,
    height: 1000,
    title: 'Resume Playground',
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  win.loadURL(`http://127.0.0.1:${port}/`);
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});
app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit());
