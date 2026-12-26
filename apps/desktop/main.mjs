import { app, BrowserWindow, dialog, Menu, screen, shell } from "electron";
import { fork } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

let host;
let window;
let stopping = false;
let forceQuitTimer;
let startupError;
let activeDataDir = join(homedir(), ".infinite-canvas", "workspace");

const DEFAULT_WINDOW_STATE = { width: 1400, height: 900, maximized: false };

function windowStatePath() {
    return join(app.getPath("userData"), "window-state.json");
}

function loadWindowState() {
    try {
        const raw = JSON.parse(readFileSync(windowStatePath(), "utf8"));
        const width = typeof raw.width === "number" && raw.width >= 960 ? Math.round(raw.width) : DEFAULT_WINDOW_STATE.width;
        const height = typeof raw.height === "number" && raw.height >= 640 ? Math.round(raw.height) : DEFAULT_WINDOW_STATE.height;
        const maximized = raw.maximized === true;
        if (typeof raw.x === "number" && typeof raw.y === "number") {
            const bounds = { x: Math.round(raw.x), y: Math.round(raw.y), width, height };
            const area = screen.getDisplayMatching(bounds).workArea;
            const visible = bounds.x < area.x + area.width - 100 && bounds.x + bounds.width > area.x + 100 && bounds.y >= area.y - 20 && bounds.y < area.y + area.height - 100;
            if (visible) return { ...bounds, maximized };
        }
        return { width, height, maximized };
    } catch {
        return { ...DEFAULT_WINDOW_STATE };
    }
}

function saveWindowState(win) {
    if (!win || win.isDestroyed()) return;
    try {
        const maximized = win.isMaximized();
        const bounds = maximized ? win.getNormalBounds() : win.getBounds();
        mkdirSync(dirname(windowStatePath()), { recursive: true });
        writeFileSync(windowStatePath(), JSON.stringify({ x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height, maximized }), "utf8");
    } catch {
        // Ignore non-critical window state persistence errors.
    }
}

const hasSingleLock = app.requestSingleInstanceLock();
if (!hasSingleLock) {
    app.quit();
} else {
    app.on("second-instance", () => {
        if (!window) return;
        if (window.isMinimized()) window.restore();
        window.show();
        window.focus();
    });
}

app.on("window-all-closed", () => app.quit());
app.on("will-quit", (event) => {
    if (!host) return;
    event.preventDefault();
    stopping = true;
    if (host.connected) host.disconnect();
    if (!forceQuitTimer) {
        forceQuitTimer = setTimeout(() => {
            if (host) {
                try { host.kill(); } catch { /* ignore */ }
                host = undefined;
            }
            app.exit(0);
        }, 5000);
        forceQuitTimer.unref?.();
    }
});

