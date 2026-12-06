// 答题页面需要的接口
// 1.先到数据库表 questions 随机获取第一题。
// 同时拿着这道题的id到options 表中获取跟这道题相关的选项，返回给前端

// 2.当前端点击下一题时
// 将当前前端回答的题的答案提交到数据库表 responses_answers 中、并记录是否回答正确
// 需要到数据库questions 表中随机获取下一道题，但是不能重复获得已经回答过的题目。
// 同时到options 表中获取跟这道题相关的选项返回给前端

// 3.当前端提交了所有题的答案时，根据数据库表 responses_answers 中记录的数据，计算出用户回答的得分
// 并将得分返回给前端

import Router from '@koa/router';
const router = new Router();
import db from '../config/db.js';

router.get('/question', async (ctx) => {
    // 从questions 表中随机获取第一题
    const [questionRows] = await db.query('SELECT * FROM questions LIMIT 1');
    // 从options 表中获取跟这道题相关的选项
    const [optionsRows] = await db.query('SELECT * FROM options WHERE question_id = ?', [questionRows[0].id]);
    // console.log(optionsRows);
    ctx.body = {
        question: questionRows[0].title,
        // 拿到每一个对象中的label和content属性
        options: optionsRows.map(item => ({
            label: item.label,
            content: item.content,
        })),
        question_list_count: 5,
    }
});

// 2.当前端点击下一题时
// 将当前前端回答的题的答案提交到数据库表 responses_answers 中、并记录是否回答正确
// 需要到数据库questions 表中随机获取下一道题，但是不能重复获得已经回答过的题目。
// 同时到options 表中获取跟这道题相关的选项返回给前端
router.post('/question', async (ctx) => {
    // 将当前前端回答的题的答案提交到数据库表 responses_answers 中、并记录是否回答正确
    
});





export default router;