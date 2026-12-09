# CITYVERSE 美化与交互升级方案（B 方案 · 精致微缩数字孪生）

> 本文档整理了 CITYVERSE 智慧交通数字孪生项目的完整视觉美化、动效升级与交互优化方案，用于大作业展示前的分阶段落地实施与团队协作对齐。

---

## 一、项目定位与总体美化目标

1. **视觉方向：B 方案（精致微缩都市 · 清透高级建筑数字孪生风）**
   - 保留并放大原作者“非对称海岛 + 低多边形城市功能区”的审美基础，参考 Apple / Linear 级精致暗色磨砂 UI 与真实物理大气微缩模型质感，兼顾**日景通透、黄昏电影感、夜景静谧泛光**三时段展示效果。
   - 面向课程大作业课堂展示（项目展示占 40%，其中模型效果 15%、创新性与展示能力 10%），做到“第一眼高级、交互丝滑、演示引导清晰”。
2. **核心工程约束（红线）**
   - **不破坏仿真与实验口径**：保持 `src/simulation.ts` 交通动力学、信号控制、随机种子 `sim.random()` 序列及 `src/network.ts` 坐标映射不变；`npm test` 全部单元测试必须持续通过。
   - **纯前端程序化渲染**：不引入外部付费 API Key 或重型外部 3D 模型下载，优先复用 Three.js 内置能力（包括 `three/examples/jsm/postprocessing` 的 `EffectComposer` / `UnrealBloomPass` 等）与程序化 Shader / CanvasTexture。
   - **性能与无障碍兼容**：保留并适配「低画质 3D」「2D 路网」与「减少动态效果」开关，确保低配设备或禁用动效环境下稳定流畅。

---

## 二、整体视觉与动效设计规范

### 1. 色彩体系（深海岩蓝 × 清透磨砂玻璃）
- **背景与空间基底**：深海岩蓝径向微光渐变（`#070f18` → `#0e1b29`），告别偏灰暗的旧暗绿底色。
- **毛玻璃容器（Glassmorphism）**：半透明深色底（`rgba(13, 25, 38, 0.72)`）配合 `backdrop-filter: blur(18px) saturate(1.25)` 与 1px 顶部微亮玻璃边缘高光（`rgba(148, 226, 213, 0.16)`）。
- **主强调色**：清透翡翠青 / 湖水蓝（`#38d9c0` / `#58b4ff`），用于主按钮、激活态指示器与数据流光。
- **交通状态语义色**：
  - 畅通 / 行驶：`#34d399`（柔翠绿）
  - 预警 / 限速 / 缓行：`#f59e0b`（琥珀金）
  - 封路 / 严重拥堵：`#fb7185`（珊瑚红）
  - 改道 / 手动投放 / 特殊标记：`#a78bfa`（星云紫）

### 2. 统一非线性动效曲线规范
- **页面与卡片展开/浮现**：`cubic-bezier(0.16, 1, 0.3, 1)`（`easeOutExpo`，快出慢落，约 `280ms–420ms`）。
- **3D 镜头 Fly-To 飞行**：`easeInOutCubic`（平滑起停，约 `800ms–900ms`），用户拖拽或滚轮操作时立即平滑交还控制权。
- **3D 选中反馈 / 浮卡弹出**：阻尼弹簧与 `easeOutBack` 微过冲（`scale` + `translateY` + `opacity` 联动），取消选中时 `250ms–350ms` `easeOutCubic` 柔和回缩淡出。
- **轨迹绘制生长与车辆生命周期**：入场 `550ms` `easeOutExpo` 渐显与光纹收束，离场 `450ms` 平滑滑行淡出，彻底消除“突兀蹦出 / 瞬间蒸发”。

---

## 三、核心改造模块详解

### 1. 后期渲染管线与真实光照系统
- **涉及文件**：`src/City.tsx`、`src/dayCycle.ts`
- **具体升级**：
  - **后期管线（Bloom + 色调映射）**：基于 `three/examples/jsm/postprocessing` 接入 `EffectComposer` + `RenderPass` + `UnrealBloomPass` + `OutputPass`（及可选轻微暗角 Shader）。采用高亮度阈值与柔和泛光半径，使夜景车灯、窗灯、路灯、信号灯、路径流光真正“发亮”而不糊屏；「低画质 3D」模式下自动降级关闭。
  - **动态太阳 / 月亮光轨**：根据 `dayState` 的城市时间连续计算太阳仰角与方位角（清晨暖色低角度长影 → 正午清爽日光 → 黄昏金色斜阳 → 夜间冷蓝月光），并按光照角度变化节流刷新软阴影贴图，兼顾真实感与帧率。
  - **动态天空环境反射**：用随昼夜连续融合的程序化天空环境贴图（`PMREMGenerator`）替换当前固定的室内白棚 `RoomEnvironment`，让建筑玻璃幕墙与车漆真实反射蓝天、晚霞与夜空。

### 2. 物理天空穹顶与无限海面重构
- **涉及文件**：`src/Ocean.tsx`、`src/City.tsx`
- **具体升级**：
  - **自定义物理渐变天空穹顶 Shader**：绘制天顶至地平线的瑞利散射渐变、太阳/月亮光盘与晚霞辉光，夜间渐现细腻星空与月晕，替代纯色背景与生硬线性雾。
  - **重构海面 Shader（消除摩尔纹）**：用多尺度非周期 FBM 动态海浪法线替换当前 128×128 周期平铺法线贴图，彻底消除远景斜向网格条纹；加入菲涅尔天空反射、太阳/月光水面碎金波光、近岸浅滩渐变与岸线拍岸白沫。
  - **海岸活态细节**：在海面外围点缀 2～3 艘沿优雅航线缓慢巡航的微缩游船与海岸灯塔，提升海岛世界感。

