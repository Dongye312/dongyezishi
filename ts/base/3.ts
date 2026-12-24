// 数组
// let arr = []
// let arr: number[]
// arr = [1, 2, 3]
// arr = [1, 2, '3']

let arr: (number | string)[] = [1, 2, 'a']

// let arr2:Array<number> = [1, 2]
let arr2:Array<number | string> = [1, 2, 'a']

let arr3 = []
// arr3.push(1)

const arr4:readonly number[] = [1, 2, 3]  // 只读数组, 不能修改数组的元素(不能添加、删除、修改元素)
// console.log(arr4[2]);
// arr4.push(4)
// arr4[1] = 4

const arr5: number[][]= [[1, 2, 3], [4, 5, 6]]
