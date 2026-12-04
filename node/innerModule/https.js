const https = require('node:https');

https.get('https://api.juejin.cn/content_api/v1/content/article_rank?category_id=1&type=hot&count=3&from=1&aid=2608&uuid=7145810834685003271&spider=0'
    ,(res) => {
        let chunk = ''

        res.on('data',(data) => {  // 监听data事件，每次收到数据时触发
            chunk += data;
            
        })
        res.on('end',() => {
            console.log(chunk);
        })
    }
)


// fetch('https://api.juejin.cn/content_api/v1/content/article_rank?category_id=1&type=hot&count=3&from=1&aid=2608&uuid=7145810834685003271&spider=0'
//     .then(res => res.json())
//     .then(data => console.log(data))
// )