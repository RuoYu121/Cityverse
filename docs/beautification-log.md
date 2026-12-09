# CITYVERSE 美化开发日志与 AI 交接记录

> 本文件在每次里程碑完成后更新，记录已完成工作、关键实现细节、验收结果与后续待办，便于任何新接手的 AI 或开发者无缝续接。
>
> 完整设计蓝图请见：`docs/beautification-plan.md`

---

## 一、当前总进度快照

- **最后更新**：2026-12-08
- **视觉方案**：B 方案（精致微缩都市 · 清透高级建筑数字孪生风）
- **阶段状态**：
  - [x] **Phase 1**：指挥舱 UI 美学基座、深海岩蓝 × 毛玻璃设计系统、大舞台布局、沉浸全屏模式与图表/2D 路网配色升级
  - [x] **Phase 2**：真实动态太阳/月亮光轨、物理大气天空穹顶 + 星空、动态天空环境反射、无摩尔纹海面 Shader（岸线浅滩白沫/游船/灯塔）、选择性 Bloom 后期管线
  - [x] **Phase 3**：精细场景建筑与海岸线建模、L 型悬臂发光信号灯、4 类精细车型（Sedan/SUV/Bus/Van）+ 夜间头灯光锥 + 平滑入场/退场生命周期、平滑非线性 Fly-To 镜头与防穿帮边界约束
  - [x] **Phase 4**：非线性选中毛玻璃浮卡 + 单车轨迹生长动画、用户自由投放车辆、演示模式 3D 路障/警示牌/导演运镜/录屏与 Word 配图导出（PNG / WebM）、3D 拥堵热力流光与路口悬浮状态牌
  - [x] **Phase 5**：新增「全城车辆规划轨迹总览」页面（`src/AllTrajectoriesView.tsx`）+ 全量回归测试与多视口验收
  - [x] **Phase 6**：灯塔双束体积光束修复、选车轨迹零闪烁 GPU 流光带、精密四角聚焦框与引线标牌、雕塑级 4 类汽车建模及建筑/滨海景观深化
  - [x] **Phase 7**：新增「广州天河中心区（珠江新城 / 珠江公园）」64 路口复杂地图、珠江公园与猎德涌水系建模、珠江夜游与广州塔远景及多地图实时切换
  - [x] **Phase 8**：保留经典滨海岛城原图并替换为 **90 路口（154 条双向道）「广州珠江新城 CBD（花城广场/西塔 IFC/东塔 K11）」宏大精细新地图** + 360° 统一都会基底 + 4096×4096 像素对齐高清阴影
  - [x] **Phase 8.1**：按参考地图精确输出 **1:1 SVG 矢量路网图（`docs/zhujiang-newtown-map.svg`）** 并用同源坐标重构 **82 路口 / 134 双向道** 非规则珠江新城路网（西北 6 节点环岛、倾斜花城大道、10 块不规则花城广场草坪与 4 座倒影水池）
  - [x] **Phase 8.2**：将 `⛔ 封路处置` / `⚠ 预警限流` 升级为 **多段双向主干走廊联动封控**（珠江新城 5 段双向 10 车道 / 滨海岛城 3 段双向 6 车道），全面强化 3D 红白斜纹路障、信标光柱与 2D 脉冲红晕 `✕` 标识
  - [x] **Phase 8.3**：彻底消除公园压路与共面闪烁，充实花城广场喷泉/木栈道/花带/花树/雕塑，修复点击汽车高亮轨迹及车顶上方超薄半透明微浮标，并补齐 360° 广州外围城景与珠江/广州塔天际线
  - [x] **Phase 8.4**：恢复车辆轨迹 `easeOutExpo` 非线性生长与淡出动画、为车顶半透明微浮标新增弹簧进出场动效，并实现点击空白区域（地面/建筑/公园/别处道路）自动平滑关闭
- **宿主环境变更**：因原 Mac 设备性能/散热/空间有限，项目已迁移至局域网 Windows 主机 `10.40.12.22`（SSH 别名 `win`，用户 `15366`，密钥 `~/.ssh/id_ed25519_10.40.12.22`），远程项目目录：`D:\Cityverse`（Node `v24.21.0`，npm `12.2.0`）。
- **Git 保存规范**：每完成一个阶段并通过构建与测试验收后，必须在本地仓库执行 `git commit` 保存阶段快照，并同步 `.git` 与文档至 `10.40.12.22`（`D:\Cityverse`）。

---

## 二、里程碑详细日志

### Milestone 1：完成 Phase 1 + Phase 2 + Phase 3（2026-12-08）

#### 1. 修改与新增文件清单
- `src/store.ts`（修改）
  - 新增 UI 状态字段与动作：`theaterMode` / `setTheaterMode`、`hudHidden` / `setHudHidden`、`autoOrbit` / `setAutoOrbit`。
  - 严格保留原有 `sim`、`reset()` 行为（`dayElapsed: 0`, `daylightMode: 'auto'` 等），未改动任何仿真逻辑。
- `src/style.css`（修改）
  - 引入深海岩蓝（`#070f18` ~ `#0d1826`）× 磨砂玻璃（`backdrop-filter: blur(18px) saturate(1.25)`）设计令牌与非线性曲线令牌（`--ease-expo` / `--ease-spring` / `--ease-smooth`）。
  - 扩大 3D 画布屏占比，增加全屏沉浸模式（`.scene.is-theater`）、`H` 键淡出控件（`.scene.is-hud-hidden`）、KPI 顶光卡片、手风琴展开动效、2D 路网深海岩蓝发光配色，以及 `[data-reduced-motion="true"]` 无障碍支持。
- `src/App.tsx`（修改）
  - 接入 `theaterMode`、`hudHidden`、`reducedMotion`，新增「⛶ 沉浸全屏」按钮与全屏顶栏浮条，绑定键盘快捷键 `F`（全屏）、`H`（全屏下隐显控件）、`Esc`（退出全屏）。
- `src/TrafficTrend.tsx`（修改）
  - ECharts 折线改为平滑曲线（`smooth: 0.35`）+ 纵向渐变填充 + 磨砂深色 Tooltip。
- `src/proceduralTextures.ts`（**新增**）
  - 全程序化生成零外部依赖纹理：`createFacadeTextures()`（玻璃幕墙分格颜色 + 粗糙度贴图）、`createStoneTexture()`、`createAsphaltTexture()`、`createHeadlightBeamTexture()`、`createCoastDistanceTexture()`（基于 `terrainOutline` 烘焙有符号海岸距离场 SDF）。
- `src/dayCycle.ts`（修改）
  - 新增导出 `sunDirection(hour)` 计算连续太阳/月亮三维方向，原有 `dayState`、`tidalDemandMultiplier` 等接口与口径保持不变。
