const { ipcRenderer, contextBridge } = require('electron');

let clientToken = '';
const shortcutCallbackMap = new Map();
let shortcutTriggeredUnsubscribe = null;
const integratedTitleBarArgument = process.argv.find((argument) => (
    argument.startsWith('--integrated-title-bar=')
));
const integratedTitleBarMode = integratedTitleBarArgument
    ? integratedTitleBarArgument.split('=')[1]
    : '';

// 旧事件，新事件按照新协议规范命令${domain}:${name}
const oldEventsSend = [
    'send-msg',
    'open-file-dialog',
    'update-now',
    'window-message',
    'ai-pet-window:start-drag',
    'ai-pet-window:stop-drag'
];
const oldEventsInvoke = [
    'get-info',
    'get-token',
    'set-title',
    'set-skin',
    'set-lang',
    'switch-line',
    'get-window',
    'set-window',
    'set-window-size',
    'set-window-always-on-top',
    'set-window-focus',
    'set-window-minimize',
    'set-window-setMaximumSize',
    'set-window-func',
    'close-window',
    'create-window',
    'create-ai-pet-window',
    'create-independent-child-window',
    'show-notification',
];

const invoke = async (channel, payload) => {
    return ipcRenderer.invoke(channel, payload);
};

const send = (channel, payload) => {
    return ipcRenderer.send(channel, payload);
};

/**
 * 订阅 IPC 事件；返回与内部 handler 绑定的 unsubscribe，调用即可取消监听。
 * 请勿用 ipcRenderer.removeListener(channel, 外层 callback)，引用不一致会卸不掉。
 */
const onEvent = (channel, callback) => {
    const handler = (_event, data) => {
        if (typeof callback === 'function') {
            callback(data);
        }
    };
    ipcRenderer.on(channel, handler);
    return () => {
        ipcRenderer.removeListener(channel, handler);
    };
};

const ensureShortcutTriggeredBridge = () => {
    if (shortcutTriggeredUnsubscribe) return;
    shortcutTriggeredUnsubscribe = onEvent('shortcut:triggered', (payload) => {
        const accelerator = typeof payload === 'string'
            ? payload
            : (payload && payload.accelerator);
        if (!accelerator) return;
        const callback = shortcutCallbackMap.get(accelerator);
        if (typeof callback === 'function') {
            callback(payload);
        }
    });
};

