# 开发一个智能体

## 初始化
1. pnpm add ai @ai-sdk/openai dotenv
 - ai: 是一个vercel 的AI SDK，没有它那就用fetch发送请求，有了它就不需要自己处理SSE流式解析、错误重试、请求格式等基本工作
 - @ai-sdk/openai：是openAI 兼容协议适配器
 - dotenv：环境变量解析工具

 2. 配置 tsconfig.json

# 进程持久化
  1. readline: 读取用户输入
  2. 消息历史：把之前的对话传给模型


## 总结
  1. 模型的调用： streamText + model
  2. 消息管理： messages
  3. 交互循环： ask 递归 readline -> streamText -> push -> readline 的循环


# 从能聊天到能干活
  - 差一个循环：模型不止跑一次，而是跑一个循环---想、做、看结果
  - think -> act -> observe


## 工具组成
  1. description
  2. inputSchema
  3. execute

## streamText + whenstop
 - 导致了AI SDK 会自动创建一个循环，直到stopWhen 条件不满足循环结束。但是这个循环是隐藏起来的，我们无法干预。

 - 生产级别的Agent，都需要自己能控制循环，每次循环中间做一些其他的操作。比如;token追踪、超时控制、错误处理等。

## 自己手动开发AgentLoop
  1. 定义了工具（description + inputSchema + execute）
  2. streamText 加了 tools 参数
  3. 用 fullStream 替换了 textStream， 处理工具调用和结果返回
  4. 加了一个while 循环，每次循环处理一个消息

# 给Agent 装保险丝
  1. 死循环检测：
  2. Token 预算
  3. API 容错