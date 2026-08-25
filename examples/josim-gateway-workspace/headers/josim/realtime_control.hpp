#pragma once

#include <cstdint>

// 真实协议来源：D:/code/josim/src/josim/interval/JOSimProtocolDefinitions.h
// 保留 JOSim 的 pack(1)、字段名称和字段顺序，用于 Gateway 代码生成集成测试。
namespace josim {

#pragma pack(push, 1)

struct MQMSG_HeartbeatPing {
  std::int64_t send_time; // 发送时间
};

struct MQMSG_RealTimeRun {
  std::uint32_t seqn; // 引擎同步序号
  double current_time; // 当前仿真时间
};

struct MQMSG_RealTimeStop {
  std::uint32_t seqn; // 引擎同步序号
  double current_time; // 当前仿真时间
};

#pragma pack(pop)

} // namespace josim
