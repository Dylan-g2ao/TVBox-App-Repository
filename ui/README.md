# TVBox UI · 电视界面设计库

[七套电视布局](layouts/README.md)共用间距、排版、安全区和方向键导航。打开本地[布局图鉴](layouts/index.html)，体验中心聚焦、左右分栏、卡片网格、数据仪表盘、全屏沉浸、横向轮播和信息列表。

[棋类游戏扩展](board-game/README.md)含 3 套主题、10 个棋类组件和五子棋规则引擎。打开 [棋类预览](board-game/index.html) 可体验同屏双人和人机对局。

5 套主题和 10 个基础组件共用一套电视端交互方式。打开本地 [index.html](index.html) 即可体验，支持离线使用。下载时请保留整个 `ui/` 目录。

- 右上角选择配色。方向键移动焦点，确认键执行操作。
- 「场景预览」中，继续飞行会改变里程和进度，飞行轨迹开关控制虚线，速度选择器决定每次前进的距离。重置操作有二次确认。
- 「组件图鉴」可逐个试用组件。选项选择器用左右键改变值，上下键离开。弹窗内按 Esc 或退格键取消。

![午夜主题的飞行场景，展示按钮、计分板、进度条、卡片、开关和选择器](preview/midnight.png)

| [雪白](themes/minimal-light/v1.json) · 信息看板 | [森野](themes/nature/v1.json) · 自然探索 |
| --- | --- |
| ![雪白](preview/minimal-light.png) | ![森野](preview/nature.png) |
| [童趣](themes/kids/v1.json) · 亲子问答 | [霓虹](themes/neon/v1.json) · 街机竞速 |
| ![童趣](preview/kids.png) | ![霓虹](preview/neon.png) |

浏览器截图使用 960 × 540 CSS 像素。示例中的山景仅供预览。应用可以选择独立的美术素材搭配主题。

## 资源与版本

[独立清单](catalog.json) 的 `themes`、`components` 和 `layouts` 分别列出主题、组件与布局的 ID、名称、用途、版本、相对路径和文件 SHA-256。`layoutRuntime` 记录布局样式与导航脚本的路径和摘要。路径相对于 `ui/`。例如 [午夜](themes/midnight/v1.json) 的 ID 是 `theme.midnight`，版本是 1。每套主题定义 12 个语义颜色、面板与控件圆角、字号和字重。配色作用于组件所在的容器，可同时展示不同主题。

按 ID 和版本选取定义，核对原始 UTF-8 文件摘要后再使用。保留已发布文件，更新时引入新版本。组件 JSON 只描述属性、默认值、约束和可触发的动作。页面行为与样式由本地 [JS](runtime/v1.js) 和 [CSS](runtime/v1.css) 实现，消费端应随应用打包受信任的运行库。独立清单不改变应用、美术或硬件能力的现有索引。

## 组件

| 组件 | 主要属性 | 事件 |
| --- | --- | --- |
| [按钮](components/button/v1.json) | label、variant、disabled | activate |
| [信息卡片](components/card/v1.json) | title、description、tag | — |
| [确认弹窗](components/dialog/v1.json) | title、message、confirmLabel、cancelLabel | confirm、cancel |
| [进度条](components/progress/v1.json) | label、value，范围 0–100 | — |
| [计分板](components/scoreboard/v1.json) | label、score、unit | — |
| [导航栏](components/navigation/v1.json) | items、selected | change，返回下标 |
| [列表项](components/list-item/v1.json) | title、description、disabled | activate |
| [开关](components/switch/v1.json) | label、checked、disabled | change，返回布尔值 |
| [选项选择器](components/selector/v1.json) | label、items、selected、disabled | change，返回下标 |
| [消息提示](components/toast/v1.json) | message、tone | — |

## 本地使用

下面的示例可放在 `ui/` 目录下的 HTML 页面里。使用现代 Chromium 或 Android WebView。预览数据包含全部资源定义，正式应用也可以只打包所用主题和组件的完整定义。

```html
<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="runtime/v1.css">
<body style="background:var(--tv-background);padding:24px">
  <main id="panel"></main>
  <script src="preview/data.js"></script>
  <script src="runtime/v1.js"></script>
  <script>
    const ui = TVBoxUI.create(window.TVBOX_UI_DATA);
    ui.theme('nature');
    const panel = document.getElementById('panel');
    const button = ui.make('button', {label: '开始探索'});
    const dialog = ui.make('dialog', {
      title: '出发吗？', message: '进入森林练习。', confirmLabel: '出发'
    });
    panel.append(button, dialog);
    button.addEventListener('tv-action', () => dialog.showModal());
    dialog.addEventListener('tv-action', e => {
      if (e.detail.action === 'confirm') {
        button.textContent = '继续探索';
      }
    });
    const disconnect = ui.connect(panel);
    button.focus();
  </script>
</body>
</html>
```

- `ui.theme(slug, root)` 默认作用于整个文档。样式变量使用 `--tv-` 前缀，例如 `--tv-accent` 和 `--tv-onAccent`。
- `ui.make(slug, props)` 返回 DOM 元素。属性省略时采用 JSON 默认值。下标从 0 开始，传入单项选择器时应显式设置 `selected: 0`。传入未知属性、类型错误或越界值会抛出异常。
- `tv-action` 冒泡事件携带 `detail.id`、`detail.action` 和可选的 `detail.value`。消息提示的展示位置及移除时间由调用方控制。
- `ui.connect(root)` 可选开启方向键导航，返回解除监听的函数。使用[布局运行时](layouts/v1.js)时已自动启用导航，请省略这次调用。确认键复用原生按钮点击行为。弹窗用原生 `showModal()` 打开。

## 构建和验证

在资源仓库根目录使用 Node.js 18 或更新版本，无需安装依赖。

```sh
node ui/tools/build.mjs
node ui/tools/build.mjs --check
```

第一条命令生成 `catalog.json`、棋类扩展清单 `board-game/catalog.json` 和离线预览数据 `preview/data.js`。第二条只读核对生成结果，并检查基础主题对比度、属性类型、默认值、布局必需与可选分区、导航说明和运行时摘要。基础主题的正文、辅助文字、强调色、焦点色与三种背景的对比度至少为 4.5∶1，进度条填充与轨道至少为 3∶1。

打开 [tests/index.html](tests/index.html) 运行浏览器自检，覆盖 50 种主题与组件组合、禁用状态、方向键、事件、弹窗、文本转义和输入边界。新资源需要在 [构建脚本](tools/build.mjs) 登记。新类型组件还需提供对应的本地渲染实现。
