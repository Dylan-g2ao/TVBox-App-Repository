'use strict';

const fixture = document.getElementById('fixture');
const report = document.getElementById('report');
let step = '载入界面库';
function check(ok, message) {
  if (!ok) throw new Error(message);
}

try {
  const ui = TVBoxUI.create(window.TVBOX_UI_DATA);
  const accents = new Set();
  function mount(slug, props = {}) {
    const el = ui.make(slug, props);
    fixture.replaceChildren(el);
    check(el.classList.contains('tv-' + slug), slug + ' 缺少根样式');
    return el;
  }
  for (const theme of ['midnight', 'minimal-light', 'kids', 'nature', 'neon']) {
    step = theme;
    ui.theme(theme, document.documentElement);
    for (const slug of ['button', 'card', 'dialog', 'progress', 'scoreboard',
      'navigation', 'list-item', 'switch', 'selector', 'toast']) {
      step = theme + ' / ' + slug;
      const el = mount(slug);
      if (slug === 'dialog') el.showModal();
      check(el.offsetWidth && el.offsetHeight, '组件未渲染');
      if (slug === 'dialog') el.close();
      if (slug === 'button') accents.add(getComputedStyle(el).backgroundColor);
    }
  }
  check(accents.size === 5, '五套主题的主按钮未正确换色');
  ui.theme('midnight', document.documentElement);

  const events = [];
  fixture.addEventListener('tv-action', e => events.push(e.detail));
  const disconnect = ui.connect(fixture);
  function press(el, key) {
    el.dispatchEvent(new KeyboardEvent('keydown', {key, bubbles: true, cancelable: true}));
  }
  function expect(action, value) {
    check(events.length === 1 && events[0].action === action, '预期单次 ' + action);
    if (value !== undefined) check(events[0].value === value, '事件值错误');
    events.length = 0;
  }
  for (const slug of ['button', 'list-item', 'switch']) {
    step = slug;
    mount(slug, {disabled: true}).click();
    check(!events.length, '禁用时仍可点击');
    mount(slug, slug === 'switch' ? {checked: false} : {}).click();
    if (slug === 'switch') expect('change', true);
    else expect('activate');
  }
  step = '栏目选择';
  const nav = mount('navigation', {selected: 0});
  const second = nav.querySelectorAll('button')[1];
  nav.querySelector('button').focus();
  press(document.activeElement, 'ArrowRight');
  check(document.activeElement === second, '方向键未移动焦点');
  second.click();
  expect('change', 1);
  check(second.matches('[aria-current="page"]'), '未标记当前栏目');

  step = '选项选择器';
  const picker = mount('selector', {selected: 1});
  const [prev, next] = picker.querySelectorAll('button');
  next.click();
  expect('change', 2);
  prev.click();
  expect('change', 1);
  for (const [key, expected] of [['ArrowLeft', 0], ['ArrowRight', 1]]) {
    press(next, key);
    expect('change', expected);
    check(document.activeElement === (expected === 0 ? prev : next), '方向键与焦点方向不一致');
  }
  step = '弹窗';
  for (const [i, action] of ['cancel', 'confirm'].entries()) {
    const dialog = mount('dialog');
    dialog.showModal();
    dialog.querySelectorAll('button')[i].click();
    expect(action);
    check(!dialog.open, '弹窗未关闭');
  }
  const modal = mount('dialog');
  modal.showModal();
  press(modal, 'Backspace');
  expect('cancel');
  disconnect();

  step = '内容与状态';
  const title = '<em>第 1 关</em>';
  const card = mount('card', {title});
  check(!card.querySelector('em') && card.textContent.includes(title), '卡片未按纯文本显示');
  check(mount('scoreboard', {score: 654321}).textContent.includes('654,321'), '得分格式');
  mount('progress', {value: 23});
  check(fixture.querySelector('[role="progressbar"][aria-valuenow="23"]'), '进度值');
  mount('toast');
  check(fixture.querySelector('[role="status"]'), '提示缺少状态语义');

  step = '输入约束';
  for (const [slug, props] of [
    ['progress', {value: 101}], ['scoreboard', {score: 1.5}], ['button', {variant: 'x'}],
    ['switch', {checked: 1}], ['navigation', {items: []}], ['selector', {items: ['甲'], selected: 1}],
    ['toast', {message: '长'.repeat(121)}], ['button', {onclick: 'handler'}],
  ]) {
    let rejected = false;
    try { ui.make(slug, props); } catch { rejected = true; }
    check(rejected, slug + ' 接受了无效输入');
  }
  report.textContent = '通过 · 5 套主题 × 10 个组件，交互事件、禁用状态、文本转义与输入约束均正常。';
  document.body.dataset.result = 'pass';
} catch (error) {
  report.textContent = '失败 · ' + step + '\n' + error.stack;
  document.body.dataset.result = 'fail';
} finally {
  fixture.replaceChildren();
}
