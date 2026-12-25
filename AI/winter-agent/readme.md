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