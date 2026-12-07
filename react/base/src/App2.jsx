import { useState } from 'react'
import Home from './Home.jsx'
import About from './About.jsx'

function App2() {
    const [ nav, setNav ] = useState('home')

  return (
    <div>
        <div className='header' style={{display:'flex',gap:'20px'}}>
            <div onClick={() => {setNav('home')}}>首页</div>
            <div onClick={() => {setNav('about')}}>关于</div>
        </div>
        <div className='content'>
            <div>
                {
                    nav === 'home' ? <Home></Home> : <About></About>
                }
            </div>
        </div>
    </div>
  )
}

export default App2