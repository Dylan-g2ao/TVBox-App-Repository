# TVBox 原子能力库

Runtime 随 APK 安装原生能力。多个 HTML 应用共享设备上的模型和推理实现。能力由稳定的 ID 和整数主版本标识，破坏现有 HTML 接口的变更需要新主版本。

能力库发布在 [TVBox-App-Repository 的 capabilities 目录](https://github.com/Dylan-g2ao/TVBox-App-Repository/tree/main/capabilities)。每项能力占用一个以能力 ID 命名的子目录，其中包含 Android 实现、界面资源、模型依赖声明和 HTML 调用说明。发布索引为 `capabilities/catalog.json`，根目录的 `catalog.json` 继续用于云端应用。

| 能力 ID | 主版本 | HTML 桥接对象 | 输出 |
| --- | --- | --- | --- |
| [media.camera](media.camera/) | [1](media.camera/contracts/v1.md) | `window.TVBoxCamera` | 摄像头视频流、预览和拍照，预览可报告首帧、断流和设备断开 |
| [media.microphone](media.microphone/) | [1](media.microphone/contracts/v1.md) | `window.TVBoxMicrophone` | 音频 MediaStream，可录音、测量音量 |
| [media.speaker](media.speaker/) | [1](media.speaker/contracts/v1.md) | `window.TVBoxSpeaker` | 播放或停止音频，输出跟随系统路由 |
| [speech.recognition](speech.recognition/) | [1](speech.recognition/contracts/v1.md) | `window.TVBoxSpeech` | 一次系统中文识别返回一段文字 |
| [speech.synthesis](speech.synthesis/) | [1](speech.synthesis/contracts/v1.md) | `window.TVBoxTTS` | 中文播报、停止、播报完成回执 |
| [storage.app](storage.app/) | [1](storage.app/contracts/v1.md) | `window.TVBoxAppStorage` | 按应用 ID 保存和读取字符串 |
| [vision.hand-landmarks](vision.hand-landmarks/) | [1](vision.hand-landmarks/contracts/v1.md) | `window.TVBoxHand` | 单手的 21 个归一化二维关键点、单调时间戳。无手时点数组为空。 |
| [vision.hand-pointer](vision.hand-pointer/) | [1](vision.hand-pointer/contracts/v1.md) | `window.TVBoxHandPointer` | 镜像食指光标、目标停留进度和单次触发 |
| [vision.hand-gestures](vision.hand-gestures/) | [1](vision.hand-gestures/contracts/v1.md) | `window.TVBoxHandGestures` | 单手张掌、握拳、剪刀手、捏合及不确定状态 |
| [vision.hand-motion](vision.hand-motion/) | [1](vision.hand-motion/contracts/v1.md) | `window.TVBoxHandMotion` | 有效轨迹段、归一化或画布坐标、方向、速度和挥动判定 |
| [vision.pose-landmarks](vision.pose-landmarks/) | [1](vision.pose-landmarks/contracts/v1.md) | `window.TVBoxPose` | 分析已有预览或画布，返回单人 33 个二维关节坐标及置信度 |
| [workout.timer](workout.timer/) | [1](workout.timer/contracts/v1.md) | `window.TVBoxTimer` | 正计时、倒计时、暂停和继续 |
| [workout.repetitions](workout.repetitions/) | [1](workout.repetitions/contracts/v1.md) | `window.TVBoxReps` | 关节夹角与高低阈值动作计数，支持深蹲、弯举等屈伸动作 |

| 位置 | 内容 |
| --- | --- |
| [core/](core/) | 多项能力共用的注册表、生命周期接口和控件样式 |
| [fitness/](fitness/) | 三项健身能力共用的 Android 模块。ML Kit 基础版姿态模型随 APK 安装，计时和计数可以独立使用。宿主创建 FitnessCapabilities，向注册表传入 descriptors，在页面切换、进入后台和销毁时调用 reset()。 |
| [media/](media/) | 三项媒体能力共用的 Android 模块，包括 WebView 接口和相机、麦克风授权。各自描述文件的 `androidModule` 指向此目录 |
| [modules.settings.gradle.kts](modules.settings.gradle.kts) | Gradle 模块路径和模型仓库配置 |
| [vision.core/](vision.core/) | Android 内部的视觉公共模块，提供相机帧调度、图像旋转与坐标转换、推理后端切换、计时和资源释放 |
| [HandAnalyzer.kt](vision.hand-landmarks/src/main/java/com/example/tvboxhost/capabilities/hand/HandAnalyzer.kt) | 对摄像头帧运行 MediaPipe，输出手部关键点 |
| [HandTrackingCapability.kt](vision.hand-landmarks/src/main/java/com/example/tvboxhost/capabilities/hand/HandTrackingCapability.kt) | 向 HTML 应用提供 `TVBoxHand`，处理相机授权、启停与事件回传 |
| [HandPreviewActivity.kt](vision.hand-landmarks/src/main/java/com/example/tvboxhost/capabilities/hand/HandPreviewActivity.kt) 和 [HandOverlay.kt](vision.hand-landmarks/src/main/java/com/example/tvboxhost/capabilities/hand/HandOverlay.kt) | 运行原生预览并绘制手部骨架 |
| [vision.hand-landmarks/build.gradle.kts](vision.hand-landmarks/build.gradle.kts) | 锁定模型版本，构建时将 `hand_landmarker.task` 打进 AAR |
| [vision.hand-landmarks/contracts/](vision.hand-landmarks/contracts/) | 各主版本的接口说明。生成器按设备上报的 ID 和版本读取 |

### 视觉能力如何调用

应用按任务调用原子能力。单手跟踪使用 `vision.hand-landmarks` 的 `window.TVBoxHand`，人体姿态使用原有 `vision.pose-landmarks` 的 `window.TVBoxPose`。公共模块不额外注册 HTML 接口，应用无需选择芯片或管理模型。

当前只有手部接入公共模块。网页手部能力用 `VisionCamera` 绑定相机并只处理最新帧，与原生手部预览共用 `HandAnalyzer` 和 `VisionEngine`。已验证的 X5 机型优先使用 HYBRID，初始化或推理失败时，同一帧依次重试 GPU、CPU，当前会话沿用可用后端。画面没有手时正常返回空数组。其他机型按图形能力选择 GPU 或 CPU。人体姿态继续使用原来的健身模块。

X5 使用量化手掌检测和 21 点关键点网络。跟踪刚丢失时，[HandSearch](vision.hand-landmarks/src/main/java/com/example/tvboxhost/capabilities/hand/HandSearch.java) 会在同一帧上优先搜索手最后出现的区域，最多补搜一次。补搜失败照常发布空数组，下一帧使用全图。补搜成功后把坐标映射回原图并逐步放大搜索范围。HTML 接口、点的顺序和时间戳约定不变。模型生成、校准与复核见[量化工具说明](vision.hand-landmarks/tools/quantize/README.md)。

### 一次采集如何供多个手部能力使用

三个手部处理器由手部 Android 模块在页面启动时注入。它们直接消费 `TVBoxHand` 原始帧，不持有摄像头或运行第二份模型。WebView 缺少启动脚本支持时仅使用原始点。按需创建处理器，整个页面只订阅一次原始帧。下面的示例在用户点击开始后调用，`hitTest` 返回稳定的目标 ID 或 `null`，`render` 负责业务交互，`clear` 清除上次的画面和状态。

```js
function startHandSession(hitTest, render, clear, onStatus) {
  const hand = window.TVBoxHand
  if (!hand) return onStatus('unavailable')
  const pointer = window.TVBoxHandPointer?.create({ dwellMs: 500 })
  const gestures = window.TVBoxHandGestures?.create()
  const motion = window.TVBoxHandMotion?.create()
  let timer
  function reset() {
    clearTimeout(timer)
    for (const helper of [pointer, gestures, motion]) helper?.reset()
    clear()
  }
  hand.onmessage = event => {
    const frame = JSON.parse(event.data)
    if (frame.type === 'status') {
      if (['stopped', 'unavailable', 'denied'].includes(frame.state)) reset()
      onStatus(frame.state)
      return
    }
    if (frame.type !== 'frame') return
    const cursor = pointer?.update(frame, hitTest)
    const pose = gestures?.update(frame)
    const movement = motion?.update(frame)
    if (!frame.points.length) return clear()
    if (cursor === null || pose === null || movement === null) return
    clearTimeout(timer)
    timer = setTimeout(reset, 250)
    render({ cursor, pose, movement, points: frame.points })
  }
  hand.postMessage('start')
  return () => {
    hand.postMessage('stop')
    hand.onmessage = null
    reset()
  }
}
```

收到 `awaiting` 时提示用户点击原生启用按钮，退出页面或切换模式时执行返回的停止函数。使用处理器返回的坐标时不要再镜像。缺少可选处理器时相应结果为 `undefined`，可按原始点实现简化交互或使用遥控器。不能同时识别两人的手势。

### HTML 如何发现能力

Runtime 在本地应用页面注入 `window.TVBoxCapabilities`。发送 `list` 可以列出当前 WebView 注册的接口。列表表示接口已安装。摄像头是否接入、用户是否允许采集，由开始识别后的状态消息表示。

```js
const registry = window.TVBoxCapabilities
if (registry) {
  registry.onmessage = event => {
    const { capabilities } = JSON.parse(event.data)
    const hand = capabilities.find(c => c.id === "vision.hand-landmarks" && c.version === 1)
    if (hand) enableHandControls(window[hand.bridge])
  }
  registry.postMessage("list")
} else if (window.TVBoxHand) {
  enableHandControls(window.TVBoxHand)
}
```

上例中的 `enableHandControls` 由 HTML 页面实现，用于启用启动按钮。用户点击后，页面订阅 `onmessage` 并发送 `start`，Runtime 显示原生授权按钮。页面用 `stop` 停止采集。离开页面或应用进入后台时，Runtime 统一调用已注册能力的 `reset()`。

### 增加能力

媒体接口需要 WebView 支持启动时注入脚本和能力发现。安装接口后，设备未接入或未授权时，采集仍可能失败。用户返回首页即释放页面；使用过采集的页面在 Runtime 进入后台时卸载，回到前台后重新打开。应用可将要恢复的进度保存到本地存储。

1. 在 `capabilities/<能力ID>/` 创建 Android Library 模块，依赖 `:capabilities:core`。实现 `RuntimeCapability`，提供 ID、主版本、桥接对象名、命令处理和资源释放。模块管理自己的权限、依赖和模型，可选提供原生预览页。
2. 在本目录的 `modules.settings.gradle.kts` 中登记模块，在 Android app 的 Gradle 依赖中加入模块，在 `MainActivity` 注册实例。用户从需要该能力的 HTML 应用中启动识别。
3. 在模块的 `capability.json` 中填写显示名 `name` 和桥接对象名 `bridge`。在 `contracts/v<主版本>.md` 写明使用场景、命令、事件字段和降级行为。
4. 从 TVBoxProject 根目录运行 `py -3 cloud-backend/publish_capabilities.py`。脚本使用已有 GitHub Git 凭据或环境变量 `TVBOX_GITHUB_TOKEN`，把模块源码和索引一并提交到分发仓库的 `main`。脚本打印具体提交链接。分支发生写入冲突时，可以重新运行。

后端通过 `GET /capabilities` 提供生成器使用的目录，按盒子上报的能力 ID 和主版本选取调用说明。旧客户端沿用可选手部接口。正常情况下每五分钟重新读取一次 GitHub；读取失败时优先用上次成功获取的目录，首次离线可用项目随附的调用说明。响应的 `source` 为 `github`、`github-cache`、`bundled` 或 `unavailable`。新增原生能力随新版 Runtime 安装，已生成应用的手部识别在盒子上执行。

### 打包

在 `android-host` 下运行 `.\gradlew.bat :capabilities:core:assembleDebug :capabilities:hand:assembleDebug :app:assembleDebug`。两个库各自的 AAR 位于模块的 `build/outputs/aar/` 下。手部 AAR 包含实现、预览资源和 `hand_landmarker.task`。在本仓库中，通过 Gradle 项目依赖接入可自动解析 core、CameraX 和 MediaPipe。向其他项目分发 AAR 时也要提供这些依赖，并在最终 APK 保持 `.task` 资源不压缩。
