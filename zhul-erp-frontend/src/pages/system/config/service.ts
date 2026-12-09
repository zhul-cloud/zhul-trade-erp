import { request } from '@umijs/max';

export type ConfigType = 'STRING' | 'INTEGER' | 'BOOLEAN' | 'JSON' | 'URL';

export interface ConfigItem {
  id: number;
  configKey: string;
  configName: string;
  configValue: string;
  configType: ConfigType;
  isBuiltin: number;
  isEncrypted: number;
  configGroup: string;
  remark: string;
  createBy: string;
  createTime: string;
  updateBy: string;
  updateTime: string;
  /** 是不是本公司自己的行（平台账号看平台的行也算）；只有自己的自定义项能删除 */
  own: boolean;
}

/** 全部配置（平台模板与本公司副本合并，同一个键一项），按写入先后排；设置页按分组成节、页内搜索，不分页 */
export const getConfigs = (): Promise<ConfigItem[]> =>
  request('/api/v1/system/configs', { method: 'GET' }).then(
    (r) => r.data ?? [],
  );

export interface SaveConfigPayload {
  configKey: string;
  configName: string;
  configValue: string;
  configType: ConfigType;
  configGroup: string;
  isEncrypted?: number;
  remark?: string;
}

export async function createConfig(data: SaveConfigPayload): Promise<void> {
  return request('/api/v1/system/configs', { method: 'POST', data });
}

export async function updateConfigValue(
  id: number,
  value: string,
): Promise<void> {
  return request(`/api/v1/system/configs/${id}`, {
    method: 'PUT',
    data: { value },
  });
}

export async function deleteConfig(id: number): Promise<void> {
  return request(`/api/v1/system/configs/${id}`, { method: 'DELETE' });
}

export async function uploadConfigImage(file: File): Promise<string> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await request('/api/v1/system/configs/upload-image', {
    method: 'POST',
    data: formData,
    requestType: 'form',
  });
  return res.data?.url;
}