### 3. 精细场景建筑与城市家具建模
- **涉及文件**：`src/cityModels.ts`、`src/cityLayout.ts`、`src/City.tsx`
- **具体升级**：
  - **程序化 PBR 纹理贴图**：通过 `CanvasTexture` 程序化生成玻璃幕墙细格与粗糙度贴图、石材微颗粒、沥青路面纹理与细腻斑马线，消除纯色几何体塑料感。
  - **建筑与地标精修**：
    - 双塔与高层写字楼增加退台层理、冷暖色温错落亮灯窗格、塔冠呼吸航空警示灯与入口玻璃雨棚；
    - 为城市中枢 / 交通枢纽 / 展馆增加柔和全息地标光环或悬浮微光标识；
    - 公园水池加入动态水波纹，滨海增加防波堤护栏、小码头与跨海装饰栈桥，并适度丰富外围偏空街区的绿化层次（多树种 + 花树点缀）与候车亭。
  - **高辨识度交通信号灯**：将当前过小的立柱圆点升级为 L 型悬臂信号灯杆，增大灯组发光面积并配合 Bloom 微泛光与地面停等提示光条，确保全景视角下红/黄/绿相位一目了然。

### 4. 精细多车型建模、平滑生命周期与用户自由投放车辆
- **涉及文件**：`src/City.tsx`、`src/simulation.ts`、`src/store.ts`、`src/App.tsx`
- **具体升级**：
  - **精细 4 类车型（保持 InstancedMesh 合批高性能）**：按 `car.id` 稳定映射为**流线轿车（Sedan）**、**都市 SUV**、**城市巴士（Bus）**、**新能源厢货（Van）**；建模拆分为前舱盖、倾角风挡座舱、车顶细节、轮拱车轮与前后灯组，采用带清漆层（`clearcoat`）的高级莫兰迪/清透金属涂装；夜间自动投射柔和前大灯地面光锥，制动/排队时尾灯平滑增亮并伴随微妙车身俯仰惯性。
  - **非线性入场 / 退场动画**：
    - 入场：新生成车辆执行 `0.55s` `easeOutExpo` 透明度渐显 + 缩放落位 + 路面一圈柔和光纹收束；
    - 退场：车辆到达终点时在视觉层保留 `0.45s` 残影，平滑减速滑行并淡出缩小，不再突然凭空出现或消失。
  - **用户自由「投放车辆」交互**：
    - 在画布工具栏/操作区新增「投放车辆」模式开关：开启后悬停 3D 路口（或 2D 路口）显示柔和选点环与毛玻璃引导提示（`点击选起点 → 再点选终点 / 或一键随机终点投放`）；
    - 落车时触发专属落地光柱与弹性显形动画，并支持自动选中/跟随该车辆；
    - 在 `src/simulation.ts` 新增非侵入式 `spawnManualCar(start, end)` 接口，**不触碰 `sim.random()`**，保证原有随机种子实验可复现性。

### 5. 非线性选中反馈与单车轨迹动画
- **涉及文件**：`src/City.tsx`、`src/routeGeometry.ts`、`src/VehicleInspection.tsx`、`src/style.css`
- **具体升级**：
  - **毛玻璃非线性悬浮卡片（替换头顶硬圆环）**：
    - 点击车辆后，车底生成柔和展开的**双层呼吸光环**（`easeOutExpo`）；
    - 车身上方锚定精致毛玻璃浮卡（`@react-three/drei` `<Html>` + CSS 弹簧曲线），平滑浮现并实时展示车号、车速、行驶/等待/改道状态、目的地与「跟随 / 取消」快捷按钮；取消选中时平滑回缩淡出。
  - **单车轨迹非线性生长与淡入淡出**：
    - 选中车辆时沿其 `car.path`（复用 `routePolyline` 贴合车道与转弯曲线）绘制高亮轨迹：出现时通过 `easeOutCubic` 进度从车头向前逐步“绘制生长”并伴随透明度淡入，终点升起柔和全息旋转信标；
    - 已驶过路段呈低透明淡线，前方剩余路段呈流动脉冲光带；切换或取消车辆时，旧轨迹执行 `0.35s` 平滑淡出。
  - **路径规划导航线同步升级**：用户规划的 A* / Dijkstra 导航路线同样升级为流动脉冲光带 + 起终点全息旋转光柱。

### 6. 新增「全城车辆规划轨迹总览」页面
- **涉及文件**：新增 `src/AllTrajectoriesView.tsx`，接入 `src/App.tsx`、`src/style.css`
- **具体升级**：
  - 在主视图切换栏（`3D 城市` / `2D 路网` / `低画质 3D`）旁新增 **「全城轨迹」** 页面入口。
  - **高精度流光轨迹画布**：基于城市矢量底图实时绘制**所有在途车辆的当前规划轨迹**（精确贴合车道偏移与路口贝塞尔曲线），采用半透明叠加混合，高频重合的主走廊自然形成明亮光带，视觉震撼且不杂乱。
  - **交互筛选与 3D 联动**：
    - 支持按状态筛选：`全部在途` / `低速排队` / `发生改道` / `手动投放`；支持切换「完整路径 / 仅前方剩余路径 / 走廊热度叠加」；
    - 右侧配套实时车辆轨迹清单，鼠标悬停任一车辆时，其轨迹非线性高亮浮起并压暗其余轨迹；点击可直接切回 `3D 城市` 并自动 Fly-To 跟随该车；
    - 顶部/侧栏提供全城轨迹洞察卡片（活跃轨迹数、平均剩余距离、改道比例、Top 3 热门走廊）。

### 7. 镜头非线性 Fly-To 动画、防穿帮限位与演示巡航
- **涉及文件**：`src/City.tsx`、`src/App.tsx`
- **具体升级**：
  - **修复与平滑镜头 Fly-To**：重做视角状态管理，明确区分「全景透视」「俯视路网」「街区近景」「事件聚焦」预设；切换任意视角（含「复位视角」）均使用 `easeInOutCubic` 同步平滑过渡 `camera.position` 与 `OrbitControls.target`，用户手动拖拽时立即柔和释放控制权。
  - **严格防穿帮摄像头约束**：
    - 极角限制：`minPolarAngle = 0.08`、`maxPolarAngle = Math.PI * 0.43`，保证无法穿入海面或地底视角；
    - 缩放距离限制：`minDistance = 42`、`maxDistance = 520`（替代当前过大的 `1200`），防止海岛缩成极小光点或暴露远处边界；
    - 目标点与高度钳制：在 `useFrame` 中将 `OrbitControls.target` 柔和限制在岛屿有效区域（`x, z ∈ [-165, 165]`，`y ∈ [0, 35]`），并保证 `camera.position.y >= 14`，杜绝拖入空白大海或穿进建筑内部。
  - **课堂演示专用模式**：
    - 新增 **「自动巡航演示」** 开关（慢速优雅环绕城市或自动切入跟车巡航）；
    - 新增 **「沉浸全屏 / 影院模式」** 按钮（隐藏侧栏与冗余控件，仅留半透明悬浮 HUD、演示模式条与镜头控制，适合答辩大屏投影）。

