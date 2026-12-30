# 蜂蜜工坊 · Honey Studio

《崩坏：星穹铁道》创作服（昔涟启动器 / 三月七蜂蜜本地服务端）的本地配装编辑器，使用 `freesr-data.json` 存档格式，界面风格参考 Sparkle SRTools。

## 功能

- **角色编辑**：等级、晋阶、星魂、行迹、光锥、遗器套装与副词条
- **行迹**：自动识别基础形态 / 强化形态行迹树，支持一键拉满
- **实时属性**：根据角色、光锥、遗器与行迹计算面板属性
- **拉取 / 同步**：连接 `三月七蜂蜜`（默认 `http://127.0.0.1:21000`）拉取当前在线角色存档，编辑后覆盖写回
- **JSON 导入导出**：读取 / 保存 `freesr-data.json`
- **UID 导入**：通过 MiHoMo 公开接口查询正式服玩家角色展柜，可选择角色导入等级、星魂、行迹、光锥与遗器
- **简洁界面**：类游戏风格的深色主题，顶部角色栏、左侧图标导航、右侧属性面板

## 运行

1. 启动昔涟启动器（三月七蜂蜜服务端），并在游戏里登录角色。
2. 双击本目录的 `HoneyStudio.exe`，会自动打开浏览器并访问 `http://127.0.0.1:21100`（端口被占用时自动顺延）。
3. 在页面顶部点「连接」，输入 UID 与游戏账号密码，拉取当前存档。
4. 编辑后点左侧「同步」写回游戏，然后重新登录游戏使修改生效。

> exe 只包含 Python 运行时与启动引导。`server\server.py`、`web\`、`data\`、`server\config.json`、`server\freesr-data.json` 都是外部文件，随版本更新时直接替换即可，不需要重新打包 exe。

## 目录结构

```
HoneyStudio/
├─ HoneyStudio.exe        启动器（运行时 + 引导）
├─ server/
│  ├─ server.py           本地 Web 服务与数据转换逻辑
│  ├─ config.json         本机配置（不提交，参考 config.example.json）
│  ├─ config.example.json 配置示例
│  └─ freesr-data.json    本地存档镜像 / 开拓者参考数据（不提交）
├─ web/                   页面、样式、角色与装备图片资源
├─ data/                  4.8.51 图鉴数据（角色、光锥、遗器、词条、文本）
├─ README.md
└─ .gitignore
```

## 配置说明

`server/config.json` 字段：

| 字段 | 说明 |
| --- | --- |
| `march7th_server_dir` | 三月七蜂蜜服务端目录（含 `Config/Database`） |
| `march7th_url` | 三月七蜂蜜 HTTP 地址，默认 `http://127.0.0.1:21000` |
| `ppSR_dir` | ppSR 示例配置目录（可选） |
| `freesr_json_path` | 本地 `freesr-data.json` 路径；相对路径基于 `server.py` 所在目录 |

## 说明

- 角色、光锥、遗器、行迹数据与美术资源归米哈游所有，本项目仅用于本地私服学习与个人使用。
- `server/config.json` 与 `server/freesr-data.json` 是个人本地数据，已被 `.gitignore` 忽略，不会被提交。
- UID 导入依赖 MiHoMo API（`api.mihomo.me`），需要该玩家开放角色展柜；网络受限时请开启系统代理。
