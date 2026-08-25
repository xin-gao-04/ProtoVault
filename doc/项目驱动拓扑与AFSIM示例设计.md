# ProtoVault 项目驱动拓扑与 AFSIM 风格示例设计

## 1. 设计结论

ProtoVault 的主操作顺序调整为：

```text
C++ Header / Protocol IR
        ↓
DataContract
        ↓
Project Profile 中选择 publish / receive
        ↓
自动生成项目拓扑、数据流、吞吐和完整性诊断
```

网络地图不再是配置入口。它是 DataContract 与项目 Profile 的只读解释结果。

这解决了原流程中的循环依赖：用户不再需要为了生成项目，先手工创建节点和链路；也不需要在项目选择完 Topic 后，再去网络地图重复维护一遍相同事实。

## 2. 各层唯一事实源

| 层级 | 回答的问题 | 唯一事实源 |
| --- | --- | --- |
| Protocol IR | 内存里是什么 | Header、Struct、Enum、Pack、字段布局 |
| DataContract | 传什么 | 业务名称、代码名称、版本、Topic、Struct、周期、TTL、Wire Format |
| Project Profile | 谁发布、谁订阅 | C Client/JOSim Profile 的 Topic Selection 与 Direction |
| Project Topology | 系统如何连接 | 从前面三层实时派生，不能直接编辑 |

旧工作区中的 `nodes / links / bindings` 仍然保留在文件和后端 API 中，用于兼容历史数据、报告和迁移，但当前网络地图主界面不再把它们暴露为人工配置步骤。

## 3. 自动拓扑算法

### 3.1 项目参与者

每个生成 Profile 自动映射为一个项目节点：

- JOSim Gateway Profile → `josim-gateway` 参与者。
- C Client Library Profile → `c-client` 参与者。
- Profile 名称成为显示名称。
- CMake `projectName` 成为运行项目身份。
- Profile 的 Transport 和 Endpoint 成为网络属性。
- Topic Selection 中的 Direction 被拆成发布集合与订阅集合。

项目不再依赖用户提前创建“网络节点”。

### 3.2 数据流

对每个 DataContract：

1. 找出所有选择 `publish` 或 `both` 的项目。
2. 找出所有选择 `receive` 或 `both` 的项目。
3. 对发布者与订阅者做组合，生成端到端 Flow。
4. 从绑定 Struct 的 `sizeof` 和 `publicationPeriodMs` 估算单路流量：

```text
estimatedBandwidthBps = payloadSize × 1000 / publicationPeriodMs
```

5. 如果两端 Transport 不一致，保留数据流并生成“需要桥接适配器”诊断。

### 3.3 完整性诊断

自动检查：

- 项目为空。
- DataContract 有订阅者但没有发布者。
- DataContract 有发布者但没有订阅者。
- 发布项目和订阅项目使用不同 Transport。

这些诊断的修复入口是项目配置，而不是网络地图。

## 4. 简化后的 DataContract 编辑

### 4.1 主界面保留内容

| 内容 | 原因 |
| --- | --- |
| 契约名称 | 面向人阅读 |
| 代码名称 | 生成稳定的 `set_* / get_*` API |
| Topic 路径 | 总线身份 |
| 负责人 | 评审责任 |
| 版本 | 不可变演进 |
| Struct | 载荷和 ABI Schema |
| 发布周期 | 生成库的周期发布行为 |
| 缓存有效期 | `get_*` 的 stale 判断 |
| 数据保护 | raw struct 或带 Schema Hash 的校验帧 |
| 备注 | 业务边界和评审说明 |

### 4.2 暂时退出主流程的内容

以下内容继续由存储模型兼容，但暂不在主编辑界面展示：

- compatibility 细分策略。
- unit system、coordinate frame、time semantics。
- Topic prefix matching。
- queue depth 和 overflow policy。
- 手工选择 supersedes。

新契约采用安全默认值：精确 Topic、最新值缓存、队列深度 1、ProtoVault Framed v1。新版本通过“复制为新版本”自动提升 minor version、生成不冲突的 Topic 路径，并设置 supersedes。

### 4.3 操作流

```mermaid
stateDiagram-v2
  [*] --> draft: 创建 DataContract
  draft --> draft: 保存草稿
  draft --> review: 提交评审
  review --> draft: 退回修改
  review --> approved: 批准并开放给项目
  approved --> deprecated: 废止
  approved --> draft: 复制为新版本
```

状态不再通过下拉框直接修改，用户只看到当前阶段允许执行的动作。

## 5. AFSIM 风格示例依据

公开 AFSIM 技术概述把仿真参与者描述为 platform，并说明 platform 由 movement、sensor、communication、weapon 和 processing 等组件组成；平台信息包括 measurements、tracks、tasks 等。DCS 的公开介绍同样强调 AFSIM 的 component-based architecture 以及 mover、sensor、communication 和 processor 等模块化能力。

本示例只采用这些公开的高层建模概念，不复制非公开模型，不声称与任何 AFSIM 版本的输入语法或二进制结构兼容。

公开参考：

