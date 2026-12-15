// 项目入口
import { getEmbeddings, getVector } from './utils/index.js';
import {fileURLToPath} from 'url';
import path from 'path';
import { LocalIndex } from 'vectra';

// console.log(fileURLToPath(import.meta.url));

// 构建向量数据库
// 往向量数据库中插入向量
export class SimpleRag{
    db = undefined;  // 向量数据库
    indexPath = ''  // 数据索引路径

    constructor(indexPath = '.vectra'){
        this.indexPath = path.join(fileURLToPath(import.meta.url), '..', indexPath);
    }

    async initialize(){
        const index = new LocalIndex(this.indexPath);  // 初始化索引
        if (!await index.isIndexCreated()){   // 当前索引地址上还未创建库
            await index.createIndex();     // 在这个索引地址上创建库
        }
        this.db = index;
        console.log('向量数据库初始化完成');
    }

    async add(text){
        const embeddings = await getEmbeddings(text);
        const res = []
        for (const embedding of embeddings){
            res.push(await this.db.insertItem(embedding))
        }
        // console.log(res);
        return res.map((item) => ({id: item.id}))
    }

    async del(items){
        if(!Array.isArray(items))items = [items];
        const res = []
        for (const item of items){
            await this.db.deleteItem(item.id)  // 删除向量
            res.push(item.id)
        }
        return res;
    }

    async query(text,topK = 5){
        const vector =  await getVector(text);
        const result = await this.db.queryItems(vector,text,topK);  // 向量相似度查找
        return result.map(({item,score}) => ({
            text: item.metadata.text,
            query: text,
            simularity: score,
            id: item.id,
        }))
    }

}

