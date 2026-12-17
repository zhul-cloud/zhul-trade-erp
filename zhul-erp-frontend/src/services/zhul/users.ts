import { request } from '@umijs/max';

export interface UserOption {
  id: number;
  name: string;
}

/** 只列业务员（能建销售订单的人）或采购员（能下采购单的人），口径见后端 UserDuty（openspec feedback-1217） */
export type UserDuty = 'SALES' | 'PURCHASE';

/**
 * 负责人等下拉用的用户选项：只有 ID 和姓名，登录即可用（audit SEC-019）。
 * 列表筛选带 `history`：另外列出名下已有单据的人，否则换了角色、停用的人的旧单据筛不出来
 */
export async function getUserOptions(params?: {
  name?: string;
  status?: number;
  limit?: number;
  duty?: UserDuty;
  history?: boolean;
}): Promise<UserOption[]> {
  const res = await request('/api/v1/system/users/options', {
    method: 'GET',
    params,
  });
  return res.data ?? [];
}
