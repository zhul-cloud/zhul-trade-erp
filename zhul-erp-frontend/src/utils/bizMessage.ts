/**
 * 记住后端以 HTTP 200 拒绝时给的原因（业务限制，如「客户在公海，认领后才能操作」）。
 * 页面的错误状态大多只存了文字，ErrorHint 用它区分「业务不允许」和「网络、服务出错」：前者重试没有意义（UI-127）。
 */
const messages = new Set<string>();

export const rememberBizMessage = (message?: string) => {
  if (message) messages.add(message);
};

export const isBizMessage = (message: string) => messages.has(message);

/**
 * 没拿到后端原因的请求错误（断网、服务没响应、超时、网关返回的 HTML 页）：axios 的英文报错换成中文说法（UI-139 harden）。
 * 静默请求（skipErrorHandler）不经请求层的提示，页面直接显示 readBizError(e).message，
 * 否则错误态里会出现「Network Error」「Request failed with status code 502」。断网、服务没响应、HTTP 状态码的说法
 * 与 requestErrorConfig 的提示一致（断网同 app.request.offline），超时、中断是这里补的（请求层没有单独提示）；
 * 后端给了中文原因的原样返回。
 */
export const readableRequestMessage = (message: string): string => {
  if (/^Network Error$/i.test(message)) {
    return typeof navigator !== 'undefined' && navigator.onLine === false
      ? '网络不可用，请检查网络连接后重试'
      : '服务器没有响应，请稍后重试';
  }
  if (/^timeout of \d+ms exceeded$/i.test(message)) {
    return '服务器响应超时，请稍后重试';
  }
  const http = /^Request failed with status code (\d{3})$/i.exec(message);
  if (http) {
    // 网关、WAF、CDN、OSS 直接拒绝（不是后端的统一格式）时没有中文原因。后端没权限时以 HTTP 200 返回 FORBIDDEN，
    // 走不到这里，所以 403 也不能说成账号没权限
    return `请求失败（HTTP ${http[1]}），请稍后重试`;
  }
  if (/^(canceled|Request aborted)$/i.test(message)) {
    return '请求被中断，请重试';
  }
  return message;
};
