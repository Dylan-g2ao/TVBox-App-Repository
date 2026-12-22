import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const digest = text => createHash('sha256').update(text).digest('hex');
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const runtime = ['board.css', 'gomoku.js', 'board.js', 'mount.js', 'xiangqi.js'].map(path => ({
  path, sha256: digest(read(path))
}));
const themes = [
  ['classic-wood', '原木', '暖木棋盘、深松绿背景和琥珀色强调', '#112a28', '#f5c778'],
  ['oriental-ink', '东方水墨', '浅色宣纸、青灰山影和墨绿强调', '#e2e8db', '#14615b'],
  ['chinese-classic', '古典国风', '朱红底色、暖金高光和檀木棋盘', '#46151c', '#f9cf73']
].map(([id, name, description, background, accent]) =>
  ({id, name, description, background, accent, preview: 'previews/' + id + '.png'}));
const components = [
  ['grid-board', '交点棋盘', 'size'],
  ['stone', '黑白棋子', 'size x y player'],
  ['cursor', '落点光标', 'size x y'],
  ['last-move', '上一手标记', 'size x y'],
  ['legal-moves', '可落点标记', 'size points'],
  ['player-panel', '棋手面板', 'player label active ms'],
  ['game-clock', '对局时钟', 'ms'],
  ['result-dialog', '对局弹窗', 'title message confirmLabel cancelLabel'],
  ['xiangqi-board', '中国象棋棋盘', 'theme pieces'],
  ['xiangqi-piece', '中国象棋棋子', 'theme side label']
].map(([id, name, props]) => ({id, name, props: props.split(' '),
  path: id.startsWith('xiangqi-') ? 'xiangqi.js' : 'board.js'}));
const engines = [{id:'gomoku', name:'五子棋', version:1, path:'gomoku.js',
  sizes:[15], origin:'bottom-left', center:'H8', stars:['D4','D12','L4','L12'],
  rules:['freestyle','exact-five'], modes:['local','cpu']}];
const catalog = JSON.stringify({schemaVersion:1, themes, components, engines, runtime}, null, 2) + '\n';
if (process.argv.includes('--check')) {
  assert.equal(read('catalog.json'), catalog, 'Run node ui/tools/build.mjs to refresh the board catalog');
} else writeFileSync(new URL('catalog.json', import.meta.url), catalog);
export const extension = {id:'board-game', version:1, path:'board-game/catalog.json', sha256:digest(catalog)};
console.log('Board games: ' + themes.length + ' themes, ' + components.length + ' components, 1 engine');
