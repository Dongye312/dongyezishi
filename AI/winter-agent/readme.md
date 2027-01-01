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
   - 通用重复：重复调用同一个工具，参数相同，结果也相同
   - 乒乓循环：A-B-A-B 重复切换，结果无进展

   * 工具指纹：工具名 + 参数 做一次确定向的JSON 序列化，然后哈希加密。     同样的输入 + 同样的输出 === 无进展
   * 滑动窗口：维护一个窗口，窗口大小为x 个消息，如果窗口内有重复的工具指纹，说明有死循环。

   - 10次：提醒模型、20次：阻断工具调用，强制结束循环、30次：强制结束循环

  2. Token 预算
    - 模型的过度生成
    - 方便用户直接查看

    * 输入 + 输出 = 总token消耗
    
  3. API 容错
    - 做错误分类
    - 值得重生的错误就采用指数退避 + 随机抖动的方式重试
    - 在每一次循环中都要检查LLM 返回的内容，如果存在错误信息，就重试

# Tool System
 1. ToolRegistry 打造一个工具注册表 （解耦工具的定义和调用）
 2. 打造真实工具
 3. 工具的并发问题：同时执行写入和读取操作，会导致数据不一致
   - 解决：打造一个读写锁，允许并发的工具 获取一个“共享锁”，不允许并发的工具 获取“独占锁”


 ## 工具列表
   1. 读取文件 readFile
   2. 写入文件 writeFile
   3. 读取目录下的所有文件 listDir
   4. 编辑文件 editFile
   5. 按模式找文件 glob
   6. 精准搜索内容 grep
   7. 命令执行 bash
   8. 抓取网页 fetchUrl
   9. 搜索网络 search (tailavi 搜索引擎)
