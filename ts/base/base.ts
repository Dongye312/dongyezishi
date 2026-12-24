// 类型声明
let x: number = 0;
let y: string = 'hello';

// 类型推导
let c = 10;
let d:any = 'hello';
d = 100;

function add(a: number, b: number){
    return a + b;
}
console.log(add(1, 2));
