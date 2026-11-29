# AUD-33 精细化车辆调度 · 第一批

状态：实际源码提交，待独立CI。沿用季度引擎、原代表日调度策略及生命周期约束；新增独立只读分钟级排班预演，不改变现行赛制或正式结算。AUD-33仍开放。

- 只使用已启用 dispatchPolicy 赛季当前本组车辆，原生命周期保养/事故停运约束在副本中计算。使用教学驾驶员编号（非真实身份），按季度内相对日1–92和0–1440分钟排班。
- 同车同日多班次、不同业务和线路；车型座位数、运营日数、班次上限和行驶/周转时长来自现有快照。已配置线路检查当日已知端点衔接；暂不支持空驶调位、跨日真实地理位置。
- 车/司机/充电枪时间冲突、司机日班次跨度、保养窗口、充电功率与开放时段、连续跨日SOC和储备、季度充电预算。
- 柴油、汽油、纯电独立计算，便民快巴独立座位班次与里程；纯电购电支出与行驶电耗分开，不把座位供给当收入。没有实际财务分录，不与现有季度账重复入账。期初SOC未填写时按教学满电假设，不是实测值。
- 最多3000项活动；仅本人凭证，禁止传入其他企业车辆或主持人操作。CLI仅用于已停止赛局的可信本机。后续接入正式经营工作台、版本绑定审批及实际季度供给/成本口径，需进一步验证代表日与明细排班如何衔接，不能直接相加。

## 运行

    node tools/minute-dispatch-v5.js /private/game options
    node tools/minute-dispatch-v5.js /private/game evaluate /private/plan.json

先在本机环境变量 DAYUN_MEMBER_TOKEN 设置本人凭证（不要提交或在命令行传入）。通过 options 获取本组车辆、教学司机、业务线路、季度及草稿版本。evaluate 输入 expectedPeriod、revision、activities 和可选 initialSocKwh。活动 kind 为 trip（driverId/businessId/routeId/direction）、charge（connector/energyKwh）或 maintenance，均带 id/vehicleId/day/startMinute/endMinute。

新增4项专项待CI：同车多班、三动力成本口径、快巴容量、SOC跨日、充电冲突、司机工时、权限、维修及原状态保护。真实司机身份、正式配置界面、真实充电流水及主季度融合仍未完成。
