let a = 1
console.log(a);  // 不耗时  同步代码

for (let i = 0; i < 10000; i++) {
}   // 不耗时  同步代码


setTimeout(() => {    // 回调函数
  console.log('执行了');
}, 3000);  

setInterval(() => {    // 
  console.log('每3秒执行一次');
}, 3000);  


fetch('https://mock.mengxuegu.com/mock/66585c4db462b81cb3916d3e/songer/songer')  // 专门用来发送请求
.then(res => {
  return res.json()
})
.then(data => {
  console.log(data);
})