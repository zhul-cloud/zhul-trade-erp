import { request } from '@umijs/max';
import type { StatusCounts } from '@/components/FilterInputs';

export interface PositionItem {
  id: number;
  code: string;
  name: string;
  sort: number;
  status: number;
  remark: string;
  createBy: string;
  createTime: string;
  updateBy: string;
  updateTime: string;
}

export interface PositionDeleteCheck {
  blocked: boolean;
  userCount: number;
  sampleUserNames: string[];
}

export async function getPositionList(params: {
  current?: number;
  pageSize?: number;
  name?: string;
  status?: number;
}): Promise<{
  data: PositionItem[];
  total: number;
  success: boolean;
  /** 各状态的条数，按除状态外的同一组条件计（UI-139 第 7 批） */
  statusCounts?: StatusCounts;
}> {
  const res = await request('/api/v1/system/positions', {
    method: 'GET',
    params: {
      page: params.current,
      pageSize: params.pageSize,
      name: params.name,
      status: params.status,
    },
  });
  return {
    data: res.data?.records ?? [],
    total: res.data?.total ?? 0,
    statusCounts: res.data?.statusCounts,
    success: true,
  };
}

export const getPositionDeleteCheck = (
  id: number,
): Promise<PositionDeleteCheck> =>
  request(`/api/v1/system/positions/${id}/delete-check`, {
    method: 'GET',
  }).then((r) => r.data);

/** 岗位编码由后端生成，创建后不可修改，不在请求里提交 */
export interface SavePositionPayload {
  name: string;
  sort?: number;
  status?: number;
  remark?: string;
}

export async function createPosition(data: SavePositionPayload): Promise<void> {
  return request('/api/v1/system/positions', { method: 'POST', data });
}

export async function updatePosition(
  id: number,
  data: SavePositionPayload,
): Promise<void> {
  return request(`/api/v1/system/positions/${id}`, { method: 'PUT', data });
}

export async function updatePositionStatus(
  id: number,
  status: number,
): Promise<void> {
  return request(`/api/v1/system/positions/${id}/status`, {
    method: 'PUT',
    data: { status },
  });
}

export async function deletePosition(id: number): Promise<void> {
  return request(`/api/v1/system/positions/${id}`, { method: 'DELETE' });
}
