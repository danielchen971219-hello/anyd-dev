'use strict';

const { Menu, app, dialog } = require('electron');

function buildAppMenu({ getMainWindow, openActiveWorkspace, exportWindowPdf }) {
  const isMac = process.platform === 'darwin';
  const showAbout = () => {
    const win = getMainWindow();
    dialog.showMessageBox(win || undefined, {
      type: 'info',
      title: '关于 AnyD 多维数据分析工作台',
      message: `AnyD for GfK 桌面版 v${app.getVersion()}`,
      detail: [
        '维护人: 陈贇豪 (20022510)',
        `Electron: ${process.versions.electron}`,
        `Chromium: ${process.versions.chrome}`,
        `Node.js: ${process.versions.node}`,
        `配置目录: ${app.getPath('userData')}`,
      ].join('\n'),
      buttons: ['确定'],
    });
  };
  const template = [
    ...(isMac ? [{
      label: app.name,
      submenu: [
        { label: '关于 AnyD', click: showAbout },
        { type: 'separator' },
        { role: 'services', label: '服务' },
        { type: 'separator' },
        { role: 'hide', label: '隐藏 AnyD' },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '全部显示' },
        { type: 'separator' },
        { role: 'quit', label: '退出 AnyD' },
      ],
    }] : []),
    {
      label: '文件',
      submenu: [
        {
          label: isMac ? '在访达中显示当前工作文件夹' : '在资源管理器中打开当前工作文件夹',
          accelerator: 'CmdOrCtrl+Shift+O',
          click: () => openActiveWorkspace(),
        },
        {
          label: '导出当前页面为 PDF…',
          accelerator: 'CmdOrCtrl+P',
          click: () => {
            const win = getMainWindow();
            if (win) exportWindowPdf(win, 'AnyD_页面导出.pdf');
          },
        },
        { type: 'separator' },
        {
          label: '重新加载页面',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            const win = getMainWindow();
            if (win) win.webContents.reload();
          },
        },
        { type: 'separator' },
        isMac ? { role: 'close', label: '关闭窗口' } : { role: 'quit', label: '退出' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '视图',
      submenu: [
        {
          label: '快速命令面板…',
          accelerator: 'CmdOrCtrl+K',
          click: () => {
            const win = getMainWindow();
            if (win) win.webContents.executeJavaScript('window.AnyD?.openCommandPalette?.()').catch(() => {});
          },
        },
        {
          label: '折叠 / 展开右侧栏',
          accelerator: '[',
          click: () => {
            const win = getMainWindow();
            if (win) win.webContents.executeJavaScript('window.AnyD?.toggleActiveWorkspaceNav?.()').catch(() => {});
          },
        },
        { type: 'separator' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { role: 'resetZoom', label: '重置缩放' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '全屏' },
        { type: 'separator' },
        { role: 'toggleDevTools', label: '开发者工具' },
      ],
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '关于 AnyD',
          click: showAbout,
        },
      ],
    },
  ];
  return Menu.buildFromTemplate(template);
}

function buildPreviewMenu(childWin, exportWindowPdf) {
  return Menu.buildFromTemplate([
    {
      label: '报告操作',
      submenu: [
        {
          label: '导出为 PDF…',
          accelerator: 'CmdOrCtrl+S',
          click: () => exportWindowPdf(childWin, 'AnyD_分析报告.pdf'),
        },
        {
          label: '打印…',
          accelerator: 'CmdOrCtrl+P',
          click: () => childWin.webContents.print({ printBackground: true }),
        },
        { type: 'separator' },
        { role: 'close', label: '关闭窗口' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { role: 'copy', label: '复制' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '视图',
      submenu: [
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { role: 'resetZoom', label: '重置缩放' },
      ],
    },
  ]);
}

module.exports = { buildAppMenu, buildPreviewMenu };
