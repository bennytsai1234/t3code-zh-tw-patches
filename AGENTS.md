# T3 Code 繁中補丁 — Agent 指南

對官方 T3 Code 的兩份程式包（`app.asar`、`server.asar`）套用外觀修正、思考與回覆翻譯及繁體中文。同版本的 Linux 伺服器（npm `t3`）另由 `buildLinux.cjs` 建置。補丁只支援一個官方版本，寫在 `README.md` 開頭；安裝方式與使用者看得到的行為以 README 為準。

每次跟版從獨立分支開始，建置與驗證後送進本倉庫的 PR；不要把未驗證的更新推到 `main`。

## 建置流程

`node tools/build.cjs <orig> <輸出>` 依序執行，每步都做 V8 語法檢查，找不到接點就停住並指出位置：

1. `prepareAppearance.cjs`：外觀修正，依 `appearance-fix/changes-0.0.45.json` 的原文改寫。`server.asar` 前端的等寬字型判斷改成快取加簡化量測（原本每個字型量 32 次，字型多時外觀頁卡死）；`app.asar` 的 `main.cjs` 加上全域 `unhandledRejection`、視窗外觀呼叫與系統主題事件的防護。用正規表示式找函式，名稱每版不同也能套。
   行內程式碼在 Markdown 標記 `dataInlineCode` 時保留原文字節點並加上內層 `span`，讓一般段落和互動元件都能沿用等寬字。入口頁的樣式只套用到助手回覆。移植時同時核對普通句子、可點選的檔案路徑和整段程式碼，檢查朗讀底色上下對齊及雙擊選取。
2. `patchThinking.cjs`：後端翻譯路由（`thinking-server.inc.js`，借用內建的語音轉錄整理產生譯文，不改供應商程式），由 `serverThinking.cjs` 插在伺服器模組的 OTLP traces 路由旁（與 Linux 共用）；前端附加環境請求（`thinking-runtime.inc.js`）、等待連線與請求（`thinking-request.inc.js`）、正文 Markdown 保護（`response-markdown.inc.js`，用 `markdownParser.cjs` 從 `package.json` 鎖定的套件打包的 CommonMark＋GFM 解析器，不借用官方前端；建置最後確認介面翻譯步驟沒改到它）、顯示元件與本機快取（`thinking-client.inc.js`），再換掉五個思考顯示接點（展開工作記錄的那個在 `patchThinkingRender.cjs`）與 AI 回覆正文接點。
   朗讀回覆期間暫時顯示原文。移植時核對訊息識別碼和朗讀狀態，保留播放中點選跳段。反白選單只移除「從這裡朗讀」，保留引用與側聊。
   同一步驟用 `patchCodexUsage.cjs` 修正 Windows 的 Codex 用量查詢條件。移植時核對初次載入與重新整理仍共用該判斷，並保留自訂端點的顯示。
   裝置行為由 `patchDevice.cjs` 處理。Windows 的 `patchThinking.cjs` 和 Linux 的 `buildLinux.cjs` 分別定位工具參數、伺服器、裝置服務與 SSH 啟動腳本。兩平台共用相同前端。移植時依下方「裝置補丁驗證」核對接點與實際套件。
3. `apply.js`：介面翻譯，規則見下方「翻譯規則」。專案翻譯表沒有對應譯文的官方中文句子，由 `translate.js` 的 `createTaiwanTextConverter` 簡轉繁，桌面外殼共用；補正與臺灣用詞放在 `translations/taiwan-terms.json`。
4. `patchLabels.cjs`：模型選項等標籤只在 React 最後顯示時翻譯，不改選項值。
5. `renameClient.cjs`：依改完的內容把前端模組全部換新檔名，並更新互相引用與 `.vite/manifest.json`。伺服器讓瀏覽器把清單裡的檔案快取一年，沿用官方檔名會一直看到舊譯文。
6. `applyDesktop.js`：桌面外殼逐字取代，`count` 是該字串應出現的次數。

`asarRewrite.js` 重新打包時保留原檔頭結構（哪些檔案在 `.unpacked`），重算 offset 與 integrity。