### 8. 录屏演示与 Word 报告配图友好模式、场景清晰化与实时数据叠加层
- **涉及文件**：`src/demoScenePresets.ts`、`src/DemoScenes.tsx`、`src/City.tsx`、`src/store.ts`、`src/App.tsx`
- **具体升级**：
  - **封路 / 预警高辨识度 3D 表现**：
    - 封路路段：道路两端放置 3D 红白施工路障 / 警示锥 + 红色动态斜纹脉冲光幕，路段上方悬浮毛玻璃 3D 警示牌（如 `⛔ 封路中 · 中央大道 [12-13] · 剩余 03:42`）；
    - 预警 / 限速路段：琥珀色动态流光波纹 + 悬浮 3D 限速预警牌（如 `⚠ 预警限速 · 中央东路 · 限速 6.5 km/h`），全景下同样清晰醒目。
  - **纯净录屏舞台（16:9 画幅 + 零干扰画面）**：
    - 提供 **「🎬 录屏演示模式」** 一键切换：自动锁定 **16:9 无滚动条黄金展示框**（或全屏沉浸），鼠标静止 2 秒后自动淡出非必要控制按钮，支持按 `H` 键一键隐藏/呼出全部工具栏，确保课堂录屏画面纯净高级、无鼠标 hover 干扰。
  - **剧本式自动运镜导演（免手抖拖动）**：
    - 为每个演示场景（日常运行、晚高峰、封路处置、预警限流）预设平滑自动运镜剧本：**全景入画 → Fly-To 平滑推近核心路段 → 慢速优雅环绕观察车流与改道 → 平稳拉远收尾**，支持「重播当前镜头」；
    - 新增 **「日夜延时摄影」** 一键脚本（15 秒丝滑走完清晨 → 正午 → 黄昏 → 夜景亮灯全过程），适合录制成课堂展示视频或连续对比片段。
  - **高可读底部字幕条（Lower Third）**：
    - 演示/录屏状态下在画面底部优雅滑入高对比大字号毛玻璃章节字幕条（简明显示`场景主题 · 当前发生事件 · 实时核心指标`），不仅录屏展示清晰易读、免去后期加字幕，截入 Word 文档时也自带图注效果。
  - **Word 报告配图专用能力与无鼠标快捷键**：
    - 全套静音快捷键（`1`~`6` 切演示场景、`Space` 暂停/继续、`H` 隐显全部控件、`F` 全屏、`R` 重置重播当前镜头、`C` 切换自动运镜），避免录屏过程中鼠标晃动点击；
    - 内置浏览器原生 **「📸 导出 2× 高清静图（PNG，适合 Word 报告配图）」** 与 **「⏺ 一键录制纯净 3D 镜头（WebM，带 3-2-1 倒计时）」** 快捷入口；提供固定标准对比机位（同一角度一键切换日景/夜景或改造前后），方便直接生成放进 Word 学习报告的高清插图与对照图。
  - **实时交通数据叠加层**：
    - 新增 **「3D 拥堵热力流光」** 开关：在路面上叠加畅通绿 → 缓行琥珀 → 拥堵红脉冲的动态流量光带；
    - 点击/选中任意路口时，在路口上方优雅弹出 **3D 毛玻璃悬浮状态牌**（实时显示路口名称、当前绿灯相位组与 A/B 排队数）。

### 9. 指挥舱 UI、布局重构与图表美化
- **涉及文件**：`src/App.tsx`、`src/style.css`、`src/TrafficTrend.tsx`、`src/TrafficMap2D.tsx`
- **具体升级**：
  - **主舞台优先的布局重构**：压缩顶部冗余标题区留白，提升 3D 画布屏占比；将场景切换、演示模式与视图切换整理为层次分明的毛玻璃胶囊栏；卡片加入科技感边角高光与更舒适的信息呼吸感。
  - **全站微动效**：手风琴面板平滑展开收起、Tab 切换滑动高亮指示器、核心 KPI 数值脉冲强调、按钮微弹反馈与演示提示条平滑滑入滑出。
  - **图表与 2D 路网美学统一**：美化 `src/TrafficTrend.tsx`（ECharts 平滑曲线、多层渐变面积填充与磨砂 Tooltip）；同步升级 `src/TrafficMap2D.tsx` 配色与发光路段/车辆样式，使 2D/3D/全城轨迹三大视图视觉风格高度统一。

---

## 四、文件改动与新增模块清单

| 文件路径 | 类型 | 主要承担的改造内容 |
| --- | --- | --- |
| `src/style.css` | 修改 | 深海岩蓝配色体系、毛玻璃质感、科技感微动效、全屏影院模式与新视图样式 |
| `src/App.tsx` | 修改 | 主舞台布局重构、全屏沉浸开关、投放车辆入口、「全城轨迹」视图切换、图表与 3D 状态联动 |
| `src/City.tsx` | 修改 | Bloom 后期管线、真实光轨与动态环境反射、物理天空、4 类精细车型与车辆生命周期动画、毛玻璃选车/选路口浮卡、单车轨迹生长动画、Fly-To 镜头与防穿帮约束、剧本式自动运镜与延时摄影、3D 封路/预警标牌、热力层与 PNG/WebM 镜头导出 |
| `src/Ocean.tsx` | 修改 | 重构无摩尔纹多尺度海浪 Shader、菲涅尔反射、岸线白沫与巡航游船 |
| `src/cityModels.ts` | 修改 | 程序化 PBR 纹理贴图、建筑与岸线细节升级、L 型悬臂信号灯、地标光环与公园水波 |
| `src/simulation.ts` | 轻量扩展 | 新增非侵入式 `spawnManualCar(start, end)`（不改变 `sim.random()` 与既有仿真逻辑） |
| `src/store.ts` | 修改 | 扩展投放车辆模式状态、3D 热力图层开关、演示引导信息、自动巡航、影院/16:9 录屏模式与控件隐显状态 |
| `src/VehicleInspection.tsx` | 修改 | 配合 3D 浮卡与单车轨迹动画优化文案与交互联动 |
| `src/demoScenePresets.ts` / `src/DemoScenes.tsx` | 修改 | 补充演示聚焦路段与导演运镜剧本、高可读底部字幕条、静音键盘快捷键（`1-6`/`Space`/`H`/`F`/`R`/`C`） |
| `src/TrafficTrend.tsx` / `src/TrafficMap2D.tsx` | 修改 | ECharts 渐变发光折线图美化、2D 路网统一深海岩蓝与发光配色 |
| `src/AllTrajectoriesView.tsx` | **新增** | 「全城车辆规划轨迹总览」独立页面（矢量流光、筛选器、悬停高亮、点击联动 3D） |

