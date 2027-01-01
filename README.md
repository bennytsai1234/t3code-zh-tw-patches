# T3 Code 繁體中文與自動翻譯補丁

適用 Windows **T3 Code 0.1.18** 與同版本的 [Linux 伺服器](#linux-伺服器)，[官方版本 0.1.18](https://github.com/pingdotgg/t3code/releases/tag/v0.1.18) 對應提交 `54edf6af83e7`。補丁將介面翻成繁體中文、修正外觀頁字型選單卡死，並自動翻譯思考內容與 AI 回覆。介面用語優先採用專案譯文，其餘官方中文介面文字在建置時轉成臺灣繁中。語言預設跟隨系統，新環境使用臺灣繁中系統語系時會顯示繁中，也可以在「設定 → 一般 → 語言」選擇「繁體中文」。其他版本需依 [移植步驟](AGENTS.md) 更新接點。

> 這是社群維護的本機補丁，不是官方版本。本倉庫不散布上游安裝檔或修改後的執行檔，也不會替你更新或重啟正在使用的程式。Windows 與 Linux 均只支援 x64。Android／iOS 原生 App 不會因為伺服器套用補丁而變成繁中。
> 仍在使用 0.1.17 的電腦可繼續用[上一版補丁與說明](https://github.com/bennytsai1234/t3code-zh-tw-patches/tree/8c80e4757c5a4a80baedced2c66bcd3a299c2948)，不要把 0.1.18 的成品套到舊版。

## 在 Linux 重建兩份補丁

安裝 Node.js 22.12 以上、npm、curl、OpenSSL、GNU tar、sha256sum 與可解 NSIS 的 7-Zip。從倉庫根目錄執行：

```sh
bash tools/rebuild-release.sh
# 若執行檔叫 7zz：SEVEN_ZIP=7zz bash tools/rebuild-release.sh
```

腳本只從官方 GitHub Release 下載鎖定版，校驗官方 Windows／Linux 原檔、建置補丁並執行測試。成品在 `builds/0.1.18/reproduced/{windows-x64,linux-x64}`，可用第一個參數指定新的輸出目錄。既有目錄不覆寫。建置失敗時不要安裝未完成的檔案。兩個輸出資料夾分別可當作下文的 `zh-release` 和 `linux-zh-release` 使用，無須再次建置。

## 安裝

先安裝 Node.js 22.12 以上與同版本的官方 T3 Code。以下在 PowerShell、倉庫根目錄執行：

```powershell
npm ci --prefix tools
# 第一次套用前，從尚未修改的官方安裝保存原始程式包；以後一律從它重建。
$resources = "$env:LOCALAPPDATA\Programs\t3code\resources"
New-Item -ItemType Directory -Path builds\0.1.18\orig -Force
Copy-Item -LiteralPath "$resources\app.asar", "$resources\server.asar", "$resources\app.asar.unpacked", "$resources\server.asar.unpacked" -Destination builds\0.1.18\orig -Recurse
node tools/build.cjs builds/0.1.18/orig builds/0.1.18/zh-release
```

建置會核對兩份官方程式包的 SHA256，拿已修改過的程式包當輸入會被擋下。請保留兩個 `.unpacked` 資料夾。0.1.18 把 11 個字型、文件預覽和裝置圖像資源另存於程式包外，建置 Linux 版時也會核對。

儲存工作、完全關閉 T3 Code 後執行下列命令。使用已重建的 Windows 成品時，將 `-Src` 指向該資料夾即可。

```powershell
.\tools\install.ps1 -Src .\builds\0.1.18\zh-release
# 安裝位置不同時，加上 -InstallDir 'D:\Apps\t3code'
```

安裝工具不會停止任何程序。它檢查已安裝版本與輸出雜湊，覆寫後再次核對兩份程式包；安裝期間在記憶體保留原檔，複製或校驗失敗時還原，不建立備份目錄。要恢復官方版本，關閉 T3 Code 後重新執行同版本的官方安裝檔。

### 從舊版升級

已安裝舊版時，用 `tools/upgrade.ps1` 一次完成備份、升級官方版與套用補丁。先把官方 `T3-Code-<版本>-x64.exe` 與 `latest.yml` 放在 `builds/<版本>/dl`，補丁成品放在 `builds/<版本>/zh-release`。儲存工作、完全關閉 T3 Code，在它以外的 PowerShell 視窗執行：

```powershell
.\tools\upgrade.ps1 -Build .\builds\0.1.18
```

T3 Code 還開著、檔案校驗不符，或備份、安裝與暫存所在的任一磁碟空間不足時會停下，不變更任何檔案。備份放在 `builds/<版本>/backup-<舊版本>-<時間>`，包含程式、對話資料庫與設定，不含登入憑證與附件。完成後會重新開啟 T3 Code，之後可以關閉 PowerShell 視窗。換版後第一次開啟要升級對話資料庫，資料多時會比平常久。要換回升級前的狀態：

```powershell
.\tools\upgrade.ps1 -Restore .\builds\0.1.18\backup-<舊版本>-<時間>
```

還原會一併換回升級前的對話資料，升級後新增的對話移到備份資料夾裡的 `replaced-<時間>` 保留。確認新版正常後可自行刪除備份。

官方自動更新會用原版覆蓋補丁，用 T3 Code 內建的環境變數固定版本：

```powershell
setx T3CODE_DISABLE_AUTO_UPDATE true
```

要升級時先確認補丁支援目標版本，再使用該版本的官方安裝檔，以免自動更新到更高的版本。其他電腦安裝相同官方版本、複製本倉庫後照上述步驟即可，登入與供應商設定由該電腦的 T3 Code 管理。

## Linux 伺服器

用 `npm install -g t3@0.1.18` 安裝的 Linux x64 伺服器，執行檔與網頁介面在 `~/.t3/runtime/versions/0.1.18`。桌面版透過 T3 Connect 開啟這台電腦的環境時，翻譯請求由這台伺服器處理，所以它也要套用補丁；用瀏覽器直接開它的網頁介面時也會是繁中。

補丁在已完成上述 Windows 建置的電腦上建置，需要 `builds/0.1.18/orig` 與 `builds/0.1.18/zh-release`。以下 `<主機>` 是 Linux 電腦的 SSH 名稱：

```powershell
New-Item -ItemType Directory -Path builds\0.1.18\linux-orig -Force
scp <主機>:.t3/runtime/versions/0.1.18/t3 builds/0.1.18/linux-orig/
scp -r <主機>:.t3/runtime/versions/0.1.18/client builds/0.1.18/linux-orig/
node tools/buildLinux.cjs builds/0.1.18/linux-orig builds/0.1.18/orig builds/0.1.18/zh-release builds/0.1.18/linux-zh-release
ssh <主機> mkdir -p t3code-zh-tw/0.1.18
scp -r builds/0.1.18/linux-zh-release tools/installLinux.cjs <主機>:t3code-zh-tw/0.1.18/
```

建置會核對官方執行檔的 SHA256，並確認 Linux 的網頁介面與 Windows 官方版逐檔相同。在 Linux 電腦上執行安裝工具：

```sh
cd ~/t3code-zh-tw/0.1.18
node installLinux.cjs linux-zh-release
```

安裝工具會說明要不要重新啟動。只改到網頁介面時不必重啟，但已開著的網頁要先重新整理：舊頁面點到還沒載入的部分會失敗。伺服器啟動時才讀取可長效快取的檔名清單，所以重啟前瀏覽器每次會多向伺服器確認一次檔案，不影響使用；伺服器程式也有變動時才執行 `systemctl --user restart t3code`。重新啟動會中斷進行中的對話，先確認沒有對話在跑。

安裝工具第一次執行時把官方執行檔與網頁介面備份到 `~/.t3/zh-tw-official/0.1.18`，在旁邊暫存並校驗新檔後才換上，不會動到設定與對話資料。要恢復官方版本：

```sh
node ~/t3code-zh-tw/0.1.18/installLinux.cjs --restore
systemctl --user restart t3code
```

下載新版或在新版資料夾備妥補丁，不會切換正在執行的伺服器。透過介面的「更新伺服器」或 `t3 update` 升級前，先確認目標版本有對應的補丁。換版後核對執行中的版本和介面，舊版資料夾裡的補丁不會自動沿用。

## 跟上游更新

本補丁只支援一個官方桌面版本（寫在本檔開頭），上游發新版後補丁會失效，需要移植。完整步驟與每個接點的找法在 [AGENTS.md](AGENTS.md)，流程摘要：

1. 從獨立分支開始；只跟官方正式桌面版，不跟 nightly 或行動 beta。
2. 下載新版官方 Windows 安裝檔與 Linux 壓縮檔、核對雜湊，把兩份程式包及其 `.unpacked` 資料夾放進 `builds/<版本>/orig`，Linux 執行檔放進 `builds/<版本>/linux-orig`（`bash tools/rebuild-release.sh` 會自動做這一步，但只認 `tools/build.cjs` 已鎖定的版本）。
3. 把 `tools/` 內的版本與雜湊鎖定改成新版（清單見 AGENTS.md），用 `tools/extractClient.cjs` 解出新舊前端，對照壓縮後被改掉的名稱，直到 `node tools/build.cjs` 不再停住。
4. 用 `tools/newStrings.cjs` 列出新版新增的字串，補進 `translations/client/` 新編號檔。
5. 執行 `npm test --prefix tools`，全數通過後建置 Linux 版，並在獨立資料夾跑測試伺服器實測。
6. 通過後送 PR；安裝到正式電腦前先通知使用者關閉 T3 Code，Linux 伺服器重啟前確認沒有對話在跑。

## 思考與回覆翻譯行為

- 使用所屬專案有效設定中的「文字產生模型」（未覆寫時用環境的設定），沿用 T3 Code 的供應商登入，與該供應商共用額度。
- 翻譯已顯示的思考內容與 AI 回覆，完成後才送出，串流期間顯示原文；不翻譯使用者輸入、工具輸出或未顯示的推理。固定介面文字不呼叫模型。
- 思考摘要與回覆正文的可讀文字含平假名或片假名時，會翻譯整個區塊。其餘區塊照英文字母（A–Z、a–z）與漢字的數量判斷，有英文字母且數量至少與漢字相同時才翻譯。全由漢字組成的日文會保留原文。判斷排除 Markdown 格式、程式碼、路徑與網址，連結的顯示文字會計入。
- 預設顯示繁體譯文，可切換回原文。活動列、展開的思考、展開工作記錄中的思考正文及來源對話引用共用同一份思考譯文。
- 朗讀回覆時沿用原文。正在朗讀或暫停中的回覆會暫時顯示原文，讓段落標示和點選跳讀對得上。朗讀結束後恢復先前選擇的原文或譯文。反白原文或譯文時，選單保留「引用」和「在側聊中提問」，移除「從這裡朗讀」。要朗讀整則回覆，使用回覆下方的喇叭按鈕。
- 回覆中穿插的程式碼保留等寬字，灰框上下緣和兩旁的朗讀底色對齊。深藍色會標出目前讀到的字詞。連按兩下仍能選取整段行內程式碼。
- 在右側檔案面板中反白文字或拖曳行號，按「引用」即可把選取的內容加入輸入框。可以先填留言再按「引用」。點開輸入框內的檔名和行號，即可核對片段與留言，按傳送才會送出。若正在看 Markdown 排版預覽，先按「顯示 Markdown 原始碼」切回有行號的畫面。
- 回覆中的程式碼、Markdown 結構、連結目標、路徑、T3 自訂標記（例如追問按鈕）與數學公式在本機保護並還原，粗體、斜體與刪除線旁的邊界空白也由本機保留，確保中文標點不破壞格式；翻譯結果未保留格式時顯示原文，提供手動重試。常見技術名詞優先採用臺灣通行譯名，品牌與模型名稱保留原文。
- 同一環境、對話和顯示類型的相同原文只送一次，完成的區塊依序翻譯。成功譯文存在 T3 Code 的本機 IndexedDB，重開後直接讀取；失敗不快取，不寫回對話紀錄，也不跨裝置同步。
- 環境尚未連線時先等待。單一區塊等待連線加翻譯超過 210 秒就顯示失敗，可手動重試，不卡住後續區塊；失敗時保留原文，不自動重試。
- 後端新增 `/api/zh-tw/thinking`，沿用環境驗證與對話操作權限；前端透過 T3 Code 內建的環境認證請求送出（Bearer／DPoP，DPoP 被拒時更新授權再試一次）。遠端環境也要套用同版本補丁。
- 借用 T3 Code 內建的「語音轉錄整理」文字產生功能送出翻譯，所有支援文字產生的供應商都能用，不改供應商程式；不支援的供應商會顯示錯誤並保留原文。這個功能只看專案設定的文字產生模型，不會改用專案層級的備援供應商。

## 裝置操作與預覽

- 助手連上裝置時預設在背景操作，不會跳出浮窗或打開側欄。從裝置清單選擇裝置仍能查看畫面。需要觀看或接手操作時，助手也可以明確要求顯示。已經開著的預覽會保留。
- 收起側欄不會再跳出另一個預覽。Android 分頁隱藏時暫停串流，切回才繼續。最後一位觀看者離開約五秒，沒有錄影、上傳等使用中的工作時，才會停止擷取該台的畫面。
- 預覽開著時，Android 離線或一段時間沒有畫面會自動重試。也可以按「重新連線」。遇到權限問題會提示重新驗證。從 App 進入 Android 設定時，工具會告知目前在設定畫面，方便確認下一步。
- 一般移除只釋放該對話的連線。在本機或 SSH 主機上，T3 管理的非租用 Android 裝置會保留 App 和開機狀態。明確指定關閉 App、關機和雲端租用裝置仍照原有規則處理。移除未得到確認時會保留紀錄供重試。

背景操作仍受原本的裝置支援開關、助手存取權限與登入驗證限制。連到其他電腦時，提供裝置服務的 T3 伺服器也需要套用補丁。伺服器和裝置工具重新啟動後才會載入新版，已經在跑的工具不會被強制中斷。

## 子代理等待額度

Windows 和 Linux 伺服器沿用[上游的派工修正](https://github.com/pingdotgg/t3code/commit/2cd613357e5323c8d42abb5c95c727c015a2ec08)。已知帳號或模型的額度要等超過五分鐘才恢復時，排隊中的子代理會把原因和恢復時間回報給派工的對話。這也適用於排隊後才收到的額度通知。五分鐘內可恢復的工作照常等候，沒有確切恢復時間時沿用原本的處理方式。

只套用在負責派工的伺服器，重啟後生效。補丁沿用 T3 已取得的額度資訊，不會額外呼叫模型。已啟動的對話與額度恢復後的續跑設定維持原樣。

## Windows 的 Codex 用量

使用 ChatGPT 登入並允許查詢用量時，若 Codex 經 `http://127.0.0.1:41873/codex` 轉送到 ChatGPT，「用量 → 限制」也會顯示該帳號的剩餘額度與重設時間。查詢沿用 Codex 的帳號服務，轉送設定維持原樣。

## 驗證

- Windows 依 `latest.yml` 核對官方安裝檔的 SHA512 和數位簽章。Linux 壓縮檔依 `SHA256SUMS` 核對。建置另鎖定兩份 Windows 程式包和 Linux 執行檔的 SHA256。
- 使用已核對的 0.1.18 官方原檔重建兩平台補丁，提供兩款裝置工具的隔離副本時，89 項測試全數通過。包含 Windows 成品的翻譯路由、用量查詢與派工接點，以及 Linux 伺服器的排隊、錯誤回報、取消與重新排隊情境。重建腳本預設會略過需要這兩款工具的 5 項，副本的準備方式見 [裝置補丁驗證](AGENTS.md#裝置補丁驗證)。
- 兩平台各有 1,118 個前端檔案，包含另外存放的 11 個資源。Windows 與 Linux 的官方檔案逐一相同，套用補丁後兩平台也逐一相同。Linux 執行檔僅變更伺服器、工具參數、裝置與派工服務、遠端啟動腳本四個區段，長度及其餘位元組不變。936 個前端模組換新檔名，已核對 3,862 處相對模組引用及 1,324 筆建置清單項目。
- 在 Linux 隔離環境測試兩平台的裝置服務，並用測試訊號驗證背景操作、手動顯示、側欄收起、離線及自行恢復。用兩台模擬裝置和多個對話核對移除、閒置回收、串流釋放與權限拒絕。另以原廠工具的副本核對 Android 移除與切換到設定時的判斷。
- 新增的 109 條譯詞均已出現在成品。11 份官方語系中只有中文詞庫內容改動。臺灣瀏覽器語系預設顯示繁中，實測選單、設定分類、字型選擇及語音輸入的語言名稱。
- Windows 和 Linux 均在獨立副本實測安裝及還原。Windows 已確認舊版和執行中的副本會拒絕安裝，並以 ChatGPT 登入實測 Codex 兩種額度的初次讀取與重新整理。Linux 安裝及還原均已核對執行檔與完整網頁介面。
- 兩平台的隔離伺服器均能載入首頁，未登入的翻譯請求回傳 HTTP 401。以 GPT-6-Luna 低思考程度測試實際回覆，另以預先寫好的英文摘要測試展開工作記錄。確認譯文與原文切換、程式碼、連結、檔案開啟，以及重新整理後未再次請求翻譯。
- 兩平台均在啟用系統語音時反白原文與譯文，確認選單沒有「從這裡朗讀」，仍能引用，且保有側聊選項。右側檔案面板實測 TypeScript 與 Markdown 選取多行後，引用會帶入正確的檔名與行號。以無聲的系統語音替身測試回覆朗讀、暫停與繼續、播放中點選跳段，以及停止後恢復原先的顯示方式。
- Windows 和 Linux 的 Chrome 各測 9 種字級（12 到 24 像素）。朗讀「The value is `const ready = true`. No files were changed.」時，灰框和相鄰文字的上下緣差距均為 0 像素，原有字寬不變。另核對換行、深色模式、暫停、字詞標示移入程式碼和雙擊後引用。
- 2026-12-28 在正式電腦以 `tools/upgrade.ps1` 從 0.1.17 升級到 0.1.18。安裝後的兩份程式包與建置成品相同，首次開啟時約 4 GB 的對話資料庫升級用了 26 秒，開啟後翻譯請求成功。
- 以官方 Electron 執行檔搭配測試程式，在 PowerShell 7 和 Windows PowerShell 5.1 執行還原，確認工具開啟的程式在視窗關閉後仍繼續執行。

## 尚未實測

正式服務重啟、Windows 原生視窗與選單、實際語音輸出、模型即時產生的可見思考摘要、進行中的活動列、收合工作群組的思考標籤、來源對話引用、T3 Connect 遠端中繼授權，以及 Windows 經指定本機轉送位址的實際連線。轉送的網址與帳號條件已用成品測試核對。裝置修補未連接真機、實際模擬器或遠端主機，也未量測實機 CPU 用量。

## 倉庫內容

`translations/client/` 是介面翻譯表，`translations/taiwan-terms.json` 是官方中文介面文字轉成臺灣繁中時的錯字補正與用詞對照，`translations/desktop-main.json` 是桌面外殼選單與對話框，`translations/display-labels.json` 是模型選項等只在最後顯示時替換的標籤。`tools/` 是建置、移植與安裝工具，`appearance-fix/` 是外觀修正的原文對照。`builds/`、`work/`、`node_modules`、安裝檔、備份與個人資料都不進 Git。
