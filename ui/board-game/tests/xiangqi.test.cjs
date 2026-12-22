'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const namespace = 'http://www.w3.org/2000/svg';

// Minimal SVG DOM for structural tests in the offline Node suite.
class Element {
  constructor(ns, tag) {
    this.namespaceURI = ns;
    this.localName = tag;
    this.attrs = {};
    this.children = [];
    this.textContent = '';
  }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  append(...children) { this.children.push(...children); }
  all(tag) {
    return [this, ...this.children.flatMap(child => child.all())]
      .filter(el => !tag || el.localName === tag);
  }
}
function load() {
  const context = {document:{createElementNS:(ns, name) => new Element(ns, name)}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../xiangqi.js'), 'utf8'), context);
  return context.TVXiangqi;
}

test('nine files, ten ranks, a river gap, two palaces and fourteen cannon / pawn marks', () => {
  const board = load().make('xiangqi-board');
  assert.equal(board.localName, 'svg');
  assert.ok(board.all().every(el => el.namespaceURI === namespace));
  const lines = board.all('line').map(el => el.attrs);
  const ranks = lines.filter(l => l.y1 === l.y2);
  const files = lines.filter(l => l.x1 === l.x2);
  assert.equal(new Set(ranks.map(l => l.y1)).size, 10);
  assert.equal(new Set(files.map(l => l.x1)).size, 9);
  assert.equal(lines.filter(l => l.x1 !== l.x2 && l.y1 !== l.y2).length, 4);
  const y = ranks.map(l => Number(l.y1)).sort((a,b) => a-b);
  assert.equal(files.filter(l => Number(l.y1) <= y[4] && Number(l.y2) >= y[5]).length, 2);
  assert.deepEqual(board.all('text').map(el => el.textContent), ['楚河','漢界']);
  assert.equal(board.all('path').filter(el => el.attrs['data-part'] === 'mark').length, 14);
});

test('pieces are centered at the four corner intersections, with distinct side colors', () => {
  const api = load();
  const pieces = [{x:0,y:0,side:'black',label:'車'},{x:8,y:0,side:'black',label:'車'},
                  {x:0,y:9,side:'red',label:'俥'},{x:8,y:9,side:'red',label:'俥'}];
  const board = api.make('xiangqi-board',{pieces});
  const stones = board.all('svg').slice(1);
  assert.equal(stones.length, 4);
  const ranks = board.all('line').map(el => el.attrs).filter(a => a.y1 === a.y2);
  assert.deepEqual(stones.map(({attrs:a}) => [Number(a.x)+Number(a.width)/2, Number(a.y)+Number(a.height)/2]),
    [[+ranks[0].x1,+ranks[0].y1],[+ranks[0].x2,+ranks[0].y1],
      [+ranks[9].x1,+ranks[9].y1],[+ranks[9].x2,+ranks[9].y1]]);
  assert.notEqual(stones[0].all('text')[0].attrs.fill, stones[2].all('text')[0].attrs.fill);
  const red = api.make('xiangqi-piece',{side:'red',label:'帥'});
  assert.equal(red.localName, 'svg');
  assert.equal(red.all('text')[0].textContent, '帥');
});

test('each theme produces a self-contained board and multiple instances have independent paint IDs', () => {
  const api = load(), allIDs = new Set(), colors = new Set();
  for (const theme of ['classic-wood', 'oriental-ink', 'chinese-classic']) {
    const board = api.make('xiangqi-board',{theme,pieces:[{x:4,y:0,side:'black',label:'將'}]});
    colors.add(board.all('text')[0].attrs.fill);
    const ids = board.all().map(n => n.attrs.id).filter(Boolean);
    for (const id of ids) {
      assert.ok(!allIDs.has(id));
      allIDs.add(id);
    }
    for (const node of board.all()) for (const [key,value] of Object.entries(node.attrs)) {
      assert.doesNotMatch(key, /href|^on/i);
      if (value.startsWith('url(')) assert.ok(ids.some(id => value === 'url(#'+id+')'));
    }
  }
  assert.equal(colors.size, 3);
});

test('reject malformed positions, duplicate intersections, unknown components and markup', () => {
  const {make} = load();
  const p = {x:4,y:9,side:'red',label:'帥'};
  for (const pieces of ['invalid', [p,p], [{...p,x:9}], [{...p,y:10}], [{...p,x:-1}],
                        [{...p,y:1.5}], [{...p,x:'3'}], [{...p,label:'<script>'}], [{...p,side:'blue'}]]) {
    assert.throws(() => make('xiangqi-board',{pieces}));
  }
  assert.throws(() => make('xiangqi-piece',{label:'<svg/onload=x>',side:'red'}));
  assert.throws(() => make('xiangqi-board',{theme:'url(https://example.invalid)'}));
  assert.throws(() => make('untrusted',{}));
});