---

## 五、分阶段实施路线与验收清单

### Phase 1：指挥舱 UI 美学基座与布局重构（已完成）
- [x] 在 `src/style.css` 与 `src/App.tsx` 落地深海岩蓝 × 毛玻璃设计系统、非线性微动效与更宽敞的 3D 主舞台布局
- [x] 新增「沉浸全屏 / 影院模式」与收拢顶部毛玻璃胶囊控制栏
- [x] 美化 `src/TrafficTrend.tsx`（ECharts 渐变流光面积图）与 `src/TrafficMap2D.tsx`（2D 发光路网）
- [x] **验收**：浏览器实测桌面与窄屏布局无错位，交互动效顺滑，`npm run build` 通过

### Phase 2：真实光照、物理天空、无摩尔纹海面与后期管线（已完成）
- [x] 在 `src/City.tsx` 接入 `EffectComposer` + `UnrealBloomPass` + `OutputPass`（低画质 3D 自动降级）
- [x] 实现随 `dayState` 演化的动态太阳/月亮光轨、节流软阴影与动态天空 `PMREMGenerator` 环境反射
- [x] 新增物理大气天空穹顶 Shader（含日晕、晚霞、夜间星空）
- [x] 重构 `src/Ocean.tsx` 海面 Shader（消除平铺摩尔纹，加入菲涅尔反射、碎金高光、岸线白沫与游船）
- [x] **验收**：浏览器对比 `日景预览`、黄昏时段与 `夜景预览` 画面与帧率，确认零摩尔纹与自然 Bloom 泛光

### Phase 3：精细场景建筑、多车型建模与平滑生命周期（已完成）
- [x] 在 `src/cityModels.ts` 加入程序化 PBR 纹理、建筑冷暖窗灯与退台/塔冠/海岸防波堤/公园水波细节
- [x] 升级高辨识度 L 型悬臂发光信号灯组
- [x] 在 `src/City.tsx` 实现 Sedan / SUV / Bus / Van 四类精细车型建模、清漆材质、夜间地面头灯光锥与刹车灯动态
- [x] 实现车辆入场（`0.55s` 渐显+落位光纹）与离场（`0.45s` 残影淡出）非线性生命周期动画
- [x] **验收**：街头近景观察车辆启停、入场/退场与夜间光影，确认无突兀闪现/蒸发

### Phase 4：非线性交互、投放车辆、镜头管控、录屏演示与数据叠加（已完成）
- [x] 替换头顶硬圆环为地面双环呼吸 + `<Html>` 毛玻璃非线性弹簧浮卡，并实现选中车辆轨迹非线性生长与淡出动画
- [x] 升级导航路线为流动脉冲光带 + 起终点全息旋转光柱
- [x] 在 `src/simulation.ts` 与界面实现「投放车辆」模式（3D/2D 选点放车 + 随机终点投放）
- [x] 在 `src/City.tsx` 实现全视角 `easeInOutCubic` Fly-To、防穿帮摄像头位置/俯仰角/缩放边界限制、以及「自动巡航演示」
- [x] 升级封路/预警 3D 路障、动态脉冲光幕、悬浮 3D 警示牌、演示导演镜头自动聚焦与「日夜延时摄影」
- [x] 实现录屏与 Word 配图友好模式：16:9 纯净展示框、`H` 键隐藏控件、高可读底部毛玻璃字幕条（Lower Third）、静音快捷键（`1-4`/`Space`/`H`/`F`/`R`/`C`）及原生 2× 高清 PNG 插图 / WebM 录屏导出
- [x] 新增「3D 路网拥堵热力流光」开关与路口 3D 毛玻璃悬浮状态牌
- [x] **验收**：逐项实测选车、放车、镜头防穿帮、封路/预警导演运镜，并验证按 `H` 键与 PNG/WebM 导出可用

### Phase 5：全城轨迹总览页面与全量回归验收（已完成）
- [x] 新建 `src/AllTrajectoriesView.tsx` 并接入视图切换栏，完成全城规划轨迹渲染、筛选、悬停高亮与点击直达 3D 跟随联动
- [x] 运行 `npm test` / 核心回归测试确认所有算法与回归测试通过
- [x] 运行 `npm run build` 确认 TypeScript 与 Vite 生产构建无误
- [x] 全功能浏览器实测（3D/2D/全城轨迹/全屏模式/日夜切换/黄昏过渡/演示场景/自由放车/无控制台报错）

### Phase 6：雕塑级车型建模、建筑精细度深化与高级选车导引（已完成）
- [x] 修复 `src/Ocean.tsx` 灯塔光束朝向、体积雾化双束 Shader 及 `NaN` 边界保护
- [x] 新建 `src/vehicleGeometries.ts` 实现带倒角侧剖面拉伸的 4 类雕塑级车型（Sedan / SUV / Van / Bus）与双层轮毂轮胎
- [x] 深化 `src/cityModels.ts` 建筑与滨海景观建模（双塔退台/连廊发光冠檐/大堂、展馆穹顶与水池护城河、医院停机坪灯光、交通枢纽大厅、防波堤木栏杆与停泊帆船）
- [x] 在 `src/City.tsx` 用 4 角精密聚焦框（`CornerBracketReticle`）、垂直细线导引杆与悬浮菱形路标（`WaypointPin`）替换普通圆环，并用 GPU 着色器流光带（`GrowingGpuRibbon`）彻底消除选车轨迹首帧闪烁
- [x] **验收**：在 `10.40.12.22` 通过 `npm run build`、全量 `npm test`（15 文件 133/133 通过）及浏览器近景/夜间鸟瞰/选车放车实测
- [x] **Git 阶段保存**：提交 Phase 1–6 里程碑快照并同步 `.git` 至 `10.40.12.22`

