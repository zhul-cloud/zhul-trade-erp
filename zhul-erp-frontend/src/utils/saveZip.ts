import { request } from '@umijs/max';

/**
 * 下载后端打包好的 zip：从响应头取文件名触发浏览器下载；接口报错时（返回 JSON）抛出业务提示。
 * 传 body 时用 POST（素材库「下载选中」带素材清单，BUS-121），否则 GET 带 params。
 */
export async function saveZip(
  url: string,
  params: Record<string, string>,
  fallbackName: string,
  body?: unknown,
) {
  const res = await request<Blob>(url, {
    method: body === undefined ? 'GET' : 'POST',
    params,
    data: body,
    responseType: 'blob',
    getResponse: true,
    skipErrorHandler: true,
  });
  const data = res.data as Blob;
  if (data.type.includes('json')) {
    const json = JSON.parse(await data.text()) as { message?: string };
    throw new Error(json.message || '下载失败，请稍后重试');
  }
  const disposition =
    (res.headers as Record<string, string | undefined>)?.[
      'content-disposition'
    ] ?? '';
  const match = /filename\*=UTF-8''([^;]+)/.exec(disposition);
  const name = match ? decodeURIComponent(match[1]) : fallbackName;
  const href = window.URL.createObjectURL(data);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(href);
}
