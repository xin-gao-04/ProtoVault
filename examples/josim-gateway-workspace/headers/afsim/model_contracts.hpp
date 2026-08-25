#pragma once

#include <cstdint>

// AFSIM-inspired public demonstration model.
// This is a ProtoVault interoperability example, not an AFSIM input-file schema
// or a claim of binary compatibility with an AFSIM release.
namespace afsim_demo {

/// @brief 平台所处的物理域；示例以空中实体和地面目标为主，并保留跨域扩展值。
enum class PlatformDomain : std::uint8_t {
  Air = 1,
  Ground = 2,
  Surface = 3,
  Space = 4
};

/// @brief 实体所属阵营，用于传感器识别、航迹融合和交战规则判断。
enum class ForceSide : std::uint8_t {
  Neutral = 0,
  Friendly = 1,
  Opposing = 2,
  Unknown = 3
};

/// @brief 演示中的平台类别；数值仅用于本示例内的跨项目一致编码。
enum class PlatformCategory : std::uint8_t {
  Fighter = 1,
  EarlyWarningAircraft = 2,
  SurfaceToAirBattery = 3,
  CommandPost = 4,
  ArmoredVehicle = 5,
  RadarSite = 6
};

/// @brief 武器类别，用于约束库存、发射命令和飞行状态的语义。
enum class WeaponCategory : std::uint8_t {
  AirToAirMissile = 1,
  AirToSurfaceMissile = 2,
  SurfaceToAirMissile = 3,
  Gun = 4
};

/// @brief 武器当前采用的制导方式。
enum class GuidanceMode : std::uint8_t {
  Inertial = 1,
  Command = 2,
  SemiActiveRadar = 3,
  ActiveRadar = 4,
  Infrared = 5
};

/// @brief 任务推进状态，由场景控制器广播给各模型项目。
enum class ScenarioState : std::uint8_t {
  Initialized = 0,
  Running = 1,
  Paused = 2,
  Complete = 3
};

/// @brief 航迹质量状态，用于提示消费者是否可以继续进行目标分配。
enum class TrackQuality : std::uint8_t {
  Tentative = 1,
  Confirmed = 2,
  Coasting = 3,
  Dropped = 4
};

/// @brief 目标优先级，由指挥控制项目写入目标分配命令。
enum class TargetPriority : std::uint8_t {
  Low = 1,
  Normal = 2,
  High = 3,
  Critical = 4
};

/// @brief 交战生命周期状态，用于关联目标分配、武器飞行和结果事件。
enum class EngagementState : std::uint8_t {
  Planned = 1,
  Authorized = 2,
  Launched = 3,
  Terminated = 4,
  Complete = 5
};

/// @brief 实体或目标的聚合毁伤等级。
enum class DamageState : std::uint8_t {
  Intact = 0,
  Light = 1,
  Moderate = 2,
  Severe = 3,
  Destroyed = 4
};

#pragma pack(push, 1)

/// @brief 场景级时钟与运行控制，由指挥控制项目定期广播给所有模型。
struct ScenarioControl {
  std::uint64_t sequence;          // 单调递增消息序号，用于检测丢帧与乱序。
  double simulation_time_s;        // 当前仿真时间，单位秒。
  double end_time_s;               // 场景计划结束时间，单位秒。
  double time_scale;               // 仿真时间相对墙钟时间的推进倍率。
  std::uint32_t random_seed;        // 场景公共随机种子，保证演示可复现。
  ScenarioState state;             // 当前初始化、运行、暂停或完成状态。
};

/// @brief 固定翼运动模型的类型级参数，可由多个空中实体实例复用。
struct AirMoverConfig {
  std::uint32_t platform_type_id;   // 平台类型编号，与 AirEntityConfig.platform_type_id 对应。
  double minimum_speed_mps;         // 可持续最小真空速，单位米每秒。
  double maximum_speed_mps;         // 最大真空速，单位米每秒。
  double cruise_speed_mps;          // 经济巡航真空速，单位米每秒。
  double maximum_altitude_m;        // 最大工作高度，单位米。
  double maximum_climb_rate_mps;    // 最大爬升率，单位米每秒。
  double maximum_descent_rate_mps;  // 最大下降率，单位米每秒。
  double maximum_turn_rate_degps;   // 最大稳定转弯角速度，单位度每秒。
  double radial_acceleration_limit_g; // 径向过载上限，单位 g。
  double maximum_longitudinal_acceleration_mps2; // 纵向加速度上限，单位米每二次方秒。
};

/// @brief 空中实体实例配置，描述身份、初始状态、特征和可用子系统。
struct AirEntityConfig {
  std::uint32_t platform_id;        // 场景内唯一平台实例编号。
  std::uint32_t platform_type_id;   // 引用 AirMoverConfig 的平台类型编号。
  ForceSide force_side;             // 平台所属阵营。
  PlatformCategory category;        // 战斗机或预警机等平台类别。
  char callsign[16];                // 固定长度呼号，未使用字节填零。
  double initial_latitude_deg;      // 初始 WGS84 纬度，单位度。
  double initial_longitude_deg;     // 初始 WGS84 经度，单位度。
  double initial_altitude_m;        // 初始海拔高度，单位米。
  double initial_heading_deg;       // 初始真北航向，单位度。
  double initial_speed_mps;         // 初始真空速，单位米每秒。
  double fuel_capacity_kg;          // 最大可用燃油质量，单位千克。
  double initial_fuel_kg;           // 场景开始时燃油质量，单位千克。
  double radar_cross_section_m2;    // 简化雷达散射截面积，单位平方米。
  double infrared_signature_kw;     // 简化红外辐射特征，单位千瓦。
  std::uint8_t sensor_enabled;       // 1 表示实体的传感器子系统启用。
  std::uint8_t datalink_enabled;     // 1 表示实体可参与数据链信息交换。
};

/// @brief 雷达传感器组件参数，用于生成可重复的探测量测。
struct RadarSensorConfig {
  std::uint32_t sensor_id;          // 场景内唯一传感器编号。
  std::uint32_t host_platform_id;   // 安装该传感器的平台实例编号。
  double frame_time_s;              // 完成一次扫描帧所需的仿真时间，单位秒。
  double minimum_range_m;           // 最小有效探测距离，单位米。
  double maximum_range_m;           // 最大名义探测距离，单位米。
  double azimuth_field_of_view_deg; // 方位视场宽度，单位度。
  double elevation_field_of_view_deg; // 俯仰视场宽度，单位度。
  double azimuth_beamwidth_deg;      // 方位波束宽度，单位度。
  double elevation_beamwidth_deg;    // 俯仰波束宽度，单位度。
  double nominal_detection_probability; // 名义条件下单帧探测概率，范围 0 到 1。
  double false_alarm_probability;   // 单分辨单元虚警概率，范围 0 到 1。
  std::uint16_t maximum_tracks;      // 传感器可同时维持的最大航迹数。
  std::uint8_t enabled;             // 1 表示传感器参与本次场景。
};

/// @brief 武器类型级参数，供库存管理、发射判断和飞行模型共同使用。
struct WeaponConfig {
  std::uint32_t weapon_type_id;      // 场景内唯一武器类型编号。
  WeaponCategory category;           // 空空、空地、地空或航炮类别。
  GuidanceMode primary_guidance;     // 主要制导方式。
  double launch_mass_kg;             // 发射质量，单位千克。
  double minimum_range_m;            // 最小允许发射距离，单位米。
  double maximum_range_m;            // 名义最大允许发射距离，单位米。
  double maximum_speed_mps;          // 飞行阶段最大速度，单位米每秒。
  double maximum_flight_time_s;      // 最大允许飞行时间，单位秒。
  double maximum_load_factor_g;      // 最大机动过载，单位 g。
  double warhead_mass_kg;            // 战斗部质量，单位千克。
  double lethal_radius_m;            // 演示毁伤模型使用的名义有效半径，单位米。
  double seeker_acquisition_range_m; // 导引头可自主截获目标的名义距离，单位米。
  double nominal_hit_probability;    // 满足发射条件时的名义命中概率，范围 0 到 1。
};

/// @brief 地面目标实例配置，覆盖固定设施、雷达站和可机动地面单元。
struct GroundTargetConfig {
  std::uint32_t target_id;           // 场景内唯一地面目标实例编号。
  std::uint32_t target_type_id;      // 地面目标类型编号。
  ForceSide force_side;              // 目标所属阵营。
  PlatformCategory category;         // 指挥所、装甲车辆、雷达站或防空阵地等类别。
  TargetPriority priority;           // 指挥控制侧赋予的初始目标优先级。
  char callsign[16];                 // 固定长度目标名称或呼号。
  double latitude_deg;               // 初始 WGS84 纬度，单位度。
  double longitude_deg;              // 初始 WGS84 经度，单位度。
  double elevation_m;                // 地面高程，单位米。
  double initial_heading_deg;        // 可机动目标的初始航向，单位度。
  double maximum_speed_mps;          // 最大地面速度；固定目标填写 0。
  double armor_equivalent_mm;        // 简化等效防护厚度，单位毫米。
  double radar_cross_section_m2;     // 简化雷达散射截面积，单位平方米。
  double infrared_signature_kw;      // 简化红外辐射特征，单位千瓦。
  double mission_value;              // 0 到 100 的任务价值评分。
  std::uint8_t mobile;               // 1 表示目标可以机动。
  std::uint8_t emitter_active;       // 1 表示目标当前主动辐射。
};

/// @brief 空中实体的航路和速度控制命令，由场景或指挥控制项目发布。
struct PlatformCommand {
  std::uint64_t sequence;            // 单调递增命令序号。
  std::uint32_t platform_id;         // 接收命令的平台实例编号。
  double effective_time_s;           // 命令开始生效的仿真时间，单位秒。
  double desired_heading_deg;        // 期望真北航向，单位度。
  double desired_speed_mps;          // 期望真空速，单位米每秒。
  double desired_altitude_m;         // 期望海拔高度，单位米。
  double desired_climb_rate_mps;     // 期望爬升率，下降时为负值。
  std::uint8_t afterburner_allowed;   // 1 表示允许运动模型使用加力状态。
};

/// @brief 指挥控制项目生成的目标分配命令，是交战闭环的决策入口。
struct TargetAssignmentCommand {
  std::uint64_t sequence;            // 单调递增命令序号。
  std::uint64_t engagement_id;       // 跨 Topic 关联本次交战的唯一编号。
  std::uint32_t shooter_platform_id; // 被分配任务的射手平台编号。
  std::uint32_t target_track_id;     // 被分配的融合航迹编号。
  std::uint32_t target_entity_id;    // 已识别时填写的目标实体编号，未知时填 0。
  std::uint32_t weapon_type_id;      // 计划使用的武器类型编号。
  double effective_time_s;           // 分配开始生效的仿真时间，单位秒。
  double required_hit_probability;  // 指挥侧要求的最低命中概率，范围 0 到 1。
  TargetPriority priority;           // 本次交战的目标优先级。
  std::uint8_t authorized;           // 1 表示授权进入发射准备流程。
};

/// @brief 武器发射命令，携带射手、目标和发射时刻的确定性快照。
struct WeaponLaunchCommand {
  std::uint64_t sequence;            // 单调递增命令序号。
  std::uint64_t engagement_id;       // 与 TargetAssignmentCommand 相同的交战编号。
  std::uint32_t shooter_platform_id; // 执行发射的射手平台编号。
  std::uint32_t target_track_id;     // 发射时使用的目标航迹编号。
  std::uint32_t weapon_type_id;      // 实际发射的武器类型编号。
  double launch_time_s;              // 计划或实际发射仿真时间，单位秒。
  double target_latitude_deg;        // 发射时目标纬度快照，单位度。
  double target_longitude_deg;       // 发射时目标经度快照，单位度。
  double target_altitude_m;          // 发射时目标海拔高度快照，单位米。
  double target_north_velocity_mps;  // 发射时目标北向速度，单位米每秒。
  double target_east_velocity_mps;   // 发射时目标东向速度，单位米每秒。
  double target_down_velocity_mps;   // 发射时目标地向速度，单位米每秒。
  std::uint8_t authorized;           // 1 表示发射命令已通过规则校验和授权。
};

/// @brief 空中实体的实时真值状态，由空中运动模型定期输出。
struct AirEntityState {
  std::uint64_t sequence;            // 单调递增状态序号。
  std::uint32_t platform_id;         // 空中实体实例编号。
  double simulation_time_s;          // 状态对应的仿真时间，单位秒。
  double latitude_deg;               // WGS84 纬度，单位度。
  double longitude_deg;              // WGS84 经度，单位度。
  double altitude_m;                 // 海拔高度，单位米。
  double north_velocity_mps;         // 北向速度分量，单位米每秒。
  double east_velocity_mps;          // 东向速度分量，单位米每秒。
  double down_velocity_mps;          // 地向速度分量，单位米每秒。
  double heading_deg;                // 真北航向角，单位度。
  double pitch_deg;                  // 俯仰角，单位度。
  double roll_deg;                   // 横滚角，单位度。
  double true_airspeed_mps;          // 当前真空速，单位米每秒。
  double fuel_remaining_kg;          // 剩余可用燃油质量，单位千克。
  ForceSide force_side;              // 平台当前阵营标记。
  PlatformCategory category;         // 平台类别。
  DamageState damage_state;          // 当前聚合毁伤状态。
  std::uint8_t operational;          // 1 表示平台仍可执行任务。
};

/// @brief 地面目标的实时真值与任务能力状态，由地面目标模型输出。
struct GroundTargetState {
  std::uint64_t sequence;            // 单调递增状态序号。
  std::uint32_t target_id;           // 地面目标实例编号。
  double simulation_time_s;          // 状态对应的仿真时间，单位秒。
  double latitude_deg;               // WGS84 纬度，单位度。
  double longitude_deg;              // WGS84 经度，单位度。
  double elevation_m;                // 当前地面高程，单位米。
  double heading_deg;                // 当前真北航向，单位度。
  double speed_mps;                  // 当前地面速度，单位米每秒。
  double health_fraction;            // 剩余综合健康度，范围 0 到 1。
  DamageState damage_state;          // 当前聚合毁伤状态。
  std::uint8_t mobility_available;    // 1 表示仍具备机动能力。
  std::uint8_t sensor_available;      // 1 表示仍具备传感器能力。
  std::uint8_t weapon_available;      // 1 表示仍具备武器能力。
  std::uint8_t communications_available; // 1 表示仍具备通信能力。
  std::uint8_t operational;          // 1 表示目标仍可执行主要任务。
};

/// @brief 射手平台的武器库存和发射准备状态，由空中或武器管理模型输出。
struct WeaponInventoryState {
  std::uint64_t sequence;            // 单调递增状态序号。
  std::uint32_t platform_id;         // 携带武器的平台编号。
  std::uint32_t weapon_type_id;      // 武器类型编号。
  double simulation_time_s;          // 状态对应的仿真时间，单位秒。
  double next_ready_time_s;          // 下一次允许发射的仿真时间，单位秒。
  std::uint16_t station_count;        // 配置此类武器的挂点数量。
  std::uint16_t loaded_quantity;      // 当前剩余装载数量。
  std::uint16_t ready_quantity;       // 当前满足发射条件的数量。
  std::uint8_t master_arm_enabled;    // 1 表示平台武器主控已启用。
};

/// @brief 传感器模型产生的原始量测，在航迹相关和融合之前发布。
struct SensorDetection {
  std::uint64_t sequence;            // 单调递增量测序号。
  std::uint32_t sensor_id;           // 产生量测的传感器编号。
  std::uint32_t reporting_platform_id; // 搭载或管理传感器的平台编号。
  std::uint32_t truth_entity_id;     // 演示评估用真值实体编号，未知时填 0。
  double simulation_time_s;          // 量测对应的仿真时间，单位秒。
  double range_m;                    // 传感器到目标的斜距，单位米。
  double azimuth_deg;                // 传感器坐标系方位角，单位度。
  double elevation_deg;              // 传感器坐标系俯仰角，单位度。
  double radial_velocity_mps;        // 相对径向速度，单位米每秒。
  double signal_to_noise_db;         // 信噪比，单位分贝。
  double classification_confidence; // 目标类别判定置信度，范围 0 到 1。
  PlatformDomain estimated_domain;   // 传感器估计的目标物理域。
  ForceSide estimated_force_side;    // 传感器估计的目标阵营。
  std::uint8_t detected;             // 1 表示该量测通过探测门限。
};

/// @brief 相关、滤波后的融合航迹，由航迹处理项目提供给指挥与交战模型。
struct TrackState {
  std::uint64_t sequence;            // 单调递增航迹状态序号。
  std::uint32_t track_id;            // 融合航迹编号。
  std::uint32_t source_sensor_id;    // 最近更新该航迹的传感器编号。
  std::uint32_t associated_entity_id; // 已关联的真值或业务实体编号，未知时填 0。
  double simulation_time_s;          // 航迹状态对应的仿真时间，单位秒。
  double latitude_deg;               // 估计 WGS84 纬度，单位度。
  double longitude_deg;              // 估计 WGS84 经度，单位度。
  double altitude_m;                 // 估计海拔高度，单位米。
  double north_velocity_mps;         // 估计北向速度，单位米每秒。
  double east_velocity_mps;          // 估计东向速度，单位米每秒。
  double down_velocity_mps;          // 估计地向速度，单位米每秒。
  double position_covariance[9];     // 三维位置协方差矩阵，按行展开。
  double identity_confidence;        // 阵营与类别识别置信度，范围 0 到 1。
  PlatformDomain domain;             // 估计目标物理域。
  ForceSide force_side;              // 估计目标阵营。
  TrackQuality quality;              // 航迹当前质量状态。
};

/// @brief 已发射武器的飞行状态，由武器与交战模型定期输出。
struct WeaponFlyoutState {
  std::uint64_t sequence;            // 单调递增状态序号。
  std::uint64_t engagement_id;       // 关联的交战编号。
  std::uint32_t weapon_instance_id;  // 本次发射产生的武器实例编号。
  std::uint32_t weapon_type_id;      // 武器类型编号。
  std::uint32_t target_track_id;     // 当前制导目标航迹编号。
  double simulation_time_s;          // 状态对应的仿真时间，单位秒。
  double latitude_deg;               // 武器当前 WGS84 纬度，单位度。
  double longitude_deg;              // 武器当前 WGS84 经度，单位度。
  double altitude_m;                 // 武器当前海拔高度，单位米。
  double north_velocity_mps;         // 北向速度分量，单位米每秒。
  double east_velocity_mps;          // 东向速度分量，单位米每秒。
  double down_velocity_mps;          // 地向速度分量，单位米每秒。
  double speed_mps;                  // 当前速度标量，单位米每秒。
  double time_to_go_s;               // 预计到达最近交会点的剩余时间，单位秒。
  GuidanceMode guidance_mode;        // 当前制导方式。
  EngagementState engagement_state; // 当前交战生命周期状态。
  std::uint8_t seeker_locked;         // 1 表示导引头已稳定锁定目标。
  std::uint8_t active;                // 1 表示武器仍在飞行和制导。
};

/// @brief 一次武器交战结束后的结果事件，由交战模型发布。
struct EngagementResult {
  std::uint64_t sequence;            // 单调递增结果序号。
  std::uint64_t engagement_id;       // 交战唯一编号。
  std::uint32_t shooter_platform_id; // 射手平台编号。
  std::uint32_t target_entity_id;    // 目标实体编号，未知时填 0。
  std::uint32_t target_track_id;     // 交战使用的目标航迹编号。
  std::uint32_t weapon_instance_id;  // 发射后的武器实例编号。
  std::uint32_t weapon_type_id;      // 武器类型编号。
  double launch_time_s;              // 实际发射仿真时间，单位秒。
  double intercept_time_s;           // 最近交会或终止的仿真时间，单位秒。
  double closest_approach_m;         // 最近交会距离，单位米。
  double evaluated_hit_probability; // 交战模型计算的命中概率，范围 0 到 1。
  EngagementState state;             // 交战最终生命周期状态。
  DamageState estimated_damage;      // 交战模型估计的目标毁伤等级。
  std::uint8_t hit;                   // 1 表示按演示判据判定命中。
};

/// @brief 融合交战结果和目标状态后的毁伤评估，由独立评估项目发布。
struct DamageAssessment {
  std::uint64_t sequence;            // 单调递增评估序号。
  std::uint64_t engagement_id;       // 触发评估的交战编号。
  std::uint32_t target_entity_id;    // 被评估实体编号。
  double simulation_time_s;          // 评估对应的仿真时间，单位秒。
  double health_fraction;            // 评估后的剩余综合健康度，范围 0 到 1。
  double confidence;                 // 毁伤等级判定置信度，范围 0 到 1。
  DamageState damage_state;          // 评估后的聚合毁伤等级。
  std::uint8_t mobility_kill;         // 1 表示判定失去机动能力。
  std::uint8_t firepower_kill;        // 1 表示判定失去武器能力。
  std::uint8_t sensor_kill;           // 1 表示判定失去主要传感器能力。
  std::uint8_t communications_kill;   // 1 表示判定失去通信能力。
  std::uint16_t evidence_count;       // 本次评估融合的独立证据条数。
};

#pragma pack(pop)

} // namespace afsim_demo
