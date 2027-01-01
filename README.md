# 衍古開發顧問有限公司 官方網站（ykupiclab.com）

本專案為衍古開發顧問有限公司（Y.KU Planning Intl. Co.）官方網站原始碼與靜態輸出（GitHub Pages）。

## 目錄結構
- `src/content/`：網站內容資料（`site.json`、`posts.json`、`projects.json`、`team.json`）
- `src/templates/`：Jinja2 頁面樣板
- `src/build.py`：靜態網站產生器（執行後會重新產生 `docs/` 內的 HTML）
- `docs/`：GitHub Pages 發布目錄（含靜態網頁、`assets/`、`images/`、`sitemap.xml`、`robots.txt`）

## 網站後台
網址：https://ykupiclab.com/admin/ （須以 https 開啟）

- 可管理最新消息（含草稿、圖片、PDF 附件）、相關實績、團隊成員與公司資訊。
- 以 GitHub fine-grained token 登入：只授權本 repo，權限只需 **Contents: Read and write**。每人一把，停權時在 GitHub 刪除該 token。
- 每次儲存都是 `main` 上的一個 commit，可從 Git 紀錄還原。`.github/workflows/build-site.yml` 會接著執行 `src/build.py` 並發布。
- 本 repo 為公開，草稿雖不會出現在網站上，但在 repo 中看得到，請勿存放機密。
- 程式位於 `docs/admin/`；新增內容欄位時，`admin.js` 與 `src/templates/` 需一併修改。

## 手動更新網站內容
1. 編輯 `src/content/*.json`（例如在 `site.json` 更新聯絡資訊；`contact_form` 為聯絡表單對應的 Google 表單網址與欄位代碼）。
2. 執行建置：
   ```bash
   python3 src/build.py
   ```
3. Commit 並 Push 到 `main` 分支，GitHub Pages 會自動更新。
