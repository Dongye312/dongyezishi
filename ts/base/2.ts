// 类型系统
// boolean\string\number\object\symbol\null\undefined\bigint

let a = "hello"  // string 类型
let b = new String("hello")   //String (包装对象类型)
// b = a  // 可以将 string 类型赋值给 String 类型
// a = b  // 不可以将 String 类型赋值给 string 类型

let obj:Object  // 广义对象类型
obj = true
obj = {}
obj = []
obj = 'hi'
obj = 1
// obj = null

let obj2: {}  // 空对象类型
obj2 = {}
obj2 = []
obj2 = 'hi'
obj2 = 1

let obj3: object  // 狭义对象类型
obj3 = {}
obj3 = []
obj3 = function() {}
// obj3 = '123'


let s: 'hello'  // 值类型
s = 'hello'
// s = 'hi'


let f: number | string  // 联合类型
f = 1
f = '123'

let gender: 'male' | 'female'
gender = 'male'
gender = 'female'


let h:string & number  // 交叉类型: 同时是 string 类型和 number 类型

let j: {name: string} & {age: number}
j = {
    name: '张三',
    age: 18,
    // gender: 'male'  // 不能指定未知属性
}


type Age = number | string
let age: Age = 18


const k = {x: 0}
type T0 = typeof k  // {x: number}