function setupMenu() {
    const template = [
        {
            label: "文件",
            submenu: [
                { label: "打开数据目录", click: () => void shell.openPath(activeDataDir) },
                { type: "separator" },
                { label: "退出", accelerator: "Alt+F4", role: "quit" },
            ],
        },
        {
            label: "编辑",
            submenu: [
                { label: "撤销", role: "undo" },
                { label: "重做", role: "redo" },
                { type: "separator" },
                { label: "剪切", role: "cut" },
                { label: "复制", role: "copy" },
                { label: "粘贴", role: "paste" },
                { label: "全选", role: "selectAll" },
            ],
        },
        {
            label: "视图",
            submenu: [
                { label: "刷新工作台", accelerator: "CmdOrCtrl+R", click: () => window?.webContents.reload() },
                { label: "强制刷新", accelerator: "F5", click: () => window?.webContents.reloadIgnoringCache() },
                { type: "separator" },
                { label: "放大", accelerator: "CmdOrCtrl+=", role: "zoomIn" },
                { label: "缩小", accelerator: "CmdOrCtrl+-", role: "zoomOut" },
                { label: "重置缩放", accelerator: "CmdOrCtrl+0", role: "resetZoom" },
                { type: "separator" },
                { label: "全屏切换", accelerator: "F11", role: "togglefullscreen" },
                { label: "开发者工具", accelerator: "F12", click: () => window?.webContents.toggleDevTools() },
            ],
        },
        {
            label: "帮助",
            submenu: [
                { label: "项目主页 (GitHub)", click: () => void shell.openExternal("https://github.com/hetun925/infinite-canvas") },
                { type: "separator" },
                {
                    label: "关于无限画布",
                    click: () => dialog.showMessageBoxSync(window, {
                        type: "info",
                        title: "关于无限画布",
                        message: `无限画布 v${app.getVersion()}`,
                        detail: `架构：${process.platform}-${process.arch}\nElectron：${process.versions.electron}\nNode.js：${process.versions.node}\n数据目录：${activeDataDir}`,
                        buttons: ["确定"],
                    }),
                },
            ],
        },
    ];
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function resolveWindowIcon() {
    const candidates = [
        join(app.getAppPath(), "assets", "icon.png"),
        join(app.getAppPath(), "icon.png"),
    ];
    return candidates.find((p) => existsSync(p));
}

function openWorkbench(origin) {
    setupMenu();
    const state = loadWindowState();
    const hasPosition = typeof state.x === "number" && typeof state.y === "number";
    window = new BrowserWindow({
        title: "无限画布",
        width: state.width,
        height: state.height,
        ...(hasPosition ? { x: state.x, y: state.y } : { center: true }),
        minWidth: 960,
        minHeight: 640,
        autoHideMenuBar: true,
        icon: resolveWindowIcon(),
        show: false,
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    const contents = window.webContents;
    const local = (url) => URL.canParse(url) && new URL(url).origin === origin;
    const allowedPermissions = new Set(["clipboard-read", "clipboard-sanitized-write", "fullscreen"]);
    for (const event of ["will-navigate", "will-redirect"]) {
        contents.on(event, (details) => { if (details.isMainFrame && !local(details.url)) details.preventDefault(); });
    }
    contents.on("will-attach-webview", (event) => { event.preventDefault(); });
    contents.setWindowOpenHandler(({ url }) => {
        if (URL.canParse(url) && ["https:", "http:"].includes(new URL(url).protocol) && !local(url)) {
            void shell.openExternal(url).catch(() => dialog.showErrorBox("无法打开链接", "请在浏览器中打开此链接。"));
        }
        return { action: "deny" };
    });
    contents.session.setPermissionRequestHandler((sender, permission, callback, details) => {
        callback(sender === contents && details.isMainFrame && local(details.requestingUrl) && window?.isFocused() && allowedPermissions.has(permission));
    });
    contents.session.setPermissionCheckHandler((sender, permission, requestingOrigin, details) => {
        return sender === contents && details.isMainFrame && local(requestingOrigin) && allowedPermissions.has(permission);
    });
    contents.on("render-process-gone", (_event, details) => {
        if (stopping || !window || window.isDestroyed()) return;
        const choice = dialog.showMessageBoxSync(window, {
            type: "error",
            message: "工作台页面意外中断。",
            detail: `原因：${details.reason}。可以尝试重新加载页面，或退出后重新启动。`,
            buttons: ["重新加载", "退出"],
            defaultId: 0,
            cancelId: 1,
        });
        if (choice === 0) contents.reload();
        else app.quit();
    });
    contents.on("before-input-event", (event, input) => {
        if (input.type !== "keyDown") return;
        if (input.key === "F12" || ((input.control || input.meta) && input.shift && input.key.toLowerCase() === "i")) {
            contents.toggleDevTools();
            event.preventDefault();
        }
    });
    contents.on("will-prevent-unload", (event) => {
        const choice = dialog.showMessageBoxSync(window, {
            type: "warning", message: "工作台还有修改尚未保存。", detail: "可以返回工作台等待保存，或放弃未保存的修改。",
            buttons: ["返回工作台", "放弃修改并离开"], defaultId: 0, cancelId: 0,
        });
        // In Electron, calling event.preventDefault() on "will-prevent-unload"
        // ignores the renderer's beforeunload prompt and allows the window to
        // close, so it must correspond to choice === 1 ("放弃修改并离开").
        if (choice === 1) event.preventDefault();
    });
    window.on("close", () => saveWindowState(window));
    window.once("ready-to-show", () => {
        if (state.maximized) window.maximize();
        window.show();
    });
    window.once("closed", () => { window = undefined; });
    return window.loadURL(origin);
}

if (hasSingleLock) void app.whenReady().then(() => {
    const { values } = parseArgs({
        args: process.argv.slice(process.defaultApp ? 2 : 1), strict: false, allowPositionals: true,
        options: { "data-dir": { type: "string" }, port: { type: "string" }, "skip-plugins": { type: "boolean" } },
    });
    if (values["data-dir"]) activeDataDir = values["data-dir"];
    const args = ["serve"];
    for (const key of ["data-dir", "port"]) if (values[key] !== undefined) args.push(`--${key}`, values[key]);
    if (values["skip-plugins"]) args.push("--skip-plugins");
    const require = createRequire(import.meta.url);
    const cli = app.isPackaged ? join(app.getAppPath(), "cli") : dirname(require.resolve("@basketikun/infinite-canvas/package.json"));
    host = fork(join(cli, app.isPackaged ? "dist/index.js" : "src/dev.ts"), args, {
        execPath: process.execPath,
        execArgv: app.isPackaged ? [] : ["--import", pathToFileURL(createRequire(join(cli, "package.json")).resolve("tsx")).href],
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", INFINITE_CANVAS_DESKTOP_HOST: "1" },
        stdio: ["ignore", "inherit", "inherit", "ipc"],
    });
    host.on("message", (message) => {
        if (stopping || !message) return;
        if (message.type === "failed") {
            startupError = {
                WORKSPACE_LOCKED: "这个工作区已被占用。请先退出正在使用它的 CLI 或桌面版，再重新打开。",
                EADDRINUSE: "启动端口已被占用。请先退出正在运行的工作台，或用 --port 选择其他端口。",
                INVALID_PORT: "端口必须是 1 到 65535 之间的整数。",
            }[message.code];
        } else if (!window && message.type === "ready" && /^http:\/\/127\.0\.0\.1:\d+$/.test(message.url)) {
            void openWorkbench(message.url).catch(() => {
                if (!stopping) { dialog.showErrorBox("无法打开无限画布", "工作台页面未能加载，请重新启动。"); app.quit(); }
            });
        }
    });
    const hostExited = () => {
        if (forceQuitTimer) { clearTimeout(forceQuitTimer); forceQuitTimer = undefined; }
        host = undefined;
        if (!stopping) dialog.showErrorBox("本地工作台已停止", startupError ?? "请检查工作区是否可用，然后重新启动。");
        if (stopping || !window) app.quit();
    };
    host.once("exit", hostExited);
    host.on("error", () => {
        startupError = "无法启动本地工作台，请检查应用是否完整。";
        if (!host?.pid) hostExited();
    });
}).catch(() => {
    dialog.showErrorBox("无法启动无限画布", "请检查启动参数和应用文件后重试。");
    app.quit();
});
