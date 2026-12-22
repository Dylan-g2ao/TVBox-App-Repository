'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {create} = require('../gomoku.js');

function play(game, moves) {
  for (const [x, y] of moves) assert.equal(game.play(x, y), true, `move ${x}, ${y}`);
}

test('board size and rule are explicit, with a 15 × 15 freestyle default', () => {
  assert.deepEqual(create().snapshot(), {
    size:15, rule:'freestyle', turn:1, moves:[], winner:0, draw:false, line:[], over:false
  });
  for (const size of [9, 13, 15, 19]) {
    const game = create({size, rule:'exact-five'});
    assert.equal(game.snapshot().rule, 'exact-five');
    assert.equal(game.play(size - 1, size - 1), true);
    assert.equal(game.at(size, 0), null);
  }
  for (const invalid of [null, '9', [], {size:11}, {size:'15'}, {size:Infinity}, {rule:'renju'}]) {
    assert.throws(() => create(invalid));
  }
});

test('invalid or occupied intersections never advance the turn or mutate another game', () => {
  const game = create({size:9}), other = create({size:9});
  assert.equal(game.undo(), false);
  assert.equal(game.play(0, 0), true);
  assert.equal(other.at(0, 0), 0);
  const before = game.snapshot();
  assert.equal(game.play(0, 0), false);
  for (const bad of [-1, 9, NaN, 1.1, '1', null, undefined, true, {}, Infinity]) {
    assert.equal(game.play(bad, 1), false);
    assert.equal(game.play(1, bad), false);
    assert.equal(game.at(bad, 1), null);
    assert.equal(game.at(1, bad), null);
  }
  assert.deepEqual(game.snapshot(), before);
  play(game, [[2,1]]);
  assert.equal(game.at(2, 1), 2);
  assert.deepEqual(game.snapshot().moves, [{x:0,y:0,player:1}, {x:2,y:1,player:2}]);
});

for (const [direction, line] of [
  ['horizontal', [[0,8],[1,8],[2,8],[3,8],[4,8]]],
  ['vertical', [[8,0],[8,1],[8,2],[8,3],[8,4]]],
  ['diagonal', [[0,0],[1,1],[2,2],[3,3],[4,4]]],
  ['anti-diagonal', [[0,8],[1,7],[2,6],[3,5],[4,4]]]
]) {
  test(`${direction} win by bridging a gap at the edge, freeze, undo, restart`, () => {
    const game = create({size:9});
    play(game, [line[0],[5,2],line[1],[6,4],line[3],[5,6],line[4],[6,8]]);
    const prior = game.snapshot();
    assert.equal(prior.over, false);
    assert.equal(game.play(...line[2]), true);
    const end = game.snapshot();
    assert.equal(end.winner, 1);
    assert.equal(end.over, true);
    assert.equal(end.draw, false);
    assert.deepEqual(end.line, line.map(([x, y]) => ({x, y})));
    assert.equal(game.play(0, 3), false);
    assert.equal(game.suggest(), null);
    assert.deepEqual(game.snapshot(), end);
    end.moves[0].player = 2;
    end.line[0].x = 99;
    assert.equal(game.snapshot().moves[0].player, 1);
    assert.equal(game.snapshot().line[0].x, line[0][0]);
    assert.equal(game.undo(), true);
    assert.deepEqual(game.snapshot(), prior);
    assert.equal(game.at(...line[2]), 0);
    assert.equal(game.play(...line[2]), true);
    game.reset();
    assert.deepEqual(game.snapshot(), create({size:9}).snapshot());
    assert.equal(game.play(...line[2]), true);
  });
}

test('white can win, and rows never connect across the right board edge', () => {
  const game = create({size:9});
  play(game, [[6,0],[0,5],[7,0],[1,5],[8,0],[2,5],[0,1],[3,5],[1,1],[4,5]]);
  assert.equal(game.snapshot().winner, 2);
  game.undo();
  assert.equal(game.snapshot().turn, 2);
  assert.deepEqual(game.suggest(), {x:4,y:5});
});

test('a six-stone run wins freestyle, but only an exact five wins exact-five', () => {
  const opening = [[0,0],[0,8],[1,0],[2,8],[2,0],[4,8],[4,0],[6,8],[5,0],[8,8]];
  const free = create({size:9});
  play(free, opening);
  assert.deepEqual(free.suggest(), {x:3,y:0});
  play(free, [[3,0]]);
  assert.equal(free.snapshot().winner, 1);
  assert.equal(free.snapshot().line.length, 6);
  const exact = create({size:9,rule:'exact-five'});
  play(exact, [...opening, [3,0]]);
  assert.equal(exact.snapshot().over, false);
  exact.undo();
  play(exact, [[3,1],[0,6],[3,2],[2,6],[3,3],[4,6],[3,4],[6,6],[3,0]]);
  assert.equal(exact.snapshot().winner, 1);
  assert.equal(exact.snapshot().line.length, 5);
});

test('an alternating pattern draws on a full board and undo reopens it', () => {
  const game = create({size:9});
  // XXOOXXOOX and OOXXOOXXO alternate; every axis breaks after at most two stones.
  const black = [], white = [];
  for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) {
    ((Math.floor(x/2) + y) % 2 ? white : black).push([x, y]);
  }
  for (let i = 0; i < 40; i++) play(game, [black[i], white[i]]);
  assert.deepEqual(game.suggest(), {x:8,y:8});
  play(game, [[8,8]]);
  const end = game.snapshot();
  assert.equal(end.over, true);
  assert.equal(end.winner, 0);
  assert.equal(end.draw, true);
  assert.equal(game.suggest(), null);
  assert.equal(game.undo(), true);
  assert.equal(game.snapshot().draw, false);
  assert.equal(game.snapshot().over, false);
});

test('suggestions are deterministic, win before defending, and never mutate play', () => {
  const game = create();
  assert.deepEqual(game.suggest(), {x:7,y:7});
  play(game, [[0,0],[0,2],[1,0],[1,2],[2,0],[2,2],[3,0]]);
  const prior = game.snapshot();
  assert.deepEqual(game.suggest(), {x:4,y:0});
  assert.deepEqual(game.snapshot(), prior);
  play(game, [[3,2]]);
  assert.deepEqual(game.suggest(), {x:4,y:0});
  play(game, [[8,8]]);
  assert.deepEqual(game.suggest(), {x:4,y:2});
});
