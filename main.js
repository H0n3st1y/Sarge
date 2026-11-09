// Sarge desktop app (Electron main process).
// Everything runs inside this process: no local web server, no hosting. The window talks
// to lib/api.js through a narrow IPC bridge (preload.cjs). Data and the encrypted API key
// live in the user's profile folder (%APPDATA%\Sarge).

import { app, BrowserWindow, ipcMain, safeStorage, clipboard, shell, Menu } from "electron";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { Store } from "./lib/store.js";
import { createApi, httpError } from "./lib/api.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const IMPORT_LIMIT = 30 * 1024 * 1024;

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;

function createKeyStore(dir) {
  const file = path.join(dir, "api-key.bin");
  if (fs.existsSync(file)) {
    try {
      process.env.ANTHROPIC_API_KEY = safeStorage.decryptString(fs.readFileSync(file));
    } catch {
      // Encrypted under a different Windows account or corrupted. Ask for it again.
      fs.rmSync(file, { force: true });
    }
  }
  return {
    save(key) {
      if (!safeStorage.isEncryptionAvailable()) throw httpError(500, "Windows encryption isn't available, so the key can't be stored safely.");
      fs.writeFileSync(file, safeStorage.encryptString(key));
      process.env.ANTHROPIC_API_KEY = key;
    },
    clear() {
      fs.rmSync(file, { force: true });
      delete process.env.ANTHROPIC_API_KEY;
    },
    source() {
      return fs.existsSync(file) ? "saved" : null;
    },
  };
}

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 380,
    minHeight: 560,
    title: "Sarge",
    backgroundColor: "#F4F6F9",
    show: false,
    webPreferences: {
      preload: path.join(here, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.once("ready-to-show", () => win.show());
  // Links open in the real browser. The app window never navigates away.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.loadFile(path.join(here, "public", "index.html"));
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  const dir = app.getPath("userData");
  const store = new Store(path.join(dir, "sarge.json"));
  const api = createApi(store, { keyStore: createKeyStore(dir) });

  ipcMain.handle("sarge:request", async (event, req) => {
    // Only our own bundled page may call the API.
    if (!event.senderFrame?.url?.startsWith("file://")) return { ok: false, status: 403, error: "Blocked" };
    try {
      const url = new URL(String(req?.path || ""), "sarge://app");
      const body = req?.body ?? {};
      if (JSON.stringify(body).length > IMPORT_LIMIT) throw httpError(413, "Upload too large. Limit is 30 MB per import.");
      const data = await api.handle(String(req?.method || "GET"), url.pathname, { query: Object.fromEntries(url.searchParams), body });
      return { ok: true, data };
    } catch (err) {
      if (!err.status) console.error(err);
      return { ok: false, status: err.status || 500, error: err.status ? err.message : "Something went wrong." };
    }
  });
  ipcMain.handle("sarge:copy", (event, text) => {
    clipboard.writeText(String(text ?? ""));
    return true;
  });

  createWindow();
  api.pump();
});

app.on("second-instance", () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.on("window-all-closed", () => app.quit());
