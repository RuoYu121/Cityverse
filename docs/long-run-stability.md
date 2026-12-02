# 长时间运行稳定性（CV-24、CV-25、CV-26）

日期：2026 年 12 月 2 日。对应一周计划的车辆无限增长修正与昼夜潮汐联动。

## 问题与定量依据

交互运行默认不设需求终点（`demandUntil=Infinity`），发车间隔固定 0.75 秒，而路网完成率略低于到车率，因此在途车辆单调上涨。一次 30 分钟独立运行的实测：在途 600s/154 辆、1200s/199 辆、1800s/231 辆，平均等待由 67.2 秒升至 78.7 秒，部分道路停满、形同停车场。按 80 辆/分钟到车率折算，20 分钟净增 77 辆（约 3.9 辆/分钟），即完成率约 76 辆/分钟。准入处原有 `cars.length>=300` 硬上限，达到后在途不再增加，但新需求全部滞留 `pending` 无限堆积，`demands` 与 `completedTripTimes` 数组只增不减。

## 修正（in-flight-v1）

`src/simulation.ts` 新增 `DEMAND_BACKPRESSURE={version:'in-flight-v1',inFlight:240,retrySeconds:1,tripWindow:3600}`：

* **发车背压**：程序化发车（仅 `demandUntil=Infinity` 的交互分支）在 `cars.length+pending.length>=inFlightCap` 时暂缓，1 秒后重试；计划需求（`setDemandSchedule`）不背压，因其天然有界。`inFlightCap` 可按实验覆盖（如 `Infinity` 复现旧行为）。`backpressureHolds` 计数暂缓次数，便于观测。
* **行程滚动窗口**：`completedTripTimes` 超过 3600 条时移除最旧记录，仅影响长跑内存，P95 口径为最近窗口。
* `history`（120）与 `rerouteLog`（20）原本已有界，未改动。

效果：在途总量（车 + pending）收敛在 240 附近，到车率被动态压到完成率水平，不再出现 pending 堆积与"停车场"式锁死。

## 验收

* **前 10 分钟不变**：同种子（2026）、normal/adaptive，600 秒内逐样本 `count`/`completed`/`wait` 与 `inFlightCap=Infinity` 完全一致（背压在 600 秒内未触发）。见 `src/backpressure.test.ts`。
* **一小时收敛**：3600 秒运行中 `backpressureHolds>0`，在途总量不超过上限，`pending<40`，完成量持续增长，行程数组长度不超过 3600。
* 全量测试 124/124 通过，`npm run build` 通过。

复现命令：`npm run research:longrun`（输出无背压 vs 背压两条曲线在 600/1200/1800/3600s 的对照表）。

## 昼夜潮汐联动（CV-26）

`src/dayCycle.ts` 新增 `clockHourAt(elapsed)`（城市时钟换算）与 `tidalDemandMultiplier(hour)`：夜谷 0.35（23–6 点），早晚高峰 1.6（7 点、17 点整为峰，8 点/18 点为 1.3 下坡），平峰 1.0，分段线性插值，确定性无随机。

`Simulation.tidalDemand`（默认 false）开启后，程序化发车间隔 = 基础间隔 / 当前城市时间倍率：8 点起步的城市先经历早高峰加密、夜间变疏，配合 300 秒昼夜循环可在趋势图上看到完整日周期。设置在 `store.reset` 时随其他实验开关继承。潮汐开关只影响长跑观感与演示，边界实验请保持默认关闭，避免与既有基线混淆。

## 边界与后续

* 背压上限 240 为经验值（用户 30 分钟观测 231 辆附近起效，10 分钟观测 154 辆不受影响）；若路网或需求参数调整，用 `research:longrun` 重新核对。
* 背压会掩盖"需求高于供给"的真实拥堵信号，报告与演示中涉及供给不足结论时应说明该开关（当前无法在页面上直接看到 `backpressureHolds`，后续可加入路口诊断面板）。
* 潮汐需求的时段权重未经实测定标，属演示性质。

## 播报与演示场景（CV-27、CV-28，2026 年 12 月 2 日）

* **实时路况播报（CV-27，可选功能）。** `src/roadNarrator.ts` 从实时指标、最忙路口、事件、背压计数与改道日志生成模板化中文播报，`src/NarratorPanel.tsx` 在侧栏"实时路况播报"折叠区展示，默认关闭；可勾选每 30 秒自动生成或手动"立即播报"。仿真内核不引用该模块——删除 `roadNarrator.ts`、`NarratorPanel.tsx` 与 App 中的一处挂载即可整体移除。
* **一键演示场景（CV-28）。** 侧栏上方新增"演示模式 · 一键切换"栏，六个按钮一次点击完成全部配置（自包含预设，不依赖上次会话的开关状态）：日常运行（自适应 + 潮汐需求）、晚高峰（发车密度 ×3.6）、封路处置（12→13 封路 4 分钟）、预警限流（中央东路限速注入），以及两个跳转——走廊试点、回堵预测（自动展开算法实验并滚动到对应面板）。
* **测试**：`src/narratorScenes.test.ts` 覆盖播报生成、确定性、背压提示与四个场景的加载断言；全量 133/133 通过，构建通过。
