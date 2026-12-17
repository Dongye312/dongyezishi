import { useRef, useState } from 'react'

export default function App() {
  const [output, setOutput] = useState('思考中...')
  const inputRef = useRef(null)

  const sendMessage = async () => {
    const msg = inputRef.current.value
    if (!msg) {
      return
    }

    const endpoint = 'http://localhost:3000/chat'
    // const response = await fetch(endpoint, {
    //   method: 'GET',
    //   params: {
    //     msg
    //   }
    // })
    // const data = await response.json()
    // console.log(data)
    // 因为后端提供的接口中要跟前端建立持久连接，且返回的是事件流，所以这里不能使用 fetch 方法，而是使用 EventSource 方法
    const eventSource = new EventSource(`${endpoint}?msg=${msg}`)  // 创建事件源
    eventSource.addEventListener('message', (event) => {  // 监听后端返回的事件流
    //   console.log(event.data)
    setOutput(prev => prev + event.data)
    })
    eventSource.addEventListener('end', () => {
      eventSource.close()
    })
  }

  return (
    <div>
      <div>
        <input type="text" placeholder="请输入" ref={inputRef} />
        <button onClick={sendMessage}>发送</button>
      </div>

      <div className="output">{output}</div>
    </div>
  )
}