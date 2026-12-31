# HKGTA 換裝系統 — 貼去 Google AI Studio 嘅 Prompt

以下成段複製貼上：

---

幫我加 GTA 式角色換裝系統，素材已經喺 repo 入面，唔好自己砌模型、唔好用 code 畫頭髮或衫。

主角模型：`public/models/player/hk-protagonist.glb`
入面已經有齊：
- 8 款真頭髮 mesh（由 Mixamo 角色頭髮抽出貼合，唔係髮片），名係 `Hair_real_short`（短髮）、`Hair_real_suit`（中分）、`Hair_real_curly`（長曲髮）、`Hair_real_woman_short`（女短髮）、`Hair_real_afro`（波浪髮）、`Hair_real_ponytail`（短髮2）、`Hair_real_bob`（側陰）、`Hair_real_bun`（短髮3），全部綁好頭骨。光頭 = 全部髮型隱藏。
- 衫褲鞋 mesh：`Ch01_Shirt`、`Ch01_Pants`、`Ch01_Sneakers`，物料名分別係 `Ch01_ShirtMat`、`Ch01_PantsMat` 同鞋嘅物料。
- 22 段動作 clip：idle、walk、run、enter_car、drive、exit_car、phone_talk、phone_walk、aim、shoot、reload、crouch_idle、crouch_walk、injured_walk、pickup、push、climb、swim、sit、drink、fall、get_up。

要做嘅嘢：
1. 載入主角 GLB 之後，預設只顯示 `Hair_real_short`，其餘 `Hair_*` 全部 `visible = false`。
2. 加換裝介面（電話優先、唔好遮住成個畫面）：髮型選擇（短髮／中分／長曲髮／女短髮／波浪髮／側陰／光頭等 8 款）、髮色、衫色、褲色、鞋色。
3. 換髮型 = 將揀中嘅 `Hair_*` mesh `visible = true`，其餘 `false`。
4. 換色 = 改對應物料嘅 `material.color`（髮色改髮型 mesh 嘅物料 color）。衫褲物料本身有貼圖乘色，顏色揀深色系效果最好，俾預設色板：黑、白、灰、深藍、酒紅、墨綠、卡其、橙。
5. 選擇要存 localStorage，入 game 自動套用返上次造型。
6. 唔好改現有地圖、車、路人、控制同 PS2 renderer 設定；唔好郁 `public/models/` 入面任何檔案。
7. 路人模型喺 `public/models/pedestrians/hk-01.glb` 至 `hk-18.glb`，預設載入做路人，唔好再用 code 砌方塊公仔做預設（匯入自訂 GLB 掣保留）。

做完話我知改咗邊啲檔案、點樣驗證過髮型切換同換色真係work。
