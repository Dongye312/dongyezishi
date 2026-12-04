const Router = require('@koa/router')
const router = new Router()
const fs = require('fs')


router.get('/home',(ctx) =>{
    ctx.body = fs.readFileSync('./template/home.html','utf-8')
    console.log(ctx.body)
})
router.get('/about',(ctx) =>{
    ctx.body = '关于'
})

module.exports = router