/* TVBox board components v1. All coordinates are zero-based intersections. */
(function (host) {
  'use strict';
  const themes = Object.freeze(['classic-wood', 'oriental-ink', 'chinese-classic']);
  const sizes = [9, 13, 15, 19];
  const directions = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
  function theme(root, name) {
    root.dataset.boardTheme = themes.includes(name) ? name : themes[0];
    return root;
  }

  function geometry(size = 15) {
    if (!sizes.includes(size)) throw new RangeError('棋盘尺寸无效');
    const mid = Math.floor(size / 2), edge = size === 9 ? 2 : 3;
    const stars = [{x: mid, y: mid}];
    for (const i of [edge, size - 1 - edge]) {
      for (const j of [edge, size - 1 - edge]) stars.push({x: i, y: j});
      if (size === 19) stars.push({x: mid, y: i}, {x: i, y: mid});
    }
    const cell = 1 / (size + 1);
    const valid = v => Number.isInteger(v) && v >= 0 && v < size;
    const clamp = v => Math.max(0, Math.min(size - 1, v));
    return {
      size, cell, stars,
      point(x, y) {
        if (!valid(x) || !valid(y)) throw new RangeError('棋盘坐标越界');
        return {x: (x + 1) * cell, y: (y + 1) * cell};
      },
      label(x, y) {
        // Screen coordinates grow downward. Board ranks start at the bottom.
        return String.fromCharCode(65 + x) + (size - y);
      },
      pick(rect, clientX, clientY) {
        const index = (offset, length) => Math.round(offset / (length * cell)) - 1;
        const x = index(clientX - rect.left, rect.width);
        const y = index(clientY - rect.top, rect.height);
        return valid(x) && valid(y) ? {x, y} : null;
      },
      step(cursor, key) {
        const [dx, dy] = directions[key];
        return {x: clamp(cursor.x + dx), y: clamp(cursor.y + dy)};
      }
    };
  }

  function duration(ms) {
    const n = Math.max(0, Math.floor(ms / 1000));
    const pad = value => String(value).padStart(2, '0');
    return (n >= 3600 ? Math.floor(n / 3600) + ':' : '') +
      pad(Math.floor(n / 60) % 60) + ':' + pad(n % 60);
  }

  function element(tag, cls, text) {
    const node = document.createElement(tag);
    node.className = 'tbg-' + cls;
    if (text != null) node.textContent = text;
    return node;
  }
  const div = (cls, text) => element('div', cls, text);
  const span = (cls, text) => element('span', cls, text);

  function gridBoard({size = 15} = {}) {
    const geo = geometry(size);
    const grid = div('grid');
    grid.tabIndex = 0;
    grid.dataset.gomokuGrid = String(size);
    grid.setAttribute('role', 'grid');
    grid.setAttribute('aria-rowcount', size);
    grid.setAttribute('aria-colcount', size);
    let paths = '', labels = '';
    for (let i = 0; i < size; i++) {
      paths += 'M0 ' + i + 'H' + (size-1) + 'M' + i + ' 0V' + (size-1);
      labels += '<text x="' + i + '" y="-.57">' + String.fromCharCode(65+i) + '</text>' +
        '<text x="-.59" y="' + i + '">' + (size-i) + '</text>';
    }
    // A handful of paths create naturally varying grain without bitmap assets or filters.
    let grain = '';
    for (let layer = 0; layer < 4; layer++) {
      let strokes = '';
      for (let row = -1; row < 35; row++) {
        const y = row * 18 + layer * 4 + Math.round(Math.sin(row*17 + layer)*2);
        const bend = Math.round(4 * Math.cos(y/28) + 3 * Math.sin(y/13));
        strokes += 'M0 ' + y + 'q74 ' + bend + ' 150 0t150 ' + bend + 't150 0t150 ' + -bend;
      }
      grain += '<path d="' + strokes + '" stroke-width="' + [.7,1,2,.55][layer] + '"/>';
    }
    const stars = geo.stars.map(p=>'<circle cx="' + p.x + '" cy="' + p.y + '" r=".108"/>').join('');
    // Only validated sizes and fixed labels are interpolated into SVG.
    grid.innerHTML = '<svg class="tbg-wood" viewBox="0 0 600 600" fill="none" aria-hidden="true">' + grain + '</svg>' +
      '<svg class="tbg-lines" viewBox="-1 -1 ' + (size+1) + ' ' + (size+1) + '" aria-hidden="true">' +
      '<path d="' + paths + '" fill="none" stroke="currentColor" stroke-width=".034"/>' +
      '<rect width="' + (size-1) + '" height="' + (size-1) + '" fill="none" stroke="currentColor" stroke-width=".057"/>' +
      '<g fill="currentColor">' + stars + '</g><g fill="currentColor" font-family="Arial,sans-serif" font-size=".43" ' +
      'text-anchor="middle" dominant-baseline="central">' + labels + '</g></svg>';
    return grid;
  }

  function atPoint(kind, props, fraction) {
    const geo = geometry(props.size);
    const point = geo.point(props.x, props.y);
    const item = span(kind);
    item.dataset.x = String(props.x);
    item.dataset.y = String(props.y);
    item.style.left = point.x*100 + '%';
    item.style.top = point.y*100 + '%';
    item.style.width = item.style.height = geo.cell * fraction * 100 + '%';
    item.setAttribute('aria-hidden', 'true');
    return item;
  }

  function stone(props) {
    if (props.player !== 1 && props.player !== 2) throw new RangeError('棋子颜色无效');
    const item = atPoint('stone', props, .91);
    item.dataset.gomokuStone = String(props.player);
    item.classList.add(props.player === 1 ? 'tbg-black' : 'tbg-white');
    return item;
  }

  function cursor(props) {
    const item = atPoint('cursor', props, 1.09);
    item.dataset.gomokuCursor = '';
    item.innerHTML = '<svg viewBox="0 0 36 36" fill="none" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M2 12V2H12 M24 2H34V12 M34 24V34H24 M12 34H2V24" stroke="#fff5dd" stroke-width="5"/>' +
      '<path d="M2 12V2H12 M24 2H34V12 M34 24V34H24 M12 34H2V24" stroke="currentColor" stroke-width="3"/></svg>';
    return item;
  }

  function lastMove(props) {
    const item = atPoint('last', props, .27);
    item.dataset.gomokuLast = '';
    return item;
  }

  function legalMoves({size = 15, points = []} = {}) {
    const layer = div('legal');
    layer.setAttribute('aria-hidden','true');
    for (const p of points) layer.append(atPoint('hint', {x:p.x,y:p.y,size}, .33));
    return layer;
  }

  function gameClock({ms = 0} = {}) {
    const item = element('time', 'clock', duration(ms));
    item.setAttribute('aria-label', '用时');
    return item;
  }

  function playerPanel({player = 1, label, active = false, ms = 0} = {}) {
    const row = div('player');
    row.dataset.player = String(player);
    row.classList.toggle('tbg-active', active);
    row.append(span('sample tbg-' + (player === 1 ? 'black' : 'white')),
      span('player-label', label || (player === 1 ? '黑方' : '白方')), span('turn', '落子中'), gameClock({ms}));
    return row;
  }

  const icons = {
    undo: 'M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2',
    hint: 'M9 21h6M10 18h4c0-4 5-4 5-9a7 7 0 0 0-14 0c0 5 5 5 5 9ZM12 18v-7',
    restart: 'M4 4v6h6M4 10a8.5 8.5 0 1 1 .7 6',
    move: 'M3 12h18M12 3v18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',
    right: 'M3 12h16M13 6l6 6-6 6'
  };
  function icon(name) {
    const item = span('icon');
    item.setAttribute('aria-hidden','true');
    item.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round"><path d="' + icons[name] + '"/></svg>';
    return item;
  }
  function action(key, label) {
    const button = element('button','button');
    button.type = 'button';
    button.dataset.gomokuAction = key;
    if (icons[key]) button.append(icon(key));
    button.append(span('action-label',label));
    return button;
  }
  function resultDialog({title='本局结束', message='', confirmLabel='再来一局', cancelLabel='复盘'} = {}) {
    const layer = div('veil');
    layer.dataset.gomokuResult = '';
    const card = div('dialog');
    card.setAttribute('role','dialog');
    card.setAttribute('aria-modal','true');
    card.setAttribute('aria-label',title);
    const buttons = div('actions');
    buttons.append(action('cancel',cancelLabel), action('confirm',confirmLabel));
    card.append(element('h2','heading',title),div('message',message),buttons);
    layer.append(card);
    return layer;
  }

  const components = Object.freeze({
    'grid-board': gridBoard, stone, cursor, 'last-move': lastMove, 'legal-moves': legalMoves,
    'player-panel': playerPanel, 'game-clock': gameClock, 'result-dialog': resultDialog
  });
  function make(slug, props={}) {
    if (Object.prototype.hasOwnProperty.call(components, slug)) return components[slug](props);
    if ((slug === 'xiangqi-board' || slug === 'xiangqi-piece') && host.TVXiangqi) {
      return host.TVXiangqi.make(slug, props);
    }
    throw new RangeError('未知棋类组件');
  }
  // Three layers of ridgelines and a carved silhouette. Decorative graphics
  // carry no game data and can be omitted without affecting keyboard play.
  function scenery() {
    const art = div('art');
    art.setAttribute('aria-hidden','true');
    art.innerHTML = '<svg viewBox="0 0 240 108" preserveAspectRatio="xMaxYMax meet">' +
      '<circle class="tbg-sun" cx="162" cy="43" r="28"/>' +
      '<path fill="currentColor" opacity=".34" d="M0 108L35 88 48 90 84 62 97 66 119 48 128 50 151 27 161 42 171 44 202 77 232 66 240 69V108Z"/>' +
      '<path fill="currentColor" opacity=".66" d="M8 108L50 97 77 82 93 86 117 75 130 81 164 63 180 67 211 43 225 54 240 50V108Z"/>' +
      '<path fill="currentColor" d="M45 108Q80 99 116 97T180 83Q213 66 240 70V108Z"/>' +
      '<g class="tbg-grove" fill="currentColor">' +
      '<path d="M192 84l8-14h-5l7-12h-4l8-15 8 15h-4l7 12h-5l8 14zM219 79l6-10h-3l6-13 6 13h-3l7 10zM177 91l6-12h-4l7-13 7 13h-4l6 12z"/>' +
      '<path d="M180 31q6-3 10 2 2-6 10-6-8 3-9 10-4-5-11-6zM92 44q5-2 10 2 3-7 10-7-7 3-9 10-6-5-11-5zM78 53q5-1 7 2 2-4 7-4-5 2-6 6-3-3-8-4z"/></g>' +
      '<path class="tbg-tower" fill="currentColor" d="M184 87V72l-8-4q17-2 24-13 7 11 24 13l-8 4V87Zm5-15v11h8V72zm14 0v11h8V72zM187 60v-7l-7-3q14-2 20-12 6 10 20 12l-7 3v7l-13-6zm4-15v-6l-7-3q11-2 15-12v-5h2v5q4 10 15 12l-7 3v6l-9-5z" fill-rule="evenodd"/></svg>';
    return art;
  }

  function mount(root, {theme: palette, title='五子棋', size=15, mode='local', rule='freestyle'} = {}) {
    if (!host.TVGomoku) throw new Error('缺少 TVGomoku 规则引擎');
    if (size !== 15) throw new RangeError('五子棋使用标准 15 路棋盘');
    if (mode !== 'local' && mode !== 'cpu') throw new RangeError('不支持的对局模式');
    const game = host.TVGomoku.create({size, rule});
    const geo = geometry(size);
    const cpu = mode === 'cpu';
    const center = () => ({x:Math.floor(size/2), y:Math.floor(size/2)});
    const focus = el => el.focus({preventScroll:true});
    let point = center(), state = game.snapshot(), dialog = null, thinking, tick, stopped = false;
    const elapsed = [0,0,0];
    let start = performance.now(), visible = !document.hidden;
    root.tvGomoku?.destroy();
    const app = theme(div('app'), palette);
    app.dataset.ui = 'board.gomoku';
    const stage = div('stage'), frame = div('frame'), grid = gridBoard({size});
    const pieces = div('pieces'), overlay = div('overlay');
    grid.append(pieces, overlay);
    frame.append(grid);
    const panel = element('aside','side');
    const header = element('header','head');
    const words = Array.from(String(title).trim() || '五子棋').slice(0,16);
    header.classList.toggle('tbg-long', words.length > 4);
    const heading = element('h1','title',words.join(''));
    heading.style.setProperty('--tbg-size', Math.min(8, 49/words.length) + '');
    const top = div('top');
    top.append(span('seal','弈'), heading);
    header.append(scenery(),top,div('meta',(cpu?'人机对弈':'双人对弈')+'　·　'+size+' × '+size+'　·　'+
      (rule==='exact-five'?'恰好五连':'自由连五')));
    const players = [playerPanel({player:1, label:cpu?'你 · 黑方':'黑方'}),
                     playerPanel({player:2, label:cpu?'电脑 · 白方':'白方'})];
    const status = div('status');
    status.setAttribute('role','status');
    const count = span('count'), note = span('note'), coordinate = span('coordinate');
    status.append(count,note,coordinate);
    const buttons = div('actions');
    const undo = action('undo','悔棋'), hint = action('hint','提示'), restart = action('restart','重开');
    buttons.append(undo,hint,restart);
    const help = element('footer','help');
    for (const [k, name] of [['move','移动'],['OK','落子'],['right','菜单']]) {
      const item = span('key');
      if (k==='right') item.append(span('key-label','右边界'));
      item.append(k==='OK' ? span('ok',k) : icon(k),span('key-label',name));
      help.append(item);
    }
    panel.append(header,...players,status,buttons,help);
    stage.append(frame,panel);
    app.append(stage);
    root.replaceChildren(app);

    function clock() {
      const now = performance.now();
      // On visibilitychange the interval belongs to the previous visibility state.
      if (!dialog && visible && !state.over) elapsed[state.turn] += now - start;
      visible = !document.hidden;
      start = now;
      players.forEach((row,i)=>{
        const label = row.querySelector('time'), value = duration(elapsed[i+1]);
        if (label.textContent !== value) label.textContent = value;
      });
    }
    function showPoint(suggestion=false) {
      const mark = cursor({...point,size});
      const occupied = game.at(point.x,point.y) !== 0;
      if (!occupied && !state.over) mark.classList.add('tbg-open');
      overlay.replaceChildren(mark);
      if (suggestion) overlay.append(legalMoves({size,points:[point]}));
      coordinate.textContent = '光标 ' + geo.label(point.x,point.y);
      grid.setAttribute('aria-label',size+' 路棋盘，'+geo.label(point.x,point.y)+
        (occupied?'，此处已有棋子':'，可落子'));
      note.textContent = state.over ? '本局结束' : suggestion ? '推荐落点' :
        cpu && state.turn===2 ? '电脑思考中' : state.moves.length ? '' : '黑方先行';
    }
    function paint() {
      state = game.snapshot();
      const last = state.moves[state.moves.length-1];
      const board = document.createDocumentFragment();
      for (const m of state.moves) {
        const item = stone({...m,size});
        if (state.line.some(p=>p.x===m.x && p.y===m.y)) item.classList.add('tbg-win');
        board.append(item);
      }
      if (last) board.append(lastMove({...last,size}));
      pieces.replaceChildren(board);
      players.forEach((el,i)=>{
        el.classList.toggle('tbg-active', i+1===(state.winner || state.turn) && !state.draw);
        el.querySelector('.tbg-turn').textContent = state.over?'胜':'落子中';
      });
      count.textContent = state.moves.length + ' 手';
      undo.disabled = !last;
      hint.disabled = state.over || (cpu && state.turn === 2);
      showPoint();
      clock();
    }
    function cancelCPU() {
      clearTimeout(thinking);
      thinking = undefined;
    }
    function scheduleCPU() {
      if (!cpu || state.turn!==2 || state.over || dialog || stopped || thinking!==undefined) return;
      thinking = setTimeout(()=>{
        thinking = undefined;
        const move = game.suggest();
        if (move) play(move);
      },400);
    }
    function ask(restartOnly) {
      cancelCPU();
      clock();
      const title = state.draw ? '平局' : (state.winner===1?'黑方':'白方')+'获胜';
      dialog = resultDialog(restartOnly ? {title:'重新开局？', message:'当前棋局将清空，黑方先行。', confirmLabel:'重开',cancelLabel:'取消'} :
        {title, message:'本局共 '+state.moves.length+' 手'});
      if (restartOnly) delete dialog.dataset.gomokuResult;
      stage.setAttribute('inert','');
      app.append(dialog);
      focus(dialog.querySelector('[data-gomoku-action="'+(restartOnly?'cancel':'confirm')+'"]'));
    }
    function dismiss(reset) {
      clock();
      dialog.remove();
      dialog = null;
      stage.removeAttribute('inert');
      if (reset) {
        cancelCPU();
        game.reset();
        point = center();
        elapsed.fill(0);
        paint();
      }
      focus(grid);
      scheduleCPU();
    }
    function play(move) {
      clock();
      if (!game.play(move.x,move.y)) {
        note.textContent = '此处已有棋子';
        return;
      }
      paint();
      if (state.over) ask(false);
      else scheduleCPU();
    }
    function place() {
      if (dialog) return;
      focus(grid);
      if (state.over) ask(false);
      else if (!cpu || state.turn===1) play(point);
    }
    function operate(key) {
      if (dialog) {
        if (key==='confirm' || key==='cancel') dismiss(key==='confirm');
        return;
      }
      if (key==='restart') return ask(true);
      if (key==='undo' && !undo.disabled) {
        cancelCPU();
        clock();
        const moves = state.moves;
        const pair = cpu && moves[moves.length-1].player===2;
        const last = moves[moves.length-(pair?2:1)];
        point = {x:last.x,y:last.y};
        game.undo();
        if (pair) game.undo();
        paint();
      }
      if (key==='hint' && !hint.disabled) {
        const move = game.suggest();
        if (move) {point = {x:move.x,y:move.y}; showPoint(true);}
      }
      focus(grid);
    }
    app.addEventListener('click',e=>{
      const b = e.target.closest('[data-gomoku-action]');
      if (b && !b.disabled) return operate(b.dataset.gomokuAction);
      if (dialog || !grid.contains(e.target)) return;
      const next = geo.pick(grid.getBoundingClientRect(),e.clientX,e.clientY);
      if (next) {point = next;showPoint();place();}
    });
    function keydown(e) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (!app.contains(e.target) && !((e.target===document || e.target===document.body) &&
          document.querySelector('.tbg-app')===app)) return;
      const k=e.key, arrow=Object.prototype.hasOwnProperty.call(directions,k);
      const ok = k==='Enter' || k===' ' || k==='Select' || k==='OK';
      const menu = k==='Escape' || k==='Backspace' || k==='ContextMenu' || k==='BrowserBack' || k==='GoBack';
      if (!arrow && !ok && !menu && k!=='Tab') return;
      e.preventDefault();
      e.stopPropagation();
      if ((menu || ok) && e.repeat) return;
      const targets = Array.from((dialog || buttons).querySelectorAll('button:not(:disabled)'));
      const index = targets.indexOf(document.activeElement);
      if (menu) {
        if (dialog) dismiss(false);
        else focus(index===-1 ? targets[0] : grid);
      } else if (ok) {
        if (index!==-1) targets[index].click();
        else if (!dialog) place();
      } else if (k==='Tab' || dialog || index!==-1) {
        if (!dialog && (k==='ArrowUp' || (k==='ArrowLeft' && index===0))) return focus(grid);
        const delta = k==='ArrowLeft' || k==='ArrowUp' || (k==='Tab' && e.shiftKey) ? -1 : 1;
        if (!dialog && k==='Tab' && (index===targets.length-1 && delta>0 || index===0 && delta<0))
          return focus(grid);
        focus(targets[(index+delta+targets.length)%targets.length]);
      } else {
        // TV hosts may reserve Back. A fresh Right press at the edge enters
        // the controls, while holding Right stops on the last intersection.
        if (k==='ArrowRight' && point.x===size-1 && !e.repeat) return focus(targets[0]);
        focus(grid);
        point = geo.step(point,k);
        showPoint();
      }
    }
    const controller = Object.freeze({
      snapshot:()=>({...game.snapshot(),mode,cursor:{...point}}),
      destroy() {
        if (stopped) return;
        stopped = true;
        cancelCPU();
        clearInterval(tick);
        document.removeEventListener('keydown',keydown);
        document.removeEventListener('visibilitychange',clock);
        app.remove();
        if (root.tvGomoku===controller) delete root.tvGomoku;
      }
    });
    root.tvGomoku = controller;
    document.addEventListener('keydown',keydown);
    document.addEventListener('visibilitychange',clock);
    paint();
    focus(grid);
    tick = setInterval(clock,500);
    return controller;
  }
  const api = Object.freeze({theme, themes, geometry, duration, components, make, mount});
  if (typeof module === 'object' && module.exports) module.exports = api;
  else host.TVBoard = api;
})(globalThis);
