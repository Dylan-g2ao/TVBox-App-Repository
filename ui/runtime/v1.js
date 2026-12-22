/* TVBox UI v1 • Local renderer for validated catalog definitions. No remote scripts. */
(function () {
  'use strict';

  const node = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text != null) el.textContent = text;
    if (tag === 'button') el.type = 'button';
    return el;
  };
  const span = (style, text) => node('span', style, text);
  function emit(el, action, value) {
    el.dispatchEvent(new CustomEvent('tv-action', {
      bubbles: true, detail: { id: el.dataset.ui, action, value }
    }));
  }

  function validate(definition, props) {
    const schema = definition.props;
    const result = {};
    for (const key of Object.keys(props)) {
      if (!Object.hasOwn(schema, key)) throw new TypeError('无效的组件属性 ' + key);
    }
    for (const [key, rule] of Object.entries(schema)) {
      const v = Object.hasOwn(props, key) ? props[key] : rule.default;
      const validText = s => typeof s === 'string' && (rule.maxLength == null ||
        Array.from(s).length <= rule.maxLength) && (!rule.enum || rule.enum.includes(s));
      let ok = false;
      switch (rule.type) {
        case 'string': ok = validText(v); break;
        case 'boolean': ok = typeof v === 'boolean'; break;
        case 'integer': ok = Number.isInteger(v) && v >= (rule.min ?? -Infinity) && v <= (rule.max ?? Infinity); break;
        case 'strings':
          ok = Array.isArray(v) && v.length >= rule.minItems && v.length <= rule.maxItems &&
            Array.from(v).every(item => validText(item) && item.trim()); break;
      }
      if (!ok) throw new TypeError(definition.id + ' 属性不符合定义 ' + key);
      result[key] = Array.isArray(v) ? v.slice() : v;
    }
    if (result.items && result.selected >= result.items.length) throw new RangeError('选项下标越界');
    return result;
  }

  const render = {
    button(p) {
      const b = node('button', 'tv-button tv-' + p.variant, p.label);
      b.disabled = p.disabled;
      b.onclick = () => emit(b, 'activate');
      return b;
    },
    card(p) {
      const card = node('article', 'tv-card');
      if (p.tag) card.append(span('tv-tag', p.tag));
      card.append(node('h3', 'tv-heading', p.title));
      if (p.description) card.append(node('p', 'tv-description', p.description));
      return card;
    },
    dialog(p) {
      const dialog = node('dialog', 'tv-dialog');
      dialog.setAttribute('aria-label', p.title);
      const actions = node('div', 'tv-actions');
      function finish(action) {
        dialog.close(action);
        emit(dialog, action);
      }
      const cancel = node('button', 'tv-button tv-secondary', p.cancelLabel);
      const confirm = node('button', 'tv-button tv-primary', p.confirmLabel);
      cancel.autofocus = true;
      cancel.onclick = () => finish('cancel');
      confirm.onclick = () => finish('confirm');
      dialog.oncancel = e => { e.preventDefault(); finish('cancel'); };
      actions.append(cancel, confirm);
      dialog.append(node('h2', 'tv-heading', p.title), node('p', 'tv-description', p.message), actions);
      return dialog;
    },
    progress(p) {
      const root = node('div', 'tv-progress');
      root.setAttribute('role', 'progressbar');
      root.setAttribute('aria-label', p.label);
      root.setAttribute('aria-valuenow', p.value);
      const rail = span('tv-rail');
      const fill = span('tv-fill');
      fill.style.width = p.value + '%';
      rail.append(fill);
      root.append(span('tv-caption', p.label), span('tv-value', p.value + '%'), rail);
      return root;
    },
    scoreboard(p) {
      const score = node('div', 'tv-scoreboard');
      score.append(span('tv-caption', p.label),
        node('strong', 'tv-number', p.score.toLocaleString('en-US')), span('tv-unit', p.unit));
      return score;
    },
    navigation(p) {
      const nav = node('nav', 'tv-navigation');
      const buttons = p.items.map((label, i) => {
        const b = node('button', 'tv-tab', label);
        if (i === p.selected) b.setAttribute('aria-current', 'page');
        b.onclick = () => {
          if (i === p.selected) return;
          buttons[p.selected].removeAttribute('aria-current');
          b.setAttribute('aria-current', 'page');
          p.selected = i;
          emit(nav, 'change', i);
        };
        return b;
      });
      nav.append(...buttons);
      return nav;
    },
    'list-item'(p) {
      const b = node('button', 'tv-list-item');
      b.disabled = p.disabled;
      const copy = span('tv-item-copy');
      copy.append(span('tv-label', p.title));
      if (p.description) copy.append(span('tv-description', p.description));
      const arrow = span('tv-chevron');
      arrow.setAttribute('aria-hidden', 'true');
      b.append(copy, arrow);
      b.onclick = () => emit(b, 'activate');
      return b;
    },
    switch(p) {
      const b = node('button', 'tv-switch');
      b.setAttribute('role', 'switch');
      b.disabled = p.disabled;
      b.setAttribute('aria-checked', p.checked);
      b.append(span('tv-label', p.label), span('tv-toggle'));
      b.onclick = () => {
        p.checked = !p.checked;
        b.setAttribute('aria-checked', p.checked);
        emit(b, 'change', p.checked);
      };
      return b;
    },
    selector(p) {
      const root = node('div', 'tv-selector');
      root.setAttribute('role', 'group');
      root.setAttribute('aria-label', p.label);
      const value = span('tv-option', p.items[p.selected]);
      value.setAttribute('aria-live', 'polite');
      function step(delta) {
        if (p.disabled || p.items.length === 1) return;
        p.selected = (p.selected + p.items.length + delta) % p.items.length;
        value.textContent = p.items[p.selected];
        emit(root, 'change', p.selected);
      }
      function control(delta, text) {
        const b = node('button', 'tv-step');
        b.setAttribute('aria-label', p.label + '，' + text);
        b.disabled = p.disabled || p.items.length === 1;
        b.append(span('tv-chevron'));
        b.onclick = () => step(delta);
        return b;
      }
      const controls = span('tv-options');
      const prev = control(-1, '上一个');
      const next = control(1, '下一个');
      controls.append(prev, value, next);
      root.append(span('tv-label', p.label), controls);
      root.onkeydown = e => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const forward = e.key === 'ArrowRight';
        (forward ? next : prev).focus();
        step(forward ? 1 : -1);
      };
      return root;
    },
    toast(p) {
      const toast = node('div', 'tv-toast tv-' + p.tone);
      toast.setAttribute('role', 'status');
      const icon = span('tv-status-icon', { info: 'i', success: '✓', error: '!' }[p.tone]);
      icon.setAttribute('aria-hidden', 'true');
      toast.append(icon, span('tv-message', p.message));
      return toast;
    }
  };

  // Opt-in spatial navigation. Native buttons handle Enter and Space once.
  function connect(root = document) {
    function move(e) {
      if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey || e.target.isContentEditable ||
          e.target.matches?.('input,select,textarea')) return;
      const scope = root.querySelector('dialog[open]') || root;
      const key = e.key;
      if (key === 'Backspace' && scope.tagName === 'DIALOG') {
        e.preventDefault();
        scope.querySelector('button').click();
        return;
      }
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) return;
      const nodes = [...scope.querySelectorAll('button:enabled,[tabindex="0"]:not(:disabled)')]
        .filter(n => n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden' && !n.closest('[inert]'));
      if (!nodes.length) return;
      e.preventDefault();
      const active = document.activeElement;
      if (!nodes.includes(active)) return nodes[0].focus();
      const horiz = key === 'ArrowLeft' || key === 'ArrowRight';
      const sign = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1;
      const a = active.getBoundingClientRect();
      const x = a.left + a.width / 2, y = a.top + a.height / 2;
      let target, best = Infinity;
      for (const n of nodes) {
        const b = n.getBoundingClientRect();
        const dx = b.left + b.width / 2 - x, dy = b.top + b.height / 2 - y;
        const distance = sign * (horiz ? dx : dy);
        if (distance < 2) continue;
        const cross = horiz ? Math.abs(dy) : Math.abs(dx);
        const gap = Math.max(0, cross - (horiz ? a.height + b.height : a.width + b.width) / 2);
        const cost = distance + 3 * gap + 0.45 * cross;
        if (cost < best) { target = n; best = cost; }
      }
      if (target) target.focus();
    }
    root.addEventListener('keydown', move);
    return () => root.removeEventListener('keydown', move);
  }

  function create(data) {
    if (data.schemaVersion !== 1) throw new TypeError('不支持此版本的 UI 资源');
    function theme(slug, root = document.documentElement) {
      const t = data.themes.find(row => row.id === 'theme.' + slug && row.version === 1);
      if (!t) throw new RangeError('未知主题 ' + slug);
      root.dataset.tvTheme = slug;
      root.style.colorScheme = t.scheme;
      const token = (key, value) => root.style.setProperty('--tv-' + key, value);
      for (const [key, value] of Object.entries(t.colors)) token(key, value);
      for (const [key, value] of Object.entries(t.radii)) token(key, value + 'px');
      for (const [key, value] of Object.entries(t.typography)) token(key, key === 'weight' ? value : value + 'px');
    }
    function make(slug, props = {}) {
      const def = data.components.find(row => row.id === 'component.' + slug && row.version === 1);
      if (!def || !Object.hasOwn(render, slug)) throw new RangeError('未知组件 ' + slug);
      const el = render[slug](validate(def, props));
      el.dataset.ui = def.id;
      return el;
    }
    return {theme, make, connect};
  }

  window.TVBoxUI = Object.freeze({create});
})();