> **Git 提交规范**：后续每个新增阶段完成后，必须执行一次独立的 `git commit` 保存阶段快照，并同步更新后的 `.git` 与文档至 `10.40.12.22`（`D:\Cityverse`）。

### Phase 7：广州天河中心区（珠江新城 / 珠江公园）新地图与多地图切换（已完成）
- [x] 新建 `src/maps/types.ts` 与 `src/maps/tianheNetwork.ts`：构建 64 路口、104 条双向道路（208 条有向边）的天河中心区路网（猎德大道快速路、金穗路、花城大道、马场路、临江大道等）
- [x] 改造 `src/network.ts`、`src/store.ts`、`src/simulation.ts`、`src/routeGeometry.ts`：支持运行期无刷新切换 `tianhe` / `organic` 地图、清理几何缓存并动态绑定焦点路口与事发路段
- [x] 新建 `src/maps/tianheModels.ts`：精雕珠江公园（快绿湖、湖心岛、跨湖拱桥、抱珠楼、积石飞泉、惜荫亭、同乐园）、猎德涌九桥水系、广发证券大厦、天河领展广场、广粤天地、马会家居与地铁 5 号线潭村站标识、猎德牌坊/梁氏宗祠及临江滨水防洪堤岸
- [x] 升级 `src/Ocean.tsx` 与 `src/City.tsx`：在天河地图模式南岸渲染珠江水系、珠江夜游游船与对岸广州塔远景剪影，支持水体高光材质与动态视角预设
- [x] 更新 `src/TrafficMap2D.tsx`、`src/AllTrajectoriesView.tsx`、`src/demoScenePresets.ts`、`src/roadNarrator.ts`、`src/App.tsx`、`src/main.tsx`：实现全图联动、绿地水系底图叠加及顶部「广州天河中心区 / 经典滨海岛城」一键切换
- [x] 新增 `src/tianheMap.test.ts` 并通过 `10.40.12.22` 生产构建（4.05s）、16 个测试文件 136 项单测与全场景浏览器验收
- [x] **Git 阶段保存**：提交 Phase 7 里程碑快照并同步 `.git` 至 `10.40.12.22`

### Phase 8：广州珠江新城 CBD 90 路口宏大新地图 + 4K 动态阴影 + 统一都会地平线（已完成）
- [x] 100% 保留原有 `organic`（经典滨海岛城）地图作为双地图切换项；移除此前珠江公园方案（`src/maps/tianhe*`），改为 `src/maps/zhujiangNetwork.ts`（**90 路口、154 条双向道路 / 308 条有向边**，`540m × 400m` 宏大高密 CBD 路网，含华夏路、花城大道、花城广场 80m 中轴及临江/广州大道）
- [x] 新建 `src/maps/cbdGeometries.ts` 与 `src/maps/zhujiangModels.ts`：定制 **西塔 IFC 弧面鲁洛三角形摩天塔（带斜交网格外骨骼）**、**东塔 CTF / K11 四阶退台晶面塔**、**广州图书馆叠书悬挑体量**、**第二少年宫与高德置地波浪屋顶**、**广州海关列柱殿堂**、**花城汇菱形晶体天窗**、**四片中轴镜面水池**及 **分枝树干 + 七簇多面体树冠**
- [x] 升级 `src/Ocean.tsx`：在珠江新城模式下取消海洋与海陆半拼割裂，改为 360° 统一建筑都会基底与远距平滑雾效
- [x] 升级 `src/City.tsx` 阴影系统：引入视口跟踪 `4096×4096` 阴影贴图与世界空间像素对齐（Texel-Snapped）动态裁剪框，大幅消除阴影锯齿与泳动闪烁
- [x] 新增 `src/zhujiangMap.test.ts` 并通过 `10.40.12.22` 生产构建（4.10s）、16 个测试文件 136 项单测与全视口实机浏览器 0 报错验收
- [x] **Git 阶段保存**：提交 Phase 8 里程碑快照并同步 `.git` 至 `10.40.12.22`

### Phase 8.1：1:1 实景矢量化 SVG 蓝图与非规则珠江新城路网重构（已完成）
- [x] **1:1 高精矢量化 SVG 地图**：输出 `docs/zhujiang-newtown-map.svg`（`1024×701` `viewBox`），精准还原西北 6 节点交通环岛、倾斜花城大道（地铁 3/5 号线 & APM 标注）、华夏路金色轴线、广东省天河中学绿地、广州海关内嵌路块、高德置地广场紫粉商圈及“双喇叭花束”不规则斜切花城广场中轴草坪、4 座倒影镜面水池与地标标注
- [x] **SVG 同源路网与地标引擎 (`src/maps/zhujiangTrace.ts` / `zhujiangNetwork.ts` / `zhujiangModels.ts`)**：用同一份像素描图坐标 `pxToWorld(px, py)` 驱动 **82 路口、134 条双向道路 / 268 条有向边** 仿真路网；零段间重叠、全图连通；精确落位西北环岛中心绿化岛、10 块梯形/菱形绿地草坪、4 座水池、3 座水晶采光天窗，以及西塔 IFC、东塔 CTF/K11、广州图书馆、第二少年宫、广州海关与天河中学操场
- [x] **2D 底图与 3D 机位精调**：`TrafficMap2D.tsx` & `style.css` 渲染金色华夏路/花城大道主干道及花城广场多块绿地水池底图；调整 `花城广场近景` (`[160, 44, 178] -> [152, 18, -15]`) 与 `俯视路网` (`[8, 600, 14]`) 机位消除楼宇遮挡，全量保持 `organic`（`49` 路口 / `81` 双向道）100% 完好
- [x] **Git 阶段保存**：提交 Phase 8.1 快照并同步至 `10.40.12.22`

