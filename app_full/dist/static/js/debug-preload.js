const { contextBridge, ipcRenderer } = require('electron');

// 通道固定在 preload 内部，不向页面暴露通用的 send 或 invoke 能力。
const CHANNELS = Object.freeze({
    log: 'debug-console:log',
    state: 'debug-console:state',
    getState: 'debug-console:get-state',
    restartAgentCore: 'debug-console:restart-agent-core',
    stopAgentCore: 'debug-console:stop-agent-core',
    openTestBrowser: 'debug-console:open-test-browser',
    openAllDevTools: 'debug-console:open-all-devtools',
    killAllBrowsers: 'debug-console:kill-all-browsers',
});

const subscribe = (channel, callback) => {
    if (typeof callback !== 'function') {
        throw new TypeError('Debug event callback must be a function');
    }
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
};

// 页面只能使用以下固定白名单能力，无法自行选择 IPC 通道或构造其他命令。
contextBridge.exposeInMainWorld('xrkDebugAPI', {
    __bridgeVersion: 4,
    onLog: (callback) => subscribe(CHANNELS.log, callback),
    onState: (callback) => subscribe(CHANNELS.state, callback),
    getState: () => ipcRenderer.invoke(CHANNELS.getState),
    restartAgentCore: () => ipcRenderer.invoke(CHANNELS.restartAgentCore),
    stopAgentCore: () => ipcRenderer.invoke(CHANNELS.stopAgentCore),
    openTestBrowser: () => ipcRenderer.invoke(CHANNELS.openTestBrowser),
    openAllDevTools: () => ipcRenderer.invoke(CHANNELS.openAllDevTools),
    killAllBrowsers: () => ipcRenderer.invoke(CHANNELS.killAllBrowsers),
});
