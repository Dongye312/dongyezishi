// setTimeout(() => {
//   console.log('3秒后调用');
// }, 3000);  

// let a = 1
// console.log(a);
const p = new Promise((resolve, reject)=>{
  // 这里放异步任务
  setTimeout(()=>{
    const res = true;
    if(res){
      resolve("拿到成功的数据啦");
    }else{
      reject("请求失败了");
    }
  },3000)
})
p.then((data)=>{
  console.log("then收到：",data)
}).catch((err)=>{
  console.log("catch捕获错误：",err)
})
