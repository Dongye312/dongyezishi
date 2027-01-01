import { type ToolDefintion } from './tool-registry.ts'
import { execSync } from 'node:child_process'   // 用于执行shell指令

export const bashTool: ToolDefintion = {
  name: 'bash',
  description: '执行shell指令并返回输出，适合运行脚本、检查环境和执行构建等操作',
  parameters: {
    type: 'object',
    properties: { command: { type: 'string', description: '要执行的shell指令' }, },
    required: ['command'],
    additionalProperties: false,
  },
  isConcurrecySafe: false,
  isReadOnly: false,
  maxResultsChars: 4000,
  execute: async ({ command }: { command: string }) => {
    try {
        execSync('echo test',{ stdio: 'ignore'})   // 执行命令，忽略输出
    } catch (error) {
        return `[bash 不可用] 当前Sandbox 不支持执行 shell 命令。本地终端运行 pnpm start 可使用bash工具`
    }
    try {
        const output = execSync(command,{
            encoding: 'utf-8',
            timeout: 10000,   // 超时时间10秒
            maxBuffer: 1024 * 1024,   // 1MB 的最大缓冲区(存放命令执行期间产生的输出)
         })
         return output || ('命令执行成功，无输出')
    } catch (error: any) {
        return `命令执行失败 (exit ${error.status || 1}): \n${error.stderr || error.message}`
    }
  },
}