### Phase 8.2：多路段联合封路 / 预警限流走廊与高辨识 2D/3D 路障视觉（已完成）
- [x] **多路段联动封控与限流定义 (`src/maps/types.ts` / `zhujiangNetwork.ts` / `network.ts`)**：扩展 `closureCorridorRoads` 与 `warningCorridorRoads`；珠江新城一次封控覆盖 **5 段双向主干道（10 条有向车道，贯穿花城大道与西塔 IFC 段）** 且保持全图 82 路口 100% 连通，经典滨海岛城一次封控覆盖 **3 段双向中心干道（6 条有向车道）**；限流预警同步扩展至周边多段主干走廊
- [x] **演示预设与聚焦联动 (`src/demoScenePresets.ts`)**：`⛔ 封路处置` 与 `⚠ 预警限流` 自动注入对应整条走廊并调用 `focusCorridor(...)` 框选全走廊机位，不再只封单条单向边
- [x] **高辨识 3D / 2D 路障与纯 DOM 投影浮标 (`src/City.tsx` / `TrafficMap2D.tsx` / `style.css` / `EventPanel.tsx`)**：3D 路面升级高对比红白斜纹 / 琥珀警戒纹理、带反光锥筒的三段式重型路障、高频脉冲警示球与 5.4m 红色垂直信标光柱、以及高位禁行/警示门架；将事发汇总浮标改造成零 React 19 卸载竞态的纯 DOM 屏幕投影卡片；2D 路网图增加脉冲红晕廊道与居中 `✕` / `!` 路障标牌；事件面板新增“双向同时生效”开关与“⛔ 一键封控主干走廊 / 解除全部事件”
- [x] **Git 阶段保存**：提交 Phase 8.2 快照并同步至 `10.40.12.22`

### Phase 8.3：公园防闪烁清理、车辆轨迹与超薄透明浮标、花城广场深化与 360° 广州外围城景（已完成）
- [x] **消除公园压路与共面闪烁 (`src/maps/zhujiangTrace.ts` / `zhujiangNetwork.ts` / `zhujiangModels.ts`)**：收紧 10 块描图绿地轮廓使其全部净距路面 `> 4.9m`，移除跨越花城大道的重叠铺装并把天河中学绿地严格收束在北校区内；按铺装 (`0.52m`/`0.56m`) → 草坪 (`0.62m`) → 水池 (`0.72m`) 严格错层，零 Z-Fighting 闪烁
- [x] **花城广场 & 环岛景观深度充实 (`src/maps/zhujiangModels.ts`)**：4 座镜面水池增设阶梯喷泉涌泉柱与亲水木栈道/栏杆，绿地加密多色调热带乔木与黄花风铃木/异木棉花树、花坛花带、休闲木长椅、地灯桩与弧形玻璃拱廊、雕塑图腾；西北环岛同步配建多层喷泉与八向荫树
- [x] **点击车辆轨迹 + 超轻量透明浮标 (`src/City.tsx` / `style.css`)**：车身/车窗/顶饰统一可点选；轨迹丝带增宽抬升至 `0.78m` 并在 `NormalBlending` 下呈现深青描边+亮青波纹+4 颗流光指示粒子+终点棱锥；移除阻塞车体的大尺寸浮卡，改用投影在车顶上方 `24px` 处的超紧凑半透明毛玻璃微胶囊（`.hud-vehicle-chip`，`rgba(10,22,36,0.28)` + 引线）
- [x] **360° 广州外围都会环境 (`src/Ocean.tsx`)**：补齐外延干道、梯级城市建筑群、东侧珠江公园绿带、南侧临江带状公园、珠江水系、猎德/广州大桥与南岸广州塔（含发光腰环与航标灯），并修正外围地面着色器线性色空间保证日夜融合自然
- [x] **Git 阶段保存**：提交 Phase 8.3 快照并同步至 `10.40.12.22`

### Phase 8.4：车辆轨迹非线性生长/淡出动画、浮标弹簧动效与点击空白关闭（已完成）
- [x] **恢复轨迹非线性生长与平滑淡出 (`src/City.tsx`)**：移除遮挡进度的静态全长 `<Line>`，将亮青内芯与彗星光头（`tipGlow`）直接融进 `RIBBON_FRAGMENT` 着色器；起点从 `uProgress = 0` 触发 `0.85s easeOutExpo` 非线性前向生长并逐一解锁行进流光粒子，取消选中时保留状态 `340ms` 执行非线性 `easeInQuad` 淡出与准星收缩
- [x] **车顶半透明微浮标非线性进出场 (`src/City.tsx` / `src/style.css`)**：将 `.hud-vehicle-chip` 拆分为外层 3D 实时投影定位容器与内层 `.hud-vehicle-chip-inner`，通过 `@keyframes vehicleChipIn`（`0.38s` 弹性过冲曲线）与 `.is-closing` `@keyframes vehicleChipOut`（`0.26s` 加速收起曲线）实现丝滑进出场且全程跟随车顶上方
- [x] **点击别处智能关闭（含防拖拽误触） (`src/City.tsx`)**：在 `stageRef` 记录 `pointerDown` 坐标并在 `<Canvas onPointerMissed>`、`RoadHitTargets` 与 `JunctionMarkers` 中区分拖拽（`> 6px`）与有效点击——拖拽旋转视角保留选中车辆，点击路面、公园、建筑、水系或天空即刻平滑关闭车辆浮标与轨迹
- [x] **Git 阶段保存**：提交 Phase 8.4 快照并同步至 `10.40.12.22`