### Linux 伺服器

`node tools/buildLinux.cjs <linux-orig> <windows-orig> <windows-zh-release> <輸出>` 要先有 Windows 建置。Linux 的 `t3` 是 Node 單一執行檔，伺服器的每個模組各是一個內嵌資源，以檔名為鍵（`seaAsset.cjs` 找出位置），分塊與壓縮後的名稱都和 Windows 不同。`serverThinking.cjs` 不寫死名稱：路由用到的名稱從 OTLP traces 路由讀出，其餘從伺服器模組匯入的模組中找宣告並匯出它的那一個，另加 `import` 借用，所以兩個平台走同一段程式。改完從模組尾端刪掉等量的 `/* @__PURE__ */` 註記、補空白，長度不變，執行檔其他位元不動。`readClientFiles` 同時讀取程式包內的前端和清單指定的 `server.asar.unpacked` 外部資源，核對外部檔案的大小與 SHA256。Linux 前端與 Windows 官方前端逐檔相同才沿用 Windows 的 zh-release。安裝與還原用 `installLinux.cjs`，在 Linux 電腦上執行，用法見 README。

### 裝置補丁驗證

1. 用 `device_open`、`DeviceService.shutdownWithLaunchers`、`DeviceHubOperations.boot` 和 `agent-start` 定位兩平台的模組。核對 `show` 為選用布林值，預設只建立本對話的控制權。面板初始資料和後續更新都要過濾背景連線，服務內的控制權與閒置回收仍使用完整清單。保留手動開啟及 `show: true`。前端從 `autoShowFloatingPreview` 與 `No video received from the device` 核對收起與重連，保留瀏覽器預覽和權限檢查。
2. 對照上游 `apps/server/src/device/deviceToolVersions.json`。目前使用 `agent-device@0.22.0` 和 `expo-device-hub@0.26.1`。`deviceTools.cjs` 只在 T3 啟動的工具和其背景程序內載入。核對工具接點唯一，不修改已安裝的套件、全域 Node 設定或其他工作階段。檢查本機、SSH 啟動參數，並保留 Windows 原有的視窗處理。
3. 在隔離目錄放兩份工具副本，分別保留 `agent-device/node_modules/agent-device` 和 `expo-device-hub/node_modules/expo-device-hub` 及各自相依套件，把 `T3_ZH_DEVICE_TOOLS` 指向這兩個目錄的共同上層。`bash tools/rebuild-release.sh` 會以原版前端及建置後的伺服器測試，未提供工具副本時只略過相依的測試。核對完整裝置驗收沒有略過項目。
4. 單獨執行 `npm test --prefix tools` 時另設 `T3_ZH_DEVICE_CLIENT` 指向原版 `client`，`T3_ZH_DEVICE_RUNTIME` 指向含已修補 `t3` 和同版原廠 `node_modules` 的隔離副本，`T3_ZH_TEST_SERVER_ASAR` 指向建置後的 Windows `server.asar`。使用空白的 `HOME` 和 `T3CODE_HOME`。測試以記憶體替身提供裝置、時間與連線，不需連真機或開啟偵錯橋接器。`device-service.test.cjs` 會載入 Linux 原生套件，在 Windows 上要改到 WSL 執行，其餘測試可直接在 Windows 跑。

## 移植到新版

只跟上游正式桌面版（不跟 nightly 或行動 beta）。更新前先核對上游標籤；重建可用 `bash tools/rebuild-release.sh`。建置通過不代表已安裝到正式電腦；保留上一個可用版本與還原方式。

上游每次發版都會重新壓縮前端，模組檔名與壓縮後的變數名稱整批改變。暫存檔放 `work/<版本>/`（不進 Git）。每一步做到條件成立再往下：

