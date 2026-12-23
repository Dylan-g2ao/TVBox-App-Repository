/* TVBox layouts v1. Native controls own Enter; the page owns one spatial route. */
(() => {
  'use strict';
  const selector = 'button,a[href],input,select,textarea,summary,[tabindex],[contenteditable=true]';
  const excluded = '[hidden],[inert],[aria-hidden=true],[aria-disabled=true]';
  const local = 'input:not([type=button]):not([type=submit]):not([type=reset]),select,textarea,' +
    '[data-tv-keys="local"],[role=slider],[aria-activedescendant]';
  const slotOf = el => el?.closest('[data-tv-slot]');
  const memory = new WeakMap();
  const browsing = new Set();
  const artwork = 'img,svg,canvas,video:not([controls])';
  let previous;

  function visible(el) {
    if (el.closest(excluded) || el.matches(':disabled') || !el.getClientRects().length ||
        getComputedStyle(el).visibility !== 'visible') return false;
    if (el.checkVisibility?.({opacityProperty:true,contentVisibilityAuto:true}) === false) return false;
    const b = el.getBoundingClientRect();
    if (b.width < 1 || b.height < 1) return false;
    const slot = slotOf(el);
    if ((b.right <= 0 || b.left >= innerWidth) && (!slot || slot.scrollWidth <= slot.clientWidth)) return false;
    if ((b.bottom <= 0 || b.top >= innerHeight) && (!slot || slot.scrollHeight <= slot.clientHeight)) return false;
    // A clipped page is not a valid destination. Offscreen cells in a
    // scrollable row or column are valid, and will be revealed on focus.
    for (let p = el; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (Number(s.opacity) === 0) return false;
      if (p === el || (s.overflowX === 'visible' && s.overflowY === 'visible')) continue;
      const r = p.getBoundingClientRect();
      if ((/hidden|clip/.test(s.overflowX) && (b.right <= r.left || b.left >= r.right)) ||
          (/hidden|clip/.test(s.overflowY) && (b.bottom <= r.top || b.top >= r.bottom))) return false;
    }
    return true;
  }

  function scope() {
    const dialogs = document.querySelectorAll('dialog[open],[role=dialog][aria-modal=true]');
    for (let i = dialogs.length - 1; i >= 0; i--) if (visible(dialogs[i])) return dialogs[i];
    return document.querySelector('main[data-tv-layout]');
  }

  function targets(root) {
    return Array.from(root.querySelectorAll(selector)).filter(el => el.tabIndex >= 0 && visible(el));
  }

  // Only a real scrollport needs extra stops. Leave authored controls,
  // disabled groups, local key owners and explicit tab order untouched.
  function syncReading() {
    const wanted = new Set(), watched = new Set();
    for (const slot of document.querySelectorAll('main[data-tv-layout] > :is([data-tv-slot="content"],[data-tv-slot="aside"])')) {
      watched.add(slot);
      const css = getComputedStyle(slot);
      const overflow = (/auto|scroll/.test(css.overflowX) && slot.scrollWidth > slot.clientWidth + 1) ||
        (/auto|scroll/.test(css.overflowY) && slot.scrollHeight > slot.clientHeight + 1);
      for (const item of slot.children) {
        watched.add(item);
        if (!overflow || !visible(item) || item.closest(local) ||
            item.matches('[role=button],label,form,fieldset,dialog,video[controls],audio') ||
            item.querySelector(selector + ',' + local)) continue;
        if (!item.innerText?.trim() && !item.matches(artwork) && !item.querySelector(artwork) &&
            !item.getAttribute('aria-label') && getComputedStyle(item).backgroundImage === 'none') continue;
        if (browsing.has(item) ? item.tabIndex === 0 : !item.matches(selector)) wanted.add(item);
      }
    }
    if (sizes) {
      for (const el of observed) if (!watched.has(el)) sizes.unobserve(el);
      for (const el of watched) if (!observed.has(el)) sizes.observe(el);
      observed = watched;
    }
    for (const el of browsing) {
      if (wanted.has(el)) continue;
      const focused = el === document.activeElement;
      browsing.delete(el);
      el.removeAttribute('data-tvl-browse');
      if (el.tabIndex === 0) el.removeAttribute('tabindex');
      if (focused) {
        el.blur();
        focus(first(targets(el)));
      }
    }
    for (const el of wanted) if (!browsing.has(el)) {
      browsing.add(el);
      el.setAttribute('data-tvl-browse','');
      el.tabIndex = 0;
    }
    recover();
  }

  let observed = new Set();
  const sizes = window.ResizeObserver && new ResizeObserver(syncReading);

  function reveal(el) {
    const slot = slotOf(el);
    if (!slot || el.closest('dialog') ||
        (slot.scrollWidth <= slot.clientWidth && slot.scrollHeight <= slot.clientHeight)) return;
    const edge = slot.getBoundingClientRect(), rect = el.getBoundingClientRect();
    const inset = parseFloat(getComputedStyle(slot).scrollPaddingLeft) || 0;
    const delta = (near, far) => near < inset ? near - inset : far < inset ? inset - far : 0;
    const left = delta(rect.left - edge.left, edge.right - rect.right);
    let top = delta(rect.top - edge.top, edge.bottom - rect.bottom);
    if (browsing.has(el) && rect.height > edge.height - 2 * inset) {
      // Enter an oversized article at the near end rather than skipping it.
      top = Math.max(0, rect.top - edge.top - inset) + Math.min(0, rect.bottom - edge.bottom + inset);
    }
    if (left || top) slot.scrollBy(left, top);
  }

  function readPage(el, key) {
    if (!browsing.has(el) || !['ArrowUp','ArrowDown'].includes(key)) return false;
    const slot = slotOf(el), rect = el.getBoundingClientRect(), edge = slot.getBoundingClientRect();
    const inset = parseFloat(getComputedStyle(slot).scrollPaddingTop) || 0;
    const down = key === 'ArrowDown';
    const room = inset + (down ? rect.bottom - edge.bottom : edge.top - rect.top);
    if (room <= 1) return false;
    const before = slot.scrollTop;
    slot.scrollBy(0, Math.min(room, slot.clientHeight * .8) * (down ? 1 : -1));
    return before !== slot.scrollTop;
  }

  function remember(el) {
    const slot = slotOf(el);
    if (slot && !el.closest('dialog')) memory.set(slot, el);
    if (!el.closest('dialog,[role=dialog]')) previous = el;
    reveal(el);
  }

  function first(nodes) {
    return nodes.find(el => el.hasAttribute('data-tv-initial')) ||
      nodes.find(el => el.autofocus) || nodes[0];
  }

  function focus(el) {
    if (!el) return;
    el.focus({preventScroll:true});
    // A WebView without window focus can update activeElement without
    // dispatching focusin. Keep the rail in sync in that case as well.
    if (document.activeElement === el && !document.hasFocus()) remember(el);
  }

  function recover() {
    const parent = scope();
    if (!parent) return;
    const active = document.activeElement;
    if (active && active !== document.body && visible(active) &&
        (parent.contains(active) || parent.matches('main'))) return;
    const nodes = targets(parent);
    const fallback = nodes.includes(previous) ? previous : first(nodes);
    focus(fallback);
  }

  // Prefer a neighbour in the same row or column over a diagonal shortcut.
  // A scrollable group is exhausted before moving to the header or actions.
  function neighbour(active, nodes, key) {
    const horizontal = key === 'ArrowLeft' || key === 'ArrowRight';
    const sign = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1;
    const a = active.getBoundingClientRect(), slot = slotOf(active);
    const bounds = slot?.getBoundingClientRect();
    let best, cost = Infinity;
    for (const el of nodes) {
      if (el === active) continue;
      const region = slotOf(el), b = el.getBoundingClientRect();
      const dx = (b.left + b.right - a.left - a.right) / 2;
      const dy = (b.top + b.bottom - a.top - a.bottom) / 2;
      const distance = sign * (horizontal ? dx : dy);
      if (distance < 2) continue;
      const cross = Math.abs(horizontal ? dy : dx);
      const overlap = (horizontal ? a.height + b.height : a.width + b.width) / 2 - cross;
      const leaving = region !== slot;
      let acrossColumns = false;
      if (leaving && region) {
        const r = region.getBoundingClientRect();
        if (b.bottom <= r.top || b.top >= r.bottom || b.right <= r.left || b.left >= r.right) continue;
        // A player may be at the top of one column and its controls in the
        // middle of the other. Reserve left/right for crossing that gutter.
        acrossColumns = bounds && (r.right <= bounds.left || r.left >= bounds.right);
      }
      if (horizontal ? overlap <= 0 && !acrossColumns : acrossColumns) continue;
      const sameZone = !leaving && overlap > 0;
      const remembered = leaving && memory.get(region) === el;
      const rank = sameZone ? 0 : remembered ? 1 : overlap > 0 ? 2 : 3;
      const score = rank * (innerHeight + innerWidth) + distance + cross * .55;
      if (score < cost) { best = el; cost = score; }
    }
    return best;
  }

  function move(event) {
    if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.isComposing) return;
    const active = document.activeElement;
    if (!active || active.isContentEditable || active.closest(local)) return;
    const parent = scope();
    if (!parent || (active !== document.body && !parent.contains(active))) return;
    const key = event.key;
    if (parent.matches('dialog[open]') && ['Backspace','Escape','GoBack','BrowserBack'].includes(key)) {
      event.preventDefault();
      if (!event.repeat && parent.dispatchEvent(new Event('cancel', {cancelable:true}))) parent.close();
      return;
    }
    if (key === 'Enter' || key === 'OK' || key === 'Select') {
      if (!active.matches(selector) || !visible(active)) return;
      if (key === 'Enter' && event.isTrusted && active.matches('button,a[href],input,summary')) return;
      event.preventDefault();
      if (!event.repeat && !browsing.has(active)) active.click();
      return;
    }
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(key)) return;
    if (readPage(active,key)) { event.preventDefault(); return; }
    const nodes = targets(parent);
    if (!nodes.length) return;
    const next = nodes.includes(active) ? neighbour(active, nodes, key) : first(nodes);
    event.preventDefault();
    focus(next);
  }

  function connect() {
    const main = document.querySelector('main[data-tv-layout]');
    if (!main || !document.documentElement.dataset.tvboxLayout || main.hasAttribute('data-tvl-ready')) return;
    main.setAttribute('data-tvl-ready','');
    document.addEventListener('focusin', event => remember(event.target));
    document.addEventListener('keydown', move);
    const active = document.activeElement;
    if (main.contains(active)) remember(active);
    syncReading();
    window.addEventListener('resize', syncReading);
    // Lazy controls and closed dialogs may leave focus on the body. Recover
    // without polling or responding to every timer's text-only update.
    new MutationObserver(records => {
      if (records.some(r => r.type === 'attributes' || !r.addedNodes.length || !r.removedNodes.length ||
          [...r.addedNodes, ...r.removedNodes].some(node => node.nodeType === 1 ||
            (node.nodeType === 3 && !node.data.trim())))) syncReading();
    }).observe(document.documentElement, {subtree:true, childList:true, attributes:true,
      attributeFilter:['disabled','hidden','inert','aria-disabled','aria-hidden','open','tabindex',
        'data-tv-keys','data-tv-slot','data-tvbox-layout']});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', connect, {once:true});
  else connect();
})();
