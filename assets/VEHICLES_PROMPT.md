# HKGTA 車輛＋交通燈 — 貼去 Google AI Studio 嘅 Prompt

以下成段複製貼上：

---

幫我將 game 入面 code 砌嘅車同交通燈，換成 repo 入面嘅真模型（Kenney CC0 免費模型，唔好自己砌、唔好用方塊頂替）。

模型位置（沙盒冇檔案就用 GitHub raw URL 載入，唔好靜靜雞 fallback 方塊）：
- 車：`public/models/vehicles/` — hk-taxi（香港紅色的士）、ev-sedan（白色電動房車，Tesla Model 3 嗰種感覺）、ev-suv（灰色電動 SUV，Model Y 嗰種感覺）、kmb-bus（九巴雙層巴士，香檳金紅邊，本身已經係 11 米長唔好再縮放）、police（警車）、sedan、sedan-sports、suv、suv-luxury、hatchback-sports、van（小巴型）、delivery、truck、ambulance、firetruck、garbage-truck
- Raw URL 格式：`https://raw.githubusercontent.com/lchei0305/HKGTA/main/public/models/vehicles/hk-taxi.glb`（其他車換檔名）
- 交通燈同街道道具：`public/models/props/` — traffic-light、traffic-light-hanging、light-curved（街燈）、construction-cone、construction-barrier、dumpster、road-sign-stop、electricity-pole
- 每個 GLB 引用同目錄 `Textures/colormap.png`（hk-taxi 用 `Textures/colormap-taxi.png`），載入時要俾啱 resource path，唔好整唔見貼圖變白車。

要做嘅嘢：
1. 街上行駛嘅車全部用真模型，隨機抽車款，紅色的士同警車要出現。車身長度縮放到約 4.5 米（van/truck 約 5.5 米），車底貼路面。
2. 車轆係獨立 node（wheel-front-left 等），行車時要轉，轉向時前轆要扭。
3. 主角可以入車揸：用主角 enter_car / drive / exit_car 動作，揸緊嗰架車跟玩家控制，其他車繼續 AI 行駛。
4. 路口放 traffic-light 真模型，紅黃綠真係轉（綠 8 秒、黃 2 秒、紅 8 秒，十字路口兩方向交替）；AI 車紅燈要停喺線前，綠燈先行，唔好穿燈、唔好撞埋一齊。
5. 街燈 light-curved 沿路放，雪糕筒 construction-cone 喺修路位放幾支。
6. 載入失敗要喺畫面顯示邊個 URL 失敗，唔准用假結構驗證、唔准方塊頂替扮成功。
7. 唔好改地圖、路人、換裝系統同 PS2 renderer；唔好郁 public/models/ 入面任何檔案。

做完話我知：邊啲車款載入成功、交通燈轉燈同 AI 車停燈點驗證過。