1. **取得官方程式包**：Linux 執行檔用 `gh release download v<版本> -R pingdotgg/t3code -p 't3-<版本>-linux-x64.tar.gz' -p SHA256SUMS`，核對後解出 `t3` 與 `client/` 到 `builds/<版本>/linux-orig`。Windows：`gh release download v<版本> -R pingdotgg/t3code -p 'T3-Code-<版本>-x64.exe' -p latest.yml`，核對安裝檔 SHA512 與 `latest.yml` 相同；用 7-Zip 解出 `$PLUGINSDIR/app-64.7z`，再解出其中的 `resources`，把兩份 `.asar` 與 `.unpacked` 複製到 `builds/<版本>/orig`。
2. **更新版本鎖定**：`tools/build.cjs` 的版本、兩份 `.asar` 的 SHA256、上游 commit；版本也改 `tools/checkVersion.cjs`、`tools/install.ps1`、`tools/prepareAppearance.cjs`。Linux 改 `tools/buildLinux.cjs` 的版本、`t3` 的 SHA256、上游 commit，以及 `tools/installLinux.cjs` 的版本與 SHA256。以 `git grep` 核對 `tools/*.test.cjs` 內成品路徑的版本，完整驗收時確認沒有測試被跳過。
3. **解出新舊前端**：`node tools/extractClient.cjs <舊版 server.asar> work/<版本>/old`、`node tools/extractClient.cjs builds/<版本>/orig/server.asar work/<版本>/new`。舊版程式包從目前安裝或上一版的 `orig` 取得。
4. **對應新名稱**，做到建置不再停住：版本鎖定的接點在 `patchThinking.cjs`、`patchThinkingRender.cjs`、`patchLabels.cjs`；`serverThinking.cjs` 只依賴 OTLP 路由與文字產生服務 layer 的形狀，停住時照錯誤訊息對照新版伺服器模組。附加程式開頭的註解列出它借用的模組內名稱。在新舊版用不會被壓縮的文字找同一段程式：錯誤訊息、`isUnauthorizedResponse`、`preparedConnectionValueAtom`、`fetchEnvironmentSessionState`、Tailwind class、`` `Thinking`:`Thought` ``、`message.streaming`；確認正文接點只接 AI 回覆。0.1.18 的 Windows 翻譯路由位於 `server.mjs`，另有檔名包含雜湊的同名前綴檔案，依路由內容辨別。`node tools/inspect.cjs <檔案> <文字> [前後字數] [筆數]` 印出前後文。新名稱以新版同一位置的用法為準，再用 acorn 確認它是附加模組的最上層宣告（import 或頂層變數）：V8 語法檢查抓不到借錯的名稱，只有執行時才壞。相關測試的替身名稱一併改，`npm test --prefix tools` 要全過。Windows 建置通過後再做 Linux；Linux 停住時用 `node tools/seaAsset.cjs builds/<版本>/linux-orig/t3 server work/<版本>/linux.mjs` 取出伺服器模組對照。
5. **補翻**：`node tools/newStrings.cjs work/<版本>/old work/<版本>/new work/<版本>/new.json` 列出新版新增、翻譯表沒有、而且會被翻譯的字串，每條附原始碼片段。翻好放進 `translations/client/` 新的編號檔，照下方「翻譯規則」。檔名是 8 碼大寫英數（如 `77XECAW3`）與 `lazy` 的模組是圖表繪製器 pele，列出的是 SVG 樣板與語法錯誤，不翻。重跑建置，`apply.js` 的 `used` 應增加新增的條數。桌面外殼出現 `expected N got M` 時，看新版是否多了同樣的標籤，再改 `count`。
6. **實測**：Linux 在 Linux 電腦上複製一份 `~/.t3/runtime/versions/<版本>` 到 `/tmp/<資料夾>/runtime/versions/`，以 `T3CODE_HOME=/tmp/<資料夾>` 執行 `installLinux.cjs` 安裝，再用其中的 `t3 serve --port 3899 --host 127.0.0.1 --no-browser` 開測試伺服器，經 `ssh -L 3899:127.0.0.1:3899` 用瀏覽器做下面同樣的檢查。Windows 用獨立資料夾開測試伺服器，不碰使用者正在用的 T3 Code：環境變數 `ELECTRON_RUN_AS_NODE=1`、`T3CODE_HOME=<空資料夾>`、`T3CODE_PORT=3899`、`T3CODE_NO_BROWSER=1`，用解出的官方執行檔跑 `<zh-release>/server.asar/apps/server/dist/bin.mjs`，以記錄印出的 pairing URL 開瀏覽器。確認介面為繁體中文、翻譯路由未登入回 401。實測只用最便宜的模型：對話選 Claude Haiku 5.5，因為只有 Claude 會輸出畫面上看得到的思考摘要；文字產生模型用 GPT-6-Luna、思考程度 low（新環境的預設值）。執行模式改成「需確認」，提示裡要求不動檔案。確認思考與回覆正文都能顯示譯文、切換原文；正文中的程式碼、路徑與連結保持可用。重新整理後展開工作記錄及回覆直接顯示譯文，不再送翻譯請求，才算通過。啟用系統語音，分別反白原文和譯文，確認可引用、可在側聊提問且沒有「從這裡朗讀」。從回覆下方啟動朗讀，檢查暫停及繼續、點第二段跳讀、停止後恢復原先選擇。
7. **收尾**：README 開頭改成新版本，「目前版本未實測」只留這次沒測到的項目；commit message 寫下做過的實測、名稱對應與沒測到的部分。

