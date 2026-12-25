const { app, BrowserWindow, protocol, net, shell } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const ROOT = path.join(__dirname, "..", "dist");
const SCHEME = "jetedit";

protocol.registerSchemesAsPrivileged([
  {
    scheme: "app",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
]);

function serve(request) {
  const url = new URL(request.url);
  let rel = decodeURIComponent(url.pathname);
  if (!rel || rel === "/") rel = "/index.html";
  const file = path.join(ROOT, rel);
  if (!path.resolve(file).startsWith(path.resolve(ROOT))) {
    return new Response("Forbidden", { status: 403 });
  }
  return net.fetch(pathToFileURL(file).toString());
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 760,
    minWidth: 600,
    minHeight: 400,
    backgroundColor: "#1c1c1e",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, "preload.cjs"),
    },
  });

  win.setMenuBarVisibility(false);
  win.loadURL("app://jetedit/index.html");

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("blob:") || url.startsWith("app:")) {
      return { action: "allow" };
    }
    void shell.openExternal(url);
    return { action: "deny" };
  });

  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("app://jetedit/") && !url.startsWith("blob:")) {
      event.preventDefault();
      void shell.openExternal(url);
    }
  });
}

/** Give an auth link to the open window. */
function sendDeepLink(url) {
  const win = BrowserWindow.getAllWindows()[0];
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  win.webContents.send("jetedit:deep-link", url);
}

/** Find a `jetedit://` link in the launch arguments (Windows and Linux). */
function deepLinkFromArgs(argv) {
  return argv.find((arg) => typeof arg === "string" && arg.startsWith(`${SCHEME}://`));
}

// Windows and Linux: Windows opens the registered program with the link as an argument.
if (process.defaultApp) {
  app.setAsDefaultProtocolClient(SCHEME, process.execPath, [path.resolve(process.argv[1])]);
} else {
  app.setAsDefaultProtocolClient(SCHEME);
}

// macOS: the system sends the link as an event.
app.on("open-url", (event, url) => {
  event.preventDefault();
  sendDeepLink(url);
});

// Only one window: a second launch brings the open window to the front.
const gotLock = app.requestSingleInstanceLock();

if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv) => {
    const link = deepLinkFromArgs(argv);
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) {
      createWindow();
    }
    if (link) {
      const target = win ?? BrowserWindow.getAllWindows()[0];
      if (target) {
        const send = () => target.webContents.send("jetedit:deep-link", link);
        if (target.webContents.isLoading()) {
          target.webContents.once("did-finish-load", send);
        } else {
          send();
        }
      }
      return;
    }
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });

  app.whenReady().then(() => {
    protocol.handle("app", serve);
    createWindow();

    // The app itself was started by an auth link.
    const firstLink = deepLinkFromArgs(process.argv);
    if (firstLink) {
      const win = BrowserWindow.getAllWindows()[0];
      win?.webContents.once("did-finish-load", () => {
        setTimeout(() => win.webContents.send("jetedit:deep-link", firstLink), 400);
      });
    }
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on("window-all-closed", () => {
    app.quit();
  });
}
