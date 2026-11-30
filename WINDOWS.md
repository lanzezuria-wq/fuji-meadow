# 富士山草甸 · Windows 接手说明

这份源码对应 2026-11-30 的走路摆臂微调版。项目使用 Three.js 0.183.2、Vite 6.4.1 和普通 JavaScript ES 模块，入口是 `index.html`。

## 直接试玩

解压整个 ZIP 后，用支持 WebGL 2 的 Google Chrome 打开 `dist/富士山草甸.html`。这是内嵌场景与角色素材的离线页面，可断网打开。

- WASD 或方向键移动，移动时按住 Shift 跑步，拖动画面转向。
- F 召唤或收起扫帚。飞行时空格上升、Q 下降。
- 数字键 1–4 切换时段，R 返回土路。右上角可切换两套服装和查看细节。

## 开发和重新打包

准备 Node.js 22 与 npm。在 Windows Terminal 或 PowerShell 进入含 `package.json` 的 `Fuji-Meadow` 目录，按需执行下列命令。首次下载依赖需要联网。

```powershell
npm.cmd ci
npm.cmd run dev
```

用 Chrome 打开终端显示的本地地址，默认是 `http://127.0.0.1:5173`。按 Ctrl+C 可结束开发服务器。

```powershell
npm.cmd run check
npm.cmd run build
```

`npm.cmd run build` 会重新生成 `dist/`，独立离线试玩仍在 `dist/富士山草甸.html`。

## 接手时从哪里改

| 目录或文件 | 用途 |
| --- | --- |
| `src/main.js`、`src/style.css` | 场景入口、帧循环和界面 |
| `src/walk.js`、`src/broom-flight.js` | 移动输入、镜头和扫帚飞行 |
| `src/traveler-gait.js`、`src/traveler-preview-rig.js` | 走路摆臂、角色骨架和裙摆 |
| `src/layout.js`、`src/terrain.js`、`src/lake-water.js` | 场景高程、地形和湖水 |
| `public/sky/`、`public/travelers/` | 构建用的已烘焙天空、远山和两套 GLB |
| `test/` | 场景、角色、草叶接触、飞行和步道检查 |
| `tools/` | 离线打包、重烘焙和角色制作脚本 |
| `presets/` | 已确认的历史草甸快照，供场景对照 |

现成 GLB、动作数据和烘焙素材都在包内，修改源码和重新构建只需 Node.js 与 npm。重做高模或贴图时，可向交接人取得原始制作资产并按 `README.md` 使用工具。素材来源和场景设计细节也见 `README.md`。