- `src/Ocean.tsx`（重写）
  - 改为自定义 GLSL `ShaderMaterial`：5 组非周期方向波叠加消除平铺摩尔纹；基于 `uCoastMap` 绘制近岸浅滩蓝绿渐变与动态拍岸白沫；菲涅尔天空反射 + 动态太阳/月亮碎金高光 + 无缝雾融合。
  - 新增 `CoastalBoats`（3 艘环岛微缩帆船，夜间亮暖色舱灯）与 `CoastalLighthouse`（东南外礁灯塔，黄昏/夜间柔和旋转光锥）。
- `src/cityModels.ts`（修改）
  - 扩展 `Kind`：`asphalt`、`asphaltDisc`、`glowCool`、`beacon`、`foliageWarm`。
  - 建筑立面混排冷暖窗灯、双塔空中连廊强化与塔冠红色呼吸航空警示灯、商铺玻璃雨棚、公园花树点缀、东岸防波堤与观景木栈桥。
  - 道路与圆形路口底盘改用 `asphalt` / `asphaltDisc`；信号灯升级为 L 型悬臂杆并导出 `signalHeadPosition(e)` 供 `City.tsx` 对齐灯珠。
  - 严格保持 `buildingFootprints` 对道路的最小距离 `> 7.8`。
- `src/City.tsx`（重构）
  - 新增 `SkyDome`（物理大气渐变 + 太阳/月亮光晕 + 夜间星空）、`Lighting`（真实太阳光轨 + 位移阈值节流软阴影 + 3 套程序化天空 `PMREMGenerator` 环境贴图）、`PostProcessing`（`EffectComposer` + `RenderPass` + `UnrealBloomPass` + `OutputPass`，低画质 3D 自动关闭）。
  - `Traffic` 实现 4 类差异化车型（Sedan / SUV / Van / Bus）、清漆涂装、夜间地面头灯光锥、刹车高亮 HDR 尾灯、加速/制动微俯仰、入场 `0.55s` `easeOutExpo` 渐显与光纹收束、离场 `0.45s` `easeOutCubic` 滑行淡出、悬臂 3 色发光信号灯与路面停止线光条。
  - `CameraRig` 修复「复位视角」状态，所有预设视角支持 `0.85s` `easeInOutCubic` 平滑 Fly-To（用户拖拽即取消），强制限制 `minDistance=42`、`maxDistance=520`、`minPolarAngle=0.08`、`maxPolarAngle=Math.PI*0.43`、目标点限位 `[-165, 165]` 与相机最低高度 `y>=14`，并实现「⟳ 环绕巡航」。

#### 2. 本次验证结果
- **生产构建**：`npm run build` (`tsc -b && vite build`) 成功退出（0 错误）。
- **回归测试**：运行 `npx vitest run src/networkExpansion.test.ts src/dayCycle.test.ts src/narratorScenes.test.ts src/turnFairness.test.ts`，4 个测试文件共 42 项用例全部通过（42/42 passed）。
- **浏览器实测**：访问 `http://127.0.0.1:5173/`，实测日景全景、夜景近景、俯视路网、黄昏沉浸全屏与退出全屏，全程 0 条控制台或网络报错；海面摩尔纹消失、岸线白沫与灯塔游船正常、夜间 Bloom 泛光清晰。
- **远程主机迁移验证（`10.40.12.22` · `D:\Cityverse`）**：已在 Windows 主机（Node `v24.21.0` / npm `12.2.0`）执行 `npm ci`（168 packages，10s）与 `npm run build`（`tsc -b && vite build`，4.03s，0 报错），本机 `node_modules` 与 `dist` 已清理释放空间。
- **抗锯齿与闪烁专项修复（2026-12-08）**：
  - 修复原因：`EffectComposer` 默认关闭 WebGL2 MSAA（`samples: 0`）、纹理缺少各向异性过滤、Fractional DPR (`1.5`) 以及白天偏低的 Bloom 阈值导致掠射角闪烁与锯齿。
  - 已实施优化：
    - `src/City.tsx`：`PostProcessing` 显式构造 `HalfFloatType` + 4× 硬件 MSAA `WebGLRenderTarget`，并按线性空间顺序接入 `RenderPass -> UnrealBloomPass -> SMAAPass -> OutputPass`；`<Canvas>` 设为 `dpr={[1, 2]}`；白天 Bloom 阈值提升至 `1.02`（仅真 HDR 光源泛光，消除白天高光边缘闪烁）；阴影偏移调优（`bias=-0.0003`, `normalBias=0.09`）。
    - `src/proceduralTextures.ts`：玻璃幕墙/石材/沥青纹理启用 `generateMipmaps=true` 与最高 `8×` 各向异性过滤，柔化幕墙窗格与沥青高频噪点对比度。
    - `src/Ocean.tsx`：加强远距离高频波浪衰减消除海面泛光闪烁，并柔化灯塔光锥透明度。
  - 验证结果：同步至 `10.40.12.22`（`D:\Cityverse`）执行 `npm run build` 0 报错通过（4.34s），浏览器实测日景全景与夜景近景 0 控制台/WebGL 报错，建筑立面与斜向道路边缘平滑清晰。

### Milestone 2：6 项体验修复 + Phase 4 + Phase 5 全量收官（2026-12-08）

#### 1. 修复的 6 项问题
1. **真实毛玻璃折射质感（`src/style.css`）**：增强页面底层多组柔和径向氛围光，并将页面卡片（`rgba(14,28,44,0.46)`）与 3D 浮层控件（`rgba(10,20,34,0.44)`）升级为高饱和度透光 `backdrop-filter: blur(22px~24px) saturate(1.5~1.65)` 与顶部 1px 玻璃高光边，真正透出后方模糊光影。
2. **修复夜间车灯光锥方向与造型（`src/proceduralTextures.ts`, `src/City.tsx`）**：修正此前欧拉角 `Rx*Ry` 导致的车灯光锥偏转问题，改用预旋转至 XZ 平面的 `PlaneGeometry` 配合纯 Y 轴偏航，并在 `createHeadlightBeamTexture()` 重绘柔和双束投影前大灯光锥，100% 沿车头正前方贴地投射。
3. **白天 → 金色黄昏 → 蓝调时刻 → 夜晚平滑过渡（`src/dayCycle.ts`, `src/City.tsx`, `src/Ocean.tsx`）**：重构连续 `sunDirection(hour)` 并新增 `dayAtmosphere(hour)`（`golden`、`blueHour`、`nightLights`、`sunDirect`），取消 18:00 瞬间跳变环境贴图与硬开关路灯，实现日落余晖与入夜亮灯的丝滑连续渐变。
4. **更清晰的默认视角（`src/City.tsx`）**：默认 `perspective` 视角由 `[265, 255, 285]` 拉近至 `[162, 122, 176]`（`target: [4, 6, 4]`），并保留 `默认视角 / 全岛鸟瞰 / 俯视路网 / 街区近景` 四档平滑 Fly-To 切换。
5. **移除突兀的车辆入场光环（`src/City.tsx`）**：删除 `spawnRings` 地面光环，仅保留 `0.45s` `easeOutCubic` 贴地渐显缩放与 `0.38s` 离场滑行淡出。
6. **城市时间快速跳转与 15 秒延时（`src/store.ts`, `src/City.tsx`）**：新增 `setCityHour(hour)`、`timelapse`（20× 昼夜流转），在画布工具栏增加 `🌅 06:30 / ☀️ 12:00 / 🌇 17:45 / 🌙 23:00` 快捷按钮、24 小时连续滑块与 `⏱ 延时` 按钮。

