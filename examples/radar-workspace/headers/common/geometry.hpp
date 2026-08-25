#pragma once
#include <cstdint>

namespace demo::common {

struct Vec3 {
  /// @protovault-note: x 位置的坐标
  double x;
  /// @protovault-note: y 位置的坐标
  double y;
  /// @protovault-note: z 位置的坐标
  double z;
};

struct Quaternion {
  double w;
  double x;
  double y;
  double z;
};

struct Pose3D {
  /// @brief 位置
  Vec3 position;
  Quaternion orientation;
};

/// @brief 位置数据帧
enum class CoordinateFrame : std::uint8_t {
  Unknown = 0,
  ENU = 1,
  ECEF = 2,
  SensorBody = 3,
};

}  // namespace demo::common
