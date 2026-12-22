/* TVBox Xiangqi v1 — standalone SVG components, no game logic.
 * make('xiangqi-board', {theme?, pieces?: [{x:0..8, y:0..9, side, label}]})
 * make('xiangqi-piece', {theme?, side:'red'|'black', label:'帥'})
 * Coordinates start in the upper left. The default theme is chinese-classic.
 */
(function (host) {
  'use strict';
  const colors = {
    'classic-wood': {rim:'#733c1a', light:'#ffe5ab', dark:'#d9a267', ink:'#603318', red:'#ab311b'},
    'oriental-ink': {rim:'#234541', light:'#f8f3df', dark:'#d5dfcf', ink:'#244942', red:'#a33331'},
    'chinese-classic': {rim:'#682523', light:'#ffe5b7', dark:'#e3aa72', ink:'#6c2f1a', red:'#aa1915'}
  };
  let serial = 0;
  function el(tag, attrs, text) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const key of Object.keys(attrs)) node.setAttribute(key, attrs[key]);
    if (text) node.textContent = text;
    return node;
  }

  function frame(slug, width, height, theme, label) {
    return el('svg', {
      xmlns:'http://www.w3.org/2000/svg', viewBox:'0 0 ' + width + ' ' + height,
      'data-ui':'component.' + slug, 'data-board-theme':theme, role:'img', 'aria-label':label,
      'text-anchor':'middle', 'font-family':'KaiTi, STKaiti, "Noto Serif CJK SC", serif'
    });
  }

  function shade(root, light, dark) {
    const id = 'tv-xiangqi-' + (++serial);
    const gradient = el('linearGradient', {id, x1:0, x2:0, y1:0, y2:1});
    gradient.append(el('stop', {offset:0, 'stop-color':light}), el('stop', {offset:1, 'stop-color':dark}));
    const defs = el('defs', {});
    defs.append(gradient);
    root.append(defs);
    return 'url(#' + id + ')';
  }

  function piece({side, label}, theme) {
    if (!['red','black'].includes(side) || typeof label !== 'string' ||
        !/^[車俥车馬傌马象相士仕將将帥帅砲炮包兵卒]$/.test(label)) throw new TypeError('无效的棋子');
    const palette = colors[theme], ink = side === 'red' ? palette.red : '#211e1d';
    const root = frame('xiangqi-piece', 100, 100, theme, (side === 'red' ? '红方' : '黑方') + label);
    const disc = (cy,r,fill,stroke,width) => el('circle', {cx:50,cy,r,fill,stroke,'stroke-width':width});
    root.setAttribute('data-side',side);
    root.append(
      disc(54,44,palette.rim,palette.ink,2),
      disc(48,44,shade(root, '#fffae3',palette.dark),palette.rim,2.2),
      disc(48,39,'none',ink,1.3), disc(48,36,'none',ink,2.4),
      el('text', {x:50,y:66,'font-size':48,'font-weight':700,fill:ink},label)
    );
    return root;
  }

  const point = index => 70 + index * 100;
  function drawBoard(board, palette) {
    const {rim, ink, light, dark} = palette;
    const rect = (a, rx, fill, stroke, weight) => el('rect', {
      x:a,y:a,width:940-2*a,height:1040-2*a,rx,fill,stroke,'stroke-width':weight
    });
    board.append(
      rect(2,24,rim,ink,4), rect(11,18,'none','#efc16e',3),
      rect(18,13,shade(board,light,dark),'#44270f',3),
      rect(27,9,'none',light,2), rect(61,0,'none',ink,4)
    );
    const line = (x1,y1,x2,y2) => board.append(el('line', {
      x1:point(x1), y1:point(y1), x2:point(x2), y2:point(y2), stroke:ink, 'stroke-width':3
    }));
    for (let y=0; y<10; y++) line(0,y,8,y);
    line(0,0,0,9);
    line(8,0,8,9);
    for (let x=1; x<8; x++) {
      line(x,0,x,4);
      line(x,5,x,9);
    }
    for (const y of [0,7]) {
      line(3,y,5,y+2);
      line(5,y,3,y+2);
    }
    // The pawn marks at the left and right edges have only two inward arms.
    for (const y of [2,3,6,7]) {
      const files = y === 2 || y === 7 ? [1,7] : [0,2,4,6,8];
      for (const x of files) {
        const left = x > 0 ? 'M-22 -7H-7V-22M-22 7H-7V22' : '';
        const right = x < 8 ? 'M22 -7H7V-22M22 7H7V22' : '';
        board.append(el('path', {
          'data-part':'mark', transform:'translate(' + point(x) + ' ' + point(y) + ')',
          d:left+right, fill:'none', stroke:ink, 'stroke-width':3, 'stroke-linecap':'square'
        }));
      }
    }
    const river = (x,text) => el('text', {
      x,y:546,'font-size':69,'letter-spacing':18,'font-weight':700,fill:ink
    },text);
    board.append(river(279,'楚河'),river(679,'漢界'));
  }

  function make(slug, props = {}) {
    const {theme = 'chinese-classic', pieces = []} = props;
    if (typeof theme !== 'string' || !Object.prototype.hasOwnProperty.call(colors,theme))
      throw new RangeError('未知棋盘主题');
    if (slug === 'xiangqi-piece') return piece(props, theme);
    if (slug !== 'xiangqi-board') throw new RangeError('未知象棋组件');
    if (!Array.isArray(pieces) || pieces.length > 90) throw new TypeError('无效的棋子列表');
    const board = frame(slug, 940, 1040, theme, '中国象棋棋盘');
    drawBoard(board, colors[theme]);
    const occupied = new Set();
    for (const p of pieces) {
      const {x,y} = p;
      if (!Number.isInteger(x) || !Number.isInteger(y) || x<0 || x>8 || y<0 || y>9)
        throw new RangeError('象棋坐标越界');
      if (occupied.has(9*y+x)) throw new RangeError('同一落点不能放置两枚棋子');
      occupied.add(9*y+x);
      const stone = piece(p,theme);
      stone.setAttribute('x',point(x)-50);
      stone.setAttribute('y',point(y)-50);
      stone.setAttribute('width',100);
      stone.setAttribute('height',100);
      board.append(stone);
    }
    return board;
  }

  const api = Object.freeze({make});
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else host.TVXiangqi = api;
})(globalThis);
