# 衍古開發顧問有限公司 官方網站（ykupiclab.com）

本專案為衍古開發顧問有限公司（Y.KU Planning Intl. Co.）官方網站原始碼與靜態輸出（GitHub Pages）。

## 目錄結構
- `src/content/`：網站內容資料（`site.json`、`posts.json`、`projects.json`、`team.json`）
- `src/templates/`：Jinja2 頁面樣板
- `src/build.py`：靜態網站產生器（執行後會重新產生 `docs/` 內的 HTML）
- `docs/`：GitHub Pages 發布目錄（含靜態網頁、`assets/`、`images/`、`sitemap.xml`、`robots.txt`）

## 更新網站內容
1. 編輯 `src/content/*.json`（例如在 `site.json` 更新聯絡資訊；`contact_form` 為聯絡表單對應的 Google 表單網址與欄位代碼）。
2. 執行建置：
   ```bash
   python3 src/build.py
   ```
3. Commit 並 Push 到 `main` 分支，GitHub Pages 會自動更新。
