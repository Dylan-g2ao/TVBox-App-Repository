(() => {
  'use strict';
  const data = window.TVBOX_UI_DATA;
  const ui = TVBoxUI.create(data);
  const get = id => document.getElementById(id);
  function make(id, props, handle) {
    const el = ui.make(id, props);
    if (handle) el.addEventListener('tv-action', e => handle(e.detail));
    return el;
  }
  ui.connect();
  const views = make('navigation', {items: ['场景预览', '组件图鉴']}, ({value}) => {
    get('scene').hidden = value !== 0;
    get('library').hidden = value !== 1;
    get('notifications').replaceChildren();
  });
  get('views').append(views);

  function select(theme) {
    const slug = theme.id.split('.')[1];
    ui.theme(slug);
    get('themeName').textContent = theme.name;
    for (const b of get('palette').querySelectorAll('button')) {
      b.setAttribute('aria-pressed', b.dataset.theme === slug);
    }
  }
  for (const theme of data.themes) {
    const swatch = document.createElement('button');
    swatch.className = 'swatch';
    swatch.dataset.theme = theme.id.split('.')[1];
    swatch.title = theme.name + ' · ' + theme.description;
    swatch.setAttribute('aria-label', theme.name);
    swatch.style.setProperty('--swatch-accent', theme.colors.accent);
    swatch.style.setProperty('--swatch-bg', theme.colors.background);
    swatch.onclick = () => select(theme);
    get('palette').append(swatch);
  }
  select(data.themes[0]);

  // Deterministic vector scenery. Only the preview uses these illustrations.
  let seed = 72;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  function draw(layer, tag, attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k,v] of Object.entries(attrs)) el.setAttribute(k, v);
    get(layer).append(el);
  }
  for (let n = 0; n < 74; n++) {
    const x = 400 + random() * 800, y = 12 + random() * 180;
    if (n % 9 === 0) draw('skyDots', 'use', {href: '#spark', transform: 'translate(' + x + ' ' + y + ')'});
    else draw('skyDots', 'circle', {cx: x, cy: y, r: random() * 1.6 + .45, opacity: .28 + random() * .72});
  }
  for (let n = 0; n < 55; n++) {
    const y = random() * 74;
    draw('reflections', 'rect', {x: 810 - y + random() * (80 + y * 1.5), y: 315 + y,
      width: random() * 62 + 4, height: 2, rx: 1, opacity: random() * .7 + .1});
  }
  function forest(layer, x, y, end, slope, scale) {
    for (let p = x; p < end; p += 3 + random() * 12) {
      const s = scale * (.25 + random()) * (x > 800 ? (p-x)/(end-x) : (end-p)/(end-x)) + .08;
      draw(layer, 'use', {href: '#pine', transform: 'translate(' + p + ' ' + (y+(p-x)*slope+4) + ') scale(' + s + ')'});
    }
  }
  forest('trees', 392, 252, 670, .26, .84);
  forest('trees', 1002, 327, 1200, -.33, .68);
  forest('nearTrees', 431, 278, 645, .42, 1.35);
  forest('nearTrees', 1000, 385, 1218, -.39, 1.72);

  let timer;
  function notify(message, tone = 'info') {
    clearTimeout(timer);
    get('notifications').replaceChildren(make('toast', {message, tone}));
    timer = setTimeout(() => get('notifications').replaceChildren(), 2200);
  }
  function ask(options, handle) {
    get('notifications').replaceChildren();
    const dialog = make('dialog', options, handle);
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove(), {once:true});
    dialog.showModal();
  }
  const stops = ['晨雾山谷', '松林山脊', '星湖营地', '白云雪峰', '极光海岸'];
  let progress = 60, speed = 1;
  const fly = make('button', {label: '继续飞行'}, () => {
    if (progress === 100) progress = 0;
    progress = Math.min(100, progress + [5,10,20][speed]);
    refresh();
    notify(progress === 100 ? '航程完成，已抵达极光海岸' : '已飞越 ' + progress + '% 的航程', 'success');
  });
  fly.classList.add('fly');
  const reset = make('button', {label:'重置', variant:'secondary'}, () => {
    ask({title:'重置航程？', message:'本次飞行的里程和进度将清零。', confirmLabel:'重置'}, ({action}) => {
      if (action === 'confirm') { progress = 0; refresh(); notify('航程已重置'); }
    });
  });
  get('flightButtons').append(fly, reset);
  views.addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown') return;
    e.preventDefault();
    if (!get('scene').hidden) fly.focus();
    else get('menu').querySelector('[aria-pressed=true]').focus();
  });
  function refresh() {
    const next = Math.min(4, Math.floor(progress / 20));
    get('segment').textContent = '航段 0' + (next+1) + ' / 05';
    fly.textContent = progress === 100 ? '再次飞行' : '继续飞行';
    get('stats').replaceChildren(make('scoreboard', {label:'累计里程', score:progress*24, unit:'km'}),
      make('progress', {label:'航程进度', value:progress}));
    get('destination').replaceChildren(make('card', {title:stops[next],
      tag:progress === 100 ? '终点' : '下一站', description:progress === 100 ? '已完成全部航段' :
        '距离目的地还有 ' + ((next+1)*20-progress)*24 + ' km'}));
  }
  get('controls').append(make('switch',{label:'飞行轨迹'}, ({value}) => {
    get('route').style.display = value ? '' : 'none';
  }), make('selector', {label:'速度', items:['慢速','标准','快速']}, ({value}) => { speed = value; }));
  refresh();

  function display(def) {
    const slug = def.id.split('.')[1];
    const example = get('example');
    const response = get('response');
    get('identity').textContent = def.id + '  /  v' + def.version;
    get('componentName').textContent = def.name;
    get('summary').textContent = def.description;
    response.textContent = '';
    for (const b of get('menu').children) b.setAttribute('aria-pressed', b.dataset.demo === slug);
    function feedback({action, value}) {
      response.textContent = '事件  ' + action + (value == null ? '' : '  ·  ' + value);
    }
    if (slug === 'dialog') {
      example.replaceChildren(make('button', {label:'打开弹窗'}, () => ask({}, feedback)));
    } else if (slug === 'button') {
      example.replaceChildren(...['primary','secondary','danger'].map((variant, i) =>
        make('button', {variant, label:['开始','返回','删除'][i]}, detail => {
          feedback(detail);
          notify(['开始','返回','删除'][i] + '按钮已触发');
        })));
    } else {
      example.replaceChildren(make(slug, {}, feedback));
    }
  }
  for (const def of data.components) {
    const b = make('list-item', {title:def.name, description:''}, () => display(def));
    b.dataset.demo = def.id.split('.')[1];
    get('menu').append(b);
  }
  display(data.components[0]);
  views.querySelector('button').focus({preventScroll:true});
})();
