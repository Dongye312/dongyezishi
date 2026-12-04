const Koa = require('koa')
const app = new Koa()
const userRouter = require('./routes/user.js')
const homeRouter = require('./routes/home.js')

app.use(userRouter.routes())
app.use(homeRouter.routes())

// const Router = require('@koa/router')
// const router = new Router()

// router.get('/login',(ctx) =>{
//     ctx.body = '登录成功'
// })

// app.use(router.routes())

// function main(ctx){  // 中间件
//     ctx.body = 'hello koa'
// }

// app.use(main)

app.listen(3001,()=>{
    console.log('server is running at port 3001')
})
