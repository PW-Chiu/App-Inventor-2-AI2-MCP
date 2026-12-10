# App Inventor 2 MCP

用对话的方式，让 AI 助手帮你做 [MIT App Inventor 2](https://appinventor.mit.edu/) 应用：它会设计画面、在你自己的 App Inventor 账号里拼积木，再到 Android 模拟器里测试。[English](README.md)

**状态：早期开发中。** 已在 Windows 11、Claude Code 和雷电模拟器 9 上实测。本项目与 MIT 无关。

## 功能

- **创建和修改应用**：Screen、组件、积木和素材都可以，直接改账号里的项目或 `.aia` 文件。
- **看得到过程**：组件和积木会在 App Inventor 窗口里逐个出现，大多不需要刷新页面。
- **有设计感，没有 AI 味**：六种视觉风格，先用你自己的应用做预览图让你选，再自动画出配套的图片和图标，并检查配色、留白和按钮。
- **在模拟器里测试**：自动连接 MIT AI2 Companion，然后读取画面、点按、输入和滑动。
- **也能用自己的手机测试**：没有模拟器时，会显示 AI Companion 的 QR code 让你扫描。
- **寻找扩展**：搜索 MIT 官方清单和 App Inventor 社区里的免费扩展。
- **构建安装包**：APK 和 AAB。
- **可以撤销**：每次修改前自动备份，删除或覆盖前会先询问。

## 支持的 AI 客户端

| 客户端 | 状态 |
|---|---|
| Claude 桌面版的 Code | 已实测 |
| Claude 桌面版的一般对话 | 理论上可用，尚未实测 |
| Claude 桌面版的 Cowork | 在自己电脑上执行时理论上可用，云端执行时不行；尚未实测 |
| 终端机的 Claude Code | 理论上可用，尚未实测 |
| Codex（CLI、IDE 扩展、桌面版） | 它支持本机 MCP，理论上可用，尚未实测 |
| 其他支持本机（stdio）MCP 的客户端 | 理论上可用，尚未实测 |
| 浏览器里的 claude.ai、手机 App | 不行，它们连不到你电脑上的程序 |

## 支持的模拟器

| 模拟器 | 状态 | 自动输入文字 |
|---|---|---|
| 雷电模拟器 9（LDPlayer） | 已实测 | 任何语言 |
| 夜神（NoxPlayer） | 尚未实测 | 英文字母、数字和常用符号 |
| 蓝叠（BlueStacks） | 尚未实测 | 英文字母、数字和常用符号 |
| MuMu | 尚未实测 | 英文字母、数字和常用符号 |
| 逍遥（MEmu） | 尚未实测 | 英文字母、数字和常用符号 |
| Android Studio 模拟器 | 尚未实测 | 英文字母、数字和常用符号 |

在 Windows 上会自动找到正在运行的模拟器。如果你试了尚未实测的模拟器，欢迎开 issue 告诉我们结果。

**没有模拟器？** 可以用装有 MIT AI2 Companion 的手机。找不到模拟器时，AI 助手会在 Chrome 窗口打开 QR code，然后停在那里，用 Companion 扫描即可。之后修改组件和积木，手机上会自动更新；但 AI 助手看不到也不能操作手机，需要你自己测试。

## 安装步骤

只需要做一次。之后在任何对话里都能使用，不用打开本项目的文件夹。

### 1. 先装好这些

- [Node.js](https://nodejs.org/) 20.11 或更高版本
- [Git](https://git-scm.com/)
- [Google Chrome](https://www.google.com/chrome/)
- [Claude 桌面版](https://claude.com/download)，或上表中的其他客户端
- 要测试应用时：上表中的任一模拟器，或一部手机

### 2. 下载本项目

在你想存放的文件夹里打开终端机（Windows 用 PowerShell），依次运行：

```
git clone https://github.com/PW-Chiu/app-inventor-2-mcp.git
cd app-inventor-2-mcp
npm install
```

`npm install` 会顺便完成构建。之后不要删除或搬动这个文件夹，AI 客户端会从这里运行程序。

### 3. 加入 AI 客户端

以下例子都要把 `C:/路径` 换成你的文件夹所在位置，斜线保持 `/`。

#### Claude 桌面版

1. 打开「设置」>「开发者」（Developer），点「编辑配置」（Edit Config）。它会显示 `claude_desktop_config.json` 这个文件，用记事本等文字编辑器打开。
2. 在 `mcpServers` 里加入 `appinventor`。如果文件是空的，贴上全部内容：

   ```json
   {
     "mcpServers": {
       "appinventor": {
         "command": "node",
         "args": ["C:/路径/app-inventor-2-mcp/dist/index.js"]
       }
     }
   }
   ```

   如果文件里已经有内容，请保留原内容，只加入 `"mcpServers"` 这一段，中间用逗号隔开：

   ```json
   {
     "preferences": { "...": "原来的内容" },
     "mcpServers": {
       "appinventor": {
         "command": "node",
         "args": ["C:/路径/app-inventor-2-mcp/dist/index.js"]
       }
     }
   }
   ```

3. 保存文件，然后完全退出 Claude。只关窗口不够：在 Windows 上，请到任务栏右下角的 Claude 图标上按右键退出。然后重新打开 Claude。

设置里没有「开发者」？请确认用的是桌面版而不是浏览器，并且已更新到最新版本。也可以自己打开那个文件：Windows 通常在 `%APPDATA%\Claude\claude_desktop_config.json`，macOS 在 `~/Library/Application Support/Claude/claude_desktop_config.json`；有些 Windows 电脑则在 `%LOCALAPPDATA%\Claude-Data` 下的文件夹里。

#### 终端机的 Claude Code

它不会读取桌面版的配置文件，需要另外加一次：

```
claude mcp add --scope user appinventor -- node C:/路径/app-inventor-2-mcp/dist/index.js
```

#### Codex（尚未实测）

在 `~/.codex/config.toml` 中加入以下内容。时间限制要调长，因为构建应用或等你登录会超过默认的 60 秒。

```toml
[mcp_servers.appinventor]
command = "node"
args = ["C:/路径/app-inventor-2-mcp/dist/index.js"]
startup_timeout_sec = 30
tool_timeout_sec = 900
```

#### 其他客户端

大多使用和 Claude 桌面版相同的 JSON。

### 4. 准备模拟器或手机

**用手机：** 在手机上安装 MIT AI2 Companion 就可以了。

**用模拟器：**

1. 启动模拟器，打开 ADB 调试（雷电模拟器：设置 > 其他设置）。
2. 在模拟器里安装 MIT AI2 Companion，例如从 Play 商店安装。

### 5. 开始使用

开一个**新**对话，说：

> 列出我的 App Inventor 项目。

不需要手动启动或开启 MCP。Claude 询问是否允许使用工具时，选择允许。接着会打开一个独立的 Chrome 窗口，第一次请自己在里面登录 App Inventor，AI 助手不会接触你的密码。看到自己的项目就表示成功了，之后直接说你想要什么：

> 用 App Inventor 帮我做一个待办清单，再到模拟器里测试一下。

### 让 Claude Code 帮你安装

装在自己电脑上的 Claude Code 可以代做第 2 和第 3 步。把这段贴给它：

```
请照 README 的步骤帮我安装这个 MCP，并设定成在任何文件夹都能使用：
https://github.com/PW-Chiu/app-inventor-2-mcp
如果缺少 Node.js、Git 或 Chrome，请先告诉我。
```

### 遇到问题时

| 问题 | 处理方法 |
|---|---|
| Claude 说没有这个工具 | 完全退出 Claude 再打开，并开一个新对话。在一般对话里，按「+」到「连接器」（Connectors）看 `appinventor` 是否已开启；在终端机里输入 `/mcp` 查看。 |
| MCP 无法启动 | 检查配置里的路径，那里必须有 `dist/index.js` 这个文件；没有的话，在文件夹里重新运行 `npm install`。如果找不到 `node`，请写完整路径，例如 `C:/Program Files/nodejs/node.exe`。 |
| Claude 提示配置文件有错误 | 通常是 `claude_desktop_config.json` 少了逗号或括号。 |
| 有模拟器，却出现 QR code | 表示没有找到模拟器。先启动模拟器再提出要求，并确认已打开 ADB 调试。 |
| 手机连不上 | 让手机和电脑连到同一个 Wi-Fi，再请 AI 助手重新显示代码；每个代码只能用一次。 |

### 更新和移除

更新时先退出 AI 客户端，再到文件夹中运行：

```
git pull
npm install
```

移除时，先删掉配置里的 `appinventor`，再删除文件夹。保存登录状态的 Chrome 配置、备份和构建好的应用放在用户文件夹的 `.appinventor-mcp` 里，不再需要时也可以删除。

## 工具

| 类别 | 工具 |
|---|---|
| 项目 | `create_project` `inspect_project` `validate_project` `add_screen` `delete_screen` |
| 界面 | `choose_style` `design_guide` `draw_assets` `edit_components` `describe_component` |
| 积木 | `block_guide` `describe_blocks` `read_blocks` `edit_blocks` |
| 素材 | `add_asset` `delete_asset` |
| 扩展 | `find_extension` `read_extension` `add_extension` |
| 网站 | `connect_app_inventor` `list_projects` `open_project` `upload_project` `download_project` `build_project` |
| 模拟器 | `list_devices` `run_app` `connect_companion` `app_screen` `app_action` |
| 备份 | `list_backups` `restore_backup` |

积木用简洁的 JSON 表示，例如：

```json
{ "event": "Button1.Click", "do": [{ "set": "Label1.Text", "to": "你好" }] }
```

完整应用的输入示例见 [examples/todo-list.json](examples/todo-list.json)。

保存之前会检查组件名称、属性、方法、变量和插槽类型。JSON 无法表示的积木会保留为原始 Blockly XML。

## 设计

做新应用时会打开一个窗口，用六种风格预览你自己的应用。点一个喜欢的，或按“随机选一个”；随机时不会连续两次选到同一种。你也可以直接说出风格名称，或描述自己想要的样子。

![六种风格](docs/styles.zh-CN.jpg)

- App Inventor 的组件只是平面色块。`draw_assets` 会画出配套的背景、卡片、按钮和图标，以图片放进项目。不会上传到其他服务，完全免费。
- AI 助手遵循一份专门避开“AI 味”的设计指南：不用紫色渐变，不拿表情符号当图标，不写空话，每个画面只留一个让人记住的重点。
- 每次修改画面后，`edit_components` 会指出看不清的文字、当装饰用的表情符号、太小的按钮、默认的灰色按钮、过多的字级和贴边的内容。
- 这些风格是为直向使用的手机设计的。
- 应用里的中文默认使用繁体，想要简体时说一声即可。你自己的要求永远优先。

设计思路参考了 Damir Sokolovsky 的 [unslop](https://github.com/heydamir/unslop)、[unslop-anything](https://github.com/erkamyaman/unslop-anything)、[frontend-design](https://github.com/Ilm-Alan/frontend-design) 和 [Anthropic 的同名 skill](https://github.com/anthropics/skills)。图标来自 [Lucide](https://lucide.dev)。

## 扩展

预设组件做不到的功能，AI 助手可以上网找扩展。`find_extension` 会搜索 MIT 官方清单和 App Inventor 社区的 Extensions 分类；除非你要求，否则不列出付费扩展。清单会在你的电脑上保留一周。

- MIT 和 GitHub 上的文件，在你同意后自动下载并加入。同意前会告诉你来源，以及扩展要求的 Android 权限。
- 社区帖子里的附件只有登录会员才能下载，请自己下载，之后由 AI 助手加入项目。
- 扩展是第三方写的程序，没有人检查过。请只使用你信任的作者，并遵守其授权条款。

## 连接网站

```
AI 客户端（例如 Claude） <-- MCP --> appinventor-mcp <-- 本机调试端口 --> 打开 App Inventor 的 Chrome 窗口
                                                    <-- adb --> Android 模拟器
```

AI 客户端会在你的电脑上启动这个服务器程序，不需要任何浏览器扩展。

`connect_app_inventor` 会用 `~/.appinventor-mcp` 里的独立配置打开 Chrome，与日常浏览器分开。第一次需要在那里手动登录。服务器不会接触你的密码，也只在工具运行时才连接这个窗口。

编辑账号里的项目时，AI 助手用同一组工具，只是把文件路径换成 `project:<id>`。组件和积木会在 Chrome 窗口中逐个出现，并有光标示意正在做什么；工具会返回 App Inventor 自己报告的错误和警告。

- 修改组件和积木时不刷新页面。完成后会把保存的项目与预期结果比对，不一致就改为上传文件并刷新。添加 Screen、素材或扩展，以及删除 Screen 或素材时，仍会刷新。
- 这些项目的备份放在 `~/.appinventor-mcp/projects/.appinventor-backups`。
- 没有指定文件时，构建好的应用保存在 `~/.appinventor-mcp/builds`。MIT 的构建服务器偶尔会随机出错，遇到这种特定错误会自动重试。
- App Inventor 闲置约两小时后登录会过期，这时会自动刷新页面；只有页面要求登录时才需要你处理。
- 扩展只能添加，不能移除；请在 App Inventor 中移除。
- 这里用的是 App Inventor 的内部网页接口，可能随时变动。
- App Inventor 只保存最近打开的窗口中的修改。用过这个窗口后，在其他浏览器继续编辑前请先刷新 App Inventor。
- 窗口打开期间，电脑上的其他程序可能通过本机调试端口控制它，用完请关闭。
- Chrome 不在默认位置时设置 `CHROME_PATH`；使用其他 App Inventor 服务器时设置 `APPINVENTOR_URL`。

## 模拟器

启动模拟器并打开 ADB 调试（雷电模拟器：设置 > 其他设置）。AI 助手会连接 AI Companion，然后读取画面、点按、输入和滑动。如果你要的是安装包，`run_app` 会安装并启动构建好的 `.apk`。

- 只会读取和操作由它启动的应用，以及 Android 自己的对话框（例如权限请求）。
- 在 Windows 上会自动找到正在运行的雷电、夜神、BlueStacks（蓝叠）、MuMu、逍遥和 Android Studio 模拟器。目前只实测过雷电，其他模拟器若有问题请回报。如果找不到你的模拟器，请用 `adb connect` 连接它的地址。
- 启动应用时会切换到模拟器窗口一次（仅限 Windows）。它不会被钉在最上面：点其他窗口，它就会退到后面。
- 测试项目时使用 MIT 的 AI Companion，请先在模拟器中安装 MIT AI2 Companion。`connect_companion` 会从 Chrome 窗口取得六位代码，并输入到模拟器。连线期间，对组件和积木的修改会自动出现在应用里；会刷新页面的修改会中断连线，重新连接即可。没有模拟器，或你要求用手机时，会改为显示 QR code 让你用手机扫描。
- 在雷电模拟器中可以输入中文等任何语言；其他模拟器只能输入英文字母、数字和常用符号。
- 输入框有焦点时，读取画面可能会把焦点移到别处。
- 找不到 `adb` 时设置 `ADB_PATH`。默认拒绝操作真实手机，除非设置 `APPINVENTOR_ALLOW_PHONE=1`。

## 安全

- 每次修改都会把之前的状态存到同目录的 `.appinventor-backups`。每个项目只留一份备份，新的会覆盖旧的，因此只能撤销最近一次修改。
- 一批操作要么全部保存，要么完全不保存。
- 删除 Screen 或素材、覆盖项目、素材、扩展或构建好的应用、还原备份都需要同意。支持 MCP elicitation 的客户端会直接询问用户；其他客户端由模型传入 `confirm: true`，因此请保留工具审批。

## 限制

- 组件和积木数据来自 App Inventor v207a，更新的组件要重新生成数据后才能识别。
- 它只操作 App Inventor 和模拟器，不包括其他网站。例如使用 Spreadsheet 组件时，建立 Google 试算表、启用 Google Sheets API、建立服务账号密钥、把试算表共享给该账号，都需要你自己完成，或借助 AI 客户端自带的浏览器工具。密钥文件会成为项目以及所构建应用的一部分，请不要把它们分享给别人。
- `validate_project` 能找出常见错误，但项目能否加载和构建，以 App Inventor 为准。
- 很久以前保存的项目，请先在 App Inventor 中打开并保存一次再编辑。

## 开发

```
npm run typecheck
npm test
```

更新数据时，先取得 `mit-cml/appinventor-sources` 的某个发布版本，再运行：

```
node scripts/generate-blocks.mjs <源码目录>
node scripts/generate-components.mjs <源码目录> <版本>
node scripts/generate-icons.mjs <解压后的 lucide-static 包>
```

采用 MIT 许可证。第三方内容见 [NOTICE](NOTICE)。
