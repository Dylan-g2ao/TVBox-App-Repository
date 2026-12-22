# TVBox 棋类游戏

下载整个 [ui 目录](../)，在浏览器打开 [棋类图库](index.html)。选择获胜条件、主题与双人或人机对弈。对局、计时和提示均可离线使用。

| 原木 · `classic-wood` | 东方水墨 · `oriental-ink` | 古典国风 · `chinese-classic` |
| --- | --- | --- |
| ![原木主题双人局](previews/classic-wood.png) | ![水墨主题人机局](previews/oriental-ink.png) | ![国风主题双人局](previews/chinese-classic.png) |

## 操作与规则

- 方向键移动一格，确认键落子。光标在右边界时松开并再按右键进入菜单，首项按左键返回。键盘也可按 Esc。鼠标和触屏可直接选择交点。
- 五子棋按[《中国五子棋竞赛规则（2025 年版）》第 1 条](https://www.sport.gov.cn/qpzx/n27319064/n27319033/c29229339/part/29229549.pdf#page=3)绘制标准 15 路棋盘，共 225 个交点。左下角 A1，右上角 O15，天元 H8，四个星位 D4、D12、L4、L12。
- 黑先，黑白轮流落子。越界、重复占位和终局后落子均无效。满盘无人获胜为和棋。
- 默认 `freestyle` 横、竖或两条斜线任一方向连续五子及以上获胜。`exact-five` 要求恰好五子，六连或更长的连线本身不获胜。两种规则均无禁手。
- `local` 为同屏双人，悔棋撤回最后一手。`cpu` 为玩家执黑，电脑执白。电脑优先尝试获胜、封堵对方，再根据局部连子和开放端选择交点。人机悔棋退回到玩家上次落子前。提示只移动光标，时钟记录累计用时。
- 重开需要确认。终局后可查看棋盘或再来一局。图库试玩时在操作栏按下键可选中返回图库。

## 嵌入五子棋

把示例放在此目录即可运行。用 `TVBoard.mount` 挂载时无需另外引入自动挂载脚本。

```html
<!doctype html>
<html lang="zh-CN" data-tvbox-gomoku="1">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <link rel="stylesheet" href="board.css">
</head>
<body>
  <main data-gomoku-root></main>
  <script src="gomoku.js"></script>
  <script src="board.js"></script>
  <script>
    const controller = TVBoard.mount(document.querySelector('main'), {
      title:'竹影', theme:'oriental-ink', size:15, mode:'cpu', rule:'exact-five'
    });
  </script>
</body>
</html>
```

用 `controller.snapshot()` 读取局面和光标，用 `controller.destroy()` 释放按键监听和定时器。生成服务也可在 html 根元素上设置 `data-gomoku-theme`、`data-gomoku-mode`、`data-gomoku-rule` 和 `data-gomoku-title`，再按顺序内联 [样式](board.css)、[引擎](gomoku.js)、[组件](board.js) 和 [自动挂载](mount.js)。五子棋挂载固定为 15 路。底层交点组件和规则计算接口保留对旧棋局数据的兼容。所有运行文件使用 UTF-8 编码和 LF 换行。

## 复用组件

[扩展清单](catalog.json) 列出主题、组件、规则和文件摘要。加载 `board.css` 和 `board.js`，在容器上用 `TVBoard.theme(container, 'classic-wood')` 设定配色。用 `TVBoard.make(id, props)` 创建 DOM 元素。坐标以左上角为原点，从零开始，x 向右、y 向下。

| 组件 | 用途 | 主要参数 |
| --- | --- | --- |
| `grid-board` | 带坐标和星位的交点棋盘 | size |
| `stone` | 黑白棋子 | size、x、y、player，1 黑 2 白 |
| `cursor` | 方向键落点光标 | size、x、y |
| `last-move` | 上一手标记 | size、x、y |
| `legal-moves` | 高亮候选交点 | size、points 数组，每个元素含 x、y |
| `player-panel` | 棋手、当前轮次与用时 | player、label、active、ms |
| `game-clock` | 毫秒数对应的时钟读数 | ms |
| `result-dialog` | 结算及确认弹窗 | title、message、confirmLabel、cancelLabel |
| `xiangqi-board` | 九列十行象棋棋盘 | theme、pieces 数组，每个元素含 x、y、side、label |
| `xiangqi-piece` | 象棋棋子 | theme、side 取 red 或 black、label |

象棋组件额外加载 [xiangqi.js](xiangqi.js)，也可直接调用 `TVXiangqi.make`。本版只提供五子棋规则，象棋组件用于展示，围棋与象棋尚无规则引擎。

## 独立使用规则引擎

```js
const game = TVGomoku.create({size:15, rule:'freestyle'});
game.play(7, 7);                // 成功返回 true，非法落子返回 false
const reply = game.suggest();   // 只给出建议，终局返回 null
if (reply) game.play(reply.x, reply.y);
const state = game.snapshot(); // moves、turn、winner、line、draw、over、size、rule
game.undo();                    // 引擎每次撤一手
game.reset();
```

在仓库根目录运行以下命令。更新运行文件后先用 `node ui/tools/build.mjs` 刷新两级清单。

```sh
node ui/tools/build.mjs --check
node --test ui/board-game/tests
```