- [AFSIM Overview and Technical Reference, public-release attachment](https://imlive.s3.amazonaws.com/Federal%20Government/ID156700649043486100007468415908987547373/Attachment_1_-_AFSIM.pdf)
- [DCS AFSIM public overview](https://dcscorp.com/home/what-we-do/afsim/)

## 6. 示例数据模型

示例 Header 位于 `examples/josim-gateway-workspace/headers/afsim/model_contracts.hpp`。

| Struct | 建模角色 | 主要参数 |
| --- | --- | --- |
| `ScenarioControl` | 仿真推进控制 | simulation time、end time、time scale、seed、state |
| `AirMoverConfig` | fixed-wing mover 配置 | min/max/cruise speed、altitude、climb/descent、turn rate、g limit |
| `AirEntityConfig` | 空中实体实例配置 | identity、side、category、initial state、fuel、signature、subsystem switches |
| `RadarSensorConfig` | 简化 sensor 配置 | frame time、range、FOV、beamwidth、detection/false-alarm probability |
| `WeaponConfig` | 武器类型配置 | category、guidance、kinematics、warhead、seeker、nominal hit probability |
| `GroundTargetConfig` | 地面目标实例配置 | identity、position、mobility、armor、signature、mission value |
| `PlatformCommand` | 平台控制输入 | desired heading、speed、altitude、effective time |
| `TargetAssignmentCommand` | 指挥决策输入 | engagement、shooter、target、weapon、priority、authorization |
| `WeaponLaunchCommand` | 发射命令输入 | shooter、track、weapon、launch time、target snapshot |
| `AirEntityState` | 空中实体真值输出 | LLA、NED velocity、attitude、fuel、side、damage、operational state |
| `GroundTargetState` | 地面目标真值输出 | position、health、damage、mobility/sensor/weapon/communication availability |
| `WeaponInventoryState` | 平台武器库存输出 | stations、loaded/ready quantity、next ready time、master arm |
| `SensorDetection` | sensor measurement | range、angles、radial velocity、SNR、classification、side estimate |
| `TrackState` | processor 输出 | position、velocity、covariance、identity confidence、track quality |
| `WeaponFlyoutState` | 武器飞行输出 | position、velocity、time-to-go、guidance、seeker lock、state |
| `EngagementResult` | 交战结算事件 | shooter、target、weapon、closest approach、Pk、hit、estimated damage |
| `DamageAssessment` | 毁伤评估输出 | health、confidence、damage、mobility/firepower/sensor/communication kill |

`scenario/afsim_demo_parameters.json` 提供一组虚构、公开、可直接阅读的参数值。它用于说明数据契约，不是 AFSIM 输入文件。

## 7. 示例项目与自动流向

### AFSIM Scenario and C2 Controller

发布：

- Scenario Control，以及空中、雷达、武器和地面目标配置
- Platform Command、Target Assignment Command 和 Weapon Launch Command

订阅：

- Air Entity State、Ground Target State 和 Weapon Inventory State
- Sensor Detection、Track State 和 Weapon Flyout State
- Engagement Result 与 Damage Assessment

### AFSIM Air Entity and Sensor Model

订阅场景、空中/雷达/武器配置和指挥命令，发布 Air Entity State、Weapon Inventory State 与 Sensor Detection。

### AFSIM Ground Target Model

订阅场景与 Ground Target Config，发布 Ground Target State。

### AFSIM Multi Domain Track Processor

订阅空中实体、地面目标状态与 Sensor Detection，发布 Track State。

### AFSIM Weapon and Engagement Model

订阅场景、武器配置、目标分配、发射命令、实体状态与航迹，发布 Weapon Flyout State 与 Engagement Result。

### AFSIM Damage Assessment Model

订阅实体状态与 Engagement Result，发布 Damage Assessment。

由此自动形成 31 条端到端 Flow。核心闭环为：

```text
Scenario/C2 Controller → 配置与命令 → Air / Ground / Weapon Models
Air Entity Model → Air Entity State + Sensor Detection → Track Processor
Ground Target Model → Ground Target State → Track Processor
Track Processor → Track State → Scenario/C2 + Weapon Model
Scenario/C2 Controller → Target Assignment + Weapon Launch → Weapon Model
Weapon Model → Weapon Flyout + Engagement Result → Controller + Assessment
Damage Assessment Model → Damage Assessment → Scenario/C2 Controller
```

六个 C Client Profile 使用统一的 ZMQ XPUB/XSUB 代理端点。代理本身是部署基础设施，不在本次生成库中创建。

## 8. 当前限制

- C 客户端仍以 latest-value cache 为主；事件 Topic 已配置 `drop-oldest` 队列策略，但业务层历史查询和批量拉取仍需后续扩展。
- 一个 Profile 当前只有一组 PUB/SUB Endpoint；多总线项目需要多实例或未来的 endpoint group。
- 自动拓扑表达的是逻辑发布订阅关系，不等价于物理交换机、网卡、VLAN 或链路路由。
- AFSIM 示例是概念映射，不是 AFSIM importer/exporter。
- 旧手工网络事实尚未从存储结构删除，待迁移工具和兼容周期完成后再清理。

## 9. 验收标准

- 左侧导航中 DataContract/项目入口位于网络地图之前。
- 不创建手工网络节点，也能从多个 Profile 生成项目拓扑。
- 修改 Profile 的 publish/receive 后，重新扫描即可改变拓扑。
- 网络地图没有节点、链路和绑定的编辑表单。
- 缺失发布者、缺失订阅者和跨 Transport 会出现诊断。
- DataContract 主表单不再暴露低频高级字段。
- 生命周期通过操作按钮推进。
- 示例工作区能扫描 17 个 AFSIM 风格 Struct、20 个 DataContract、7 个项目参与者和 31 条自动 Flow。
- 17 个 AFSIM 风格 Topic 都有完整样例消息，样例字段与 DataContract 绑定 Struct 自动校验一致。
- 六个预建 C Client Profile 都能通过预检查；控制器工程能够生成并用 Mock 传输完成 CMake 构建与测试。