## 翻譯規則

- `translate.js` 只替換顯示位置的字串：`children`、`label`、`title`、`aria-label`、`description`、`placeholder` 等屬性值、`/settings/` 路徑對應的頁面標題、`confirm()` 與 `join()` 組成的對話框文字一律翻；變數、`return`、指派、樣板字串插值裡的字串，只在整個程式包從沒被拿來比較（`===`、`case`、物件鍵）時才翻。
- 樣板字串以 `{0}`、`{1}` 表示插入值，譯文可以調整順序、省略英文單複數用的插入值，不能新增。例如 `` `Read ${n} ${n===1?`file`:`files`}` `` 譯成 `已讀取 {0} 個檔案`。
- 被拆成片段的句子要看 `newStrings.cjs` 給的片段，確認拼起來通順，並確認該片段在整個程式包只用在那裡。只有英文複數 `s` 的片段無法單獨翻，整句保留英文；外層樣板不在顯示位置時（例如 `error` 屬性），內層片段也不要翻，以免中英混排。
- 保留英文：程式拿來比對的標籤（`Commit`、`Push`、`Default`、`Custom`、按鍵名稱等）、傳給 AI 代理的文字（`utils-*.js` 裡工具 schema 的說明與工具錯誤、`html_preview` 說明、計畫與附件標記）、品牌與模型名稱、logo 旁的 `Code`、伺服器傳來的資料（對話預設標題、模型選項值）。
- 用詞沿用既有翻譯：thread＝對話、machine＝電腦、worktree＝工作樹、tunnel＝通道、compact＝壓縮、snooze＝延後、subagent＝子代理；上下文用量的 token 譯「權杖」。
- 官方中文詞庫的錯字與用詞改 `translations/taiwan-terms.json`，不要逐句補進 `translations/client/`，因為帶插入值的句子只經過簡轉繁。`phrases` 補正跨詞誤配（例如 `提交并推送` 裡的 `交并`），`fragments` 只比對富文字中完整的獨立片段，`terms` 換成臺灣用詞，最長的優先，一詞多義用較長的鍵保留例外（例如 `主機名額`）。
- 建置停在「簡轉繁可能誤配詞語」時，看訊息引用的原文：轉錯就補 `phrases`，轉對就把該詞加入 `reviewed`。這項檢查比對整句轉換與逐詞轉換，斷詞結果也相同的誤配不會被發現，補翻後仍要看過畫面。

## 安裝到使用者的程式

使用者平常開著 T3 Code，正式安裝前先通知並等使用者關閉程式。Linux 伺服器重啟會中斷進行中的對話，先確認 `systemctl --user status t3code` 底下沒有代理程序在跑，再重啟。Windows 升級用 `tools/upgrade.ps1`，它依序備份、執行官方安裝檔並呼叫 `install.ps1`，用法與還原方式見 README。使用者若在 T3 Code 裡與助手對話，關閉程式會中斷對話，把指令交給使用者在外部視窗執行。
