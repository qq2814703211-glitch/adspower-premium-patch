// 独立于业务页面和网络资源；窗口权限、退出确认、菜单内容继续复用壳现有接口。
(function () {
    const bridge = window.xrkClientAPI;
    const api = bridge && bridge.window;
    if (!bridge || !bridge.system || bridge.system.integratedTitleBarMode !== 'windows'
        || !api || typeof api.controlMain !== 'function') return;

    const controls = document.querySelector('.error-window-controls');
    const menuButton = controls.querySelector('[data-window-menu]');
    const maximizeButton = controls.querySelector('[data-window-action="toggleMaximize"]');
    const status = document.querySelector('.error-window-control-status');
    const labels = ['zh-cn', 'cn', 'zh'].includes(navigator.language.toLowerCase())
        ? { menu: '菜单', minimize: '最小化', maximize: '最大化', restore: '还原', close: '关闭', failed: '窗口操作失败，请重试。' }
        : { menu: 'Menu', minimize: 'Minimize', maximize: 'Maximize', restore: 'Restore', close: 'Close', failed: 'Window action failed. Please try again.' };
    const cleanups = [];
    let disposed = false;
    let pending = false;
    let menuOpen = false;
    let stateRevision = 0;
    let pointerDownAt = -Infinity;
    let closedAt = -Infinity;

    function listen(target, event, handler) {
        target.addEventListener(event, handler);
        cleanups.push(() => target.removeEventListener(event, handler));
    }

    function showError() {
        if (disposed) return;
        status.textContent = labels.failed;
        status.hidden = false;
    }

    async function invoke(method, payload) {
        const response = await api[method](payload);
        if (!response || response.success !== true) throw new Error('Window action unavailable');
        return response.data;
    }

    function updateState(state) {
        if (disposed || !state) return;
        maximizeButton.setAttribute('aria-label', state.isMaximized ? labels.restore : labels.maximize);
        controls.hidden = Boolean(state.isFullScreen);
    }

    async function controlWindow(action) {
        if (disposed || pending) return;
        pending = true;
        status.hidden = true;
        try {
            await invoke('controlMain', action);
        } catch {
            showError();
        } finally {
            pending = false;
        }
    }

    function setMenuOpen(value) {
        menuOpen = value;
        if (!disposed) menuButton.setAttribute('aria-expanded', String(value));
    }

    async function openMenu() {
        if (disposed || menuOpen || controls.hidden) return;
        const rect = menuButton.getBoundingClientRect();
        status.hidden = true;
        setMenuOpen(true);
        try {
            // 与前端一致：传 CSS 坐标，由壳换算缩放；原生菜单关闭后 Promise 才完成。
            await invoke('popupApplicationMenu', { x: rect.left, y: rect.bottom + 4 });
        } catch {
            showError();
        } finally {
            closedAt = window.performance.now();
            setMenuOpen(false);
        }
    }

    async function toggleMenu(event) {
        if (disposed) return;
        // 原生菜单可能先关闭，再把同一次点击发回页面；不能被该 click 重新打开。
        if (event && event.detail > 0 && pointerDownAt <= closedAt) return;
        if (!menuOpen) return openMenu();
        try {
            await invoke('closeApplicationMenu');
        } catch {
            showError();
        }
    }

    menuButton.setAttribute('aria-label', labels.menu);
    controls.querySelectorAll('[data-window-action]').forEach(button => {
        const action = button.dataset.windowAction;
        button.setAttribute('aria-label', labels[action === 'toggleMaximize' ? 'maximize' : action]);
        listen(button, 'click', () => { void controlWindow(action); });
    });
    listen(menuButton, 'mousedown', event => {
        // 保留页面焦点，不影响原生菜单 role 对页面的操作。
        event.preventDefault();
        pointerDownAt = event.timeStamp;
    });
    listen(menuButton, 'click', event => { void toggleMenu(event); });
    listen(menuButton, 'keydown', event => {
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            void openMenu();
        }
    });
    controls.hidden = false;

    if (typeof api.onApplicationMenuRequested === 'function') {
        cleanups.push(api.onApplicationMenuRequested(() => { void toggleMenu(); }));
    }
    if (typeof api.onMainStateChanged === 'function') {
        cleanups.push(api.onMainStateChanged(state => {
            stateRevision++;
            updateState(state);
        }));
    }
    // 查询失败不隐藏兜底按钮；迟到的初始快照也不能覆盖系统事件的新状态。
    if (typeof api.getMainState === 'function') {
        invoke('getMainState').then(state => {
            if (stateRevision === 0) updateState(state);
        }).catch(() => {});
    }
    listen(window, 'pagehide', () => {
        disposed = true;
        cleanups.forEach(cleanup => { if (typeof cleanup === 'function') cleanup(); });
        if (menuOpen) void invoke('closeApplicationMenu').catch(() => {});
    });
})();
