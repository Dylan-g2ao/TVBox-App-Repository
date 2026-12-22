(() => {
  'use strict';
  const params = new URLSearchParams(location.search);
  const choose = (key, choices) => choices.includes(params.get(key)) ? params.get(key) : choices[0];
  const theme = choose('theme', ['classic-wood', 'oriental-ink', 'chinese-classic']);
  const mode = choose('mode', ['local', 'cpu']);
  let size = choose('size', ['15', '9', '13', '19']);
  let rule = choose('rule', ['freestyle', 'exact-five']);
  const selection = 'theme=' + theme + '&mode=' + mode;
  const options = () => (size === '15' ? '' : '&size=' + size) +
    (rule === 'freestyle' ? '' : '&rule=' + rule);
  const root = document.querySelector('[data-gomoku-root]');
  if (root) {
    TVBoard.mount(root, {theme, mode, size:Number(size), rule});
    const grid = root.querySelector('[data-gomoku-grid]');
    const home = document.getElementById('home');
    home.href = 'index.html?' + selection + options();
    // The board owns directional navigation and dialogs. Extend its menu only.
    window.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey || root.querySelector('.tbg-veil')) return;
      const key = event.key;
      const active = document.activeElement;
      const action = active.dataset.gomokuAction;
      if ((key === 'ArrowDown' && action) || (key === 'Tab' &&
          (event.shiftKey ? active === grid : action === 'restart'))) {
        event.preventDefault();
        home.focus();
      } else if (active === home) {
        if (['ArrowUp', 'Escape', 'GoBack', 'Backspace', 'BrowserBack', 'Tab'].includes(key)) {
          event.preventDefault();
          const restart = root.querySelector('[data-gomoku-action="restart"]');
          (key === 'Tab' && event.shiftKey ? restart : grid).focus();
        } else if (key === 'Select' || key === 'OK') {
          event.preventDefault();
          if (!event.repeat) home.click();
        }
      }
    }, true);
    return;
  }

  const buttons = Array.from(document.querySelectorAll('.options button'));
  const links = Array.from(document.querySelectorAll('.modes a'));
  const paths = links.map(a => a.getAttribute('href'));
  function update() {
    buttons.forEach(button => button.setAttribute('aria-pressed',
      button.dataset.size === size || button.dataset.rule === rule));
    links.forEach((a, i) => { a.href = paths[i] + options(); });
  }
  buttons.forEach(button => button.addEventListener('click', () => {
    size = button.dataset.size || size;
    rule = button.dataset.rule || rule;
    update();
  }));
  update();
  const controls = buttons.concat(links);
  const initial = links.find(a => a.href.includes(selection)) || links[0];
  initial.focus({preventScroll:!params.has('theme')});
  // Resolve neighbors from the visible layout, including stacked cards on mobile.
  document.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const key = event.key;
    const current = document.activeElement;
    if (key === 'Select' || key === 'OK') {
      event.preventDefault();
      if (!event.repeat && controls.includes(current)) current.click();
      return;
    }
    if (!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(key)) return;
    event.preventDefault();
    if (!controls.includes(current)) return initial.focus();
    const horizontal = key === 'ArrowLeft' || key === 'ArrowRight';
    const sign = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1;
    const center = el => {
      const rect = el.getBoundingClientRect();
      const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
      return horizontal ? [x, y] : [y, x];
    };
    const [a,b] = center(current);
    let best = Infinity, next = current;
    for (const el of controls) {
      const [x,y] = center(el);
      const forward = sign * (x - a), offset = Math.abs(y - b);
      if (forward < 5 || (horizontal && offset > 10)) continue;
      const distance = forward + 1.5 * offset;
      if (distance < best) { best = distance; next = el; }
    }
    next.focus();
  });
})();
