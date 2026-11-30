/**
 * 记住后端以 HTTP 200 拒绝时给的原因（业务限制，如「客户在公海，认领后才能操作」）。
 * 页面的错误状态大多只存了文字，ErrorHint 用它区分「业务不允许」和「网络、服务出错」：前者重试没有意义（UI-127）。
 */
const messages = new Set<string>();

export const rememberBizMessage = (message?: string) => {
  if (message) messages.add(message);
};

export const isBizMessage = (message: string) => messages.has(message);
