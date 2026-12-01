/**
 * 登录页的体验身份。
 * 这里只保留身份常量;行程、申请、集合点与目的地目录必须来自服务端,
 * 页面不再注入演示业务数据。
 */

export const DEMO_USER = { id: 'u_me', name: '陈默', phone: '+8613800138000' } as const;

export const DEMO_TRAVELER = { id: 'u_shen', name: '沈一', phone: '+8613900139000' } as const;

export const DEMO_ADMIN = {
  id: 'u_admin',
  name: '校园管理员',
  phone: '+8613700137000',
  isAdmin: true,
} as const;