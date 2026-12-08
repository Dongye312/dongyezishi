import {useRef, useState} from 'react'
import './App.css'

function App() {
    const inputRef = useRef(null)
    const [output, setOutput] = useState('')    // [ ' ' , () => {} ]

    async function send() {
        if (!inputRef.current.value) return

        setOutput('思考中...')   // 在用户点击后在输入框显示“思考中...”

        // 将用户的输入发送给LLM
        const endPoint = 'https://api.deepseek.com/chat/completions'
        const headers = {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer API_KEY',
        }
        const response = await fetch(endPoint,{
            method: 'POST',
            headers,
            body: JSON.stringify({
                model: 'deepseek-flash',
                messages:[
                    {role:'user', content: inputRef.current.value}
                ],
                // stream: false    // 非流式输出
                stream: true,   // 流式输出
            })
        })
        // 获取大模型的非流式响应
        // const data = await response.json()
        // console.log(data);
        // setOutput(data.choices[0].message.content)  // 返回模型返回的结果

        // 获取大模型的流式响应
        const reader = response.body.getReader()
        const decoder = new TextDecoder()    // 解码器
        let done = false
        let buffer = ''
        setOutput('')
        while (!done){
            const {done: doneFlag, value} = await reader.read()
            done = doneFlag
            const chunkValue = buffer + decoder.decode(value)   // 逐个解析流式响应
            // console.log(chunkValue);
            buffer = ''

            const lines = chunkValue.split('\n').filter(line => line.startsWith('data:'))  //  过滤出以"data:"开头的响应
            for (let i = 0; i < lines.length; i++){
                const line = lines[i]
                const incoming = line.slice(6)     // 去掉"data:"前缀
                if (incoming === '[DONE]'){
                    done = true
                    break
                }
                const data = JSON.parse(incoming)
                // console.log(data.choices[0].delta.content);
                const delta = data.choices[0].delta.content  || ''
                if (delta){
                    setOutput((prev) => {    // prev 是output 上一次的值
                        return prev + delta
                    })
                }
            }
        }
    }
  return (
    <div>
        <div className='input'>
            <input type='text' placeholder='请输入' ref={inputRef} />
            <button onClick={send}>发送</button>
        </div>

        <div className='output'>{output}</div>

    </div>
  )
}

export default App