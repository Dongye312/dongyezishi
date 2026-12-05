import Koa from 'koa';
const app = new Koa();
import cors from '@koa/cors';

import homeRouter from './routes/home.js';

app.use(cors());
app.use(homeRouter.routes());

// app.use((ctx) => {
//     ctx.body = 'hello world';
//    })



   app.listen(3001, () => {
    console.log('server is running on port 3001');
   })
