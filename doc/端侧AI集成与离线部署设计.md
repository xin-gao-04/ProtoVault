# ProtoVault 端侧 AI 集成与离线部署设计

## 1. 结论

ProtoVault 的 AI 应放在 DataContract、本体、项目发布/订阅和代码生成器之外，作为可替换的“解释与建议层”。模型可以读取结构化事实、生成诊断草案和迁移建议，但不能直接改变契约状态、写 Header、修改 `.protocol` 或触发项目生成。

当前代码已经实现两类运行时：

- Ollama 原生 API：用于开箱即用的本地模型发现与推理，能够读取详细性能指标。
- OpenAI 兼容 API：用于连接 llama.cpp、Foundry Local 或其他封闭网内兼容服务。

运行时边界位于 `apps/desktop/src/main/assistant.ts`，Renderer 不接触模型服务密钥或底层 API，只通过 Electron IPC 获取状态和发送问题。

## 2. 分层架构

```mermaid
flowchart LR
  UI["AI 助手界面"] --> IPC["Electron IPC"]
  IPC --> Context["上下文构建器"]
  Context --> Facts["Protocol IR / DataContract / Ontology / Project Topology"]
  Context --> Runtime["Local AI Runtime Adapter"]
  Runtime --> Ollama["Ollama API"]
  Runtime --> OAI["OpenAI-compatible API"]
  OAI --> Llama["llama.cpp / Foundry Local"]
  Runtime --> Metrics["耗时 / tokens / tok/s"]
  Runtime --> Advice["回答或结构化建议"]
  Advice --> Gate["Schema 校验 / 权限 / Preview / 人工确认"]
  Gate --> Core["确定性领域服务与代码生成器"]
```

关键约束：

1. `Facts` 是权威事实，模型输出不是事实。
2. `Runtime` 可以替换，不影响 DataContract 和生成代码的确定性。
3. `Gate` 必须在任何写操作之前，默认只开放只读检索。
4. 运行时不可用、超时或返回空结果时，自动回退到内置知识模块。

## 3. 已实现能力

### 3.1 运行时探测

- Ollama：调用 `GET /api/tags`，读取模型名称、文件大小、格式、family、参数规模和量化等级。
- OpenAI 兼容：调用 `GET /v1/models`，读取运行时暴露的模型 ID。
- 支持按用户选择、环境变量和轻量模型优先级确定默认模型。
- 状态探测和生成分别设置超时，并通过 `AbortController` 主动取消。

### 3.2 推理与度量

- Ollama：调用 `POST /api/generate`，统一设置 temperature、上下文、输出上限和 keep-alive。
- OpenAI 兼容：调用 `POST /v1/chat/completions`。
- 归一化输出：provider、model、endpoint、prompt size、总耗时、加载耗时、输入/输出 token、生成 tokens/s。
- UI 显示模型元数据和推理指标，用于端侧设备选型和验收。

### 3.3 配置

| 环境变量 | 含义 | 默认值 |
| --- | --- | --- |
| `PROTOVAULT_LOCAL_AI_PROVIDER` | `ollama` 或 `openai-compatible` | `ollama` |
| `PROTOVAULT_LOCAL_AI_ENDPOINT` | 本机或封闭网内运行时地址 | Ollama `http://127.0.0.1:11434`；兼容服务 `http://127.0.0.1:8080` |
| `PROTOVAULT_LOCAL_AI_MODEL` | 首选模型名称 | 按内置轻量优先级选择 |
| `PROTOVAULT_LOCAL_AI_API_KEY` | 兼容端点可选 Bearer token | 空 |
| `PROTOVAULT_LOCAL_AI_STATUS_TIMEOUT_MS` | 状态探测超时 | `3000` |
| `PROTOVAULT_LOCAL_AI_GENERATE_TIMEOUT_MS` | 生成超时 | `120000` |
| `PROTOVAULT_LOCAL_AI_CONTEXT_TOKENS` | 模型上下文上限 | `4096` |
| `PROTOVAULT_LOCAL_AI_MAX_TOKENS` | 最大输出 token | `700` |
| `PROTOVAULT_LOCAL_AI_KEEP_ALIVE` | Ollama 模型驻留时间 | `5m` |

旧的 `PROTOVAULT_OLLAMA_*` 配置仍兼容，便于已有环境平滑升级。

## 4. 本机实测

测试环境：Windows、Ollama 0.24.0、`qwen2.5:3b`，GGUF、3.1B、Q4_K_M；本机未检测到 NVIDIA CLI。本轮数据只证明当前主机可用性，不构成跨硬件排名。

真实 ProtoVault 集成入口测试：

| 模型 | Prompt tokens | 输出 tokens | 总耗时 | 加载耗时 | 生成吞吐 |
| --- | ---: | ---: | ---: | ---: | ---: |
| qwen2.5:3b | 1576 | 160 | 36.55 s | 0.21 s | 24.11 tok/s |

固定最多输出 80 token 的上下文对照：

| 配置 | Prompt tokens | 总耗时 | 生成吞吐 | 质量观察 |
| --- | ---: | ---: | ---: | --- |
| 短提示 | 54 | 3.51 s | 29.41 tok/s | 容易产生“稍后与云同步”等泛化回答 |
| 精简领域上下文 | 193 | 5.78 s | 28.98 tok/s | 开始强调版本和变更管理 |
| 中等领域上下文 | 457 | 8.21 s | 28.02 tok/s | 能提到项目配置派生拓扑和禁止模型直改 |
| 较完整领域上下文 | 853 | 11.35 s | 26.27 tok/s | 领域约束较稳定，但等待时间继续增加 |