#### 2. Phase 4 & Phase 5 新增核心能力
- `src/simulation.ts` & `src/store.ts`：新增非侵入式 `spawnManualCar(start, end)`（不消耗 `sim.random()`），支持在 3D 路口交互放车或随机终点投放，保持需求守恒成立。
- `src/routeGeometry.ts`：为 `routePolyline(path)` 增加有界缓存（上限 600 条），保障全城轨迹与单车生长动画流畅 60fps。
- `src/City.tsx`：
  - `SelectedVehicleVisuals`：地面双环呼吸 + `@react-three/drei` `<Html>` 毛玻璃弹簧悬浮卡 + 选中车辆规划轨迹 `0.65s` `easeOutCubic` 向前生长与切换/取消 `0.35s` 平滑淡出。
  - `JunctionMarkers`：支持「🚗 放车」交互选点与悬停提示，常规点击弹出 3D 毛玻璃路口状态悬浮牌。
  - `RoadHighlights` & `HeatmapOverlay3D`：封路道路放置 3D 红白施工路障、脉冲光幕与悬浮 3D 警示牌；新增「🔥 热力」3D 实时拥堵流光叠加层；导航路线升级为流动脉冲光球 + 起终点全息光柱。
  - 录屏与 Word 配图辅助：支持 `🎬 16:9 录屏框`、`📸 静图`（高清 PNG 下载）、`⏺ 录屏`（WebM 视频录制下载）、底部毛玻璃演示字幕条（Lower Third）与全套快捷键（`1-4` 演示场景 / `Space` 暂停 / `H` 隐显控件 / `F` 全屏 / `C` 巡航 / `R` 复位）。
- `src/AllTrajectoriesView.tsx`（**新增**）& `src/App.tsx`：新增「🗺 全城轨迹」独立视图，实时绘制全城在途车辆完整/剩余轨迹（`mix-blend-mode: screen`），支持按全部/排队/改道/手动投放筛选、Top 3 热门走廊统计、列表悬停高亮与点击直达 3D 跟随视角。

#### 3. 远程 `10.40.12.22` (`D:\Cityverse`) 验证结果
- **生产构建**：`npm run build` (`tsc -b && vite build`) 在 4.01s 内 0 报错通过，产出 `AllTrajectoriesView` 独立分包。
- **全量回归测试**：在 `10.40.12.22` (`D:\Cityverse`) 运行完整 `npm test`（`vitest run`），全部 **15 个测试文件共 133 项用例 100% 通过**（`133/133 passed`，耗时 `21.83s`）。
- **浏览器全场景实测**（`http://127.0.0.1:5173/`）：逐项验证默认近景、17:45 黄昏过渡、23:00 夜间前照灯方向、🚗 自由放车（#883 车辆毛玻璃浮卡 + 轨迹）、⛔ 封路处置（3D 路障 + 悬浮警示牌 + 导演聚焦 + 底部字幕条）、🗺 全城轨迹总览，全程 **0 条控制台/页面/WebGL 报错**。

### Milestone 3：Phase 6 建模深化 + 零闪烁 GPU 轨迹 + 灯塔体积光束修复（2026-12-08）

#### 1. 核心修复与建模升级
- **灯塔体积光束与 `NaN` 修复（`src/Ocean.tsx`）**：
  - 重写 `CoastalLighthouse` 光锥，尖端精准锚定灯笼室向两侧呈双束展开（42m），采用基于轴向衰减与轮廓菲涅尔边缘柔化的 `ShaderMaterial` 实现真实海雾光束效果；并对 `Ocean.tsx` 与 `City.tsx` `SkyDome` 中全部 GLSL `pow()` 与 `normalize()` 加上零向量/零底数保护，彻底消除夜间鸟瞰下 `UnrealBloomPass` 半浮点缓冲区被单像素 `NaN` 污染导致的右侧黑块。
- **雕塑级多车型建模（`src/vehicleGeometries.ts` 新增 + `src/City.tsx`）**：
  - 使用带倒角（`bevelEnabled`）的 `ExtrudeGeometry` 侧剖面拉伸出流线 **Sedan 轿车**（快背 + 尾翼）、**SUV**（硬朗引擎盖 + 车顶行李架）、**Van 厢货**（大曲率前风挡）、**Bus 城市巴士**（4.5m 全景玻璃窗 + 车顶电池/空调舱），并配双层深色轮胎与银色合金轮毂。
- **建筑与滨海景观精修（`src/cityModels.ts`）**：
  - 地标双塔增加退台玻璃冠层、发光冠檐与双层高亮大堂；中央圆形展馆增加半透明穹顶天窗与环形水池护城河；交通枢纽增加暖色候车大厅内透光；医院停机坪四角增加标识灯；住宅阳台改为通透玻璃护栏；建筑底部统一增加深色基座收边（强化接触阴影）；东岸防波堤增加木质栏杆并在栈桥旁停泊 2 艘微缩帆船。
- **告别“土味圆环”与零闪烁选车轨迹（`src/City.tsx`）**：
  - 新增 `GrowingGpuRibbon`：选车路径在 GPU 着色器中同步初始化 `uProgress = 0` 并按 `easeOutCubic` 向前绘制生长，彻底消灭点击选车时第一帧整条轨迹闪现的 Bug；
  - 用 **4 角精密 L 型聚焦框（`CornerBracketReticle`）+ 车顶垂直细引线 + 悬浮菱形路标（`WaypointPin`）** 替换普通平面圆环，呈现高级工业/建筑级数字孪生质感。

#### 2. 最终验证结果（`10.40.12.22` · `D:\Cityverse`）
- **生产构建**：`npm run build` (`tsc -b && vite build`) 4.07s 通过，0 错误。
- **全量测试**：`npm test` 全部 15 个测试文件共 133 项用例 100% 通过（`133/133 passed`，耗时 `21.99s`），确认 `buildingFootprints` 安全距离、需求守恒与交通动力学无任何退化。
- **浏览器实测**（`http://127.0.0.1:5173/`）：验证街区近景雕塑车型与地标建筑、自由放车选车精密聚焦框 + 零闪烁 GPU 轨迹、以及夜间全岛鸟瞰下灯塔双体积光束正常（0 条控制台/WebGL 报错，右侧黑块完全消除）。

### Milestone 4：Phase 7 广州天河中心区复杂新地图 + 多地图无缝切换（2026-12-08）

#### 1. 核心架构与新地图实现
- **多地图基础设施（`src/maps/types.ts`, `src/network.ts`, `src/store.ts`, `src/routeGeometry.ts`, `src/simulation.ts`）**：
  - 支持 `setActiveNetwork(mapId)` 与 `useCity.getState().setMap(mapId)` 在 `tianhe` 与 `organic` 之间无刷新实时切换，自动重算路口转弯半径、车道几何、缓存及演示事发路段绑定；浏览器入口 `src/main.tsx` 默认启动 `tianhe`（Vitest 单元测试仍默认 `organic`，133 项既有测试 0 修改通过）。
