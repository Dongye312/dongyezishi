import { streamText, type ModelMessage } from 'ai'
import { detect, recordCall, recordResult, resetHistory } from './loop-detection.ts'

const MAX_STEPS = 50  // 最大循环次数

export async function agentLoop(
  model: any,
  tools: any,
  messages: ModelMessage[],
  system: string,
) {
  let step = 0  // 当前循环次数
  resetHistory()
  
  while (step < MAX_STEPS) {
    step++
    console.log(`\n ----step ${step} ----`);

    const result = streamText({
      model: model as any,
      system,
      messages,
      tools,
      maxRetries: 0
    })

    let hasToolCall = false
    let fullText = ''
    let shouldBreak = false
    let lastToolCall: { name: string, input: unknown } | null = null

    for await (const part of result.fullStream) {
      switch (part.type) {
        case 'text-delta':    // 模型没有要调用工具，直接输出文本
          process.stdout.write(part.text)
          fullText += part.text
          break;
        case 'tool-call':     // 模型调用了工具
          console.log(`\n [调用：${part.toolName}(${JSON.stringify(part.input)})]`)
          hasToolCall = true
          lastToolCall = { name: part.toolName, input: part.input }

          const detection = detect(part.toolName, part.input)
          if (detection.stuck) {  // 死循环了
            console.log(`  ${detection.message}`);
            if (detection.level === 'critical') {
              shouldBreak = true
            } else {
              messages.push({
                role: 'user',
                content: `[系统提醒] ${detection.message}。请换个思路解决问题，不要重复同样的操作。`
              })
            }
            
          }

          recordCall(part.toolName, part.input)   // 记录调用

          break;
        case 'tool-result': // 工具返回了结果
          console.log(`\n [结果：${JSON.stringify(part.output)}]`)
          if (lastToolCall) {
            recordResult(lastToolCall.name, lastToolCall.input, part.output)
          }
          break;
      }
    }

    if (shouldBreak) {
      console.log(`\n [死循环检测触发，Agent已停止]`);
      break
    }

    // 拿到这一步的完整结果，追加到消息历史
    const stepMessages = await result.response
    messages.push(...stepMessages.messages)
    
    // 退出条件：模型没有再需要调用的工具了
    if (!hasToolCall) {
      if (fullText) console.log();
      break
    }

    // 如果还有工具调用
    console.log(' → 模型还在工作，继续下一步... ');
    
  }

  if (step >= MAX_STEPS) {
    console.log('\n [达到最大步骤限制，强制停止]');
  }

}