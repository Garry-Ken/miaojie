# 妙截 MiaoJie

<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="96" alt="妙截图标" />
</p>

<p align="center">macOS 截屏 + 标注工具 · 截屏、标注、一气呵成</p>

对标微信截图的「截完即编辑」体验:全局快捷键唤起 → 框选(或单击全屏)→ 标注 → 回车复制/⌘S 保存。纯本地运行,不联网、不上传任何内容。

## 功能

- **全局快捷键** `⌃⌘A`(与微信 mac 版一致),菜单栏常驻、无 Dock 图标
- **冻结帧框选**:按下瞬间画面定格;拖拽框选、8 向把手微调、方向键 1px 步进、单击=全屏
- **微信全套标注**:矩形 / 椭圆 / 箭头 / 画笔 / 高亮笔 / 马赛克(涂抹式)/ 文字 / 序号①②③
- **对象式编辑**:画完的标注可再拖动、删除(Delete),⌘Z 撤销 / ⇧⌘Z 重做
- **完成动作**:Enter 或双击=复制到剪贴板;⌘S 保存到桌面;Esc / 右键退出
- 多显示器支持;Retina 全分辨率输出

规划中:贴图 Pin、OCR 提取文字、取色器、截图历史、美化导出、二维码识别(见 [Roadmap](#roadmap))。

## 安装

从 [Releases](https://github.com/Garry-Ken/miaojie/releases) 下载 dmg(Apple Silicon / Intel),拖入应用程序文件夹。

首次打开:

1. 未签名公证,若提示无法打开,请右键 App → 打开(仅首次)
2. 按提示授予 **屏幕录制** 权限(系统设置 → 隐私与安全性 → 屏幕录制,勾选「妙截」),然后重启妙截
3. 菜单栏出现取景框图标即就绪,按 `⌃⌘A` 开始截图

> 截图工具必须获得屏幕录制权限才能读取屏幕内容,这是 macOS 的强制要求。妙截完全本地运行,代码开源可查。

## 开发

技术栈:Tauri 2(Rust)+ React 19 + TypeScript + Tailwind CSS,mac-only。

```bash
pnpm install
pnpm tauri dev          # 开发(端口 5202)
pnpm test               # 编辑器几何逻辑单测
pnpm tauri build        # 打包 dmg
```

开发要点:

- **屏幕录制权限与签名绑定**:ad-hoc 签名每次构建变化会导致 TCC 授权失效。本地开发建议创建一个自签证书并 `APPLE_SIGNING_IDENTITY=<名字> pnpm tauri build --debug --bundles app`,授权一次长期有效
- debug 构建支持 `touch $TMPDIR/miaojie-trigger` 触发截图(自动化验证用),日志在 `$TMPDIR/miaojie-debug.log`
- 坐标系约定:前端一律逻辑像素;仅导出 canvas 与 Rust 裁剪处乘 `scaleFactor`

## Roadmap

- [x] M1 抓屏 / 框选 / 复制 / 保存
- [x] M2 微信全套标注编辑器
- [ ] M3 窗口悬停吸附、放大镜取色、贴图 Pin、设置页(自定义快捷键)
- [ ] M4 OCR 提取文字、截图历史、美化导出、二维码识别
- [ ] v2 滚动长截图、录屏 GIF

## License

MIT
