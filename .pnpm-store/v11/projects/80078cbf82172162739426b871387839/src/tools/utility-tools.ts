import {jsonSchema} from 'ai'

export const weatherTool = {
    description: '查询指定城市的天气信息',
    inputSchema: jsonSchema({
        type:'object',
        properties:{
            city:{type:'string', description:'城市名称，如：“北京”、“上海”等'},
        },
        required:['city'],
        additionalProperties:false,  /// 不允许额外的属性，只允许 city 属性
    }),
    execute: async ({ city }:{ city: string }) => {
        // 假数据
        const mockWeather: Record<string, string> = {
            '北京':'晴，15 - 25摄氏度，东南风2级',
            '上海':'雨，10 - 20摄氏度，西北风3级',
            '广州':'阴，12 - 22摄氏度，东南风1级',
            '深圳':'晴，14 - 26摄氏度，西北风2级',
        }
        return mockWeather[city] || '未找到该城市的天气信息'
    }
}