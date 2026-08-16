# AFSIM 风格场景数据说明

`afsim_demo_parameters.json` 是面向集成测试的公开虚构数据，不是 AFSIM 输入格式，也不是经验证的装备参数。
它的目标是让多个供应商可以围绕同一套 DataContract、Topic 和项目角色测试 ProtoVault 的生成结果。

## Topic 分组

| 分组 | Topic | 数据结构 | 负责输出的项目 |
| --- | --- | --- | --- |
| 场景 | `afsim/scenario/control` | `ScenarioControl` | Scenario and C2 Controller |
| 空中配置 | `afsim/config/air-mover` | `AirMoverConfig` | Scenario and C2 Controller |
| 空中配置 | `afsim/config/air-entity` | `AirEntityConfig` | Scenario and C2 Controller |
| 传感器配置 | `afsim/config/radar-sensor` | `RadarSensorConfig` | Scenario and C2 Controller |
| 武器配置 | `afsim/config/weapon` | `WeaponConfig` | Scenario and C2 Controller |
| 地面配置 | `afsim/config/ground-target` | `GroundTargetConfig` | Scenario and C2 Controller |
| 指挥命令 | `afsim/command/platform` | `PlatformCommand` | Scenario and C2 Controller |
| 指挥命令 | `afsim/command/target-assignment` | `TargetAssignmentCommand` | Scenario and C2 Controller |
| 指挥命令 | `afsim/command/weapon-launch` | `WeaponLaunchCommand` | Scenario and C2 Controller |
| 空中状态 | `afsim/state/air-entity` | `AirEntityState` | Air Entity and Sensor Model |
| 地面状态 | `afsim/state/ground-target` | `GroundTargetState` | Ground Target Model |
| 武器库存 | `afsim/state/weapon-inventory` | `WeaponInventoryState` | Air Entity and Sensor Model |
| 原始量测 | `afsim/sensor/detection` | `SensorDetection` | Air Entity and Sensor Model |
| 融合航迹 | `afsim/track/state` | `TrackState` | Multi Domain Track Processor |
| 武器飞行 | `afsim/state/weapon-flyout` | `WeaponFlyoutState` | Weapon and Engagement Model |
| 交战结果 | `afsim/event/engagement-result` | `EngagementResult` | Weapon and Engagement Model |
| 毁伤评估 | `afsim/assessment/damage` | `DamageAssessment` | Damage Assessment Model |

## 一致性约束

- `platform_id=3001` 始终表示示例空中实体 BLUE-01。
- `target_id/target_entity_id=4001` 始终表示示例地面雷达目标 RED-RADAR-01。
- `weapon_type_id=5001` 始终表示示例空地武器类型。
- `track_id=6001` 关联地面目标 4001。
- `engagement_id=7001` 贯穿目标分配、发射、武器飞行、交战结果和毁伤评估。
- `weapon_instance_id=8001` 表示交战 7001 中实际发射的武器实例。
- 所有长度、质量、速度采用 SI 单位；经纬度采用 WGS84 角度；时间采用场景仿真秒。

## 厂商接入方式

供应商不需要实现完整闭环，只需选择与自身模型对应的预建 Profile，生成 C 客户端库并实现模型计算：

- 发布侧调用生成的 `set_*`，运行时按 DataContract 周期发送最新结构体；
- 订阅侧调用生成的 `get_*`，从本地线程安全缓存读取最新结构体和接收时间；
- Topic 路径、Wire 格式、缓存 TTL 和队列策略由 DataContract 固化；
- 网络地图直接从各 Profile 的发布/订阅选择派生，不需要手工维护第二份连接图。
