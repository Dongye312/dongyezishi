// MCP 服务器
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { exec } from 'child_process'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'


const server = new McpServer({
  name: 'ABC',
  version: '1.0.0',
})

server.tool('ListFiles', '用于查找指定目录下的文件和文件夹', { path: z.string() }, async ({ path }) => {
  return new Promise((resolve, reject) => {
    exec(`dir ${path}`, (err, stdout, stderr) => {
      if (err) {
        reject(err)
      } else {
        resolve({
          content: [{type: 'text', text: `已经读取到目录${path}下的所有文件:\n${stdout}`}]
        })
      }
    })
  })
})

// 定义一个标准的进程通信接口
const transport = new StdioServerTransport()  // 创建了一个传输口 （一条高速）
await server.connect(transport)  // 将传输口挂到服务器上

console.log('MCP 服务器启动成功')