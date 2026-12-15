# T3 Code 繁體中文與自動翻譯補丁

適用 Windows **T3 Code 0.1.16** 與同版本的 [Linux 伺服器](#linux-伺服器)，官方 commit **64fe9a63cd58**。補丁將介面翻成繁體中文、修正外觀頁字型選單卡死，並自動翻譯思考內容與 AI 回覆。介面用語優先採用專案譯文，其餘官方中文介面文字在建置時轉成臺灣繁中。語言預設跟隨系統，新環境使用臺灣繁中系統語系時會顯示繁中，也可以在「設定 → 一般 → 語言」選擇「繁體中文」。其他版本需依 [移植步驟](AGENTS.md) 更新接點。

> 這是社群維護的本機補丁，不是官方版本。本倉庫不散布上游安裝檔或修改後的執行檔，也不會替你更新或重啟正在使用的程式。Windows 與 Linux 均只支援 x64。Android／iOS 原生 App 不會因為伺服器套用補丁而變成繁中。
> 仍在使用 0.1.15 的電腦可繼續用[上一版補丁與說明](https://github.com/bennytsai1234/t3code-zh-tw-patches/tree/e3829e889a261c28ec2d72e5cb063c925c303d0e)，不要把 0.1.16 的成品套到舊版。

## 在 Linux 重建兩份補丁

安裝 Node.js、npm、curl、OpenSSL、GNU tar、sha256sum 與可解 NSIS 的 7-Zip。從倉庫根目錄執行：

```sh
bash tools/rebuild-release.sh
# 若執行檔叫 7zz：SEVEN_ZIP=7zz bash tools/rebuild-release.sh
```

腳本只從官方 GitHub Release 下載鎖定版，校驗官方 Windows／Linux 原檔、建置補丁並執行測試。成品在 `builds/0.1.16/reproduced/{windows-x64,linux-x64}`，可用第一個參數指定新的輸出目錄。既有目錄不覆寫；建置失敗時未完成的目錄不能拿去安裝。安裝步驟見下節，套用到正式主機前先在隔離環境測試。

## 安裝

先安裝 Node.js 22.12 以上與同版本的官方 T3 Code。以下在 PowerShell、倉庫根目錄執行：

```powershell
npm ci --prefix tools
# 第一次套用前，從尚未修改的官方安裝保存原始程式包；以後一律從它重建。
$resources = "$env:LOCALAPPDATA\Programs\t3code\resources"
New-Item -ItemType Directory -Path builds\0.1.16\orig -Force
Copy-Item "$resources\app.asar", "$resources\server.asar" builds\0.1.16\orig
node tools/build.cjs builds/0.1.16/orig builds/0.1.16/zh-release
```

建置會核對兩份官方程式包的 SHA256，拿已修改過的程式包當輸入會被擋下。儲存工作、完全關閉 T3 Code 後執行：

```powershell
.\tools\install.ps1 -Src .\builds\0.1.16\zh-release
# 安裝位置不同時，加上 -InstallDir 'D:\Apps\t3code'
```

安裝工具不會停止任何程序。它檢查已安裝版本與輸出雜湊，覆寫後再次核對兩份程式包；安裝期間在記憶體保留原檔，複製或校驗失敗時還原，不建立備份目錄。要恢復官方版本，關閉 T3 Code 後重新執行同版本的官方安裝檔。

官方自動更新會用原版覆蓋補丁，用 T3 Code 內建的環境變數固定版本：

```powershell
setx T3CODE_DISABLE_AUTO_UPDATE true
```

要升級時改成 `false`、重開 T3 Code 更新，再照 AGENTS.md 移植補丁。其他電腦安裝相同官方版本、複製本倉庫後照上述步驟即可，登入與供應商設定由該電腦的 T3 Code 管理。

## Linux 伺服器

用 `npm install -g t3@0.1.16` 安裝的 Linux x64 伺服器，執行檔與網頁介面在 `~/.t3/runtime/versions/0.1.16`。桌面版透過 T3 Connect 開啟這台電腦的環境時，翻譯請求由這台伺服器處理，所以它也要套用補丁；用瀏覽器直接開它的網頁介面時也會是繁中。

補丁在已完成上述 Windows 建置的電腦上建置，需要 `builds/0.1.16/orig` 與 `builds/0.1.16/zh-release`。以下 `<主機>` 是 Linux 電腦的 SSH 名稱：

```powershell
New-Item -ItemType Directory -Path builds\0.1.16\linux-orig -Force
scp <主機>:.t3/runtime/versions/0.1.16/t3 builds/0.1.16/linux-orig/
scp -r <主機>:.t3/runtime/versions/0.1.16/client builds/0.1.16/linux-orig/
node tools/buildLinux.cjs builds/0.1.16/linux-orig builds/0.1.16/orig builds/0.1.16/zh-release builds/0.1.16/linux-zh-release
ssh <主機> mkdir -p t3code-zh-tw
scp -r builds/0.1.16/linux-zh-release tools/installLinux.cjs <主機>:t3code-zh-tw/
```

建置會核對官方執行檔的 SHA256，並確認 Linux 的網頁介面與 Windows 官方版逐檔相同。重新啟動服務會中斷進行中的對話，確認沒有對話在跑後，在 Linux 電腦上執行：

```sh
cd ~/t3code-zh-tw
node installLinux.cjs linux-zh-release
systemctl --user restart t3code
```

安裝工具第一次執行時把官方執行檔與網頁介面備份到 `~/.t3/zh-tw-official/0.1.16`，在旁邊暫存並校驗新檔後才換上，不會動到設定與對話資料。要恢復官方版本：

```sh
node ~/t3code-zh-tw/installLinux.cjs --restore
systemctl --user restart t3code
```

Linux 伺服器不會自動更新，只有在介面按「更新伺服器」或執行 `t3 update` 才會換版。換版後服務改跑新版本資料夾，補丁隨之失效，所以要先照 AGENTS.md 移植新版補丁再更新。

## 跟上游更新

本補丁只支援一個官方桌面版本（寫在本檔開頭），上游發新版後補丁會失效，需要移植。完整步驟與每個接點的找法在 [AGENTS.md](AGENTS.md)，流程摘要：

1. 從獨立分支開始；只跟官方正式桌面版，不跟 nightly 或行動 beta。
2. 下載新版官方 Windows 安裝檔與 Linux 壓縮檔、核對雜湊，把兩份程式包放進 `builds/<版本>/orig`，Linux 執行檔放進 `builds/<版本>/linux-orig`（`bash tools/rebuild-release.sh` 會自動做這一步，但只認 `tools/build.cjs` 已鎖定的版本）。
3. 把 `tools/` 內的版本與雜湊鎖定改成新版（清單見 AGENTS.md），用 `tools/extractClient.cjs` 解出新舊前端，對照壓縮後被改掉的名稱，直到 `node tools/build.cjs` 不再停住。
4. 用 `tools/newStrings.cjs` 列出新版新增的字串，補進 `translations/client/` 新編號檔。
5. 執行 `npm test --prefix tools`，全數通過後建置 Linux 版，並在獨立資料夾跑測試伺服器實測。
6. 通過後送 PR；安裝到正式電腦前先通知使用者關閉 T3 Code，Linux 伺服器重啟前確認沒有對話在跑。

## 思考與回覆翻譯行為

- 使用所屬專案有效設定中的「文字產生模型」（未覆寫時用環境的設定），沿用 T3 Code 的供應商登入，與該供應商共用額度。
- 翻譯已顯示的思考內容與 AI 回覆，完成後才送出，串流期間顯示原文；不翻譯使用者輸入、工具輸出或未顯示的推理。固定介面文字不呼叫模型。
- 思考摘要與回覆正文的可讀文字含平假名或片假名時，會翻譯整個區塊。其餘區塊照英文字母（A–Z、a–z）與漢字的數量判斷，有英文字母且數量至少與漢字相同時才翻譯。全由漢字組成的日文會保留原文。判斷排除 Markdown 格式、程式碼、路徑與網址，連結的顯示文字會計入。
- 預設顯示繁體譯文，可切換回原文。活動列、展開的思考、展開工作記錄中的思考正文及來源對話引用共用同一份思考譯文。
- 回覆中的程式碼、Markdown 結構、連結目標、路徑、T3 自訂標記（例如追問按鈕）與數學公式在本機保護並還原，粗體、斜體與刪除線旁的邊界空白也由本機保留，確保中文標點不破壞格式；翻譯結果未保留格式時顯示原文，提供手動重試。常見技術名詞優先採用臺灣通行譯名，品牌與模型名稱保留原文。
- 同一環境、對話和顯示類型的相同原文只送一次，完成的區塊依序翻譯。成功譯文存在 T3 Code 的本機 IndexedDB，重開後直接讀取；失敗不快取，不寫回對話紀錄，也不跨裝置同步。
- 環境尚未連線時先等待。單一區塊等待連線加翻譯超過 210 秒就顯示失敗，可手動重試，不卡住後續區塊；失敗時保留原文，不自動重試。
- 後端新增 `/api/zh-tw/thinking`，沿用環境驗證與對話操作權限；前端透過 T3 Code 內建的環境認證請求送出（Bearer／DPoP，DPoP 被拒時更新授權再試一次）。遠端環境也要套用同版本補丁。
- 借用 T3 Code 內建的「語音轉錄整理」文字產生功能送出翻譯，所有支援文字產生的供應商都能用，不改供應商程式；不支援的供應商會顯示錯誤並保留原文。這個功能只看專案設定的文字產生模型，不會改用專案層級的備援供應商。

## Windows 的 Codex 用量

使用 ChatGPT 登入並允許查詢用量時，若 Codex 經 `http://127.0.0.1:41873/codex` 轉送到 ChatGPT，「用量 → 限制」也會顯示該帳號的剩餘額度與重設時間。查詢沿用 Codex 的帳號服務，轉送設定維持原樣。

## 驗證

- Windows x64 官方安裝檔依 `latest.yml` 核對 SHA512；Linux x64 官方壓縮檔依 `SHA256SUMS` 核對。原始 ASAR／執行檔另鎖定 SHA256。Linux 的 `t3 update` 從同一個 GitHub Release 下載執行檔。
- 兩份補丁完成建置；修改的 JavaScript 通過語法檢查，Linux 官方網頁資源與 Windows 官方程式包中 1,113 個檔案逐一比對一致。Linux 執行檔只有伺服器模組那一段不同。
- Windows 補丁伺服器在獨立資料夾以瀏覽器實測：介面為繁中（含 0.1.16 新增的設定文字），語言預設為「系統預設」，翻譯端點未登入回傳 HTTP 401。用 Claude Haiku 5.5 對話、文字產生模型 GPT-6-Luna（low），展開工作記錄中的思考與回覆正文都顯示譯文並可切回原文，正文的程式碼、路徑與連結保持可用；重新整理後直接顯示譯文，沒有再送翻譯請求。
- Linux 補丁執行檔在 Linux 電腦的暫存資料夾以瀏覽器實測：介面為繁中，首頁回傳 HTTP 200、翻譯端點未登入回傳 HTTP 401；用 Claude Haiku 5.5 對話，思考與回覆正文顯示譯文，重新整理後沒有再送翻譯請求。Linux 安裝工具在暫存資料夾實測安裝、重複安裝與還原，還原後的執行檔與網頁資源和官方版相同。正式 Linux 主機以 `t3 update 0.1.16 --yes` 換版（官方執行檔雜湊相符）後執行安裝工具並重啟 systemd 服務，服務改跑 0.1.16 補丁版，首頁回傳 HTTP 200、翻譯端點未登入回傳 HTTP 401。
- Windows 隔離環境保留原本「不支援」的用量紀錄，啟動及手動重新整理後，週用量與重設時間均符合 Codex 回報。
- 補丁測試 42 項通過，含實際 Windows 補丁成品中的翻譯路由。測試替身覆蓋日文思考與回覆、表格與對話連結保護、串流結束才翻譯、原文切換、重試、本機快取及授權續期後改用正確網址。

## 尚未實測

Windows 桌面視窗與原生選單（實測用瀏覽器開補丁伺服器）、`install.ps1` 安裝到正式電腦、`tools/rebuild-release.sh` 重建、思考進行中的活動列、收合工作群組的思考標籤、來源對話引用的譯文顯示、T3 Connect 遠端中繼授權，以及 Android／iOS 原生介面（不在這份補丁的範圍）。

## 倉庫內容

`translations/client/` 是介面翻譯表，`translations/desktop-main.json` 是桌面外殼選單與對話框，`translations/display-labels.json` 是模型選項等只在最後顯示時替換的標籤。`tools/` 是建置、移植與安裝工具，`appearance-fix/` 是外觀修正的原文對照。`builds/`、`work/`、`node_modules`、安裝檔、備份與個人資料都不進 Git。