结论：上下文扩大对生成 tok/s 的影响较缓，但 Prompt 评估显著增加端到端等待；必须使用模块路由、紧凑结构化事实和缓存，不能简单注入全部文档。

## 5. 面向 ProtoVault 的本地 RAG

第一阶段不需要引入复杂向量数据库。建议先生成确定性的“本体事实包”：

```text
contract:
  id, semanticName, version, status, schemaHash, typeId,
  publicationPeriodMs, cacheTtlMs, supersedes
projects:
  id, kind, transport, publishes[], subscribes[]
flows:
  contractId, publisherProjectId, subscriberProjectId,
  payloadSize, estimatedBandwidthBps, requiresBridge
issues:
  kind, contractId, projectIds, message
source_refs:
  workspace path, header path, type id, contract id, profile id
```

问答时先按关键词和实体 ID 过滤，再把相关事实包、少量知识模块和问题组合为 Prompt。每条回答应返回引用的 contract/profile/type ID。只有当契约数量达到数千、关键词召回明显不足时，再增加本地 embedding 和 reranker。

## 6. 受控动作策略

模型不得返回可直接执行的任意脚本。建议动作协议只允许有限命令：

```json
{
  "action": "propose_contract_version",
  "targetId": "topic:platform-state",
  "reason": "publication period changed",
  "patch": {
    "publicationPeriodMs": 20
  },
  "sourceIds": ["topic:platform-state", "type:platform-state"]
}
```

执行链必须是：JSON Schema 校验 → 目标存在性检查 → 状态迁移检查 → 兼容性检查 → 生成 diff/preview → 用户确认 → 确定性服务执行 → 审计记录。模型永远不获得文件系统写权限。

## 7. 三种部署路径

| 路径 | 适用场景 | 优点 | 主要代价 | 建议阶段 |
| --- | --- | --- | --- | --- |
| Ollama 本机服务 | 开发机、桌面工作站、快速验证 | 安装简单，模型管理和指标完整 | 独立进程；严格涉密环境需单独准入 | 当前默认 |
| llama.cpp / Foundry Local 兼容服务 | 封闭网、需要统一 API 或更细硬件控制 | OpenAI 兼容；llama.cpp 为轻量 C/C++ 服务 | 需要管理模型模板、进程和硬件参数 | 当前已支持接口，待真实双运行时测试 |
| Windows ML / ONNX Runtime GenAI / OpenVINO GenAI 嵌入 | 必须随 C/C++ 产品打包、禁止本机 HTTP 服务 | 可进程内集成，便于固定版本和硬件 EP | 工程和模型转换成本最高；部分 GenAI API 仍在演进 | 第二阶段 PoC |

Windows 新项目应优先评估 Windows ML 的统一执行提供程序模型；ONNX Runtime GenAI 文档仍明确标注 preview，生产准入需要锁定版本并完成回归。Intel 设备可额外评估 OpenVINO GenAI 的 C++ `LLMPipeline`。

## 8. 涉密和断网部署检查表

- 模型、Tokenizer、运行时、Prompt 模板、知识快照全部离线分发并记录 SHA-256。
- 固定运行时和模型版本，提供 SBOM、许可证清单、升级包签名和回滚方案。
- Endpoint 默认只监听 loopback；跨主机时使用隔离网段、双向认证和最小 ACL。
- 禁止运行时自动拉取模型、检查更新、发送遥测或解析外部 URL。
- Prompt 日志默认关闭或脱敏；审计只记录模型/知识版本、动作类型、目标 ID、结果和哈希。
- 模型输出视为不可信输入，执行前做长度、Schema、实体、权限和状态迁移校验。
- 验收至少覆盖 TTFT、tok/s、峰值内存、并发、冷/热启动、错误回退、越权拒绝和金标准确率。

## 9. 后续实施顺序

1. 将工作区摘要改为带 source ID 的本体事实包。
2. 增加流式生成、取消、TTFT 和峰值内存观测。
3. 建立 30–50 个协议/仿真金标问题及越权攻击用例。
4. 增加只读工具调用和结构化建议 Schema，暂不开放写操作。
5. 在目标 CPU/GPU/NPU 上统一比较 3B、7B 级生成模型和小型 embedding 模型。
6. 完成 llama.cpp 或 Foundry Local 的第二个真实运行时测试，再决定是否进入进程内推理 PoC。

## 10. 官方资料

- Ollama Generate API 与指标：https://docs.ollama.com/api/generate
- Ollama 模型列表：https://docs.ollama.com/api/tags
- llama.cpp HTTP Server：https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md
- Windows ML 总览：https://learn.microsoft.com/en-us/windows/ai/new-windows-ml/overview
- Foundry Local 入门：https://learn.microsoft.com/en-us/windows/ai/foundry-local/get-started
- ONNX Runtime GenAI API：https://onnxruntime.ai/docs/genai/api/
- ONNX Runtime GenAI Windows/C++ 构建：https://onnxruntime.ai/docs/genai/howto/build-from-source.html
- OpenVINO GenAI C++ 推理：https://docs.openvino.ai/2024/learn-openvino/llm_inference_guide/genai-guide.html
