let x:any = 1;
x = 'hello';
x = [];

let y:unknown = 1;
y = 'hello';
y = [];
y = true;

// let z:number = 1;
// z = x
// z = y  //不能将类型“unknown”分配给类型“number”

// let a:never   // never 类型不会有任何值
// a = 1;