// const { Buffer } = require('node:buffer'); //引入Buffer类

// const buf = Buffer.from('hello world', 'utf-8');  //创建一个Buffer对象

// console.log(buf.toString());


const {Blob} = require('node:buffer');

const blob = new Blob(['hello there']);
console.log(blob);