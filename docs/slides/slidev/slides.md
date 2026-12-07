---
theme: default
title: Nomo 项目目标
info: |
  Nomo 项目
transition: slide-left
aspectRatio: 16/9
canvasWidth: 1280
fonts:
  sans: PingFang SC
  mono: SFMono-Regular
---

# Nomo Code

## 用 ETAS 写一个小而完整的 Coding Agent



---

# 项目目标

- 用 **ETAS** 实现一个可以实际使用的 Coding Agent
- 核心 Etas 代码控制在 **10,000 行量级**
- 保留 Coding Agent 最基本的完整工作流
- 用真实开发过程检验 ETAS、compiler 和 interpreter
- 把确认过的问题整理成 upstream Issue

Nomo 不追求做成 Claude Code 或 Codex 的完整替代品。



---

# P0 功能

- 简单的 terminal UI，支持多轮输入和输出
- session 保存、退出和恢复
- 接入一个 model Provider
- 读取文件和搜索代码
- 修改文件
- 运行受控 command
- 高风险操作前请求 approval
- 保存必要的 trace 和 diagnostics

先把一条完整的 coding workflow 跑通，再增加功能。



---

# 基本工作流

```mermaid
flowchart LR
    U[用户任务] --> M[Model]
    M --> T[选择 Tool]
    T --> A[权限检查]
    A --> X[执行操作]
    X --> R[返回结果]
    R --> M
    M --> O[输出答案]
```

Agent 能够连续读取信息、执行操作、查看结果，再决定下一步。



---

# Session 持久化

使用 Sqlite 进行持久化，每个 session 有稳定的 ID，并保存：

- conversation transcript
- 已完成的 tool calls 和结果
- step 与 resource budget
- workspace identity
- session lifecycle state

恢复 session 时，不重复已经完成的 write 或 command。

状态损坏、版本不兼容或执行结果不明确时，直接停止恢复。



---

# 安全控制

- 文件操作限制在 workspace 内
- command 有 timeout 和 output limit
- 权限默认最小化
- 高风险操作需要单次 approval
- approval 不能跨操作或跨 session 复用
- model access 不自动变成 tool network access
- 不确定的 side effect 不自动重试

所有检查都在真正执行操作之前完成。



---

# 开发环境

- 第一阶段只支持 **Linux**
- 建议使用 **Docker** 作为默认开发环境
- ETAS、Nomo、tests 和 reproductions 都在 container 内运行
- 关键结果在 native Linux 上再次验证

Container 使用 non-root 用户，不挂载 Home、SSH keys、cloud credentials 或 container engine socket。



---

# 初版暂时不做

- multi-agent 和 parallel scheduling
- full-screen TUI
- IDE、Web UI 和 remote control plane
- 多个 model Provider
- plugin marketplace
- complex RAG 和长期 memory
- 完整 Git workflow automation
- macOS 与 Windows 原生支持

这些功能可以以后再加，不进入当前核心范围。




---

# 开发顺序


2. 验证 ETAS、Host Service 和 Linux container 的基础能力
3. 完成 read-only agent loop 和 session resume
4. 加入 write、command 和 approval
5. 补齐异常、权限和恢复测试
6. 整理 release、ETAS Issue



---

# 初版完成标准

- 可以在 Linux container 中启动
- 可以通过 terminal 完成多轮交互
- 可以保存并恢复 session
- 可以完成 read、search、write 和 command 工作流
- 越界操作会被拒绝，高风险操作会请求 approval
- 失败信息足够清楚，可以定位或复现
- 核心手写 Etas 代码不超过 10,000 行

达到这些条件后，Nomo 的第一个版本就算完成。

