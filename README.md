# 鲁科提词器

免费的安卓平板提词器。目标很简单：让一台普通平板横过来，就能独立完成提词、改稿、导入 Word、导出 Word、全屏拍摄辅助这些事。

当前版本：`v1.0.12` / 构建 `20260701-1410`

![主界面](docs/screenshots/home.png)

## 功能

- 中文界面，横屏优先
- 直接编辑提词稿，并自动本地保存
- 导入 `.docx` Word 文档和 `.txt`
- 导出 `.docx` Word 文档到下载目录
- 误选 `.doc` 老版 Word 文件时，弹窗提示转存为 `.docx`
- 速度、字号、行距、边距可调
- 右侧竖向进度条可拖动，底部是开头，顶部是末尾
- 文字显示区域上下滑动即可调节提词进度
- 黄色提示线可拖动，也可用滑块调节位置
- 全屏模式内可直接调速度、字号、提示线位置
- 支持反射镜像、提示线、倒计时、快进、后退、回到开头
- Android 前台使用时限制熄屏

## 截图

### Word 导入

![Word 导入](docs/screenshots/word-import.png)

### 全屏调节

![全屏调节](docs/screenshots/fullscreen-settings.png)

### 拖动提示线

![拖动提示线](docs/screenshots/focus-line-drag.png)

## 安装

从 GitHub Release 下载 `luke-ticiqi-debug.apk`，在安卓平板上侧载安装即可。

当前 APK 是 debug 签名，适合个人直接安装使用。要上架应用商店，请自行生成 release 签名包，并妥善保管签名证书。

## 构建

需要：

- JDK 17
- Android SDK Platform 35
- Android Build Tools 35.0.0
- Gradle 8.10.2 或兼容版本

在项目根目录运行：

```powershell
gradle --no-daemon clean assembleDebug
```

生成文件在：

```text
app/build/outputs/apk/debug/app-debug.apk
```

## 目录

- `app/`：Android WebView 壳和内置网页资源
- `web/`：浏览器预览版，同一套前端界面
- `docs/screenshots/`：实机验证截图

## 为什么暂不直接支持 `.doc`

`.docx` 本质上是压缩包加 XML，适合在离线应用里直接解析。`.doc` 是老版 Word 二进制格式，结构复杂很多。当前策略是：用户误选 `.doc` 时给出明确弹窗，让用户用 Word 或 WPS 另存为 `.docx` 再导入。

后续如果要原生支持 `.doc`，建议在 Android 原生层接入 Apache POI HWPF，而不是手写二进制解析。

## 协议

本项目使用 **GNU Affero General Public License v3.0 or later**。

简单说：你可以自由使用、复制、修改、分发；但如果你分发修改版，或者把修改版作为网络服务提供给别人用，也必须按 AGPL 公开对应源码，并保留同样的自由。

这不是宽松许可证。拿它去做闭源收费套壳，不行。
