// // 模块化
// const {add} = require('./add.js');

// console.log(add);


// 引入minus.js
// import minus from './minus.js';

// console.log(minus(10, 5));


import {formatDate, minus} from './minus.js';

console.log(formatDate(new Date()));
console.log(minus(10, 5));
