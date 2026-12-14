# X5 手掌检测与手部关键点模型量化

该工具从 Runtime 的原始 MediaPipe 模型包生成 X5 用的量化版本。手掌检测保留 139 个计算算子，手部关键点保留 63 个计算算子。卷积、深度卷积和全连接层使用 UINT8 权重与 INT32 偏置。两个子图都保留 MediaPipe 所需的浮点输入和输出。实际计算后端以运行时驱动日志为准。

手掌网络的每个深度卷积都只连接到一个 1×1 卷积。量化前，根据每通道激活范围及两层的权重峰值，成对调整前一层输出与后一层输入的尺度。校准样本中少量极值会使大多数激活落在很窄的整数区间。对手掌子图使用 0.75 倍激活范围，再留出 5% 余量。输入归一化、关键点和权重范围均保持原有策略。

## 从原模型复现

在仓库根目录使用 Node.js 24 或更新版本，无需安装 npm 依赖。Gradle 的手部模块从 [MediaPipe 官方模型地址](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) 获取版本 1。已有原模型时，可跳过 Gradle 步骤并将 `$task` 设为该文件路径。生成器会核对两份 TFLite 文件的 SHA-256。

```powershell
./android-host/gradlew.bat -p android-host :capabilities:hand:prepareDebugHandModelAssets
$module = "capabilities/vision.hand-landmarks"
$tools = "$module/tools/quantize"
$task = "$module/build/generated/assets/prepareDebugHandModelAssets/hand_landmarker.task"
$output = "$module/build/quantized"
node "$tools/build.cjs" --palm --task $task --out $output
node "$tools/build.cjs" --task $task --out $output
$env:TVBOX_HAND_TASK = $task
node --test "$tools/model.test.cjs"
node "$tools/calibration/palm-check.cjs" $task "$output/palm-uint8io.tflite"
node "$tools/calibration/check.cjs" $task "$output/landmark-uint8io.tflite"
```

原始模型包的 SHA-256 为 `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1`。输出目录内的同名文件会被覆盖。

| 生成文件 | 用途 |
| --- | --- |
| `palm-floatio.task` | 当前 X5 版本。手掌检测增加一个输入量化和两个输出反量化算子，关键点模型增加一个输入量化和四个输出反量化算子。 |
| `palm-uint8io.task` | 两个子图均使用 UINT8 输入输出，供独立测试。 |
| `landmark-floatio.task`、`landmark-uint8io.task` | 省略 `--palm` 时生成的对照版本。手掌检测使用原始模型，关键点子图与上述版本一致。 |
| `palm-*.tflite`、`landmark-*.tflite` | 分别是单独提取的手掌检测和手部关键点模型。 |
| `.zero.gz`、`.map`、`.sha256` | 压缩模板、重建映射和完整文件指纹。 |

可用 `--io float` 或 `--io uint8` 只生成一种接口。传入 `--palm` 时自动在内存里生成 20 张带手和 4 张无手的合成图并完成手掌校准。关键点子图默认读取本目录的 `ranges.json` 和 `scales.json`，可通过 `--ranges` 和 `--scales` 指定其他校准结果。校准脚本、种子和复核数据见[校准说明](calibration/README.md)。

## 校验结果

当前浮点接口模型包 SHA-256 为 `9a2a13f1f659d807ed0a6bca90d56305a95de13db2599951038b5ef3a1fd813e`。测试会独立重建 Android 模块下的 `src/main/assets/hand-hybrid.task.*`，核对关键点模型、手掌模型及最终指纹。

手掌检测的 8 组居中和 16 组位置、大小变化的合成手部图都通过检出检查，另 4 张无手图均未检出。相对于原始浮点模型，在 192×192 输入上，手掌框中心平均偏差为 1.37 像素，最大 3.16 像素，平均交并比为 0.86。

8 组合成输入在原始参考计算和量化软件模拟中都达到手部存在概率 0.5。以原始模型为参考，21 点的 XY 平均欧氏距离为 1.07 像素，食指指尖为 0.98 像素。坐标相对于 224×224 裁剪输入。样本也参与过方案比较，结果只能用于数值回归检查。真人识别准确率、硬件舍入误差和游戏响应需要单独实测。

## Android 资产

Runtime 保留原始模型用于回退。构建产物中只需从 `palm-floatio.task` 选取三个配套文件，部署时将文件名前缀换成 `hand-hybrid.task`。完整模型、临时测试图和本地安装包留在构建目录。

映射每行的四个十进制整数依次为目标字节偏移、源字节偏移、元素个数及量化步长的 float32 位模式。对照版本使用位模式为零的行从原手掌模型复制字节。其他行从原关键点模型读取小端 FP16 常量并重新量化。当前版本在压缩模板中保留量化手掌模型、难以用连续映射还原的关键点权重和已量化偏置。重建完成后校验完整模型包的 SHA-256。
