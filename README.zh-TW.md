<img src="assets/icon.png" width="96" alt="">

# App Inventor 2 (AI2) MCP

用對話的方式，讓 AI 助理幫你做 [MIT App Inventor 2](https://appinventor.mit.edu/) App：它會設計畫面、在你自己的 App Inventor 帳號裡拼積木，再到 Android 模擬器裡測試。[English](README.md)

**狀態：早期開發中。** 已在 Windows 11、Claude Code、Codex 桌面版、OpenCode 和雷電模擬器 9 上實測。本專案與 MIT 無關。

https://github.com/user-attachments/assets/ca58343b-ba40-4c02-9639-e0c3bdf9059b

說一句話，做出一個隨堂測驗 App：先選設計風格，看著元件和積木逐一出現，再實際作答四種題型，答錯的題目會存進 Google 試算表。接著加上倒數計時、自動測試，並產生 PDF 說明文件。全長 2 分 39 秒。[下載高畫質影片](https://github.com/PW-Chiu/App-Inventor-2-AI2-MCP/raw/main/docs/demo.mp4)。影片經過剪輯和加速，部分片段調整過順序，個人資訊已遮蔽。

https://github.com/user-attachments/assets/3ddd1e0e-c24d-4691-9c55-41d2880f7c8a

同一個 MCP 換成 Codex 桌面版：用一段中文需求做出健身 App，可以在手機裡記錄訓練，也提供四個範本動作。Codex 建立專案、加上元件和積木，再透過 MIT AI Companion 在模擬器裡測試。全長 1 分 35 秒，英文字幕。[下載影片](https://github.com/PW-Chiu/App-Inventor-2-AI2-MCP/raw/main/docs/codex-demo.mp4)。影片經過剪輯和加速，個人資訊已模糊處理。

## 功能

- **建立和修改 App**：Screen、元件、積木和素材都可以，直接改帳號裡的專案或 `.aia` 檔案。
- **看得到過程**：元件和積木會在 App Inventor 視窗裡逐一出現，大多不需要重新整理頁面。
- **有設計感，沒有 AI 味**：說出想要的感覺，就為你設計新風格，也可以從六種內建風格裡選。先用你自己的 App 做預覽圖讓你挑，再自動畫出配套的圖片和圖示，並檢查配色、留白和按鈕。
- **在模擬器裡測試**：自動連線 MIT AI2 Companion，然後讀取畫面、點按、輸入和滑動。`.aia` 檔案也能直接在模擬器裡執行，不需要 App Inventor 網站，也不需要帳號。
- **也能用自己的手機測試**：沒有模擬器時，會顯示 AI Companion 的 QR code 讓你掃描；如果是 `.aia` 檔案，則會給你一組代碼輸入。
- **自動重複測試**：把 App 的測試存起來，修改後全部重跑一次。平常在背景安靜測試，想看時也可以秀出來。
- **產生說明文件**：做成 PDF 或網頁，包含截圖、積木圖和說明，適合交作業或教學。
- **尋找擴充套件**：搜尋 MIT 官方清單和 App Inventor 社群裡的免費擴充套件。
- **產生安裝檔**：APK 和 AAB。
- **可以復原**：每次修改前自動備份，刪除或覆蓋前會先詢問。

## 支援的 AI 用戶端

| 用戶端 | 狀態 |
|---|---|
| Claude 桌面版的 Code | 已實測 |
| Claude 桌面版的一般對話 | 理論上可用，尚未實測 |
| Claude 桌面版的 Cowork | 在自己電腦上執行時理論上可用，雲端執行時不行；尚未實測 |
| 終端機的 Claude Code | 理論上可用，尚未實測 |
| Codex 桌面版 | 已在 Windows 上實測：照連結自行安裝，並做出和測試完整的 App（見第二支影片） |
| OpenCode | 已在 Windows 上用 OpenCode Zen 的免費模型實測：做出和測試完整的 App |
| Codex CLI、IDE 擴充套件 | 它們支援本機 MCP，理論上可用，尚未實測 |
| 其他支援本機（stdio）MCP 的用戶端 | 理論上可用，尚未實測 |
| 瀏覽器裡的 claude.ai、手機 App | 不行，它們連不到你電腦上的程式 |

## 支援的模擬器

| 模擬器 | 狀態 | 自動輸入文字 |
|---|---|---|
| 雷電模擬器 9（LDPlayer） | 已實測 | 任何語言 |
| 夜神（NoxPlayer） | 尚未實測 | 英文字母、數字和常用符號 |
| BlueStacks（藍疊） | 尚未實測 | 英文字母、數字和常用符號 |
| MuMu | 尚未實測 | 英文字母、數字和常用符號 |
| 逍遙（MEmu） | 尚未實測 | 英文字母、數字和常用符號 |
| Android Studio 模擬器 | 尚未實測 | 英文字母、數字和常用符號 |

在 Windows 上會自動找到正在執行的模擬器。如果你試了尚未實測的模擬器，歡迎開 issue 告訴我們結果。

**沒有模擬器？** 可以用裝有 MIT AI2 Companion 的手機。找不到模擬器時，AI 助理會在 Chrome 視窗開啟 QR code，然後停在那裡，用 Companion 掃描即可。之後修改元件和積木，手機上會自動更新；但 AI 助理看不到也不能操作手機，需要你自己測試。如果是 `.aia` 檔案，AI 助理會改給你一組代碼：在 Companion 裡輸入後，點「Connect with code」即可。手機只要能上網，不必和電腦連同一個 Wi-Fi。

## 安裝步驟

只需要做一次。之後在任何對話裡都能使用，不用開啟本專案的資料夾。

### 1. 先裝好這些

- [Node.js](https://nodejs.org/) 20.11 或更高版本
- [Git](https://git-scm.com/)：用安裝檔安裝時不需要
- [Google Chrome](https://www.google.com/chrome/)
- [Claude 桌面版](https://claude.com/download)，或上表中的其他用戶端
- 要測試 App 時：上表中的任一模擬器，或一支手機

### Claude 桌面版：用安裝檔（最簡單）

1. 下載 [app-inventor-2-mcp.mcpb](https://github.com/PW-Chiu/App-Inventor-2-AI2-MCP/releases/latest/download/app-inventor-2-mcp.mcpb)。
2. 在 Claude 開啟「設定」，把左邊的選單捲到最下面，在「桌面應用程式」附近點「擴充功能」（Extensions）。
3. 把下載的檔案拖進那一頁，再按「安裝」。不要拖進對話框，那樣只會把檔案傳給 Claude 看。在 Windows 上雙擊檔案不一定有效。

裝好後跳到第 4 步。以前在設定檔裡加過 `appinventor` 的話，請把它刪掉，否則同樣的工具會出現兩次。

其他用戶端，或想自己修改程式時，請照第 2 和第 3 步安裝。

### 2. 下載本專案

在你想存放的資料夾裡開啟終端機（Windows 用 PowerShell），依序執行：

```
git clone https://github.com/PW-Chiu/App-Inventor-2-AI2-MCP.git
cd App-Inventor-2-AI2-MCP
npm install
```

`npm install` 會順便完成建置。之後不要刪除或搬動這個資料夾，AI 用戶端會從這裡執行程式。

### 3. 加入 AI 用戶端

以下例子都要把 `C:/路徑` 換成你的資料夾所在位置，斜線保持 `/`。

#### Claude 桌面版

1. 開啟「設定」>「開發者」（Developer），點「編輯設定」（Edit Config）。它會顯示 `claude_desktop_config.json` 這個檔案，用記事本等文字編輯器開啟。
2. 在 `mcpServers` 裡加入 `appinventor`。如果檔案是空的，貼上全部內容：

   ```json
   {
     "mcpServers": {
       "appinventor": {
         "command": "node",
         "args": ["C:/路徑/App-Inventor-2-AI2-MCP/dist/index.js"]
       }
     }
   }
   ```

   如果檔案裡已經有內容，請保留原內容，只加入 `"mcpServers"` 這一段，中間用逗號隔開：

   ```json
   {
     "preferences": { "...": "原來的內容" },
     "mcpServers": {
       "appinventor": {
         "command": "node",
         "args": ["C:/路徑/App-Inventor-2-AI2-MCP/dist/index.js"]
       }
     }
   }
   ```

3. 儲存檔案，然後完全結束 Claude。只關視窗不夠：在 Windows 上，請到工作列右下角的 Claude 圖示上按右鍵，選擇結束。然後重新開啟 Claude。

設定裡沒有「開發者」？請確認用的是桌面版而不是瀏覽器，並且已更新到最新版本。也可以自己開啟那個檔案：Windows 通常在 `%APPDATA%\Claude\claude_desktop_config.json`，macOS 在 `~/Library/Application Support/Claude/claude_desktop_config.json`；有些 Windows 電腦則在 `%LOCALAPPDATA%\Claude-Data` 下的資料夾裡。

#### 終端機的 Claude Code

它不會讀取桌面版的設定檔，需要另外加一次：

```
claude mcp add --scope user appinventor -- node C:/路徑/App-Inventor-2-AI2-MCP/dist/index.js
```

#### Codex

最簡單的方法是把本專案的連結貼給 Codex，請它幫你安裝（見下方）。裝好後要重新啟動 Codex，它才會載入這個 MCP。

想自己設定的話，在 `~/.codex/config.toml` 中加入以下內容。時間限制要調長，因為建置 App 或等你登入會超過預設的 60 秒。

```toml
[mcp_servers.appinventor]
command = "node"
args = ["C:/路徑/App-Inventor-2-AI2-MCP/dist/index.js"]
startup_timeout_sec = 30
tool_timeout_sec = 900
```

#### OpenCode

把下面這段加到 `~/.config/opencode/opencode.json`，或專案資料夾裡的 `opencode.json`。執行 `opencode mcp list`，看到 `connected` 就表示接上了。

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

舊版 OpenCode 的寫法是把設定直接放在 `mcp` 底下，不加 `servers`，並加上 `"enabled": true`。上下文太短的模型（很多本機模型都是）做 App 時會忘記前面的步驟；OpenCode Zen 的免費模型實測可用。

#### 其他用戶端

大多使用和 Claude 桌面版相同的 JSON。

### 4. 準備模擬器或手機

**用手機：** 在手機上安裝 MIT AI2 Companion 就可以了。

**用模擬器：**

1. 啟動模擬器，開啟 ADB 偵錯（雷電模擬器：設定 > 其他設定）。
2. 在模擬器裡安裝 MIT AI2 Companion，例如從 Play 商店安裝。

### 5. 開始使用

開一個**新**對話，說：

> 列出我的 App Inventor 專案。

不需要手動啟動或開啟 MCP。Claude 詢問是否允許使用工具時，選擇允許。接著會開啟一個獨立的 Chrome 視窗，第一次請自己在裡面登入 App Inventor，AI 助理不會接觸你的密碼。看到自己的專案就表示成功了，之後直接說你想要什麼：

> 用 App Inventor 幫我做一個待辦清單，再到模擬器裡測試一下。

想知道是否都準備好了，可以說「檢查 App Inventor MCP 的設定」。它會檢查 Node.js、Chrome、登入狀態、執行中的模擬器，以及模擬器裡的 AI Companion，而且不會開啟任何視窗。

### 讓 Claude Code 或 Codex 幫你安裝

裝在自己電腦上的 Claude Code 或 Codex 可以代做第 2 和第 3 步。把這段貼給它，並允許它要求執行的指令。用 Codex 的話，裝好後要重新啟動 Codex：

```
請照 README 的步驟幫我安裝這個 MCP，並設定成在任何資料夾都能使用：
https://github.com/PW-Chiu/App-Inventor-2-AI2-MCP
如果缺少 Node.js、Git 或 Chrome，請先告訴我。
```

### 遇到問題時

| 問題 | 處理方法 |
|---|---|
| 不知道哪裡出了問題 | 跟 AI 助理說「執行 check_setup」，它會告訴你哪些正常，其他的要怎麼處理。 |
| Claude 說沒有這個工具 | 完全結束 Claude 再開啟，並開一個新對話。在一般對話裡，按「+」到「連接器」（Connectors）看 `appinventor` 是否已開啟；在終端機裡輸入 `/mcp` 檢視。 |
| MCP 無法啟動 | 檢查設定裡的路徑，那裡必須有 `dist/index.js` 這個檔案；沒有的話，在資料夾裡重新執行 `npm install`。如果找不到 `node`，請寫完整路徑，例如 `C:/Program Files/nodejs/node.exe`。 |
| Claude 提示設定檔有錯誤 | 通常是 `claude_desktop_config.json` 少了逗號或括號。 |
| 有模擬器，卻出現 QR code | 表示沒有找到模擬器。先啟動模擬器再提出要求，並確認已開啟 ADB 偵錯。 |
| 手機連不上 | 讓手機和電腦連到同一個 Wi-Fi，再請 AI 助理重新顯示代碼；每個代碼只能用一次。 |

還是無法解決的話，請[到 GitHub 回報問題](https://github.com/PW-Chiu/App-Inventor-2-AI2-MCP/issues/new/choose)，並附上 check_setup 的結果。

### 更新和移除

**用安裝檔安裝的：** 每天會檢查一次有沒有新版，有的話會告訴你並附上下載連結，check_setup 也會顯示。下載新的安裝檔，再照同樣的方式安裝一次即可。移除時到「擴充功能」裡解除安裝。

**自己下載專案的（Claude Code、Codex、OpenCode）：** 會自動更新。每天到 GitHub 檢查一次有沒有新版，有的話就用 git 把資料夾更新到那一版並重新建置，AI 會提醒你重新啟動用戶端。如果資料夾裡有你自己改過的檔案，就不會動它，check_setup 會說明原因。不想自動更新時，設定環境變數 `APPINVENTOR_MCP_UPDATE=off`。想自己更新時，先結束 AI 用戶端，再到資料夾中執行：

```
git pull
npm install
npm run build
```

移除時，先刪掉設定裡的 `appinventor`，再刪除資料夾。儲存登入狀態的 Chrome 設定檔、備份和建置好的 App 放在使用者資料夾的 `.appinventor-mcp` 裡，不再需要時也可以刪除。

## 工具

| 類別 | 工具 |
|---|---|
| 專案 | `create_project` `inspect_project` `validate_project` `add_screen` `delete_screen` |
| 介面 | `choose_style` `design_guide` `draw_assets` `edit_components` `describe_component` |
| 積木 | `block_guide` `describe_blocks` `read_blocks` `edit_blocks` |
| 素材 | `add_asset` `delete_asset` |
| 擴充套件 | `find_extension` `read_extension` `add_extension` |
| 設定檢查 | `choose_mode` `check_setup` |
| 網站 | `connect_app_inventor` `list_projects` `open_project` `upload_project` `download_project` `build_project` |
| 模擬器 | `list_devices` `run_app` `connect_companion` `app_screen` `app_action` |
| 測試 | `save_tests` `list_tests` `run_tests` |
| 文件 | `write_document` |
| 備份 | `list_backups` `restore_backup` |

積木用簡潔的 JSON 表示，例如：

```json
{ "event": "Button1.Click", "do": [{ "set": "Label1.Text", "to": "你好" }] }
```

完整 App 的輸入範例見 [examples/todo-list.json](examples/todo-list.json)。

儲存之前會檢查元件名稱、屬性、方法、變數和插槽型別。JSON 無法表示的積木會保留為原始 Blockly XML。

## 設計

做新 App 時會開啟一個視窗，用六種風格預覽你自己的 App。點一個喜歡的，或按「隨機選一個」；隨機時不會連續兩次選到同一種。你也可以直接說出風格名稱。

或用自己的話描述想要的感覺，在對話裡說、在視窗裡輸入都可以，例如「像老茶館，深色木頭，安靜一點」。AI 助理會為這句話設計新的風格，配色、形狀、線條、陰影和背景圖都不同，並在同一個視窗裡給你看。不滿意就說哪裡要改，它會重新設計。文字看不清楚的風格會先被退回重做，不會出現在你面前。你選過的風格會存在自己的電腦裡，下次做別的 App 也能用。

![為「像老茶館，深色木頭，安靜一點」設計的三種風格](docs/own-styles.jpg)

內建的六種：

![六種風格](docs/styles.zh-TW.jpg)

- App Inventor 的元件只是平面色塊。`draw_assets` 會畫出配套的背景、卡片、按鈕和圖示，以圖片放進專案。不會上傳到其他服務，完全免費。
- AI 助理遵循一份專門避開「AI 味」的設計指南：不用紫色漸層，不拿表情符號當圖示，不寫空話，每個畫面只留一個讓人記住的重點。
- 每次修改畫面後，`edit_components` 會指出看不清的文字、當裝飾用的表情符號、太小的按鈕、預設的灰色按鈕、過多的字級和貼邊的內容。
- 這些風格是為直向使用的手機設計的。
- App 裡的中文使用繁體。你自己的要求永遠優先。

設計概念參考了 Damir Sokolovsky 的 [unslop](https://github.com/heydamir/unslop)、[unslop-anything](https://github.com/erkamyaman/unslop-anything)、[frontend-design](https://github.com/Ilm-Alan/frontend-design) 和 [Anthropic 的同名 skill](https://github.com/anthropics/skills)。圖示來自 [Lucide](https://lucide.dev)。

## 擴充套件

內建元件做不到的功能，AI 助理會先看專案裡已有的擴充套件，包括你自己在 App Inventor 網頁上匯入的，能用就直接用。都不合用時才上網找：`find_extension` 會搜尋 MIT 官方清單和 App Inventor 社群的 Extensions 分類；除非你要求，否則不列出付費擴充套件。清單會在你的電腦上保留一週。

- MIT 和 GitHub 上的檔案，在你同意後自動下載並加入。同意前會告訴你來源，以及擴充套件要求的 Android 權限。
- 社群文章裡的附件只有登入會員才能下載，請自己下載，之後由 AI 助理加入專案。
- 擴充套件是第三方寫的程式，沒有人檢查過。請只使用你信任的作者，並遵守其授權條款。

## 連線網站

```
AI 用戶端（例如 Claude） <-- MCP --> appinventor-mcp <-- 本機偵錯連接埠 --> 開啟 App Inventor 的 Chrome 視窗
                                                    <-- adb --> Android 模擬器
```

AI 用戶端會在你的電腦上啟動這個伺服器程式，不需要任何瀏覽器擴充套件。

**開不開 Chrome 都可以。** 每次對話開始時，AI 助理會先問你要不要開啟 App Inventor 網站的 Chrome 視窗。開 Chrome 的話，只要登入一次，就能看著設計畫面和程式積木一步步改變。不開 Chrome 也能照常使用：專案是電腦裡的 .aia 檔案，App 本身會透過 AI Companion 顯示在模擬器或手機上，只是看不到網站上的設計畫面和程式積木。隨時跟 AI 助理說一聲就能切換。不想每次被問，可以設定環境變數 `APPINVENTOR_WEBSITE=off`（一律不開 Chrome）或 `APPINVENTOR_WEBSITE=on`（一律可以開）。

`connect_app_inventor` 會用 `~/.appinventor-mcp` 裡的獨立設定檔開啟 Chrome，與日常瀏覽器分開。第一次需要在那裡手動登入。伺服器不會接觸你的密碼，也只在工具執行時才連線這個視窗。

編輯帳號裡的專案時，AI 助理用同一組工具，只是把檔案路徑換成 `project:<id>`。元件和積木會在 Chrome 視窗中逐一出現，並有游標示意正在做什麼；工具會回傳 App Inventor 自己報告的錯誤和警告。

- 修改元件和積木時不重新整理頁面。完成後會把儲存的專案與預期結果比對，不一致就改為上傳檔案並重新整理。新增 Screen、素材或擴充套件，以及刪除 Screen 或素材時，仍會重新整理。
- 這些專案的備份放在 `~/.appinventor-mcp/projects/.appinventor-backups`。
- 沒有指定檔案時，建置好的 App 儲存在 `~/.appinventor-mcp/builds`。MIT 的建置伺服器偶爾會隨機出錯，遇到這種特定錯誤會自動重試。
- App Inventor 閒置約兩小時後登入會過期，這時會自動重新整理頁面；只有頁面要求登入時才需要你處理。
- 擴充套件只能新增，不能移除；請在 App Inventor 中移除。
- 這裡用的是 App Inventor 的內部網頁介面，可能隨時變動。
- App Inventor 只儲存最近開啟的視窗中的修改。用過這個視窗後，在其他瀏覽器繼續編輯前請先重新整理 App Inventor。
- 視窗開啟期間，電腦上的其他程式可能透過本機偵錯連接埠控制它，用完請關閉。
- Chrome 不在預設位置時設定 `CHROME_PATH`；使用其他 App Inventor 伺服器時設定 `APPINVENTOR_URL`。

## 模擬器

啟動模擬器並開啟 ADB 偵錯（雷電模擬器：設定 > 其他設定）。AI 助理會連線 AI Companion，然後讀取畫面、點按、輸入和滑動。如果你要的是安裝檔，`run_app` 會安裝並啟動建置好的 `.apk`。

- 只會讀取和操作由它啟動的 App，以及 Android 自己的對話方塊（例如權限請求）。
- 在 Windows 上會自動找到正在執行的雷電、夜神、BlueStacks（藍疊）、MuMu、逍遙和 Android Studio 模擬器。目前只實測過雷電，其他模擬器若有問題請回報。如果找不到你的模擬器，請用 `adb connect` 連線它的位址。
- 啟動 App 時會切換到模擬器視窗一次（僅限 Windows）。它不會被釘在最上面：點其他視窗，它就會退到後面。
- 測試專案時使用 MIT 的 AI Companion，請先在模擬器中安裝 MIT AI2 Companion。`connect_companion` 會從 Chrome 視窗取得六位代碼，並輸入到模擬器。連線期間，對元件和積木的修改會自動出現在 App 裡；會重新整理頁面的修改會中斷連線，重新連線即可。沒有模擬器，或你要求用手機時，會改為顯示 QR code 讓你用手機掃描。
- `.aia` 檔案不需要 Chrome，也不需要帳號：`connect_companion` 加上 `file`，就會把專案、圖片等素材和擴充功能直接送到 Companion，送出的 YAIL 程式碼和網站送的一樣。修改檔案後，一秒內就會出現在 App 裡；儲存的測試也可以用在檔案上。這個功能使用 App Inventor 官方的程式碼產生器，以及網站本身使用的連線方式（透過 MIT 配對伺服器建立的 WebRTC 連線），需要 Node.js 22 以上的版本。
- 在雷電模擬器中可以輸入中文等任何語言；其他模擬器只能輸入英文字母、數字和常用符號。
- 輸入框有焦點時，讀取畫面可能會把焦點移到別處。
- 找不到 `adb` 時設定 `ADB_PATH`。預設拒絕操作真實手機，除非設定 `APPINVENTOR_ALLOW_PHONE=1`。

## 自動測試

> 幫我測試整個 App。

AI 助理會替每個功能寫一項測試，例如「新增待辦」，並存到 `~/.appinventor-mcp/tests`。之後只要說「再測一次」就可以。測試失敗時，會告訴你是哪一步，以及當時畫面上有什麼。

- 平常會安靜測試，不會有視窗跳到前面。模擬器必須開著。
- 說你想看測試過程，模擬器就會移到最前面，小視窗會標出目前做到哪一步，速度也會放慢。
- 每項測試都從 `Screen1` 開始。App 已經儲存的資料會保留，所以測試應該刪掉自己新增的內容。
- 自動測試需要模擬器；用手機時請自己操作。

## 說明文件

> 幫這個 App 寫一份說明文件。

`write_document` 會在模擬器裡截圖，並由 App Inventor 畫出積木圖。說明文字由 AI 助理撰寫，交出去之前請自己讀過一遍。沒有指定位置時，PDF 會存到「下載」資料夾。

## 安全

- 每次修改都會把之前的狀態存到同一個資料夾的 `.appinventor-backups`。每個專案只留一份備份，新的會覆蓋舊的，因此只能復原最近一次修改。
- 一批操作不是全部儲存，就是完全不儲存。
- 刪除 Screen 或素材、覆蓋專案、素材、擴充套件或建置好的 App、還原備份都需要同意。支援 MCP elicitation 的用戶端會直接詢問使用者；其他用戶端由模型傳入 `confirm: true`，因此請保留工具核准。

## 限制

- 元件和積木資料來自 App Inventor v207a，更新的元件要重新產生資料後才能識別。
- 它只操作 App Inventor 和模擬器，不包括其他網站。例如使用 Spreadsheet 元件時，建立 Google 試算表、啟用 Google Sheets API、建立服務帳戶金鑰、把試算表共用給該帳戶，都需要你自己完成，或透過 AI 用戶端內建的瀏覽器工具。金鑰檔案會成為專案以及所建置 App 的一部分，請不要把它們分享給別人。
- `validate_project` 能找出常見錯誤，但專案能否載入和建置，以 App Inventor 為準。
- 很久以前儲存的專案，請先在 App Inventor 中開啟並儲存一次再編輯。

## 在 Glama 上的介紹

[Glama 的介紹頁](https://glama.ai/mcp/servers/PW-Chiu/App-Inventor-2-AI2-MCP)列出本專案的所有工具，以及 Glama 給的評分。

<a href="https://glama.ai/mcp/servers/PW-Chiu/App-Inventor-2-AI2-MCP"><img width="380" src="https://glama.ai/mcp/servers/PW-Chiu/App-Inventor-2-AI2-MCP/badge" alt="App Inventor 2 MCP on Glama"></a>

## 開發

```
npm run typecheck
npm test
```

更新資料時，先取得 `mit-cml/appinventor-sources` 的某個發行版本，再執行：

```
node scripts/generate-blocks.mjs <原始碼目錄>
node scripts/generate-components.mjs <原始碼目錄> <版本>
node scripts/generate-icons.mjs <解壓後的 lucide-static 包>
```

採用 MIT 授權條款。第三方內容見 [NOTICE](NOTICE)。
