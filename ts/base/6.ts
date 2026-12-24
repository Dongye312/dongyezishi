// 泛型
function getFirst<T>(arr: T[]):T {   // 函数的类型取决于返回值的类型
    return arr[0] as T   // 类型断言: 强制转换为 T 类型
}

getFirst([1, 2, 3])
