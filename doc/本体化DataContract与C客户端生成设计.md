# ProtoVault 本体化 DataContract 与 C 客户端生成设计

## 1. 目标与落地范围

本次升级把 ProtoVault 中原本偏通信配置的 Topic 提升为受治理的 `DataContract`，并让协议对象、网络部署、生成配置和传输适配器通过明确关系连接起来。

落地后的上层应用不需要创建 ZMQ socket、管理订阅列表、维护收发线程或解析 Topic 帧。应用只需要：

1. 创建并启动生成的客户端。
2. 通过强类型 `set_*` 接口更新待发布结构体的最新快照。
3. 通过强类型 `get_*` 接口读取订阅数据的最新缓存。
4. 在需要时调用 `publish_*_now` 触发一次立即发布。

首个传输适配器是 ZeroMQ。生成器同时提供不依赖外部中间件的 mock 适配器，用于持续集成和离线自测。公共 API 与具体传输实现隔离，后续可以增加 DDS、共享内存或其他厂商总线适配器。

## 2. 本体模型

### 2.1 对象类型

| 对象 | 含义 | 稳定身份 |
| --- | --- | --- |
| `data-structure` | 从 C++ Header 扫描得到的 Struct/Enum 及 ABI 布局 | Protocol Type ID |
| `data-contract` | 业务语义、版本、Struct、Topic、时效和兼容策略的治理单元 | DataContract ID |
| `network-node` | 仿真节点、装备节点或软件进程 | Node ID |
| `network-link` | 节点间逻辑通信链路 | Link ID |
| `gateway-profile` | JOSim Gateway 工程生成配置 | Gateway Profile ID |
| `client-library-profile` | 通用 C 客户端库生成配置 | Client Profile ID |
| `transport-adapter` | ZMQ、JOSim 等可替换通信实现 | Transport ID |

### 2.2 关系类型

| 关系 | 示例 | 作用 |
| --- | --- | --- |
| `binds-type` | DataContract → Struct | 锁定载荷类型与 ABI Schema |
| `carried-by` | DataContract → Network Link | 表明契约在哪条逻辑链路上传输 |
| `publishes` | Client Profile → DataContract | 生成发布缓存和 `set_*` API |
| `subscribes` | Client Profile → DataContract | 生成接收缓存和 `get_*` API |
| `deployed-to` | Profile → Network Node | 表明生成物部署位置 |
| `uses-transport` | Profile → ZMQ Adapter | 将业务契约与底层总线解耦 |
| `supersedes` | 新 DataContract → 旧 DataContract | 建立不可变版本演进链 |

ProtoVault 会从工作区现有对象自动推导 `network.ontology.objects` 和 `network.ontology.relations`。本体视图是派生数据，不是另一套需要人工同步的配置源。

```mermaid
flowchart LR
  S["C++ Struct / Enum"]
  D["DataContract v1.0.0"]
  N["Simulation Node"]
  P["C Client Profile"]
  T["ZMQ Adapter"]
  L["Network Link"]

  D -->|binds-type| S
  D -->|carried-by| L
  P -->|publishes / subscribes| D
  P -->|deployed-to| N
  P -->|uses-transport| T
```

### 2.3 本体的实际作用

本体层不是为对象增加标签，而是为校验和生成提供可执行语义：

- 生成器只接受 `approved` 的 DataContract。
- Profile 的发布/接收方向决定生成哪些强类型 API 和运行时缓存。
- DataContract 的发布周期决定后台线程的定时发布行为。
- 缓存 TTL 决定 `get_*` 返回正常数据还是 `E_STALE`。
- Wire Format 决定发送原始结构体，还是增加 Schema Hash 和 Topic ID 校验帧。
- `supersedes` 让不同厂商可以同时保留旧版本和新版本，按节点逐步迁移，而不是原地破坏接口。

## 3. DataContract 编辑策略

> 当前桌面主界面已进一步简化为名称/代码名称、Topic、负责人、版本、Struct、发布周期、缓存 TTL 和数据保护；其余字段继续兼容存储，但不再占用日常编辑流程。生命周期通过明确动作按钮推进。详见《项目驱动拓扑与 AFSIM 示例设计》。

### 3.1 字段定义

| 字段 | 约束或用途 |
| --- | --- |
| `name` | 面向人的显示名称 |
| `semanticName` | 生成 API 使用的稳定语义名，例如 `platform_state` |
| `contractVersion` | SemVer，例如 `1.2.0` |
| `status` | `draft / review / approved / deprecated` |
| `compatibility` | `exact / backward / forward / full` |
| `owner` | 契约责任方；进入 review 前必填 |
| `typeId` | 绑定的 C++ Struct |
| `topicPath` | 总线上的主题名 |
| `publicationPeriodMs` | 最新发布快照的定时发送周期 |
| `cacheTtlMs` | 接收缓存有效期；0 表示不过期 |
| `unitSystem` | 单位体系，例如 SI |
| `coordinateFrame` | 坐标系，例如 ECEF、ENU |
| `timeSemantics` | 仿真时、墙钟时或其他时间含义 |
| `wireFormat` | `raw-struct` 或 `protovault-framed-v1` |
| `supersedesContractId` | 被当前版本替代的旧契约 |

