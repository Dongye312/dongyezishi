const Router = require('@koa/router')
const router = new Router()

router.get('/login',(ctx) =>{
    ctx.body = '登录成功'
})
router.get('/register',(ctx) =>{
    ctx.body = {
        code:'200',
        msg:'注册成功'
    }
})

module.exports = router