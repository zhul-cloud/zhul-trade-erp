import { readableRequestMessage } from './bizMessage';

/** UI-139 harden：静默请求断网、超时、网关报错时不把 axios 的英文给用户看 */
describe('readableRequestMessage', () => {
  const online = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(navigator),
    'onLine',
  );
  afterEach(() => {
    if (online)
      Object.defineProperty(Object.getPrototypeOf(navigator), 'onLine', online);
  });

  it('服务没响应、断网分开说', () => {
    expect(readableRequestMessage('Network Error')).toBe(
      '服务器没有响应，请稍后重试',
    );
    Object.defineProperty(Object.getPrototypeOf(navigator), 'onLine', {
      configurable: true,
      get: () => false,
    });
    expect(readableRequestMessage('Network Error')).toBe(
      '网络不可用，请检查网络连接后重试',
    );
  });

  it('超时、网关错误、中断换成中文；网关 403 不说成没权限', () => {
    expect(readableRequestMessage('timeout of 15000ms exceeded')).toBe(
      '服务器响应超时，请稍后重试',
    );
    expect(readableRequestMessage('Request failed with status code 502')).toBe(
      '请求失败（HTTP 502），请稍后重试',
    );
    expect(readableRequestMessage('Request failed with status code 403')).toBe(
      '请求失败（HTTP 403），请稍后重试',
    );
    expect(readableRequestMessage('canceled')).toBe('请求被中断，请重试');
  });

  it('后端给的中文原因原样返回', () => {
    for (const m of [
      '无权限访问',
      '结汇单不存在',
      '系统错误',
      'Error code 7',
    ]) {
      expect(readableRequestMessage(m)).toBe(m);
    }
  });
});
