// interface 接口  
interface Person {   // 定义对象的形状
    name: string
    age: number
    readonly gender: 'male' | 'female'
    girlfriend?: boolean
}

const c: Person  = {
    name: '张三',
    age: 18,
    gender: 'male',
} 