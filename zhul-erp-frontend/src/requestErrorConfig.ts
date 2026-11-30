import type { RequestOptions } from '@@/plugin-request/request';
import type { RequestConfig } from '@umijs/max';
import { getIntl } from '@umijs/max';
import { message, notification } from 'antd';
import axios from 'axios';
import { refreshToken as refreshTokenApi } from '@/services/zhul/auth';
import { rememberBizMessage } from '@/utils/bizMessage';
import {
  clearToken,
  getToken,
  isAuthPath,
  updateTokenInPlace,
} from '@/utils/tokenStore';

// 错误处理方案： 错误类型
enum ErrorShowType {
  SILENT = 0,
  WARN_MESSAGE = 1,
  ERROR_MESSAGE = 2,
  NOTIFICATION = 3,
  REDIRECT = 9,
}
// 与后端约定的响应数据格式：{ code: 0 表示成功, message, data }
interface ResponseStructure {
  code: number;
  message: string;
  data: unknown;
}

// errorThrower 挂在 Error 实例上的附加信息
interface BizErrorInfo {
  errorCode: number;
  errorMessage: string;
  showType: ErrorShowType;
  data: unknown;
}

function buildBizError(
  code: number,
  msg: string,
  data: unknown,
  response?: unknown,
): Error {
  const error: any = new Error(msg);
  // 保留原始响应：各页面的 readBizError 会优先读 response.data.message
  if (response) error.response = response;
  // 没有 response 的是 HTTP 200 的业务拒绝
  else rememberBizMessage(msg);
  error.name = 'BizError';
  error.info = {
    errorCode: code,
    errorMessage: msg,
    showType: ErrorShowType.ERROR_MESSAGE,
    data,
  };
  return error;
}

// Token 刷新单飞：并发的多个 401 只触发一次 /auth/refresh 调用
let refreshingPromise: Promise<string | null> | null = null;

