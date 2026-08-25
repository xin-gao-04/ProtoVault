# JOSim Gateway + AFSIM 风格综合示例

这是一个可以直接用 ProtoVault 打开、查看并生成工程的完整工作区。它同时包含：

- JOSim 的 `$Ping`、`$RTRun`、`$RTStop` 三个真实控制消息布局；
- 17 个公开、虚构的 AFSIM 风格 DataContract；
- 空中实体、雷达、武器、地面目标、航迹、交战和毁伤评估的闭环样例；
- 6 个预先建立的 ZMQ C 客户端库 Profile；
- 1 个 JOSim Gateway Profile；
- 从项目发布/订阅选择自动派生的网络地图。

> AFSIM 风格部分只借鉴公开的“平台由运动、传感器、武器等组件构成”的建模思路，
> 不是 AFSIM 输入文件格式，也不声明与任何 AFSIM 版本二进制兼容。所有数值均为测试用途的虚构数据。

## 在界面中验证

1. 将本目录作为 ProtoVault 工作区打开。
2. 进入 **Topic 工程 → DataContract**。界面会显示 20 个已批准 Topic：3 个 JOSim Topic 和 17 个 AFSIM 风格 Topic。
3. 在协议树搜索 `WeaponLaunchCommand`、`AirEntityState` 或 `GroundTargetState`。类型说明和每个字段的中文注释会直接显示在编辑器中。
4. 进入 **C 客户端库**，依次选择 6 个现成 Profile。每个 Profile 已配置好发布与订阅 DataContract，无需再手工绘制网络。
5. 对任一 Profile 运行 **预检查**，然后点击 **生成 C 客户端库**。默认会生成 C90 风格 API、CMake 工程、ZMQ/Mock 适配器和缓存测试。
6. 进入 **网络地图**，查看由这些 Profile 自动派生的 7 个项目参与者和完整闭环数据流。
7. 进入 **项目生成** 可继续测试 JOSim Gateway。设置本机 JOSim root 后运行预检查并生成 CMake 工程。

## 预建项目角色

| Profile | 主要职责 | 主要输出 Topic |
| --- | --- | --- |
| AFSIM Scenario and C2 Controller | 场景时钟、配置、航路控制、目标分配和发射授权 | `afsim/scenario/control`、`afsim/config/*`、`afsim/command/*` |
| AFSIM Air Entity and Sensor Model | 空中运动、机载雷达、库存管理 | `afsim/state/air-entity`、`afsim/state/weapon-inventory`、`afsim/sensor/detection` |
| AFSIM Ground Target Model | 固定/机动地面目标真值与能力状态 | `afsim/state/ground-target` |
| AFSIM Multi Domain Track Processor | 多源量测相关、融合与航迹维护 | `afsim/track/state` |
| AFSIM Weapon and Engagement Model | 武器飞行、制导、交会与交战结算 | `afsim/state/weapon-flyout`、`afsim/event/engagement-result` |
| AFSIM Damage Assessment Model | 融合交战结果和目标状态形成毁伤判断 | `afsim/assessment/damage` |

所有 C 客户端默认连接外部 ZMQ XPUB/XSUB 代理：发布端点为
`tcp://127.0.0.1:5601`，订阅端点为 `tcp://127.0.0.1:5602`。业务层只需调用生成的
`set_*` 写入待发布结构体、调用 `get_*` 读取最近缓存；后台线程负责定时发布、订阅、
Wire 校验和缓存时效。构建时也可选择 Mock 传输进行不依赖 ZMQ 的回归测试。

## 示例数据

[`scenario/afsim_demo_parameters.json`](scenario/afsim_demo_parameters.json) 为每个 AFSIM 风格 Topic 提供了一条相互关联的消息样例，构成如下时间线：

1. 场景控制器下发空中实体、雷达、武器和地面目标配置。
2. 空中模型输出实体状态、库存和雷达量测。
3. 航迹处理项目输出确认航迹。
4. 指挥控制项目发布目标分配与武器发射命令。
5. 武器模型输出飞行状态和交战结果。
6. 毁伤评估项目输出目标健康度与能力损失。

生成文件采用原子替换；JOSim Gateway 的 `processor/user` 目录会在重复生成时保留用户处理逻辑。
