const { app, BrowserWindow, Menu, protocol, session, shell } = require('electron')
const path = require('node:path')
const { readFile } = require('node:fs/promises')

const origin = 'paperline://editor'
const contact = 'mailto:thepotentialdropout@gmail.com'
const donate = 'https://www.patreon.com/ThePotentialDropout'
protocol.registerSchemesAsPrivileged([{
  scheme: 'paperline',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
}])

const mediaTypes = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.otf': 'font/otf',
}

async function openWindow() {
  const window = new BrowserWindow({
    title: 'Paperline PDF',
    width: 1360, height: 900, minWidth: 520, minHeight: 545,
    backgroundColor: '#12231e',
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-attach-webview', (event) => event.preventDefault())
  window.webContents.on('will-navigate', (event, url) => {
    event.preventDefault()
    if (url === contact || url === donate) void shell.openExternal(url)
  })
  await window.loadURL(origin + '/index.html')
}

app.whenReady().then(async () => {
  const root = path.join(app.getAppPath(), 'build', 'editor')
  protocol.handle('paperline', async (request) => {
    const url = new URL(request.url)
    if (url.host !== 'editor') return new Response(null, { status: 404 })
    let file
    try {
      file = path.resolve(root, '.' + decodeURIComponent(url.pathname))
    } catch {
      return new Response(null, { status: 400 })
    }
    const relative = path.relative(root, file)
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      return new Response(null, { status: 404 })
    }
    try {
      const data = await readFile(file)
      return new Response(data, { headers: { 'Content-Type': mediaTypes[path.extname(file)] || 'application/octet-stream' } })
    } catch {
      return new Response(null, { status: 404 })
    }
  })
  session.defaultSession.setPermissionRequestHandler((_, __, respond) => respond(false))
  session.defaultSession.setPermissionCheckHandler(() => false)
  // Remote pages and PDF actions cannot contact the network from the application.
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] },
    (_, respond) => respond({ cancel: true }))
  app.setAboutPanelOptions({ applicationName: 'Paperline PDF', applicationVersion: app.getVersion(), authors: ['Sheng Qi'] })
  const menu = [
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [
      { label: 'Open…', accelerator: 'CmdOrCtrl+O', click: (_, window) => {
        if (window) void window.webContents.executeJavaScript('document.getElementById("btnImport").click()', true)
      } },
      { label: 'Export PDF…', accelerator: 'CmdOrCtrl+Shift+S', click: (_, window) => {
        if (window) void window.webContents.executeJavaScript('document.getElementById("btnExport").click()', true)
      } },
      { type: 'separator' },
      { role: 'close' },
    ] },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
    { role: 'help', submenu: [
      { label: 'Contact Sheng Qi', click: () => void shell.openExternal(contact) },
      { label: 'Donate', click: () => void shell.openExternal(donate) },
    ] },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(menu))
  await openWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) void openWindow() })
})
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