### 3.2 生命周期与冻结规则

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> review
  review --> draft: 退回修改
  review --> approved
  approved --> deprecated
```

- `draft`：允许编辑全部内容，可进入 review。
- `review`：契约内容冻结；可以退回 draft，或在校验通过后 approved。
- `approved`：内容不可变，只允许保持 approved 或变为 deprecated。
- `deprecated`：终态，不允许恢复或修改。

进入 review 或 approved 前必须指定 Owner。批准前 Struct 必须是布局确定、可生成的非空结构体，不能含指针、运行期容器、位域或其他不安全字段。

如果已批准契约需要改变 Struct、Topic、周期、单位、时间语义、Wire Format 或其他内容，应创建新 DataContract、提升 SemVer，并通过 `supersedes` 指向旧契约。这样旧系统仍可依赖旧 ID，新系统可以逐步切换到新 ID。

为了兼容升级前的工作区，旧 Topic 缺少治理字段时会按 `approved v1.0.0` 读取；新建契约默认是 `draft v0.1.0`。

## 4. C 客户端库生成策略

### 4.1 生成配置

在 Topic 工程的“C 客户端库”页创建 Client Library Profile，配置：

- 工程名称、库名称和 C API 前缀。
- 输出目录。
- 传输适配器，当前为 `zmq`。
- 发布端点、订阅端点及各自的 bind/connect 模式。
- ZMQ I/O 线程数。
- approved DataContract 集合及每项的 `publish / receive / both` 方向。

只有 approved 契约可以进入 Profile。生成前预检查会再次验证类型闭包、ABI 布局、语义名冲突和传输配置。

### 4.2 输出目录

以 API 前缀 `pv` 为例：

```text
generated-client/
  CMakeLists.txt
  README.md
  include/
    pv_client.h          # 生命周期、通用 set/get 和错误码
    pv_contracts.h       # 从 C++ IR 映射出的 C Struct/Enum
    pv_topics.h          # 每个 DataContract 的强类型包装 API
  src/
    pv_internal.h        # 传输适配器边界和 Topic 描述表
    pv_runtime.c         # 工作线程、定时发布、接收缓存、TTL
    pv_topics.c          # Topic 表和强类型包装实现
    transports/
      pv_transport_zmq.c
      pv_transport_mock.c
  examples/
    basic.c
  tests/
    cache_smoke.c
```

生成文件会写入 Profile 指定的工作区相对目录。写入过程复用原子替换策略，避免只写出半个工程。

### 4.3 上层使用方法

假设契约语义名是 `platform_state`，生成前缀是 `pv`：

```c
#include "pv_topics.h"
#include <string.h>

int main(void) {
    pv_client_config config;
    pv_client* client;
    pv_type_vendor_platform_state outbound;
    pv_type_vendor_platform_state inbound;
    pv_sample_info info;
    int rc;

    pv_client_config_default(&config);
    rc = pv_client_create(&config, &client);
    if (rc != PV_OK) return 1;
    rc = pv_client_start(client);
    if (rc != PV_OK) {
        pv_client_destroy(client);
        return 2;
    }

    memset(&outbound, 0, sizeof(outbound));
    outbound.sequence = 1;
    pv_set_platform_state(client, &outbound);

    rc = pv_get_platform_state(client, &inbound, &info);
    if (rc == PV_OK) {
        /* 使用最新接收快照。 */
    } else if (rc == PV_E_STALE) {
        /* 数据存在，但已经超过 DataContract 的 cacheTtlMs。 */
    }

    pv_client_stop(client);
    pv_client_destroy(client);
    return 0;
}
```

实际结构体符号取决于原 C++ 限定名；应以生成的 `*_contracts.h` 为准。业务代码不需要轮询 ZMQ，不需要知道 Multipart 帧，也不需要维护 Topic 到结构体的映射。

### 4.4 运行时行为

```mermaid
sequenceDiagram
  participant App as Application
  participant Cache as Generated Cache
  participant Worker as Background Worker
  participant Bus as ZMQ Bus

  App->>Cache: set_contract(struct snapshot)
  Worker->>Cache: copy latest publish snapshot
  Worker->>Bus: periodic topic + payload
  Bus-->>Worker: subscribed topic + payload
  Worker->>Cache: validate and replace receive snapshot
  App->>Cache: get_contract()
  Cache-->>App: latest struct + sequence + timestamp + stale