- **广州天河中心区路网（`src/maps/tianheNetwork.ts`）**：
  - 参照天河中心区实景图构建 **64 个实名路口、104 条双向道路（208 条有向边）**：包含猎德大道（双黄线快速路）、金穗路、花城大道（地铁 5 号线走廊）、马场路、临江大道、海安路等纵横路网与天河大尺度街区 T 字口，保证零非交叉边重叠且全图强连通。
- **精细地标与水系景观建模（`src/maps/tianheModels.ts`, `src/cityLayout.ts`, `src/cityModels.ts`, `src/Ocean.tsx`）**：
  - **珠江公园**：完整绿心草坪 + 高于草坪标高的「快绿湖」（带湖心小岛与跨湖拱桥）+ 东北池塘 + 抱珠楼双檐亭 + 积石飞泉瀑布 + 同乐园与惜荫亭。
  - **猎德涌水系与九座跨涌桥梁**：西侧南北贯通猎德涌水道入珠江，沿途配滨水护栏、灯柱与 9 处桥梁栏杆光带。
  - **核心建筑群**：72m+ 退台立面发光肋条「广发证券大厦」、天河领展广场、广粤天地中庭水池广场、马会家居及 5 号线潭村站红光雨棚、猎德牌坊与梁氏宗祠/龙母庙庭院、多所学校运动场及汇悦台/海滨花园滨江高塔。
  - **珠江水景（`src/Ocean.tsx`）**：南岸临江大道防波堤外展开珠江动画水面、3 艘珠江夜游游船及南岸远处广州塔剪影辉光。
- **全端视图与交互适配（`src/City.tsx`, `src/TrafficMap2D.tsx`, `src/AllTrajectoriesView.tsx`, `src/demoScenePresets.ts`, `src/roadNarrator.ts`, `src/App.tsx`, `src/style.css`）**：
  - 顶部新增毛玻璃分段切换器「🌆 广州天河中心区 | 🏝 经典滨海岛城」，同步更新 3D 镜头预设、2D 路网绿地/水系底图及全城轨迹视口。

#### 2. 最终验证结果（`10.40.12.22` · `D:\Cityverse`）
- **生产构建**：`npm run build` (`tsc -b && vite build`) 4.05s 通过，0 错误。
- **全量回归与新地图单测**：新增 `src/tianheMap.test.ts` 验证 64 节点零交叉平面性、全连通、所有建筑距道路 `> 7.8m`、仿真需求守恒及切回 `organic` 一致性；`npm test` 全部 **16 个测试文件共 136 项用例 100% 通过**（`136/136 passed`，耗时 `22.01s`）。
- **浏览器实测**（`http://127.0.0.1:5173/`）：
  - 初次检查发现快绿湖 `top: 0.34` 低于珠江公园草坪 `top: 0.56` 导致水体被掩盖，已抬升水面至 `0.60` 并重跑构建/全测与复验；最终验证天河默认日景、珠江公园近景（快绿湖清晰泛光）、23:00 天河全景（0 黑块、珠江夜游游船亮灯）、2D 路网水系绿地底图及与经典滨海岛城双向切换均 **0 条控制台/页面/WebGL 报错**。

### Milestone 4.1：海洋闪烁与黑块根治 + 车辆玻璃座舱与天河建筑深化（2026-12-08）

#### 1. 问题根因与全面修复
- **消除地图外围黑色四方体（`src/maps/tianheModels.ts`）**：删除此前位于主城外围（`±226..255m`）的 12 块深色 `#253944` 占位黑块。
- **彻底解决海面/地面 Z-fighting 与高光闪烁（`src/Ocean.tsx`, `src/City.tsx`）**：
  - 将天河模式的南岸「珠江水系平面」（`z >= 204`）与北侧「都会地面平面」（`z <= 204`）沿防波堤精确零重叠切分（取消无限大水面向北延伸至陆地下方的重叠），彻底杜绝共面 Z-fighting 闪烁；
  - 加强远距高频波浪法线衰减与距离自适应高光指数过滤（消除掠射角像素级噪点闪烁），限制天河岸线白沫仅渲染在 `z > 203` 的珠江侧；
  - 将相机近裁剪面 `near` 从 `0.5` 提升至 `2.5`（提高 24-bit 深度缓冲精度 5×），并为室内外水体 `SurfaceBatch` 增加 `polygonOffset` 防穿透。
- **重构雕塑级多段汽车建模与接地阴影（`src/vehicleGeometries.ts`, `src/City.tsx`）**：
  - 修复此前下车身宽于并遮住座舱的问题，将 **Sedan / SUV / Van / Bus** 统一拆分为严格贴合的 **三层实体结构**：腰线以下雕塑下车身（`bodyGeo`） + 腰线以上完全外露的深邃透亮环绕玻璃座舱（`cabinGeo`） + 与车身同色/双色的流线车顶盖及尾翼/行李架/顶置空调舱（`accentGeo`），配合外露深色轮胎与银色合金轮毂，并在每辆车下方渲染柔和椭圆接地接触阴影贴花（`carShadows`）。
- **升级 512×512 PBR 幕墙/石材纹理、切角玻璃摩天楼、岭南坡屋顶与曲岸快绿湖（`src/proceduralTextures.ts`, `src/cityModels.ts`, `src/maps/tianheModels.ts`, `src/City.tsx`）**：
  - 幕墙与石材程序贴图分辨率倍增至 `512×512`，强化深色层间结构梁（Spandrel）、立面竖向金属挺及玻璃粗糙度对比；
  - 新增 `chamferTower`（8 面切角倒棱摩天主塔，丰富高光折面）与 `pitchedRoof`（岭南四坡屋顶，用于抱珠楼、惜荫亭、广粤天地与猎德宗祠/牌坊）；
  - 珠江公园「快绿湖」与东北池塘改用 Catmull-Rom 样条平滑有机曲线，抬升至公园草坪之上并配三球蓬松宽叶树冠；天河商务与住宅街区全面改用商业裙房 + 主塔 + 副塔 + 退台/阳台组合体。

#### 2. 最终验证结果（`10.40.12.22` · `D:\Cityverse`）
- **生产构建**：`npm run build`（`tsc -b && vite build`）4.14s 通过，0 错误。
- **全量测试**：`npm test` 全部 **16 个测试文件共 136 项用例 100% 通过**（`136/136 passed`，耗时 `22.11s`）。
- **浏览器全场景复验**（`http://127.0.0.1:5173/`）：重点实测天河全景日景/23:00 夜景、街道车辆极近景、珠江公园与经典滨海岛城切换；确认**外围黑块 0 个、海面/珠江无闪烁与撕裂、近景车辆深蓝反光挡风玻璃与接地阴影清晰、建筑切角幕墙与岭南坡顶层次丰富**，WebGL 报错 0 条（快速从 `2D 路网` 带选车浮卡切回 `3D 城市` 时 `@react-three/drei` `<Html>` 触发的 2 条 React 同步卸载警告不影响正常 3D 展示）。