/**
 * 已有的API走旧代码逻辑
 * 新协议约定：channel以event:开头，payload必须是plain object
*/
const api = {
    // 旧api 平移不改动
    getToken: async () => { 
        if (clientToken) {
            return clientToken;
        }
        clientToken = await ipcRenderer.invoke('get-token').catch(() => '');
        return clientToken;
    },
    __bridgeVersion: 2, // 桥接版本号，用于标识新版本，旧版本无此字段
    system: {
        openExternal: (url) => invoke('system:openExternal', { url }),
        showItemInFolder: (targetPath) => invoke('system:showItemInFolder', { path: targetPath }),
        platform: process.platform,
        arch: process.arch,
        integratedTitleBarMode,
        getSystemVersion: () => process.getSystemVersion()
    },
    dialog: {
        openFile: (options = {}) => invoke('dialog:openFile', { options })
    },
    app: {
        getPath: (name) => invoke('app:getPath', { name })
    },
    power: {
        setPreventSleep: (enabled) => invoke('power:setPreventSleep', { enabled })
    },
    theme: {
        get: () => invoke('theme:get'),
        set: (arg) => invoke('set-skin', arg),
    },
    lang: {
        set: (arg) => invoke('set-lang', arg),
    },
    shortcut: {
        register: async (accelerator, callback) => {
            ensureShortcutTriggeredBridge();
            const result = await invoke('shortcut:register', { accelerator });
            if (result && result.success && result.data && typeof callback === 'function') {
                shortcutCallbackMap.set(accelerator, callback);
            }
            return result;
        },
        unregisterAll: async () => {
            shortcutCallbackMap.clear();
            return invoke('shortcut:unregisterAll');
        },
        unregister: async (accelerator) => {
            shortcutCallbackMap.delete(accelerator);
            return invoke('shortcut:unregister', { accelerator });
        },
        isRegistered: (accelerator) => invoke('shortcut:isRegistered', { accelerator }),
    },
    clipboard: {
        readText: () => invoke('clipboard:readText')
    },
    download: {
        open: (url) => invoke('download:open', { url })
    },
    webFrame: {
        setZoom: (factor) => invoke('webFrame:setZoom', { factor }),
        getZoom: () => invoke('webFrame:getZoom')
    },
    store: {
        get: (key) => invoke('store:get', { key }),
        set: (key, value) => invoke('store:set', { key, value })
    },
    update: {
        check: () => ipcRenderer.send('update-now', 'checkForUpdates'),
        download: () => ipcRenderer.send('update-now', 'downloadUpdate'),
        install: () => ipcRenderer.send('update-now', 'quitAndInstall'),
        onAvailable: (callback) => onEvent('update-available', callback),
        onNotAvailable: (callback) => {
            const off1 = onEvent('update-not-available', callback);
            const off2 = onEvent('check-update-not-available', callback);
            return () => {
                off1 && off1();
                off2 && off2();
            };
        },
        onProgress: (callback) => onEvent('download-progress', callback),
        onDownloading: (callback) => onEvent('check-update-downloading', callback),
        onDownloadCompleted: (callback) => onEvent('update-now', callback)
    },
    window: {
        hasCustomMainControls: integratedTitleBarMode === 'windows',
        popupApplicationMenu: (anchor) => invoke('window:popupApplicationMenu', anchor),
        closeApplicationMenu: () => invoke('window:closeApplicationMenu'),
        onApplicationMenuRequested: (callback) => onEvent('window:applicationMenuRequested', callback),
        getMainState: () => invoke('window:getMainState'),
        controlMain: (action) => invoke('window:controlMain', { action }),
        onMainStateChanged: (callback) => onEvent('window:mainStateChanged', callback),
        close: (options = {}) => {
            const arg = options && options.identity || 'independent';
            return ipcRenderer.invoke('close-window', arg)
        },
        reload: (options = {}) => {
            const arg = options && options.identity || 'independent';
            return ipcRenderer.invoke('reload-window', arg, options.forceCrash || false)
        },
        focus: (options = {}) => {
            const arg = options && options.identity || 'independent';
            return ipcRenderer.invoke('set-window-focus', arg)
        },
        create: (options = {}) => ipcRenderer.invoke(
            'create-window',
            options.url,
            options.width,
            options.height,
            options.x,
            options.y
        ),
        createAiPet: (options = {}) => ipcRenderer.invoke(
            'create-ai-pet-window',
            options.url,
            options.width,
            options.height,
            options.x,
            options.y
        ),
        createIndependentChild: (options = {}, childWindowOptions) => {
            if (typeof options === 'string') {
                return ipcRenderer.invoke('create-independent-child-window', options, childWindowOptions || {});
            }
            return ipcRenderer.invoke('create-independent-child-window', options.url, options);
        },
        getInfo: (window) => ipcRenderer.invoke('get-window', window),
        setAlwaysOnTop: (flag, level, relativeLevel, options = {}) => {
            const arg = options && options.identity || 'independent';
            return ipcRenderer.invoke('set-window-always-on-top', arg, flag, level, relativeLevel);
        },
        minimize: (options = {}) => {
            const arg = options && options.identity || 'independent';
            return ipcRenderer.invoke('set-window-minimize', arg)
        },
        setSize: ({ width, height, identity }) => {
            const arg = identity || 'independent';
            return ipcRenderer.invoke('set-window-size', arg, width, height)
        },
        setMaximumSize: ({ width, height, identity }) => {
            const arg = identity || 'independent';
            return ipcRenderer.invoke('set-window-setMaximumSize', arg, width, height)
        },
        setFunction: (config = {}) => {
            const arg = config && config.identity || 'independent';
            return ipcRenderer.invoke('set-window-func', arg, config.type, config.arg1, config.arg2)
        },
        setBounds: (window, bounds) => ipcRenderer.invoke('set-window', window, bounds),
        getAllWindows: () => invoke('window:getAllWindows'),
        createOrFocus: (url, width, height) => invoke('window:createOrFocus', { url, width, height }),
        /** 独立窗口：已最小化则恢复并聚焦，否则最小化 */
        toggleIndependent: (identity) => invoke('window:toggleIndependent', { identity })
    },
    notification: {
        show: (message, type, title, duration, position, showIcon, closeable) => ipcRenderer.invoke(
            'show-notification',
            message,
            type,
            title,
            duration,
            position,
            showIcon,
            closeable
        )
    },
    screen: {
        getCursorScreenPoint: () => invoke('screen:getCursorPoint'),
        getDisplayNearestPoint: (point) => invoke('screen:getDisplayNearestPoint', { point }),
        getAllDisplays: () => invoke('screen:getAllDisplays'),
        dipToScreenRect: (window, rect) => invoke('screen:dipToScreenRect', { window, rect }),
        onDisplayAdded: (callback) => onEvent('screen:displayAdded', callback),
        onDisplayRemoved: (callback) => onEvent('screen:displayRemoved', callback),
    },
    event: {
        send: (channel, payload) => {
            // 旧事件仍走旧逻辑分支，新增需按现协议event:send实现
            if (!channel.startsWith('event:')) {
                if (oldEventsSend.includes(channel)) {
                    send(channel, payload);
                    return;
                } else {
                    throw new Error(`Unsupported send event: ${channel}`);
                }
            }
            return send('event:send', { channel, data: payload });
        },
        invoke: (channel, payload) => {
            if (!channel.startsWith('event:')) {
                if (oldEventsInvoke.includes(channel)) {
                    return invoke(channel, payload);
                }
                throw new Error(`Unsupported invoke event: ${channel}`);
            }
            return invoke('event:invoke', { channel, data: payload });
        },
        /** @returns {() => void} 调用返回函数即可取消本次订阅 */
        on: (channel, callback) => onEvent(channel, callback)
    }
};

contextBridge.exposeInMainWorld('xrkClientAPI', api);
