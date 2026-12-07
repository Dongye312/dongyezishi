// 答题页面需要的接口
import Router from '@koa/router';
const router = new Router();
import db from '../config/db.js';

// 1.先到数据库表 questions 随机获取第一题。
// 同时拿着这道题的id到options 表中获取跟这道题相关的选项，返回给前端
router.get('/question', async (ctx) => {
    // 从questions 表中随机获取第一题
    const [rows] = await db.query('SELECT * FROM questions ORDER BY RAND() LIMIT 1');
    const data = rows[0];
    // 从options 表中获取跟这道题相关的选项
    const [optionsRows] = await db.query('SELECT * FROM options WHERE question_id = ?', [data.id]);
    // console.log(optionsRows);
    data.options = optionsRows;
    ctx.body = data;
});


// 3.当前端提交了所有题的答案时，根据数据库表 responses_answers 中记录的数据，计算出用户回答的得分
// 并将得分返回给前端




// 2.当前端点击下一题时
// 将当前前端回答的题的答案提交到数据库表 responses_answers 中、并记录是否回答正确
// 需要到数据库questions 表中随机获取下一道题，但是不能重复获得已经回答过的题目。
// 同时到options 表中获取跟这道题相关的选项返回给前端
router.get('/answer', async (ctx) => {
    // 从ctx.query中获取answer 参数
    const answer = ctx.query.answer;
    // console.log(answer);
    // 先去options 表中查询确定用户的回答隶属于哪道题
    const [optionsRows] = await db.query('SELECT question_id FROM options WHERE id = ?', [answer]);
    console.log(optionsRows);
    // 将用户的回答记录在response_answers 表中
    const isCorrect = optionsRows[0].is_correct;
    const [result] = await db.query('INSERT INTO response_answers (question_id, is_correct) VALUES (? , ?)', [optionsRows[0].question_id, isCorrect]);
    console.log(result);
    if (result.affectedRows > 0) {
        ctx.body = {
            code: 200,
            msg: '回答正确'
        }
    } else {
        ctx.body = {
            code: 400,
            msg: '回答错误'
        }
    }
});


export default router;