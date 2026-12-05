const Router = require('@koa/router')
const router = new Router()
const fs = require('fs')


router.get('/home',(ctx) =>{
    ctx.body = fs.readFileSync('./template/home.html','utf-8')
    console.log(ctx.body)
})
router.get('/about',(ctx) =>{
    ctx.body = fs.readFileSync('./template/about.html','utf-8')
    console.log(fs.readFileSync('./template/about.html','utf-8'))
})

module.exports = router