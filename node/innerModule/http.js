const http = require('node:http');

// 创建一个http服务器
const server = http.createServer((req, res) => {   // req：请求对象，res：响应对象
//     console.log(req.url);
//   res.end('hello world');
     if(req.url === '/home'){
        res.end('welcome to home page');
     }else if(req.url === '/about'){
        res.writeHead(200, {'Content-Type': 'text/plain;charset=utf-8'});  //http响应头
        res.end('欢迎进入页面');
     }else {
        res.end('404 Not Found!');
     }

});

// 监听端口
server.listen(3001, () => {
  console.log('Server is running on port 3001');
});