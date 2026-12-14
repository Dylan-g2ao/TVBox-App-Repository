# 手部关键点与手掌检测量化校准

两个网络分别校准。下方先介绍关键点网络，手掌检测网络的命令见[手掌检测校准与回归](#手掌检测校准与回归)。

## 关键点校准

在仓库根目录运行下面的命令。需要 Node.js 24 或更新版本，以及手势模块生成的原始 `hand_landmarker.task`。脚本会校验包内 `hand_landmarks_detector.tflite` 的 SHA-256，只支持当前的 224×224 单手模型。

```powershell
$tools = "capabilities/vision.hand-landmarks/tools/quantize"
$task = "capabilities/vision.hand-landmarks/build/generated/assets/prepareDebugHandModelAssets/hand_landmarker.task"
$out = "android-host/app/build/outputs/apk/x5-hybrid/calibration-check"
node "$tools/calibration/calibrate.cjs" $task $out --samples
```

默认生成 `ranges.json` 和 `scales.json`。参数写入指定目录，重新运行会覆盖该目录内的同名文件。可用以下命令与量化器附带的参数做数值比对。

```powershell
node -e "for (const name of ['ranges','scales']) { const read = dir => JSON.parse(require('node:fs').readFileSync(dir+'/'+name+'.json')); require('node:assert/strict').deepEqual(read(process.argv[1]), read(process.argv[2])); }" $out $tools
```

## 校准方法

1. 用固定种子 0 至 23 构造 24 组 RGB 张量。用不同朝向、手指弯曲度、位置、色彩和明暗条件覆盖更多激活范围。数据完全由程序生成，无需访问摄像头。
2. 解包模型的半精度常量，在本机计算 63 个算子。激活值保存为单精度，累加使用 JavaScript 数值运算。记录输入和各层的最小值、最大值，并给分类与坐标输出留出余量。
3. 逐通道记录 16 组深度卷积输入的峰值。相邻卷积的输出通道具有不同的权重幅度，单一量化步长容易损失较小权重的精度。量化器按 `scales.json` 放大前一层的卷积权重和偏置，再将相应深度卷积的权重除以同一系数。
4. 目标是把较大深度卷积权重的绝对值压到 4 附近。放大倍数上限为 32，同时限制前一层的最大权重，并为放大的通道预留 ReLU6 的饱和余量。新输入仍可能触发截断，须另行验证真实手势。

## 复核样本

加上 `--samples` 可同时生成 8 组未参与范围拟合的合成样本。文件名中的编号为种子。这里的样本也用于量化参数方案比较，因此不能当作独立的泛化准确率测试集。

| 文件后缀 | 用途 |
| --- | --- |
| `-224.rgb` | 150,528 字节无头 RGB8，行优先，每像素依次排列 R、G、B。可直接输入 UINT8 关键点模型。 |
| `-224.png` | 与原始 RGB8 内容相同的图像。 |
| `-fp32.json` | 将对应的 RGB8 数据除以 255 后计算的 128 个参考输出，依次为 21 点的 XYZ、手存在概率、左右手分类值和 21 点世界坐标。 |
| `-640.png` | 扩展为 640×480，用于测试包含手掌检测与裁剪的完整流程。该流程自动重算裁剪区域，其输出与 224×224 直接推理结果无法逐值对应。 |

直接推理时，应先反量化输出，再分别统计手存在概率、21 点的 XY 平均欧氏距离、食指指尖的 XY 距离。食指指尖在标准点序中的编号为 8，对应参考数组的下标 24 和 25。坐标差单位为 224×224 模型输入中的像素，除以 224 可得到相对于裁剪宽度的误差。还需单报漏检，不可只统计检测成功的帧。

合成样本用于排查量化引入的数值偏差。模型参考值本身没有人工真值标签，不能将与参考值的一致性换算成真人识别准确率，也无法推算游戏端到端延迟。

## 在电脑上复核量化误差

将 `$candidate` 设为量化器输出的原生 UINT8 输入模型路径。这里使用原始 `hand_landmarker.task` 作为浮点参考。复核命令在内存里生成上述 8 个样本，不依赖提前导出样本文件。

```powershell
$candidate = "android-host/app/build/outputs/apk/x5-hybrid/models-cle/landmark-uint8io.tflite"
node "$tools/calibration/check.cjs" $task $candidate
```

检查程序从实际量化文件读取权重、偏置、量化步长和零点。对每层浮点计算结果执行 UINT8 舍入、截断和反量化。它只模拟张量边界的数值变化，硬件的整数乘法和舍入规则可能产生额外偏差。输出 JSON 的 `rows` 包含每个样本的结果，汇总误差纳入所有样本，即使某次手部存在概率低于 0.5 也不会剔除。

当前均衡版模型的本机复核结果为浮点与量化版均有 8 个样本达到 0.5 阈值，`meanXY` 约为 1.073，`indexTipXY` 约为 0.983，单位均为模型输入像素。更新模型或量化参数后可对比这组数字，并在设备上另外核验。

## 手掌检测校准与回归

在仓库根目录运行。构建器的 `--palm` 开关会自动执行手掌校准。需要单独检查极值时才运行最后一行。

```powershell
$module = "capabilities/vision.hand-landmarks"
$tools = "$module/tools/quantize"
$task = "$module/build/generated/assets/prepareDebugHandModelAssets/hand_landmarker.task"
$out = "$module/build/palm-next/rebuilt"
node "$tools/build.cjs" --task $task --palm --out $out
node --test "$tools/calibration/palm.test.cjs"
node "$tools/calibration/palm-check.cjs" $task "$out/palm-uint8io.tflite"
node "$tools/calibration/palm.cjs" $task $out
```

`palm.cjs` 校验原始 `hand_detector.tflite` 的 SHA-256，模拟 640×480 画面等比例缩放并补黑边到 192×192。校准使用 20 张不同大小和位置的合成手掌图及 4 张无手图。`palm-ranges.json` 保存每个激活张量的极值，`dw-ranges.json` 保存深度卷积输出各通道的极值。生成器用这些数据均衡深度卷积和后续逐点卷积的权重。

`palm-check.cjs` 可以一次传入多个候选 TFLite 文件。脚本对每个 192×192 输入解码 2016 个候选框，保留概率至少为 0.5 的框，合并最高分候选周围重叠的框。每个样本只比较一个主检测框。`pairedAtIoU50` 统计两种模型均有输出且框的交并比至少为 0.5 的样本，`lowOverlapSeeds` 列出其余同时有输出但位置不一致的种子。

| 回归组 | 样本数 | 浮点检出 | 量化模拟检出 | 框交并比至少为 0.5 | 平均中心偏差（模型像素） |
| --- | ---: | ---: | ---: | ---: | ---: |
| 居中手掌 | 8 | 8 | 8 | 8 | 1.06 |
| 位移与缩放手掌 | 16 | 16 | 16 | 16 | 1.53 |
| 渐变与条纹 | 4 | 0 | 0 | 无框 | 无框 |
| 不同亮度、噪点和纹理背景 | 13 | 0 | 0 | 无框 | 无框 |

表中使用跨层均衡和 0.75 激活裁剪系数。回归图参与过参数选择，部分无手背景与校准样本相似。结果反映与原始模型的数值一致性，无法直接估算真实场景识别率或硬件加速效果。
