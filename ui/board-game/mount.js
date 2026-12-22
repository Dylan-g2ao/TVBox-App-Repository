// The generator pins the options on <html> before delivering the offline page.
(function () {
  'use strict';
  function start() {
    const root = document.querySelector('[data-gomoku-root]');
    if (!root || root.tvGomoku) return;
    const data = document.documentElement.dataset;
    TVBoard.mount(root, {
      theme: data.gomokuTheme || 'classic-wood',
      title: data.gomokuTitle || '五子棋',
      size: Number(data.gomokuSize || 15),
      mode: data.gomokuMode || 'local',
      rule: data.gomokuRule || 'freestyle'
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, {once: true});
  } else start();
})();