function getRefreshedAccessToken(): Promise<string | null> {
  if (!refreshingPromise) {
    refreshingPromise = refreshTokenApi()
      .then((res) => {
        if (res.code === 0 && res.data?.accessToken) {
          updateTokenInPlace(res.data.accessToken);
          return res.data.accessToken;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        refreshingPromise = null;
      });
  }
  return refreshingPromise;
}

let redirectingToLogin = false;

/** 登录过期：跳登录页。返回 true 表示已开始跳转 */
function redirectToLoginExpired(): boolean {
  clearToken();
  localStorage.removeItem('zhul_user');
  const { pathname, search, hash } = window.location;
  // 已经在登录页（如刚退出登录，之前发出的请求才返回未登录）：不再跳转，否则登录后会跳回登录页
  if (isAuthPath(pathname)) return false;
  // 同时过期的多个请求只跳一次
  if (!redirectingToLogin) {
    redirectingToLogin = true;
    window.location.href = `/login?redirect=${encodeURIComponent(pathname + search + hash)}&reason=token_expired`;
  }
  return true;
}

/**
 * @name 错误处理
 * pro 自带的错误处理， 可以在这里做自己的改动
 *
 * 注意：umi 生成的 .umi/plugin-request/request.ts 只在响应体 `success === false`
 * 时才会调用下面的 errorThrower（这是旧版 ant-design-pro 的响应契约）。本项目后端返回
 * `{ code, message, data }`（code !== 0 表示失败），不带 success 字段，因此 errorThrower
 * 实际不会被触发 —— 真正生效的失败拦截逻辑在下方 responseInterceptors 中实现。
 * errorThrower 仍保留、按新契约实现，避免未来该生成文件调整后再次踩坑。
 * @doc https://umijs.org/docs/max/request#配置
 */
export const errorConfig: RequestConfig = {
  // 错误处理： umi@3 的错误处理方案。
  errorConfig: {
    // 错误抛出（见上方说明，当前实际不会被 umi 生成的拦截器调用）
    errorThrower: (res) => {
      const { code, message: msg, data } = res as unknown as ResponseStructure;
      if (code !== 0) {
        throw buildBizError(code, msg, data);
      }
    },
    // 错误接收及处理
    errorHandler: (error: any, opts: any) => {
      if (opts?.skipErrorHandler) throw error;
      // 我们的 errorThrower 抛出的错误。
      if (error.name === 'BizError') {
        const errorInfo: BizErrorInfo | undefined = error.info;
        if (errorInfo) {
          const { errorMessage, errorCode } = errorInfo;
          switch (errorInfo.showType) {
            case ErrorShowType.SILENT:
              // do nothing
              break;
            case ErrorShowType.WARN_MESSAGE:
              message.warning(errorMessage);
              break;
            case ErrorShowType.ERROR_MESSAGE:
              message.error(errorMessage);
              break;
            case ErrorShowType.NOTIFICATION:
              notification.open({
                title: errorCode,
                description: errorMessage,
              });
              break;
            case ErrorShowType.REDIRECT:
              window.location.href = '/login';
              break;
            default:
              message.error(errorMessage);
          }
        }
      } else if (error.response) {
        // 非 2xx 且响应体不是后端统一格式（如网关 502 的 HTML 页），没有可用的中文原因
        message.error(`请求失败（HTTP ${error.response.status}），请稍后重试`);
      } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
        message.error(
          getIntl().formatMessage({
            id: 'app.request.offline',
            defaultMessage:
              'Network unavailable. Please check your connection and try again.',
          }),
        );
      } else if (error.request) {
        message.error('服务器没有响应，请稍后重试');
      } else {
        message.error('请求出错，请稍后重试');
      }
    },
  },

  // 请求拦截器
  requestInterceptors: [
    (config: RequestOptions) => {
      const token = getToken();
      if (token) {
        return {
          ...config,
          headers: {
            ...config.headers,
            Authorization: `Bearer ${token}`,
          },
        };
      }
      return config;
    },
  ],

  // 响应拦截器：本项目后端始终以 HTTP 200 返回 { code, message, data }，
  // 业务失败通过 code !== 0 表达，因此在这里统一识别并抛出，
  // 使各页面的 try/catch 能拿到真实的后端错误信息。
  responseInterceptors: [
    [
      async (response) => {
        // 非 JSON 响应（如 blob 文件下载）不做业务码校验
        const data = response.data as any;
        if (!data || typeof data.code !== 'number') {
          return response;
        }
        if (data.code === 401) {
          const url: string = (response.config as any)?.url || '';
          const isAuthEndpoint = [
            '/api/v1/auth/refresh',
            '/api/v1/auth/login',
            '/api/v1/auth/logout',
          ].some((p) => url.includes(p));
          // 未登录页/登录/登出/刷新接口自身返回 401 时不再尝试刷新，直接跳转登录页
          if (!isAuthEndpoint) {
            const newToken = await getRefreshedAccessToken();
            if (newToken) {
              // 重放用裸 axios，不经过本拦截器：在这里做同样的业务码校验，业务失败按真实原因拒绝，
              // 不能当成功返回；重放的 HTTP 错误按原错误抛出，不当成登录过期（audit UI-002）
              const replayed = await axios({
                ...response.config,
                headers: {
                  ...response.config?.headers,
                  Authorization: `Bearer ${newToken}`,
                },
              });
              const body = replayed.data as any;
              if (!body || typeof body.code !== 'number' || body.code === 0) {
                return replayed;
              }
              if (body.code !== 401) {
                throw buildBizError(body.code, body.message, body.data);
              }
              // 新令牌仍被拒：按登录过期处理
            }
          }
          // 正在跳登录页：请求不再返回（既不成功也不报错），页面不会闪出「加载失败」之类的提示
          if (redirectToLoginExpired()) return new Promise<never>(() => {});
          return response;
        }
        if (data.code !== 0) {
          throw buildBizError(data.code, data.message, data.data);
        }
        return response;
      },
      // 非 2xx 响应（参数错误 400、方法不对 405、接口不存在 404、系统错误 500 等）：
      // 后端同样返回 { code, message }，转成与业务失败一致的错误，统一显示后端的中文原因
      (error: any) => {
        const data = error?.response?.data;
        if (data && typeof data.code === 'number' && data.message) {
          throw buildBizError(
            data.code,
            data.message,
            data.data,
            error.response,
          );
        }
        throw error;
      },
    ],
  ],
};