```

- `set_*` 在互斥区内复制结构体，不在调用线程执行网络 I/O。
- 后台线程依据 `publicationPeriodMs` 发布最新快照。
- `publish_*_now` 设置一次立即发布标志，仍由后台线程拥有 socket。
- 接收成功后原子替换最新缓存并增加 sequence。
- 首次接收前 `get_*` 返回 `E_NO_DATA`。
- 数据超过 `cacheTtlMs` 时仍复制最后值，但返回 `E_STALE` 并设置 `info.stale`。

## 5. ZMQ 适配器与 Wire Format

### 5.1 ZMQ 消息

ZMQ 使用两段 Multipart 消息：

1. 第一段：DataContract 的 `topicPath`。
2. 第二段：raw payload 或 ProtoVault Framed v1 payload。

PUB 和 SUB socket 只在生成库的后台线程中使用，避免 ZMQ socket 跨线程访问。端点和 bind/connect 方向有生成默认值，也可以在应用启动时覆盖。

### 5.2 Raw Struct

`raw-struct` 直接发送结构体字节。它适合相同编译器、Pack、大小端和 ABI 的受控环境。生成的 C 结构体带 Pack 指令和编译期 `sizeof` 断言，尽早暴露布局不一致。

### 5.3 ProtoVault Framed v1

`protovault-framed-v1` 在载荷前增加：

- Magic 和帧版本。
- Header Size。
- 稳定 Topic ID。
- Payload Size。
- 32 字节 Schema Hash。

接收端只有在 Topic、Topic ID、长度和 Schema Hash 全部匹配时才更新缓存。该格式可以阻止“Topic 名称相同但结构已经变化”的数据被静默解释。它没有解决大小端或字段级序列化问题；跨 CPU 架构时仍应增加规范序列化适配器。

## 6. 可替换传输边界

公共 API 不包含任何 ZMQ 类型。生成运行时只依赖以下内部接口：

```c
int pv_transport_open(const pv_transport_config*, pv_transport**);
int pv_transport_publish(pv_transport*, const char* topic, const void* data, size_t size);
int pv_transport_receive(pv_transport*, char* topic, size_t topic_capacity,
                         void* data, size_t data_capacity, size_t* size,
                         unsigned int timeout_ms);
void pv_transport_close(pv_transport*);
```

增加新传输时，实现相同的四个函数，并在 CMake 的 `PV_TRANSPORT` 分支加入源文件即可。定时发布、缓存、TTL、DataContract 强类型 API 和业务代码不需要改变。

## 7. Visual Studio 与构建

生成项目采用 CMake 和稳定 C ABI，默认生成静态库，也可生成 DLL：

```powershell
# 使用 ZeroMQ
cmake -S . -B build -DPV_TRANSPORT=zmq -DCMAKE_PREFIX_PATH="D:/third-party/libzmq"
cmake --build build --config Release

# 不依赖 ZeroMQ 的离线/CI 自测
cmake -S . -B build-mock -DPV_TRANSPORT=mock -DBUILD_TESTING=ON
cmake --build build-mock --config Release
ctest --test-dir build-mock -C Release --output-on-failure

# 生成 DLL
cmake -S . -B build-shared -DPV_BUILD_SHARED=ON
```

当前声明并验证的 Windows 设计基线是 Visual Studio 2015 到 Visual Studio 2022，而不是所有历史版本。代码采用 C90 风格并使用标准 C ABI；`stdint.h`、64 位整数、线程和 CMake 工具链仍决定实际最低版本。当前自动化已在 Visual Studio 2022 下完成生成、编译和 mock 收发缓存测试。

## 8. 当前边界与后续建议

当前版本已经完成本体派生、DataContract 状态治理、C 客户端生成、ZMQ/mock 传输边界、周期发布、最新值缓存、TTL 和编译测试。以下能力适合后续迭代：

1. 为 DDS、共享内存和厂商总线实现额外 Transport Adapter。
2. 引入字段级规范序列化，解决跨大小端、跨 ABI 和可选字段演进。
3. 将单位、坐标系和时间语义从字符串升级为可引用的受控词表与转换规则。
4. 增加新旧 DataContract 的自动兼容性比较，并据此校验 SemVer 提升是否正确。
5. 为接收缓存增加历史队列、丢包计数、延迟和健康状态；目前语义是 latest-value cache。
6. 为隔离网环境提供依赖归档、生成物签名、SBOM 和可复现构建清单。

## 9. 验收标准

- 工作区能读取旧 Topic，并显示为可治理 DataContract。
- 新契约默认 draft；review 后内容冻结；approved 后只能 deprecated。
- 未 approved 契约不能进入 C Client Profile。
- 生成工程包含强类型 set/get API、运行时缓存和 ZMQ/mock 适配器。
- 应用层不直接依赖 ZMQ。
- mock 适配器能验证“设置结构体 → 后台发布 → 接收缓存 → 获取结构体”的闭环。
- Windows 生产构建、TypeScript 检查、单元测试和 Electron 交互回归通过。
