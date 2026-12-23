# 电视布局 v1

打开本地[布局图鉴](index.html)选择一套示例。方向键移动焦点，确认键选择，示例中的返回按钮回到图鉴。请保留整个 [ui 目录](../README.md)，图鉴会载入共享的主题、组件和本地插画。

## 选择布局

| 模板 | 放置内容 | 遥控器路径 |
| --- | --- | --- |
| [中心聚焦](center/v1.json) | 计时、时钟、呼吸提示。主区纵向居中，操作放下方 | 左右选择操作，上下换行 |
| [左右分栏](split/v1.json) | 唱片、详情。横屏主区和侧栏按 3∶2 分配 | 左右跨栏，上下在栏内移动 |
| [卡片网格](grid/v1.json) | 工具或课程入口。横屏每行三项 | 同行左右，同列优先上下 |
| [数据仪表盘](dashboard/v1.json) | 天气、运动或统计。三列中第一张卡片跨两行，适合一个主指标和四个次指标 | 在可操作项间就近移动 |
| [全屏沉浸](immersive/v1.json) | 游戏、视频或相机预览。主区铺满，标题与操作在安全区内叠加 | 浮层按方向移动，游戏可独占按键 |
| [横向轮播](carousel/v1.json) | 影片和相册。电视同屏三项，横向滚动吸附 | 左右逐项，上下可离开轮播 |
| [信息列表](list/v1.json) | 日程、待办或设置。纵向长列表 | 上下逐项，滚动跟随焦点 |

每页用一个 `body > main[data-tv-layout]`。分区是它的直接子元素，用 `data-tv-slot` 命名，每种分区最多一次。必需的 `content` 承载主内容。仅左右分栏另需 `aside`。可选的 `header` 与 `actions` 分别承载标题和操作。网格、仪表盘、轮播、列表的重复项直接放在 `content` 下。

## 尺寸和排版

电视以 960 × 540 CSS 像素为基准。安全区宽高独立按视口计算，每侧保留 5%，遇到更大的系统安全边距时向内收。其余尺寸取宽高缩放比例中较小值，每单位限制在 0.8 到 4 CSS 像素之间。辅助文字最小 14 CSS 像素。

| CSS 变量 | 基准值 | 用途 |
| --- | --- | --- |
| `--tvl-unit` | 1 px | 自绘尺寸的缩放单位 |
| `--tvl-safe-x`、`--tvl-safe-y` | 48、27 px | 左右、上下安全边距 |
| `--tvl-space`、`--tvl-gap` | 8、16 px | 组内与分区间距 |
| `--tvl-ring` | 6 px | 内容边缘预留的焦点空间 |
| `--tvl-title` | 32 px | 一级标题或 `.tvl-title` |
| `--tvl-body`、`--tvl-small` | 18、15 px | 正文、辅助文字 `.tvl-muted` |

用 `.tvl-value` 突出独立读数，基准字号 64 px。可用 `calc(24 * var(--tvl-unit))` 配合缩放插画。宽度小于 700 CSS 像素或竖屏时，左右分栏改为上下排列，网格和仪表盘改为两列，轮播放大当前卡片。优先缩减每页的信息量，确保正文、计时和操作都可读。全屏沉浸模板保留透明底，实景预览时请勿为页面铺设不透明背景。

## 本地接入

将以下示例放在 `ui/layouts/` 下的 HTML 文件中。布局标识取清单 ID 的后半段，例如 `layout.center` 对应 `center`。主题与布局可独立选择。

```html
<!doctype html>
<html lang="zh-CN" data-tvbox-layout="center" data-tvbox-ui="nature">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <link rel="stylesheet" href="../runtime/v1.css">
  <link rel="stylesheet" href="v1.css">
  <script src="../preview/data.js"></script>
  <script src="../runtime/v1.js"></script>
  <script defer src="v1.js"></script>
  <title>阅读计数</title>
</head>
<body>
  <main data-tv-layout>
    <header data-tv-slot="header"><h1>今日阅读</h1></header>
    <section data-tv-slot="content">
      <output id="count" class="tvl-value" aria-live="polite">0</output>
      <span class="tvl-muted">已读页数</span>
    </section>
    <footer data-tv-slot="actions"></footer>
  </main>
  <script>
    const ui = TVBoxUI.create(window.TVBOX_UI_DATA);
    ui.theme('nature');
    const count = document.getElementById('count');
    const next = ui.make('button', {label:'读完一页'});
    const reset = ui.make('button', {label:'清零', variant:'secondary'});
    next.setAttribute('data-tv-initial', '');
    next.addEventListener('tv-action', () => count.value = Number(count.value) + 1);
    reset.addEventListener('tv-action', () => count.value = 0);
    document.querySelector('footer').append(next, reset);
  </script>
</body>
</html>
```

[导航脚本](v1.js)自动启用，省略额外的 `ui.connect()` 调用。它保留已有焦点，未指定焦点时优先选择 `data-tv-initial`，随后检查 `autofocus` 和第一个可用控件。列表与轮播需要逐项访问时，优先使用原生按钮或带 `tabindex="0"` 的可操作元素，并为项目实现点击行为。隐藏或禁用项会跳过。弹窗打开时方向键在弹窗内移动，返回或 Esc 可取消原生对话框。

游戏画布需要接管方向键时，用 `tabindex="0" data-tv-keys="local"` 标记可聚焦的交互区，并由游戏提供回到菜单的按键路径。输入框保留编辑行为。页面其他监听器应先检查 `event.defaultPrevented`，处理完按键后调用 `event.preventDefault()`，避免一次按键触发两次动作。

只读内容超出可滚动的主区或侧栏时，脚本会给直接子项临时添加 `data-tvl-browse` 和 `tabindex="0"`。方向键可逐条阅读公告、浏览相册，确认键不会触发点击。单条文字超过一屏时，上下键先在该条内滚动，读到边缘再移到相邻项。内容或尺寸变化后重新判断，能完整显示时移除这些临时焦点。带有交互控件、禁用、隐藏、独占按键或已自行设置焦点顺序的项目保留原有行为。需要一屏展示的页面仍须让内容全部可见。

## 打包与校验

从[目录清单](../catalog.json)读取 `layouts` 的模板定义和 `layoutRuntime` 的样式、脚本。路径相对于 `ui/`。核对 UTF-8、LF 换行的 SHA-256 后，将选中模板需要的样式与脚本一同打包。修改定义或运行文件后，在仓库根目录执行以下命令。

```sh
node ui/tools/build.mjs
node ui/tools/build.mjs --check
```
