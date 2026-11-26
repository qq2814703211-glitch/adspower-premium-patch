const { contextBridge, ipcRenderer } = require('electron');

const ALLOWED_CHANNELS = new Set(['send-msg']);

const assertAllowedChannel = (channel) => {
    if (!ALLOWED_CHANNELS.has(channel)) {
        throw new Error(`Unsupported local event: ${channel}`);
    }
};

const currentPath = decodeURIComponent(window.location.pathname || '');
const isNotificationPage = /[/\\]notification\.html$/i.test(currentPath);

const event = {
    send: (channel, payload) => {
        assertAllowedChannel(channel);
        ipcRenderer.send(channel, payload);
    }
};

if (!isNotificationPage) {
    event.on = (channel, callback) => {
        assertAllowedChannel(channel);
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
}

contextBridge.exposeInMainWorld('xrkClientAPI', {
    __bridgeVersion: 1,
    event
});
