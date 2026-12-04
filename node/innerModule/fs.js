const http = require('node:http');
const fs = require('node:fs');

// 创建一个HTTP服务器
const server = http.createServer((req, res) => {   // req：请求对象，res：响应对象
    // res.end('./picA.jpg');

    // fs.readFile('./picA.jpg',(err,data) => {
    //     // console.log(err,data);
    //     res.end(data);
    // })

    // const data = fs.readFileSync('./picA.jpg');
    // res.end(data);
    if(req.url === '/home'){
        res.end(fs.readFileSync('./picA.jpg'))
    }else if(req.url === '/about'){
        res.writeHead(200, {'Content-Type': 'text/plain;charset=utf-8'});
        res.end(fs.readFileSync('./info.txt'));
    }else {
        res.end('404 Not Found!');
    }
});

// 创建监听接口
server.listen(3001, () => {
  console.log('Server is running on port 3001');
});