### Phase 8.5：走廊试点恢复与自动运行、CBD 车流加密、外围零穿模道路衔接、空地填充、柔化公园边界与半透明实线轨迹（已完成）
- [x] **修复 `🔬 走廊试点` / `📈 回堵预测` 在珠江新城下崩溃与空白 (`src/network.ts` / `networkImport.ts` / `corridorPilot.ts` / `corridorForecastRun.ts` / `pairedSceneReplay.ts` / `store.ts` / `demoScenePresets.ts` / `CorridorPilotPanel.tsx` / `CorridorForecastPanel.tsx` / `App.tsx`)**：导出不可变 `organicNetworkSnapshot` 与 `withOrganicNetwork()` 彻底解耦 `organic-corridor-v1` 与全局当前地图状态；新增 `labTarget`/`labTargetNonce` 状态并在展开/点击 `🔬 走廊试点` 与 `📈 回堵预测` 时自动触发后台仿真展示（兼容 React StrictMode 双挂载），同时为 `<ResearchLab>` 补充错误边界保护
- [x] **加密珠江新城 CBD 车流密度与实例化池 (`src/simulation.ts` / `src/City.tsx`)**：仅对 `zhujiang` 缩短发车基准间隔（日常 `0.26s` / 高峰 `0.12s`）并提升在途上限（`inFlightCap = 460`、`maxCars = 520`），`City.tsx` `Traffic` 同步扩容至 `640` 车、`2560` 车轮、`1280` 灯光；`organic` 逻辑保持 100% 不变
- [x] **外围道路精准衔接与全面防穿模 (`src/Ocean.tsx`)**：`ZhujiangMetropolisContext` 直接读取 `zhujiangDefinition` 边界路口坐标与切线方向外延道路、按道路中心线与桥梁精准切分绿带，并在生成外围建筑与树木前对所有外延道路、桥梁、绿带、广州塔广场及相邻建筑做严格碰撞净距校验，消除穿模与错位
- [x] **内部空置地块精细填充 (`src/maps/zhujiangModels.ts`)**：提升默认商业地块暖石材基底（`#b2b1a3`），为斜切窄小地块增加多级安全缩尺与双翼副楼排布，并为无法落楼的零碎空地自动铺设口袋公园草坪、玻璃地铁出入口亭、花坛、木棚架、长椅与林荫乔木（严格保持 `buildingFootprints > 7.8m` 净距）
- [x] **柔化公园绿地与灰白铺装交界 (`src/proceduralTextures.ts` / `src/City.tsx` / `src/maps/zhujiangModels.ts`)**：新增 `createGrassTexture()` 草坪微肌理与 `createPaverTexture()` 花岗岩砖缝贴图；`SurfaceBatch` 基于世界 XZ 坐标平铺 UV，为 `grass` 添加柔和倒角坡面（`bevelSize = 0.28m`）并混入苔石渐变色，花城广场绿地适当降至 `0.57m`、镶嵌砂岩压顶石缘并沿边界有机点缀低矮花灌木
- [x] **半透明贴地实线车辆轨迹 (`src/City.tsx`)**：彻底移除 `GrowingGpuRibbon` 上的 4 颗流光球点（`beadRef`），加宽并贴合路面（`halfWidth = 1.65m, y = 0.285m`）配合 `polygonOffset` 渲染平滑柔边的半透明青色实线光带，保留 `easeOutExpo` 非线性前向生长与点击空白平滑淡出
- [x] **新增单测并全量通过构建/回归/浏览器验收 (`src/zhujiangMap.test.ts`)**：验证在 `zhujiang` 激活状态下走廊试点与高密车流运行正常，`npm test` 全部 **16 文件 138 项通过**，浏览器实景截图检查 0 报错
- [x] **Git 阶段保存**：提交 Phase 8.5 快照并同步至 `10.40.12.22`

### Phase 9：稳定阴影、全矢量实验图与 HTML 遥测表、首次必中选车实线轨迹、区块倒角及昼夜协调交互工作台（已完成）
- [x] **消除切换演示模式时的阴影闪烁与不自然移位 (`src/City.tsx` / `src/demoScenePresets.ts`)**：`Lighting` 中锁定正交阴影框中心于 `(0, 0, 0)` 与固定地图覆盖半径（珠江 `320m` / 岛城 `210m`），改为对单位太阳方向向量平滑差值，消除切换镜头/模式时的阴影斜移与泳动闪烁；`peak`/`closure`/`incident` 演示保留当前昼夜时刻，避免光照突跳
- [x] **修复车辆点击未触发与鲜明贴地半透明实线轨迹 (`src/City.tsx`)**：下压 `RoadHitTargets`（`y = 0.225, h = 0.03`）并为每台在途车辆建立隐形加宽碰撞盒代理（`hitProxyRef`），确保俯视/全景一击即中；`buildRibbonGeometry` 分段加密点集并抬升至 `y = 0.40m`（启用 `polygonOffset`），由 `closestRouteFraction` 计算当前车辆进度 `uCarU`，仅用纯着色器渲染高亮半透明青色实线光带向前线性平滑生长（零流光点球）
- [x] **走廊试点与 20 秒回堵预测升级为高清矢量 SVG + 交互式 HTML 表格 (`src/CorridorPilotPanel.tsx` / `src/CorridorForecastPanel.tsx` / `src/style.css`)**：彻底替换模糊低分位图 `<canvas>` 为自适应矢量 `<svg class="corridor-svg">` 与 `<svg class="forecast-svg">`，补充可点击 `.corridor-node-card` 路口遥测卡片及带进度对比条的 `.html-metric-table`
- [x] **城市街区、路缘与公园水系建筑级倒角 (`src/geometry.ts` / `src/maps/zhujiangModels.ts` / `src/cityModels.ts` / `src/City.tsx`)**：新增 `chamferPolygon()`（二次贝塞尔内切圆角，不侵占路网净距）应用于珠江新城/岛城地坪、花城广场草坪与镜面水池，并在 `SurfaceBatch` 中为 `paving` 与 `grass` 添加顶缘微倒角
- [x] **昼夜随动工作台配色重构 & 全链路外围-三维双向联动 (`src/store.ts` / `src/App.tsx` / `src/DemoScenes.tsx` / `src/EventPanel.tsx` / `src/VehicleInspection.tsx` / `src/TrafficTrend.tsx` / `src/style.css`)**：随城市时刻无缝切换浅雾瓷日景/暮色琥珀/深夜海岸玻璃三套和谐主题；整合顶部精简导航与地图切换器，拆分为不遮挡天际线的左上角轻量时钟胶囊（`.city-hud-top-left`）与底部居中单行操作坞（`.city-hud-bottom-dock`）；外围所有演示按钮、KPI 指标卡、路径规划、路口定位、车辆队列与事件时间线均双向联动三维运镜与地面同心定位光环（`MapFocusBeacon` / `.is-synced-flash`）
- [x] **单测、远端构建与浏览器实景验收**：新增 `chamferPolygon` 与 `focusNodeIn3D`/`focusRoadIn3D` 单测（`npm test` 全部 16 文件 **139 项全绿**，`npm run build` 4.12s 通过），浏览器覆盖日景/暮色/夜景/封路/倒角俯视/直点车辆轨迹/`🔬 走廊试点` 与 `📈 回堵预测` SVG，0 报错通过
- [x] **Git 阶段保存**：提交 Phase 9 快照并安全同步 `.git` 至 `10.40.12.22`

