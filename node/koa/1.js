const http = require('http')

// 创建一个http服务器
const server = http.createServer((req, res) => {
  if (req.url === '/login') {
    // 获取前端传输的账号密码
    // 去数据库中校验账号密码
    // 返回登录成功

  }else if (req.url === '/home') {
    // 检验当前的请求权限是否合法
    // 去数据中取数据
    // 返回数据给前端

  }else if (req.url === '/userInfo') {
    // 
    //
    //

  }
})
server.listen(3001)