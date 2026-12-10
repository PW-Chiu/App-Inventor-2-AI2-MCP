# App Inventor 2 MCP

Build [MIT App Inventor 2](https://appinventor.mit.edu/) apps by talking to an AI assistant. It designs the screens, puts the blocks together in your own App Inventor account, and tests the app in an Android emulator. [中文说明](README.zh-CN.md)

**Status: early development.** Tested on Windows 11 with Claude Code and LDPlayer 9. Not affiliated with MIT.

## Features

- **Create and edit apps**: screens, components, blocks and assets, in your App Inventor account or in `.aia` files.
- **Watch it work**: components and blocks appear one by one in the App Inventor window, mostly without reloading the page.
- **Designed, not generated**: six visual styles to choose from with previews of your own app, pictures and icons drawn to match, and automatic checks for colours, spacing and buttons.
- **Test in an emulator**: connects MIT AI2 Companion by itself, then reads the screen, taps, types and swipes.
- **Find extensions**: searches MIT's list and the App Inventor community for free extensions.
- **Build**: APK and AAB files.
- **Undo**: keeps a backup before every change, and asks before deleting or overwriting.

## Supported AI clients

| Client | Status |
|---|---|
| Claude Code | Tested |
| Codex (CLI, IDE extension, desktop app) | Should work, since it supports local MCP servers. Not tested yet |
| Other clients with local (stdio) MCP servers | Should work. Not tested yet |

## Supported emulators

| Emulator | Status | Automatic typing |
|---|---|---|
| LDPlayer 9 | Tested | Any language |
| NoxPlayer | Not tested yet | English letters, digits and common symbols |
| BlueStacks | Not tested yet | English letters, digits and common symbols |
| MuMu Player | Not tested yet | English letters, digits and common symbols |
| MEmu | Not tested yet | English letters, digits and common symbols |
| Android Studio emulator | Not tested yet | English letters, digits and common symbols |

Running emulators are found automatically on Windows. If you try one that is not tested yet, please open an issue and say how it went.

## Installation

### 1. Install what you need

- [Node.js](https://nodejs.org/) 20.11 or later
- [Git](https://git-scm.com/)
- [Google Chrome](https://www.google.com/chrome/)
- [Claude Code](https://claude.com/claude-code), or another client from the list above
- To test apps: one of the emulators above, with MIT AI2 Companion installed in it

### 2. Download this project

```
git clone https://github.com/PW-Chiu/app-inventor-2-mcp.git
cd app-inventor-2-mcp
npm install
```

`npm install` also builds it. Keep the folder: the AI client runs the program from there.

### 3. Add it to your AI client

Replace `C:/path/to` with the place of your folder.

**Claude Code**

```
claude mcp add --scope user appinventor -- node C:/path/to/app-inventor-2-mcp/dist/index.js
```

**Codex** (not tested yet): add this to `~/.codex/config.toml`. The longer time limit matters, because building an app or waiting for you to sign in takes more than the usual 60 seconds.

```toml
[mcp_servers.appinventor]
command = "node"
args = ["C:/path/to/app-inventor-2-mcp/dist/index.js"]
startup_timeout_sec = 30
tool_timeout_sec = 900
```

**Other clients** usually take JSON:

```json
{
  "mcpServers": {
    "appinventor": { "command": "node", "args": ["C:/path/to/app-inventor-2-mcp/dist/index.js"] }
  }
}
```

### 4. Prepare the emulator

Start it, turn on ADB debugging (LDPlayer: Settings > Other settings), and install MIT AI2 Companion in it.

### 5. Start

Open a **new** conversation, because running ones do not pick up new servers. In Claude Code, type `/mcp`: `appinventor` should be listed as connected. Then say what you want:

> Make a to-do list app in App Inventor and test it in the emulator.

The first time, a separate Chrome window opens. Sign in to App Inventor there yourself; the assistant never handles your password.

### Updating

Close the conversations that use it, then run this in the folder:

```
git pull
npm install
```

## Tools

| Area | Tools |
|---|---|
| Projects | `create_project` `inspect_project` `validate_project` `add_screen` `delete_screen` |
| Design | `choose_style` `design_guide` `draw_assets` `edit_components` `describe_component` |
| Blocks | `block_guide` `describe_blocks` `read_blocks` `edit_blocks` |
| Assets | `add_asset` `delete_asset` |
| Extensions | `find_extension` `read_extension` `add_extension` |
| Website | `connect_app_inventor` `list_projects` `open_project` `upload_project` `download_project` `build_project` |
| Emulator | `list_devices` `run_app` `connect_companion` `app_screen` `app_action` |
| Backups | `list_backups` `restore_backup` |

Blocks are written in a compact JSON notation, for example:

```json
{ "event": "Button1.Click", "do": [{ "set": "Label1.Text", "to": "Hello" }] }
```

[examples/todo-list.json](examples/todo-list.json) shows what the assistant sends for a complete app.

Component names, members, variables and socket types are checked before anything is saved. Blocks the notation cannot express are kept as raw Blockly XML.

## Design

For a new app, a window opens with previews of your own app in six styles. Click one, or let chance decide; the same style is never picked twice in a row. You can also just name a style, or describe your own.

![The six styles](docs/styles.jpg)

- App Inventor's components are flat boxes. `draw_assets` draws matching backgrounds, cards, buttons and icons, and puts them into the project as pictures. Nothing is uploaded to other services, and it costs nothing.
- The assistant follows a design guide against the typical look of generated apps: no violet gradients, no emoji as icons, no filler texts, one memorable thing per screen.
- After every change to a screen, `edit_components` points out texts that are hard to read, emoji used as decoration, buttons that are too small, default grey buttons, too many font sizes and content that touches the edge.
- The styles are made for phones held upright.
- Chinese texts in apps are written in Traditional Chinese unless you ask for Simplified. Your own wishes always come first.

The ideas were inspired by [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky, [unslop-anything](https://github.com/erkamyaman/unslop-anything), [frontend-design](https://github.com/Ilm-Alan/frontend-design) and [Anthropic's skill of the same name](https://github.com/anthropics/skills). The icons are from [Lucide](https://lucide.dev).

## Extensions

If the built-in components cannot do something, the assistant can look for an extension. `find_extension` searches MIT's own list and the Extensions category of the App Inventor community, leaving out paid ones unless you ask for them. The list is kept on your computer for a week.

- Files from MIT and GitHub are downloaded and added after you agree. You are told the source and the Android permissions the extension asks for.
- Files attached in the community are only for signed-in members. Download those yourself; the assistant then adds them.
- Extensions are code by third parties. Nobody has checked them, so only use authors you trust, and respect their licence.

## Website connection

```
AI client (such as Claude) <-- MCP --> appinventor-mcp <-- local debugging port --> Chrome window with App Inventor
                                                       <-- adb --> Android emulator
```

The AI client starts this server as a program on your computer. No browser extension is involved.

`connect_app_inventor` opens Chrome with its own profile in `~/.appinventor-mcp`, separate from your everyday browser. Sign in there by hand once. The server never handles your password, and it only attaches to the window while a tool is running.

To edit a project in your account, the assistant passes `project:<id>` instead of a file path to the same tools. Components and blocks appear one by one in the Chrome window, with a pointer showing what happens, and the tool returns the errors and warnings App Inventor itself reports.

- Components and blocks are changed without reloading the page. Afterwards the saved project is compared with the intended one; if they differ, the files are uploaded and the page reloads. Adding screens, assets or extensions, and deleting screens or assets, always reloads it.
- Backups of these projects are kept in `~/.appinventor-mcp/projects/.appinventor-backups`.
- Built apps are saved in `~/.appinventor-mcp/builds` unless you name a file. MIT's build server fails at random now and then; that particular error is retried automatically.
- App Inventor ends idle sessions after about two hours. The page is then reloaded automatically; you only need to act if it asks you to sign in.
- Extensions can be added but not removed. Remove them in App Inventor.
- This uses App Inventor's internal web interfaces, which can change without notice.
- App Inventor only saves changes from the most recently opened window. After using this one, reload App Inventor in your other browsers before editing there.
- While the window is open, other programs on your computer could control it through its local debugging port. Close it when you are done.
- Set `CHROME_PATH` if Chrome is not in its usual place, and `APPINVENTOR_URL` for another App Inventor server.

## Emulator

Start your emulator and turn on ADB debugging (LDPlayer: Settings > Other settings). The assistant connects the AI Companion, then reads the screen, taps, types and swipes. If you ask for an installable app, `run_app` installs and starts the built `.apk`.

- On Windows, running instances of LDPlayer, NoxPlayer, BlueStacks, MuMu Player, MEmu and the Android Studio emulator are found automatically. Only LDPlayer has been tested so far; please report problems with the others. If yours is not found, run `adb connect` with its address.
- Starting an app switches to the emulator's window once (Windows only). It is not pinned: click another window and the emulator goes behind it.
- Projects are tested through MIT's AI Companion, so install MIT AI2 Companion in the emulator. `connect_companion` gets the six-letter code from the Chrome window and enters it in the emulator. While connected, edits to components and blocks appear in the app by themselves; an edit that reloads the page ends the connection, so connect again. With `byHand`, it only shows the code for your own phone.
- It only reads and controls the app it started, plus Android's own dialogs such as permission requests.
- In LDPlayer, text in any language can be typed. Other emulators only accept English letters, digits and common symbols.
- While a text box has the focus, reading the screen may move the focus elsewhere.
- Set `ADB_PATH` if `adb` is not found. Real phones are refused unless you set `APPINVENTOR_ALLOW_PHONE=1`.

## Safety

- Every change keeps the previous state in `.appinventor-backups` next to the project. There is one backup per project, and each new one replaces it, so only the last change can be undone.
- A batch of operations is saved completely or not at all.
- Deleting a screen or asset, overwriting a project, asset, extension or built app, and restoring a backup need consent. Clients that support MCP elicitation ask the user directly. In other clients the model must pass `confirm: true`, so keep tool approval on.

## Limitations

- Component and block data comes from App Inventor v207a. Newer components are unknown until the data is regenerated.
- It only operates App Inventor and the emulator. Other websites are not covered: for the Spreadsheet component, for example, you need to create the Google Sheet, enable the Google Sheets API, create a service account key and share the sheet with that account yourself, or with a browser tool of your AI client. The key file becomes part of the project and of every app built from it, so do not share either.
- `validate_project` finds common mistakes, but only App Inventor can confirm that a project loads and builds.
- Projects last saved by a much older App Inventor should be opened and saved there once before editing.

## Development

```
npm run typecheck
npm test
```

To update the data, check out a release of `mit-cml/appinventor-sources` and run:

```
node scripts/generate-blocks.mjs <checkout>
node scripts/generate-components.mjs <checkout> <release>
node scripts/generate-icons.mjs <unpacked lucide-static package>
```

MIT licensed. See [NOTICE](NOTICE) for third-party material.