### Phase 10：消除视角旋转黑框闪烁、深浅模式显式切换、下拉框/Hover 质感重构与实验室卡片统一（已完成）
- [x] **消除珠江新城视角旋转黑框闪烁 (`src/geometry.ts` / `src/maps/zhujiangModels.ts` / `src/City.tsx` / `src/cityModels.test.ts`)**：在 `chamferPolygon()` 前后置阶段剔除共线与极近重复顶点；收缩地块内衬 `depth` 至 `0.10m` 消除底部重合；在 `SurfaceBatch` 挤出铺装几何体上清洗并单位化零法线（彻底阻断 PBR shader 产生 `NaN` 经 `HalfFloatType + UnrealBloomPass` 扩散成黑框），新增 [cityModels.test.ts](file:///Users/zcy666/develops/finger_seg_dist/Cityverse/src/cityModels.test.ts) 验证双图所有地坪法线与坐标 100% 合法非零
- [x] **显式浅色 / 深色 / 随昼夜主题切换器 (`src/store.ts` / `src/App.tsx` / `src/TrafficTrend.tsx` / `src/style.css`)**：新增持久化 `uiTheme`（`'light' | 'dark' | 'auto'`，默认 `'light'`）与顶栏 `.theme-switcher` 胶囊切换器（`☀️ 浅色 / 🌙 深色 / 🌓 随昼夜`），并同步更新 `ECharts` 实时运行趋势图与全局 CSS 变量
- [x] **全页消除浅色模式残留暗色区块 (`src/style.css`)**：全面使用主题变量替换 `2D 路网`、`全城轨迹`、3D 悬浮卡片/封路标牌/投放横幅/全屏胶囊、`事件面板`/`播报`/`检查器` 及 `算法实验/回放/数据表格` 中的硬编码深色底色与文字
- [x] **全站下拉菜单现代化与双重箭头修复 (`src/style.css`)**：统一 `.clean-app select`（`display: block`、`appearance: none`、`::picker-icon { display: none }`、主题感知 `--select-chevron` 自定义箭头、单行高度与聚焦光环），彻底告别 2010 年代原生样式
- [x] **统一走廊试点与 20 秒预测玻璃卡片质感 (`src/CorridorPilotPanel.tsx` / `src/CorridorForecastPanel.tsx` / `src/style.css`)**：将 `.corridor-pilot` 与 `.corridor-forecast` 纳入 `.lab-card` 玻璃卡片体系，采用 `.file-upload-pill` + `.sr-only-file` 替代原生丑陋 `<input type="file">`，图例曲线变量同步适配浅色/深色对比度
- [x] **修复 `计算推荐路线` Hover 白字白底不可见问题 (`src/style.css`)**：提升 `.clean-app button.primary` / `:hover` / `:active` 特异性以覆盖通用按钮 hover，提供深浅主题皆高对比清晰可读的渐变悬停反馈
- [x] **远端构建、全量测试与浏览器实景验收**：`npm run build`（4.67s）与 `17/17` 测试文件（`140/140` 用例）全绿，Chrome 实景旋转珠江新城、Hover 主按钮、遍历 2D/全城轨迹/走廊试点/20s 预测与深浅主题切换全程 **0 报错 / 0 失败请求**
- [x] **Git 阶段保存**：提交 Phase 10 快照并安全同步 `.git` 至 `10.40.12.22`

### Phase 11：全站自定义毛玻璃下拉菜单、车辆完整规划轨迹与 GitHub 同步（已完成）
- [x] **全站自定义毛玻璃下拉菜单 (`src/FancySelect.tsx` / `src/style.css` & 全量 12 个组件)**：新建基于 `createPortal` 的 `<FancySelect>` 组件并 100% 替换全站全部原生 `<select>`（顶栏 `仿真速度`、3D HUD `昼夜模式`、侧栏 `起点/终点/切换路口`、`交通事件`、`2D 路网`、走廊试点/20s 预测及实验室各对照面板）；支持自动上下翻转、宽列表内嵌实时搜索过滤、键盘导航（`↑/↓/Enter/Esc`）以及浅色/暮色/深色毛玻璃弹层自适应
- [x] **修复点击车辆仅显示已驶过轨迹 (`src/City.tsx` / `src/TrafficMap2D.tsx` / `src/VehicleInspection.tsx` / `src/style.css`)**：修复 `GrowingGpuRibbon` 中 `<shaderMaterial uniforms={...}>` 因 Three.js 构造克隆导致 `uProgress` 永远冻结在初始 `carU` 的隐蔽 Bug，改为通过 `matRef.current.uniforms` 直接更新并从 `0 -> 1` 平滑扫过全路径；以已过段柔和天空蓝 (`vUv.x < uCarU`) + 前方待驶完整规划段亮青脉冲流光 (`vUv.x >= uCarU`) + 起终点双 `WaypointPin` + `2D 路网` 虚线轨迹（`.vehicle-planned-route`）+ 侧栏完整路口链（`.vehicle-route-chain`）呈现全流程路线；在 [cityModels.test.ts](file:///Users/zcy666/develops/finger_seg_dist/Cityverse/src/cityModels.test.ts) 增加在途车辆完整规划折线单测
- [x] **推送小组 GitHub 仓库**：提交 Phase 11 快照并推送至 `https://github.com/RuoYu121/Cityverse` (`origin/main`)，同步最新 `.git` 至 `10.40.12.22`
