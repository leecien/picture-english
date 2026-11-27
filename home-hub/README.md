# 家庭中控 App（Google Home 平板中控）

在小米平板（手機也可以）上用的家庭中控 App。設備資料全部來自 **Google Home**，所以：

- 只要品牌能綁進 Google Home，就會**自動出現**在 App 裡，不用改程式
- 平板、手機、「OK Google」語音控制的都是同一份資料，**自動同步**（App 每 20 秒更新一次）
- 依 Google Home 裡的**房間**分區顯示

## 功能

| 設備 | 可以做的事 |
|---|---|
| ❄️ 冷氣 | 開關、溫度 ±1°、模式（冷氣／除濕／送風／自動／暖氣）、風速（如果設備有開放） |
| 💡 燈 | 開關、亮度滑桿 |
| 🔌 插座 | 開關 |
| 🌀 風扇／空氣清淨機（Dyson、伊萊克斯…） | 開關、風速（低／中／高／自動）、百分比 |
| 🤖 掃地機（追覓、Ecovacs…） | 開始、暫停、回充 |
| 🏠🌙🚪 一鍵情境 | 回家、睡覺、出門（內容可改，見下方） |
| 🎤 按鈕 | 叫出 Google 助理（跟說「OK Google」一樣） |
| 中控模式 | 螢幕常亮、全螢幕、開機自動開啟、平板自動橫放 |

---

## 第三階段：編譯並安裝（約 1 小時）

### 步驟 1：安裝 Android Studio
1. 到 <https://developer.android.com/studio> 下載（Windows 和 Mac 都有）並安裝，全部用預設選項。
2. 開啟 Android Studio → **Open** → 選這個 `home-hub` 資料夾。
3. 第一次會花幾分鐘下載東西（右下角有進度條），等它跑完。

### 步驟 2：取得「SHA-1 指紋」（Google 用來認你的 App）
1. Android Studio 右側點 **Gradle**（大象圖示）→ 上方的終端機圖示（Execute Gradle Task）。
2. 輸入 `signingReport` 按 Enter。
3. 下方輸出找到 `Variant: debug` 那段的 **SHA1:** 那一行，複製起來（像 `AB:CD:12:…`）。

### 步驟 3：在 Google 開發者後台登記（免費）
> 後台畫面 Google 常改，按鈕名稱可能略有不同，照意思找就好。卡住就截圖給我。

**3-1. Google Cloud（拿授權）**
1. 到 <https://console.cloud.google.com> 用**跟 Google Home 同一個帳號**登入 → 建立新專案（名稱隨意，例如 `home-hub`）。
2. 左選單 **API 和服務 → OAuth 同意畫面**：使用者類型選「外部」，App 名稱填「家庭中控」，填你的 email。
3. 發布狀態維持「測試中」，在 **測試使用者** 加入你自己的 Google 帳號（家人要用也加進來）。
4. **API 和服務 → 憑證 → 建立憑證 → OAuth 用戶端 ID** → 類型選 **Android**：
   - 套件名稱：`tw.homehub.panel`
   - SHA-1：貼上步驟 2 的值

**3-2. Google Home 開發者後台（開通 Home APIs）**
1. 到 <https://console.home.google.com> 用同一個帳號登入 → 建立專案。
2. 選 **Home APIs** → 新增 Android App，填同樣的套件名稱 `tw.homehub.panel` 和 SHA-1，並選擇剛剛的 Google Cloud 專案／OAuth 用戶端。

### 步驟 4：平板開啟 USB 偵錯
1. 平板：**設定 → 我的平板（關於平板）→ 連點「OS 版本」7 次**，出現「您已處於開發者模式」。
2. **設定 → 更多設定 → 開發者選項**：開啟 **USB 偵錯**、**USB 安裝**（小米會要求插 SIM 卡或登入小米帳號才能開「USB 安裝」）。
3. USB 線接電腦，平板跳出「允許 USB 偵錯？」→ 勾「一律允許」→ 確定。

### 步驟 5：安裝
1. Android Studio 上方設備選單選你的平板 → 按綠色 ▶（Run）。
2. 平板上開啟 App → 按 **連結 Google Home** → 選你的帳號 → **勾選所有要控制的家和設備** → 允許。
3. 手機一樣步驟 4、5 裝一次（Google 後台不用再設定）。

> 第一次編譯如果出現紅字錯誤，把錯誤訊息**整段複製**給我。所有跟 Google Home 有關的程式都集中在 `app/src/main/java/tw/homehub/panel/home/HomeRepository.kt`，通常改那一個檔案就能解決。

### 步驟 6：設定中控模式（小米平板）
App 右上角 ⚙️：
1. 「中控模式」打開（預設已開）→ 螢幕常亮、全螢幕。
2. 按「① 允許顯示在其他應用程式上層」→ 打開。
3. 按「② 小米：App 資訊」→ 打開 **自啟動**；**省電策略** 選 **無限制**。
4. 在最近使用的 App 畫面，把「家庭中控」往下拉**鎖定**，避免被系統清掉。
5. 平板接著充電，重開機測試看看會不會自己開起來。

---

## 語音「OK Google」
語音是平板系統本身的 Google 助理／Gemini 處理的，不用經過這個 App：
- 平板 **設定 → Google → Google 助理（或 Gemini）→ Hey Google 與 Voice Match** 打開，並開啟「螢幕鎖定時也能使用」。
- 想用一句話觸發多個動作（例如「OK Google，我回家了」），在 **Google Home App → 自動化（Routines）** 建立，跟 App 的情境按鈕互不衝突。

## 修改一鍵情境
編輯 `app/src/main/java/tw/homehub/panel/scenes/Scenes.kt`，裡面有中文說明。房間是用**名稱包含的字**比對，例如 `listOf("臥")` 會對到「主臥」「次臥」。改完按 ▶ 重新安裝即可。

## 常見問題
- **某台設備沒出現**：⚙️ →「重新選擇授權的設備」，確認有勾到。再不行，代表 Google 沒把那類設備開放給 App 使用，只能用 Google Home App 或語音控制。
- **按了沒反應／跳出「不支援這個功能」**：品牌沒把這個功能開放給 Google，請用原廠 App。
- **設備在「未分房間」**：到 Google Home App 把它分到房間，App 按 🔄 就會更新。
- **品牌綁不進 Google Home**：買一個支援 Google Home 的紅外線遙控器（例如塗鴉／Smart Life 的萬用遙控器），用它來學冷氣遙控器，就會以「冷氣」出現在 Google Home 和這個 App 裡。

## 做不到的事
- 掃地機指定房間、拖地、吸力；冷氣的掃風、節能等進階功能 → Google 沒開放，要用原廠 App。
- 品牌本身不支援 Google Home → App 也控制不到（可用紅外線遙控器補救）。

## 專案結構
```
app/src/main/java/tw/homehub/panel/
  home/HomeRepository.kt   跟 Google Home 溝通（讀設備、送指令）
  home/Models.kt           設備種類、冷氣模式、風速
  scenes/Scenes.kt         一鍵情境（可自行修改）
  ui/HubScreen.kt          主畫面：時鐘、情境、房間列表
  ui/DeviceCards.kt        各種設備的控制卡片
  MainActivity.kt          中控模式、Google 助理按鈕
  BootReceiver.kt          開機自動開啟
```
