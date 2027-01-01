import { jsonSchema } from "ai";
import { resolve } from "node:dns";

export interface ToolDefinition {
    name: string,
    description: string,
    parameters: Record<string, unknown>,   // json schema
    isConcurrecySafe?: boolean,    // 能否并行
    isReadOnly?: boolean,     // 是否只读
    maxResultsChars?: number,     // 最大返回字符数
    execute: (input: any) => Promise<unknown>
}

const DEFAULT_MAX_RESULTS_CHARS = 3000    // 默认最大返回字符数

export class ToolRegistry {
    private tools = new Map<string, ToolDefinition>()   // 工具注册表

    // 定义三个状态构成一把读写锁
    private exclusiveLock = false   // 独占锁持有者
    private concurrentCount = 0     // 共享锁持有者数量
    private waitQueue: Array<() => void> = []   // 需要等待的工具

    register(...tools: ToolDefinition[]) {
        for (const tool of tools) {
            this.tools.set(tool.name, tool)
        }
    }

    get(name: string) {
        return this.tools.get(name)
    }

    getAll() {
        return [...this.tools.values()]
    }

    // 获取独占锁
    private async acquireExclusive(): Promise<void> {
        while (this.exclusiveLock || this.concurrentCount > 0) {
            await new Promise<void>(resolve => this.waitQueue.push(resolve))
        }
        this.exclusiveLock = true
    }

    // 释放独占锁
    private releaseExclusive() {
        this.exclusiveLock = false
        this.drainQueue()   // 通知队列中的工具可以继续执行
    }

    private drainQueue() {
        const waiting = this.waitQueue.splice(0)
        for (const resolve of waiting) resolve()
    }

    // 获取共享锁
    private async acquireConcurrent(): Promise<void> {
        while (this.exclusiveLock) {
            await new Promise<void>(resolve => this.waitQueue.push(resolve))
        }
        this.concurrentCount++
    }

    // 释放共享锁
    private releaseConcurrent() {
        this.concurrentCount--
        if (this.concurrentCount === 0) {
            this.drainQueue()   // 通知队列中的工具可以继续执行
        }
    }

    toAISDKFormat() {
        const result: Record<string, any> = {}    // 工具函数被格式化为AISDK格式之后的结果
        for (const [name, tool] of this.tools) {
            const maxChars = tool.maxResultsChars
            const executeFn = tool.execute
            const isSafe = tool.isConcurrecySafe === true
            const registry = this

            result[name] = {
                description: tool.description,
                inputSchema: jsonSchema(tool.parameters as any),
                execute: async (input: any) => {
                    if (isSafe) {
                        await registry.acquireConcurrent()   // 获取共享锁
                        console.log(` [并发] ${name} 获取共享锁`);
                    } else {
                        await registry.acquireExclusive()   // 获取独占锁
                        console.log(` [串行] ${name} 获取独占锁，其他工作等待执行`);
                    }

                    try {
                        const raw = await executeFn(input)
                        const text = typeof raw === 'string' ? raw : JSON.stringify(raw, null, 2)
                        return turncateResult(text, maxChars)
                    } finally {
                        // 不论前面的工具执行是否成功，都要释放锁
                        if (isSafe) {
                            registry.releaseConcurrent()   // 释放共享锁
                        } else {
                            registry.releaseExclusive()   // 释放独占锁
                        }
                    }
                }

            }

        }
        return result
    }
}

export function turncateResult(text: string, maxChars: number = DEFAULT_MAX_RESULTS_CHARS) {
    if (text.length <= maxChars) {
        return text
    }

    const headSize = Math.floor(maxChars * 0.6)
    const tailSize = maxChars - headSize
    const head = text.slice(0, headSize)
    const tail = text.slice(-tailSize)
    const dropped = text.length - headSize - tailSize
    return `${head}\n\n...[省略${dropped}个字符]...\n\n${tail}`
}