### Milestone 5：Phase 8 广州珠江新城 CBD 90 路口宏大新地图 + 4K 动态阴影 + 统一都会基底（2026-12-08）

#### 1. 架构重构与新地图亮点
- **100% 保留原有 `organic`（经典滨海岛城）地图**，在页面顶部通过「**🌆 广州珠江新城 CBD** | **🏝 经典滨海岛城**」切换器无缝切换；同时移除旧珠江公园方案（`src/maps/tianhe*` & `src/tianheMap.test.ts`），替换为 `src/maps/zhujiangNetwork.ts`、`src/maps/cbdGeometries.ts`、`src/maps/zhujiangModels.ts` 与 `src/zhujiangMap.test.ts`。
- **90 路口宏大高密度路网（`src/maps/zhujiangNetwork.ts`）**：覆盖 `540m × 400m` 范围（10 纵 × 9 横 = **90 个实名路口、154 条双向道路 / 308 条有向边**），还原华夏路（地铁 3 号线轴）、花城大道（地铁 5 号线轴）、花城广场 80m 宽中轴、珠江西路/东路、冼村路、华穗路、华利路、临江大道等，保证零跨线且全图强连通；`src/simulation.ts` 在天河 CBD 模式下将并网承载扩展至 `inFlightCap=340` / 上限 `390` 辆以支撑高密车流，同时保持 `organic` 既有测试 100% 不变。
- **诚意级专属几何与地标建模（`src/maps/cbdGeometries.ts`, `src/maps/zhujiangModels.ts`）**：
  - **广州国际金融中心 西塔 IFC**（`reuleauxTower` 弧面鲁洛三角形塔身 + 斜交网格外骨骼 + 发光冠顶与信标，124m）；
  - **周大福金融中心 东塔 CTF & K11**（`flutedTower` 四阶非对称退台晶面高塔 + 天际露台辉光 + K11 晶体艺术裙房，141.6m）；
  - **广州图书馆**（错落悬挑“美丽书籍”叠块 + 百叶立面 + 屋顶花园）、**第二少年宫 & 高德置地春/秋广场**（`waveRoof` 双曲飞翼屋盖）、**广州海关**（列柱门廊与坡顶穹盖）、**天河中学**（跑道操场 + 教学合院）以及多栋 30m–80m 混合商务群塔；
  - **花城广场中轴**：南北两大中轴草坪广场 + 四片镜面水池（带夜光轮廓线）+ 3 座「花城汇」菱形晶体天窗（`crystalPrism`）+ 全新**分枝树干（`treeTrunk`）与七簇多面体有机树冠（`treeCrown`）**行道树。
- **360° 统一都会基底（`src/Ocean.tsx`）**：珠江新城模式下彻底取消海洋与半海半陆割裂，渲染单一平滑远距消隐的 360° 都会石材网格基底与雾效融合；`organic` 原图海洋、游船、灯塔完全保留。
- **4096×4096 像素对齐动态阴影（`src/City.tsx`）**：阴影分辨率翻倍至 `4096×4096`（`shadow-bias=-0.00018`, `normalBias=0.035`），结合 `CameraRig` 视点跟踪半径缩放与世界空间像素格对齐（Texel Snapping），在远近景均彻底消除阴影锯齿与泳动。

