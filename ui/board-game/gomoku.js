/* TVBox Gomoku v1. Zero-based intersections. Black = 1, white = 2. */
(function () {
  'use strict';
  const axes = [[1, 0], [0, 1], [1, 1], [1, -1]];

  function create(options = {}) {
    if (!options || typeof options !== 'object' || Array.isArray(options)) throw new TypeError('无效的棋局配置');
    const {size = 15, rule = 'freestyle'} = options;
    if (![9, 13, 15, 19].includes(size)) throw new RangeError('棋盘边长应为 9、13、15 或 19');
    if (rule !== 'freestyle' && rule !== 'exact-five') throw new RangeError('不支持的五子棋规则');

    const board = new Uint8Array(size * size), moves = [];
    let line = [];
    const turn = () => 1 + moves.length % 2;
    const over = () => line.length > 0 || moves.length === board.length;
    const valid = n => Number.isInteger(n) && n >= 0 && n < size;
    const at = (x, y) => valid(x) && valid(y) ? board[y * size + x] : null;

    // Include the proposed stone without writing to the board. Reading both
    // ends of an axis also finds wins made by closing a gap in an existing run.
    function span(x, y, player, dx, dy) {
      let left = 1, right = 1;
      while (at(x - dx * left, y - dy * left) === player) left++;
      while (at(x + dx * right, y + dy * right) === player) right++;
      const count = left + right - 1;
      const open = Number(at(x - dx * left, y - dy * left) === 0)
                 + Number(at(x + dx * right, y + dy * right) === 0);
      return {count, open, start:1 - left, win:count === 5 || (rule === 'freestyle' && count > 5)};
    }

    function play(x, y) {
      if (over() || at(x, y) !== 0) return false;
      const player = turn();
      board[y * size + x] = player;
      moves.push({x, y, player});
      for (const [dx, dy] of axes) {
        const run = span(x, y, player, dx, dy);
        if (!run.win) continue;
        for (let i = run.start; i < run.start + run.count; i++) {
          line.push({x:x + dx * i, y:y + dy * i});
        }
        break;
      }
      return true;
    }

    function undo() {
      const move = moves.pop();
      if (!move) return false;
      board[move.y * size + move.x] = 0;
      // No move can follow a terminal position.
      line = [];
      return true;
    }

    function reset() {
      board.fill(0);
      moves.length = 0;
      line = [];
    }

    function snapshot() {
      return {size, rule, turn:turn(), moves:moves.map(m => ({...m})),
        winner:line.length ? moves[moves.length - 1].player : 0,
        draw:over() && !line.length, line:line.map(p => ({...p})), over:over()};
    }

    // Prefer an immediate win, then a forced block. Otherwise favor long
    // open runs for either side, using center distance to break ties.
    function potential(x, y, player) {
      let value = 0;
      for (const [dx, dy] of axes) {
        const run = span(x, y, player, dx, dy);
        if (run.win) return 1e7;
        if (run.count < 5) value += run.open * 10 ** run.count;
      }
      return value;
    }

    function suggest() {
      if (over()) return null;
      const center = (size - 1) / 2;
      if (!moves.length) return {x:center, y:center};
      const player = turn();
      let best = null, score = -Infinity;
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        if (at(x, y)) continue;
        const value = 11 * potential(x, y, player) + 10 * potential(x, y, 3 - player)
                      - Math.abs(x - center) - Math.abs(y - center);
        if (value > score) {
          score = value;
          best = {x, y};
        }
      }
      return best;
    }

    return Object.freeze({at, play, undo, reset, snapshot, suggest});
  }

  const api = Object.freeze({create});
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else globalThis.TVGomoku = api;
})();
