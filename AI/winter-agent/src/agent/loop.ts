import { streamText, type ModelMessage } from 'ai'

const MAX_STEPS = 10;  // 最大循环次数

export async function agentLoop (model: any, tools: any, messages: ModelMessage[], system: string) {
    let step = 0  // 当前循环次数

    while (step < MAX_STEPS) {
        step++
        console.log(`\n ----step ${step} ----`)
        const result = streamText({
            model: model as any,
            messages,
            system,
            tools
        })

        let hasToolCall = false
        let fullText = ''

        for await (const part of result.fullStream) {
            switch (part.type) {
                case 'text-delta':     // 模型没有要调用工具，直接输出文本
                    process.stdout.write(part.text)
                    fullText += part.text
                    break;
                case 'tool-call':      // 模型调用了工具
                    console.log(`\n [调用:${part.toolName}(${JSON.stringify(part.input)})]`)
                    hasToolCall = true
                    break;
                case 'tool-result':    // 工具返回了结果
                    console.log(`\n [结果:${JSON.stringify(part.output)}]`)
                    break;
            }
        }

        // 拿到这一步的完整结果，追加到消息历史
        const stepMessage = await result.response
        messages.push(...stepMessage.messages)

        // 退出条件：模型没有再需要调用的工具了 
        if (!hasToolCall) {
            if (fullText)  console.log();
            break
        }

        // 如果还有工具调用
        console.log(' -> 模型还在工作，继续下一步... ');
        
    }

    if (step >= MAX_STEPS) {
        console.log('\n [达到最大步骤限制，强制停止]');
    }

}