#### 2. 最终验证结果（`10.40.12.22` · `D:\Cityverse`）
- **生产构建**：`npm run build`（`tsc -b && vite build`）`4.10s` 通过，0 错误。
- **全量回归与 CBD 单测**：`npm test` 全部 **16 个测试文件共 136 项用例 100% 通过**（耗时 `22.04s`，含 [zhujiangMap.test.ts](file:///Users/zcy666/develops/finger_seg_dist/Cityverse/src/zhujiangMap.test.ts) 验证 90 路口零交叉平面性、全连通、所有建筑距道路 `> 7.8m` 及仿真守恒）。
- **浏览器全视口验收**（`http://127.0.0.1:5173/`）：验证 `默认视角`、`珠江新城全景`（日景 & 23:09 夜景）、`花城广场近景`（树影/灯柱影/建筑影极清无锯齿、分枝树冠与镜面水池）、`2D 路网`（90 路口+花城广场底图）以及切换至 `🏝 经典滨海岛城` 再切回，全程 **0 条控制台 / 页面 / WebGL 报错**。

### Milestone 5.1：1:1 实景矢量化 SVG 与非规则珠江新城路网重构（Phase 8.1 完成）
- **矢量路网蓝图（`docs/zhujiang-newtown-map.svg`）**：直接基于与参考底图 `1024×701` 像素对齐的 `src/maps/zhujiangTrace.ts` 生成 `viewBox="0 0 1024 701"` 高精 SVG 矢量图，完整呈现西北六节点环岛、倾斜花城大道（地铁 3/5 号线与 APM 标识）、华夏路金色轴线、天河中学绿地、广州海关内嵌院落以及多段斜切花城广场草坪与水池，并列对比即刻可辨识为广州珠江新城 CBD。
- **同源 2D/3D 非规则路网（`zhujiangNetwork.ts` / `zhujiangModels.ts` / `TrafficMap2D.tsx`）**：由 `TRACED_NODES` 与 `TRACED_LINKS` 驱动 **82 个路口、134 条双向道路（268 条有向边）** 实时交通仿真，清除所有路网交叉冲突（`0 crossings`）；3D 中轴完整重建西北环岛中心绿化岛、10 块不规则花城广场草坪、4 座大理石镶边倒影水池、3 座水晶天窗，并按实景街区精确落位西塔 IFC、东塔 CTF/K11、广州图书馆、第二少年宫、广州海关与天河中学操场；精调 `花城广场近景` 与 `俯视路网` 机位消除前景楼体遮挡。
- **远端构建与回归验收（`10.40.12.22`）**：`npm run build` 在 `7.25s` 内通过；`npm test` 全部 **16 个测试文件 / 136 项测试全绿**（含 `zhujiangMap.test.ts` 建筑与道路安全净距 `> 7.8m`、零交叉及 `organic` 原图 49 路口 / 81 双向道完整保留）。
- **浏览器实景对比验收（`http://127.0.0.1:5173/`）**：验证完整未裁剪 `docs/zhujiang-newtown-map.svg`、`2D 路网`、`俯视路网`、`默认视角`、`花城广场近景`（南向北无遮挡贯穿中轴、西塔与东塔分列左右、4K 树影清晰锐利）及切换 `🏝 经典滨海岛城` 再切回，全程 **0 条控制台 / 页面 / WebGL 报错**。

### Milestone 5.2：多路段联合封路走廊与 2D/3D 高辨识路障系统（Phase 8.2 完成）
- **多路段联动走廊（`zhujiangNetwork.ts` / `network.ts` / `demoScenePresets.ts`）**：点击 `⛔ 封路处置` 后，珠江新城一次性对花城大道沿线及西塔 IFC 段共 **5 段双向主干道（10 条车道）** 同步封路，经典滨海岛城一次性对中央西路–城市中枢–中央东路共 **3 段双向干道（6 条车道）** 同步封路，并自动平滑飞向整段封控走廊。
- **3D 强警示路障与纯 DOM 投影浮标（`City.tsx` / `style.css`）**：封控路段铺设高对比红白斜纹路面与脉冲红晕，配置反光锥筒与红白拦阻杠、顶部脉冲红光球及 5.4m 垂直红色光柱与高位 `⛔` 禁行门架；事发汇总卡片改为纯 DOM + 3D 屏幕投影跟踪（移除 `.hud-projected-event` 的 `cardSpringIn` 动画覆盖），彻底消除 React 19 下 R3F `<Html>` 切换 2D/3D 或切图时的卸载报错。
- **2D 路网与手动面板升级（`TrafficMap2D.tsx` / `EventPanel.tsx`）**：2D SVG 新增呼吸脉冲红色封闭光带与居中圆牌 `✕` / `!` 路障标牌；右侧“交通事件”面板默认开启“双向同时生效”，并提供 `⛔ 一键封控主干走廊` 与 `解除全部事件`。
- **远端构建与回归验收（`10.40.12.22`）**：`npm run build` 在 `6.94s` 内通过；`npm test` 全部 **16 个测试文件 / 137 项测试全绿**（含多路段走廊封路后 82 路口全图连通性验证）。
- **浏览器实景复检（`http://127.0.0.1:5173/`）**：完整验证珠江新城 `⛔ 封路处置`、`2D 路网 → 3D 城市 → ⚠ 预警限流` 与 `🏝 经典滨海岛城` 封路切换，投影浮标准确落位在 3D 事发走廊上方，全程 **0 条控制台 / 页面 / WebGL 报错**。

### Milestone 5.3：公园细节深化、车辆轨迹与透明微浮标及 360° 广州外围城景（Phase 8.3 完成）
- **公园防压路与错层防闪烁（`zhujiangTrace.ts` / `zhujiangNetwork.ts` / `zhujiangModels.ts`）**：移除越过花城大道的多余铺装面并将天河中学操场严格限制在北地块内；10 块描图绿地全部保证距路面中心线 `> 4.9m`，铺装（`0.52m`/`0.56m`）、绿地草坪（`0.62m`）与水池（`0.72m`）严格垂直错层分离，彻底消除闪烁与盖路问题。
- **花城广场与环岛造景深化（`zhujiangModels.ts`）**：4 座水池加建大理石多层涌泉喷泉与木栈道/栏杆，广场内补充拱形玻璃天棚、金色雕塑图腾、花坛、木长椅、地灯桩与含黄花风铃/异木棉色调的立体林荫；西北环岛新增喷泉与八向绿树。
- **点击选车轨迹 + 不挡车半透明小浮标（`City.tsx` / `style.css`）**：车身、车窗与顶饰全面支持点击选中；`GrowingGpuRibbon` 提升至 `0.78m` 并扩宽为 `2.3m` 渐变对比流光丝带，叠加亮青核心线、4 颗运动方向流光球与终点标识；原巨型不透明弹窗替换为投影悬浮在车顶正上方 `24px` 处的超紧凑半透明毛玻璃微胶囊（`.hud-vehicle-chip`），完整露出车体与四角准星。
- **360° 广州都会外围环境（`Ocean.tsx`）**：新增 `ZhujiangMetropolisContext`（外延道路网格、约 180 栋阶梯式外围建筑、珠江公园东绿带、临江带状公园、珠江主河道、猎德大桥白拱与中轴南岸广州塔夜景灯效），并将 `URBAN_GROUND_FRAGMENT` 切换为精确线性伽马转换确保夜间地面深沉协调。
- **远端构建与回归验收（`10.40.12.22`）**：`npm run build` 在 `4.18s` 内通过；`npm test` 全部 **16 个测试文件 / 137 项测试全绿**（新增 [zhujiangMap.test.ts](file:///Users/zcy666/develops/finger_seg_dist/Cityverse/src/zhujiangMap.test.ts) 对所有 `citySurfaces` 的路面净距、零共面错层与丰富园区构件断言）。
- **浏览器实景复检（`http://127.0.0.1:5173/`）**：完整验证 `俯视路网`（0 压路）、`花城广场近景`（喷泉/木栈道/花坛/树影）、点击车辆显示轨迹与透明微浮标、`珠江新城全景`（12:00 日景、23:00 夜景与南岸广州塔/珠江视图）及切换 `🏝 经典滨海岛城` 再切回，全程 **0 条控制台 / 页面 / WebGL 报错**。

### Milestone 5.4：车辆轨迹生长/淡出动画、浮标弹簧动效与点击别处关闭（Phase 8.4 完成）
- **恢复并强化轨迹非线性生长与淡出（`City.tsx`）**：移除 `GrowingGpuRibbon` 中先前一次性全长渲染并掩盖了生长动画的静态 `<Line>`，改为在片元着色器中一体渲染深青边框、亮青内芯与前向光头（`tipGlow`）；`uProgress` 从 `0` 经 `0.85s easeOutExpo` 向前生长并用行进流光粒子跟随当前进度，取消选中后维持 `340ms` 非线性淡出与准星缩放。
- **浮标非线性进出场 & 点击空白智能关闭（`City.tsx` / `style.css`）**：`.hud-vehicle-chip` 外层负责 60fps 车顶上方跟踪，内层 `.hud-vehicle-chip-inner` 应用 `vehicleChipIn`（`0.38s` 弹簧过冲）与 `.is-closing` `vehicleChipOut`（`0.26s` 加速隐去）；配合 `stageRef` 拖拽阈值判断（`> 6px` 视为旋转视角不误关闭）与 `<Canvas onPointerMissed>` / 道路 / 路口交叉清理，实现「拖拽保留、点别处即关」。
- **远端构建、回归与浏览器验收（`10.40.12.22`）**：`npm run build` 在 `4.15s` 内通过；`npm test` 全部 **16 个测试文件 / 137 项测试全绿**；浏览器实测直点车体（`#1089` / `#912`）在 `~130–150ms` 呈现局部生长、在 `+1.0s` 完全展开并带弹簧浮标，`90px` 相机拖拽保持开启，零拖拽点击公园空白处立即平滑退场收起，全程 **0 条控制台 / 页面 / WebGL 报错**。

### Milestone 5.5：走廊试点修复、CBD 加密车流、外围零穿模对齐、空地充实与公园柔边实线轨迹（Phase 8.5 完成）
- **修复 `🔬 走廊试点` / `📈 回堵预测` 启动崩溃与空白（`network.ts` / `networkImport.ts` / `corridorPilot.ts` / `corridorForecastRun.ts` / `pairedSceneReplay.ts` / `CorridorPilotPanel.tsx` / `CorridorForecastPanel.tsx`）**：解决默认加载 `zhujiang` 地图后模块顶层直接引用可变全局 `edges`/`road(13, 14)` 导致的运行异常，改为基于 `organicNetworkSnapshot` 与 `withOrganicNetwork()` 隔离；在打开面板时自动运行后台 Worker（带 StrictMode 生命周期恢复），点击 `🔬 走廊试点` 即可直接查看三路口地图与对比表。
- **提升珠江新城车流密度（`simulation.ts` / `City.tsx`）**：珠江新城发车基准间隔调整为日常 `0.26s` / 高峰 `0.12s`，上限提升至 `inFlightCap = 460` / `maxCars = 520`（实例渲染池同步至 `640`），同时保持 `organic` 岛城完全不变；实测在途车辆稳定突破 `450+` 辆，主干道车流充盈连续。
- **外围道路 1:1 对齐与全面去穿模（`Ocean.tsx`）**：从 `zhujiangDefinition` 真实边界路口与切向精确延展外围道路与珠江大桥，切分绿带避开路网并针对每栋外围楼宇、行道树执行道路/桥梁/公园/广州塔/邻楼净距滤波，俯视路网接缝齐整、零穿模。
- **充实珠江新城空地 & 柔化公园边界（`zhujiangModels.ts` / `proceduralTextures.ts` / `City.tsx`）**：为狭窄地块启用三级安全缩尺、长地块补建副楼，剩余小地块铺设口袋公园草坪与玻璃地铁出入口亭，加密庭院花坛/棚架/乔木；引入世界坐标贴图的草坪与铺装纹理、`grass` 倒角苔石渐变裙边、浅米石质花坛压顶及沿边有机点缀的多彩低矮灌木，消除绿地与灰色铺装间的生硬切边。
- **贴地半透明实线轨迹（`City.tsx`）**：清除选车轨迹上的全部流光点球，仅保留柔和半透明青色贴地实线光带（`halfWidth = 1.65m`）及其 `0.85s easeOutExpo` 生长与淡出动效。
- **远端构建、回归与浏览器验收（`10.40.12.22`）**：`npm run build` 在 `4.21s` 内通过；`npm test` 全部 **16 个测试文件 / 138 项测试全绿**；浏览器逐屏校验 `🔬 走廊试点` 自动渲染、`珠江新城全景`、`俯视路网`、`花城广场近景`、点击 `#372` 车辆显示半透明实线轨迹并点空白淡出，全程 **0 条控制台 / 页面 / 网络报错**。

### Milestone 6：无闪烁固定阴影、高清矢量 SVG 实验图、可靠选车实线、区块倒角与昼夜融合交互工作台（Phase 9 完成）
- **阴影稳态锁定（`City.tsx` / `demoScenePresets.ts`）**：移除随镜头目标移动跳变的动态 `shadowFocus` 裁剪框与 `autoUpdate = false` 节流切换，将方向光目标固定于地图中心并按恒定地图覆盖半径 + 平滑单位方向向量插值更新，切换 `晚高峰`/`封路`/`限流` 保留当下昼夜时刻，彻底消除闪烁与移位。
- **选车必中与贴地亮青实线轨迹（`City.tsx`）**：下移道路命中体（`y = 0.225`）并为在途车辆追加透明加宽碰撞代理（`hitProxyRef`），消除路面对车身点击的误拦截；`GrowingGpuRibbon` 基于车辆实时进度 `uCarU` 从车头沿路面向前渲染亮青色半透明柔边实线光带（`y = 0.40m`、`halfWidth = 1.75m`、`polygonOffset`），零点状杂粒。
- **走廊试点 & 20 秒预测全矢量化（`CorridorPilotPanel.tsx` / `CorridorForecastPanel.tsx` / `style.css`）**：废弃低清晰度 `<canvas>` 位图，改为响应式矢量 `<svg class="corridor-svg">` / `<svg class="forecast-svg">`、可点击路口卡片 `.corridor-node-card` 与带条形对比的 `.html-metric-table`，Retina 屏任意缩放零锯齿。
- **地坪、路缘与公园水系圆弧倒角（`geometry.ts` / `zhujiangModels.ts` / `cityModels.ts` / `City.tsx`）**：通过内切二次贝塞尔 `chamferPolygon()` 圆润处理块角与花城广场草坪/水池边缘，并在 `SurfaceBatch` 中为铺装增加微倒角压边。
- **昼夜联动工作台新布局与双向交互（`store.ts` / `App.tsx` / `DemoScenes.tsx` / `EventPanel.tsx` / `VehicleInspection.tsx` / `TrafficTrend.tsx` / `style.css`）**：实现随场景昼夜自动过渡的浅雾瓷日景、暮色、深夜三套统一玻璃配色；融合顶栏切换、拆分为清爽无遮挡的 `.city-hud-top-left` + 居中单行 `.city-hud-bottom-dock`；所有外围按钮（KPI 卡、路径规划、路口选单、队首车辆、交通事件及时间线）均可飞镜并触发三维 `MapFocusBeacon` 光环，三维点选同步脉冲反馈右侧检查卡。
- **远端构建、回归与多轮实景复检（`10.40.12.22`）**：`npm run build` 在 `4.12s` 内通过；`npm test` 全部 **16 个测试文件 / 139 项测试全绿**；浏览器逐一验证日景新工作台、`⛔ 封路处置` 阴影稳定、暮色/夜景主题自动同步、`俯视路网` 圆角街区、点选车体 `#231` / `#57` 鲜明半透明实线轨迹、点空白收起以及 `🔬 走廊试点` / `📈 回堵预测` 纯矢量无 `<canvas>` 图表与 HUD 单行排版，全程 **0 报错 / 0 失败请求**。

### Milestone 7：珠江旋转黑框根治、浅深模式显式切换、全站现代控件与实验室卡片统一（Phase 10 完成）
- **珠江新城视角旋转黑框闪烁根因与根治（`geometry.ts` / `zhujiangModels.ts` / `City.tsx` / `cityModels.test.ts`）**：通过 Three.js 几何体审计定位 `zhujiang` `citySurfaces[50]` 共线顶点经 `chamferPolygon()` + 铺装倒角 `ExtrudeGeometry` 产生了 **12 个零长法线 `(0,0,0)`**，导致 PBR 着色器在 `HalfFloatType` 下输出 `NaN` 并经 `UnrealBloomPass` Mip 链扩散成旋转时的黑色闪烁方块。在 `chamferPolygon()` 清洗共线/近距顶点、微调内衬层厚并在 `SurfaceBatch` 统一校验与重归一化全部顶点法线，同时新增 [cityModels.test.ts](file:///Users/zcy666/develops/finger_seg_dist/Cityverse/src/cityModels.test.ts) 对双地图共 188 块 `citySurfaces` 做零 `NaN`/零法线回归护栏。
- **显式浅色 / 深色 / 随昼夜主题切换（`store.ts` / `App.tsx` / `TrafficTrend.tsx`）**：新增 `uiTheme: 'light' | 'dark' | 'auto'` 状态与持久化，顶栏新增「☀️ 浅色 / 🌙 深色 / 🌓 随昼夜」胶囊切换器，`TrafficTrend` ECharts 与全页 CSS 变量即时联动。
- **全页浅色一致性、现代 `<select>` 控件、Hover 修复与实验卡片统一（`style.css` / `CorridorPilotPanel.tsx` / `CorridorForecastPanel.tsx`）**：
  - 彻底清除 2D 路网、全城轨迹、3D 悬浮微卡片/封路标牌/投放栏/全屏胶囊及实验室图表/表格在浅色模式下的暗色残留块；
  - 统一 `.clean-app select`（`display: block`、`appearance: none`、`::picker-icon { display: none }` 与主题自适应 SVG 箭头），消除单行折行与双重原生三角；
  - 修复 `.clean-app button:hover` 覆盖 `.primary:hover` 导致 `计算推荐路线` 白字配白底的 Bug，赋予柔和清晰的高对比深色调悬停态；
  - `CorridorPilotPanel` 与 `CorridorForecastPanel` 统一采用 `.lab-card` 毛玻璃卡片边框，文件选择框重构为胶囊触发器 `.file-upload-pill`。
- **远端构建、全量测试与浏览器实景验收（`10.40.12.22`）**：`npm run build` 在 `4.67s` 内通过，`npm test` **17 个测试文件 / 140 项测试全部通过**；实机 Chrome 覆盖珠江新城 4 向拖拽旋转（0 黑框闪烁）、`计算推荐路线` Hover 高对比度、`2D 路网` / `全城轨迹` / `🔬 走廊试点` / `📈 回堵预测` 全浅色一致性及深浅主题秒切换，全程 **0 报错 / 0 失败请求**。

### Milestone 8：全站自定义毛玻璃下拉框、车辆全行程规划轨迹与 GitHub 推送（Phase 11 完成）
- **自定义 `<FancySelect>` 彻底替代全站原生 `<select>`（`src/FancySelect.tsx` / `src/style.css` / 12 个 UI 组件）**：针对「`appearance: none` 只改变合拢态、展开弹层仍为系统十年前原生样式」的根因，新增 `createPortal` 毛玻璃弹层选择器 `<FancySelect>` 并移除全站最后一个原生 `<select>`（`select` 标签计数归 `0`）；选项 ≥ 12 时自动开启内嵌搜索框，自适应浅色/深色玻璃视觉并在浏览器实测验证 `起点` 搜索过滤、`仿真速度`、`昼夜模式` 与深色主题下拉框均正常交互且 0 报错。
- **修复点击车辆完整规划轨迹渲染（`City.tsx` / `TrafficMap2D.tsx` / `VehicleInspection.tsx` / `cityModels.test.ts`）**：排查并修复 `GrowingGpuRibbon` 因 Three.js `ShaderMaterial` 克隆 `uniforms` 造成 `matRef.current.uniforms.uProgress` 始终卡死在初始 `carU` 而不向前生长至终点的 Bug；重做双段流光（已过段蓝轨 + 前方脉冲亮青完整路径）并叠加起点绿标 / 终点蓝标、`2D 路网` 完整规划轨迹虚线及侧栏逐路口路径链；新增在途车辆完整规划折线单测通过验证。
- **构建、全量单测与 GitHub 同步（`RuoYu121/Cityverse`）**：`10.40.12.22` 端 `npm run build` 与 **17 个测试文件 / 141 项测试全绿**；本地提交后推送至小组 GitHub 仓库 `https://github.com/RuoYu121/Cityverse`（`main`），并同步更新远端 `D:\Cityverse\.git` 与预览服务。

---

## 三、给后续 AI 的交接指南与协作规范

> 注意：`10.40.12.22` 当前未安装 `git` CLI，因此每完成一个阶段后需在 Mac 端同步目录 `/Users/zcy666/develops/finger_seg_dist/Cityverse` 执行 `git commit` 保存阶段快照，再将最新 `.git` 与代码文档同步回 `D:\Cityverse`。

1. **不可触碰的工程红线**：
   - **禁止改动** `src/simulation.ts` 中现有 `sim.random()` 调用顺序与既有交通动力学逻辑；Phase 4 实现「手动投放车辆」时，请新增独立的 `spawnManualCar(start, end)`，直接向 `this.pending` 或 `this.cars` 注入车辆（使用独立自增 ID 或负/高段 ID 策略时注意不要与 `demands.length` 需求守恒统计冲突，建议仍记录到 `demands` 以便 `generated === completed + count + pending` 守恒成立！）。
   - **禁止破坏** `src/cityModels.ts` 中的 `buildingFootprints` 安全距离（`networkExpansion.test.ts` 断言每栋建筑距道路 `> 7.8`）。
   - **保留** `src/store.ts` 中 `reset()` 对 `dayElapsed: 0` 和 `daylightMode: 'auto'` 的重置契约（`dayCycle.test.ts` 与 `turnFairness.test.ts` 依赖此行为）。
2. **Phase 4 核心待办摘要**：
   - 替换 `City.tsx` 中选中车辆的头顶/地面硬圆环 `marker`：改为地面双层呼吸光环 + `@react-three/drei` `<Html>` 毛玻璃弹簧悬浮卡，并沿 `routePolyline(car.path)` 实现单车规划轨迹的 `easeOutCubic` 向前生长绘制与取消选中 `0.35s` 淡出。
   - 升级 `NavigationRoute` 为流动脉冲光带 + 起终点全息旋转光柱。
   - 实现用户自由「投放车辆」模式（3D/2D 悬停选点放车 + 专属落地光柱）。
   - 清晰化演示模式（3D 封路路障/红白锥+红色动态光幕+悬浮标牌；预警限速琥珀光幕+悬浮标牌；剧本式导演 Fly-To 运镜与 15 秒日夜延时摄影；16:9 录屏框 + 高可读底部毛玻璃字幕条 + 静音快捷键 `1-6`/`Space`/`H`/`F`/`R`/`C` + 2× PNG Word 配图导出 / WebM 录屏导出）。
   - 新增「3D 拥堵热力流光」开关与选中路口的 3D 毛玻璃悬浮状态牌。
3. **Phase 5 核心待办摘要**：
   - 新增 `src/AllTrajectoriesView.tsx`（「全城轨迹」视图），支持全城规划轨迹叠加、状态筛选（全部/低速/改道/手动投放）、悬停高亮与点击直达 3D 跟随。
   - 最终跑通 `npm test`、`npm run build` 与全功能浏览器验收。
4. **常用命令（Windows `10.40.12.22` · `D:\Cityverse`）**：
   - SSH 登录远程目录：`ssh win` 后进入 `cd /d D:\Cityverse`
   - 启动本地与局域网可访问服务：`npm run dev -- --host 0.0.0.0`（Mac 端浏览器可访问 `http://10.40.12.22:5173/`）
   - 生产构建：`npm run build`
   - 单元测试：`npm test`（或定向跑单个测试文件 `npx vitest run src/...`）
