<img src="assets/icon.png" width="96" alt="">

# App Inventor 2 (AI2) MCP

Build [MIT App Inventor 2](https://appinventor.mit.edu/) apps by talking to an AI assistant. It designs the screens, puts the blocks together in your own App Inventor account, and tests the app in an Android emulator. [繁體中文說明](README.zh-TW.md)

**Status: early development.** Tested on Windows 11 with Claude Code, the Codex desktop app, OpenCode and LDPlayer 9. Not affiliated with MIT.

https://github.com/user-attachments/assets/ca58343b-ba40-4c02-9639-e0c3bdf9059b

One sentence becomes a quiz app: choose a style, watch the components and blocks appear, take a quiz with four kinds of questions, and find the wrong answers in a Google spreadsheet. Then it gets a countdown, automatic tests and a PDF document. 2:39, with captions in Traditional Chinese. [Download the video in high quality](https://github.com/PW-Chiu/App-Inventor-2-AI2-MCP/raw/main/docs/demo.mp4). It is cut and sped up, some parts are in a different order, and personal details are covered.

https://github.com/user-attachments/assets/3ddd1e0e-c24d-4691-9c55-41d2880f7c8a

The same MCP in the Codex desktop app: one request in Chinese becomes a fitness app that logs workouts on the phone and offers four template exercises. Codex creates the project, adds the components and blocks, and tests it in the emulator through MIT AI Companion. 1:35, with English captions. [Download the video](https://github.com/PW-Chiu/App-Inventor-2-AI2-MCP/raw/main/docs/codex-demo.mp4). It is cut and sped up, and personal details are blurred.

## Features

- **Create and edit apps**: screens, components, blocks and assets, in your App Inventor account or in `.aia` files.
- **Watch it work**: components and blocks appear one by one in the App Inventor window, mostly without reloading the page.
- **Designed, not generated**: describe the look you want and choose from styles designed for it, or take one of six built-in ones, all with previews of your own app. Pictures and icons are drawn to match, and colours, spacing and buttons are checked automatically.
- **Test in an emulator**: connects MIT AI2 Companion by itself, then reads the screen, taps, types and swipes. `.aia` files run there directly, without the App Inventor website or an account.
- **Or test on your own phone**: without an emulator, it shows the AI Companion's QR code for you to scan, or for an `.aia` file a code to type in.
- **Repeat tests automatically**: saves tests of your app and runs them all again after a change, quietly or, if you ask to see it, in front of you.
- **Write the documentation**: a PDF or web page with screenshots, pictures of the blocks and explanations, for homework or teaching.
- **Find extensions**: searches MIT's list and the App Inventor community for free extensions.
- **Build**: APK and AAB files.
- **Undo**: keeps a backup before every change, and asks before deleting or overwriting.

## Supported AI clients

| Client | Status |
|---|---|
| Claude desktop app, Code tab | Tested |
| Claude desktop app, Chat | Should work. Not tested yet |
| Claude desktop app, Cowork | Should work in sessions that run on your computer, not in cloud sessions. Not tested yet |
| Claude Code in the terminal | Should work. Not tested yet |
| Codex desktop app | Tested on Windows: installing it from the link, and building and testing a whole app (see the second video) |
| OpenCode | Tested on Windows with a free OpenCode Zen model: building and testing a whole app |
| Codex CLI and IDE extension | Should work, since they support local MCP servers. Not tested yet |
| Other clients with local (stdio) MCP servers | Should work. Not tested yet |
| claude.ai in the browser, phone apps | Not possible: they cannot reach programs on your computer |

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

**No emulator?** Use your own phone with MIT AI2 Companion. If no emulator is found, the assistant opens the QR code in the Chrome window and stops there; scan it with the Companion. Later changes to components and blocks appear on the phone by themselves, but the assistant cannot see or control the phone, so you test the app yourself. For an `.aia` file, the assistant gives you a code instead: type it into the Companion and tap "Connect with code". The phone only needs internet access, not the same Wi-Fi.

## Installation

You do this once. Afterwards you can use it in any conversation, without opening the folder of this project.

### 1. Install what you need

- [Node.js](https://nodejs.org/) 20.11 or later
- [Git](https://git-scm.com/): not needed with the installation file
- [Google Chrome](https://www.google.com/chrome/)
- The [Claude desktop app](https://claude.com/download), or another client from the list above
- To test apps: one of the emulators above, or a phone

### Claude desktop app: installation file (easiest)

1. Download [app-inventor-2-mcp.mcpb](https://github.com/PW-Chiu/App-Inventor-2-AI2-MCP/releases/latest/download/app-inventor-2-mcp.mcpb).
2. Open Settings in Claude, scroll the menu on the left to the bottom and click Extensions, near "Desktop app".
3. Drag the file onto that page and click Install. Do not drag it into a conversation: that only shows the file to Claude. On Windows, double-clicking the file may not work.

Then continue with step 4. If you added `appinventor` to the configuration file earlier, remove it there, or every tool appears twice.

For other clients, or to change the code yourself, follow steps 2 and 3.

### 2. Download this project

Open a terminal (on Windows: PowerShell) in the folder where you want to keep it, and run these commands one after another:

```
git clone https://github.com/PW-Chiu/App-Inventor-2-AI2-MCP.git
cd App-Inventor-2-AI2-MCP
npm install
```

`npm install` also builds it. Do not delete or move the folder afterwards: the AI client runs the program from there.

### 3. Add it to your AI client

In all examples, replace `C:/path/to` with the place of your folder, and keep the forward slashes.

#### Claude desktop app

1. Open Settings > Developer and click Edit Config. This shows the file `claude_desktop_config.json`; open it in a text editor.
2. Add `appinventor` under `mcpServers`. If the file is empty, paste all of this:

   ```json
   {
     "mcpServers": {
       "appinventor": {
         "command": "node",
         "args": ["C:/path/to/App-Inventor-2-AI2-MCP/dist/index.js"]
       }
     }
   }
   ```

   If the file already has content, keep it and add only the `"mcpServers"` part, separated by a comma:

   ```json
   {
     "preferences": { "...": "what was there before" },
     "mcpServers": {
       "appinventor": {
         "command": "node",
         "args": ["C:/path/to/App-Inventor-2-AI2-MCP/dist/index.js"]
       }
     }
   }
   ```

3. Save the file and quit Claude completely. Closing the window is not enough: on Windows, right-click the Claude icon at the bottom right of the taskbar and quit there. Then open Claude again.

No Developer page in the settings? Make sure that you are in the desktop app and not in the browser, and that it is up to date. You can also open the file yourself. It is usually `%APPDATA%\Claude\claude_desktop_config.json` on Windows and `~/Library/Application Support/Claude/claude_desktop_config.json` on macOS; on some Windows computers it is in a folder below `%LOCALAPPDATA%\Claude-Data`.

#### Claude Code in the terminal

It does not read the file of the desktop app, so add the server there too:

```
claude mcp add --scope user appinventor -- node C:/path/to/App-Inventor-2-AI2-MCP/dist/index.js
```

#### Codex

The easiest way: give Codex the link to this repository and ask it to install the server (see below). Restart Codex afterwards, so that it loads the server.

To do it yourself, add this to `~/.codex/config.toml`. The longer time limit matters, because building an app or waiting for you to sign in takes more than the usual 60 seconds.

```toml
[mcp_servers.appinventor]
command = "node"
args = ["C:/path/to/App-Inventor-2-AI2-MCP/dist/index.js"]
startup_timeout_sec = 30
tool_timeout_sec = 900
```

#### OpenCode

Add this to `~/.config/opencode/opencode.json`, or to `opencode.json` in a project folder. Run `opencode mcp list` to check that it says `connected`.

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "appinventor": {
        "type": "local",
        "command": ["node", "C:/path/to/App-Inventor-2-AI2-MCP/dist/index.js"]
      }
    }
  }
}
```

Older versions of OpenCode put the entry directly under `mcp`, without `servers`, and add `"enabled": true`. A model with a small context, such as many local ones, forgets earlier steps while building an app; the free models of OpenCode Zen worked.

#### Other clients

Most take the same JSON as the Claude desktop app.

### 4. Prepare the emulator or your phone

**Phone:** install MIT AI2 Companion on it. That is all.

**Emulator:**

1. Start the emulator and turn on ADB debugging (LDPlayer: Settings > Other settings).
2. Install MIT AI2 Companion in it, for example from the Play Store.

### 5. Start

Open a **new** conversation and say:

> List my App Inventor projects.

You do not have to start the server or switch it on. Allow the tool if Claude asks. A separate Chrome window opens; the first time, sign in to App Inventor there yourself. The assistant never handles your password. If you see your projects, everything works, and you can say what you want:

> Make a to-do list app in App Inventor and test it in the emulator.

To see whether everything is prepared, say "Check the App Inventor MCP setup". It checks Node.js, Chrome, the sign-in, running emulators and the AI Companion in them, and opens no window.

### Let Claude Code or Codex install it

Claude Code or Codex on your computer can do steps 2 and 3 for you. Paste this, and allow the commands it asks for. Restart Codex afterwards:

```
Install this MCP server by following its README, and add it so that I can use it in every folder:
https://github.com/PW-Chiu/App-Inventor-2-AI2-MCP
Tell me first if Node.js, Git or Chrome is missing.
```

### If it does not work

| Problem | What to do |
|---|---|
| You do not know what is wrong | Say "Run check_setup". The assistant tells you what works and how to fix the rest. |
| Claude says it has no such tool | Quit Claude completely, open it again and start a new conversation. In Chat, click + and look under Connectors whether `appinventor` is switched on; in the terminal, type `/mcp`. |
| The server does not start | Check the path in the configuration: the file `dist/index.js` must exist there. If it does not, run `npm install` in the folder again. If `node` is not found, write its full path, such as `C:/Program Files/nodejs/node.exe`. |
| Claude reports a faulty configuration | Usually a comma or a bracket is missing in `claude_desktop_config.json`. |
| A QR code appears although you have an emulator | It was not found. Start it before you ask, and check that ADB debugging is on. |
| The phone does not connect | Put the phone and the computer into the same Wi-Fi and ask for a new code; each code works only once. |

If that does not help, [open an issue](https://github.com/PW-Chiu/App-Inventor-2-AI2-MCP/issues/new/choose) and include the result of check_setup.

### Updating and removing

**Installation file:** the server looks for a new version once a day and tells you when there is one, with the download link; check_setup shows it too. Download the new file and install it the same way. To remove it, uninstall it under Extensions.

**Downloaded project (Claude Code, Codex, OpenCode):** updates itself. Once a day it looks for a new release on GitHub. If there is one, it moves the folder to that release with git and builds it again, and the AI tells you to restart the client. A folder with your own changes is never touched; check_setup then says so. To turn this off, set the environment variable `APPINVENTOR_MCP_UPDATE=off`. To update by hand, quit the AI client, then run this in the folder:

```
git pull
npm install
npm run build
```

To remove it, delete the `appinventor` entry from the configuration, then the folder. The Chrome profile with your sign-in, backups and built apps are in `.appinventor-mcp` in your home folder; delete that too if you no longer need them.

## Tools

| Area | Tools |
|---|---|
| Projects | `create_project` `inspect_project` `validate_project` `add_screen` `delete_screen` |
| Design | `choose_style` `design_guide` `draw_assets` `edit_components` `describe_component` |
| Blocks | `block_guide` `describe_blocks` `read_blocks` `edit_blocks` |
| Assets | `add_asset` `delete_asset` |
| Extensions | `find_extension` `read_extension` `add_extension` |
| Setup | `choose_mode` `check_setup` |
| Website | `connect_app_inventor` `list_projects` `open_project` `upload_project` `download_project` `build_project` |
| Emulator | `list_devices` `run_app` `connect_companion` `app_screen` `app_action` |
| Tests | `save_tests` `list_tests` `run_tests` |
| Documents | `write_document` |
| Backups | `list_backups` `restore_backup` |

Blocks are written in a compact JSON notation, for example:

```json
{ "event": "Button1.Click", "do": [{ "set": "Label1.Text", "to": "Hello" }] }
```

[examples/todo-list.json](examples/todo-list.json) shows what the assistant sends for a complete app.

Component names, members, variables and socket types are checked before anything is saved. Blocks the notation cannot express are kept as raw Blockly XML.

## Design

For a new app, a window opens with previews of your own app in six styles. Click one, or let chance decide; the same style is never picked twice in a row. You can also just name a style.

Or describe the look in your own words, in the chat or in the window: "like an old tea house, dark wood, quiet". The assistant then designs new styles for it, with their own colours, shapes, lines, shadows and scenery, and shows them in the same window. Say what should be different, and it tries again. Styles whose texts would be hard to read are sent back before you see them. The ones you choose are kept on your computer and offered for your next apps.

![Three styles for "an old tea house, dark wood, quiet"](docs/own-styles.jpg)

The built-in ones:

![The six styles](docs/styles.jpg)

- App Inventor's components are flat boxes. `draw_assets` draws matching backgrounds, cards, buttons and icons, and puts them into the project as pictures. Nothing is uploaded to other services, and it costs nothing.
- The assistant follows a design guide against the typical look of generated apps: no violet gradients, no emoji as icons, no filler texts, one memorable thing per screen.
- After every change to a screen, `edit_components` points out texts that are hard to read, emoji used as decoration, buttons that are too small, default grey buttons, too many font sizes and content that touches the edge.
- The styles are made for phones held upright.
- Chinese texts in apps are written in Traditional Chinese. Your own wishes always come first.

The ideas were inspired by [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky, [unslop-anything](https://github.com/erkamyaman/unslop-anything), [frontend-design](https://github.com/Ilm-Alan/frontend-design) and [Anthropic's skill of the same name](https://github.com/anthropics/skills). The icons are from [Lucide](https://lucide.dev).

## Extensions

If the built-in components cannot do something, the assistant first looks at the extensions already in the project, including those you imported yourself on the App Inventor website, and uses them. Only if none fits does it look for one: `find_extension` searches MIT's own list and the Extensions category of the App Inventor community, leaving out paid ones unless you ask for them. The list is kept on your computer for a week.

- Files from MIT and GitHub are downloaded and added after you agree. You are told the source and the Android permissions the extension asks for.
- Files attached in the community are only for signed-in members. Download those yourself; the assistant then adds them.
- Extensions are code by third parties. Nobody has checked them, so only use authors you trust, and respect their licence.

## Website connection

```
AI client (such as Claude) <-- MCP --> appinventor-mcp <-- local debugging port --> Chrome window with App Inventor
                                                       <-- adb --> Android emulator
```

The AI client starts this server as a program on your computer. No browser extension is involved.

**With or without Chrome.** At the start of a conversation the assistant asks whether to open a Chrome window with the website. With Chrome you sign in once and can watch the Designer and the Blocks change. Without Chrome everything else still works: projects are .aia files on your computer, and the app itself appears in the emulator or on your phone through the AI Companion; you only do not see the website's Designer and Blocks. You can switch at any time by telling the assistant. To skip the question, set the environment variable `APPINVENTOR_WEBSITE=off` (never open Chrome) or `APPINVENTOR_WEBSITE=on` (always allow it).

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
- Projects are tested through MIT's AI Companion, so install MIT AI2 Companion in the emulator. `connect_companion` gets the six-letter code from the Chrome window and enters it in the emulator. While connected, edits to components and blocks appear in the app by themselves; an edit that reloads the page ends the connection, so connect again. Without an emulator, or if you ask for it, it shows the QR code for your own phone instead.
- An `.aia` file needs neither Chrome nor an account: `connect_companion` with `file` sends the project, its media files and its extensions straight to the Companion, in the same YAIL code the website would send. Edits to the file appear in the app within a second, and saved tests work for files too. This uses App Inventor's own code generator and the connection the website opens (WebRTC through MIT's rendezvous server), and needs Node.js 22 or newer.
- It only reads and controls the app it started, plus Android's own dialogs such as permission requests.
- In LDPlayer, text in any language can be typed. Other emulators only accept English letters, digits and common symbols.
- While a text box has the focus, reading the screen may move the focus elsewhere.
- Set `ADB_PATH` if `adb` is not found. Real phones are refused unless you set `APPINVENTOR_ALLOW_PHONE=1`.

## Automatic tests

> Test the whole app.

The assistant writes a test for each function, such as "add a task", and saves them in `~/.appinventor-mcp/tests`. Later, "run the tests again" is enough. It tells you which step failed and what was on the screen.

- Normally the tests run quietly, and no window comes to the front. The emulator must be running.
- If you say that you want to watch, the emulator comes to the front, a small window shows the current step, and everything runs more slowly.
- Each test starts on `Screen1`. Data that the app has stored stays, so tests should remove what they add.
- Tests need an emulator. On a phone, you test by hand.

## Documents

> Write a document that explains this app.

`write_document` takes screenshots in the emulator and lets App Inventor draw the blocks. The assistant writes the explanations, so read them before you hand the document in. Without a path, the PDF goes to your Downloads folder.

## Safety

- Every change keeps the previous state in `.appinventor-backups` next to the project. There is one backup per project, and each new one replaces it, so only the last change can be undone.
- A batch of operations is saved completely or not at all.
- Deleting a screen or asset, overwriting a project, asset, extension or built app, and restoring a backup need consent. Clients that support MCP elicitation ask the user directly. In other clients the model must pass `confirm: true`, so keep tool approval on.

## Limitations

- Component and block data comes from App Inventor v207a. Newer components are unknown until the data is regenerated.
- It only operates App Inventor and the emulator. Other websites are not covered: for the Spreadsheet component, for example, you need to create the Google Sheet, enable the Google Sheets API, create a service account key and share the sheet with that account yourself, or with a browser tool of your AI client. The key file becomes part of the project and of every app built from it, so do not share either.
- `validate_project` finds common mistakes, but only App Inventor can confirm that a project loads and builds.
- Projects last saved by a much older App Inventor should be opened and saved there once before editing.

## On Glama

[Glama's page about this server](https://glama.ai/mcp/servers/PW-Chiu/App-Inventor-2-AI2-MCP) lists its tools and shows how Glama rates it.

<a href="https://glama.ai/mcp/servers/PW-Chiu/App-Inventor-2-AI2-MCP"><img width="380" src="https://glama.ai/mcp/servers/PW-Chiu/App-Inventor-2-AI2-MCP/badge" alt="App Inventor 2 MCP on Glama"></a>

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
