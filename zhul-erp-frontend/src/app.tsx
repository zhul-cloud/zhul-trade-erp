import type { Settings as LayoutSettings } from '@ant-design/pro-components';
import type { RequestConfig, RunTimeLayoutConfig } from '@umijs/max';
import { history, Link, request as umiRequest, useModel } from '@umijs/max';
import { Button } from 'antd';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import { ChevronDown, ChevronRight } from 'lucide-react';
import React from 'react';

// Initialize dayjs plugins globally
dayjs.extend(relativeTime);

import {
  ErrorBoundary,
  Footer,
  LangDropdown,
  OfflineBanner,
} from '@/components';
import { EmptyState } from '@/components/EmptyState';
import { Panel } from '@/components/ListLayout';
import PageTabs from '@/components/PageTabs';
import { tabsActions } from '@/components/PageTabs/store';
import PasteToUpload from '@/components/PasteToUpload';
import {
  AppLogo,
  MenuCount,
  NotificationBell,
  ShellStyle,
  SiderPeek,
  SkipLink,
  ThemeSettings,
  TopBar,
  UserMenu,
} from '@/components/Shell';
import { SiteFavicon } from '@/components/Shell/BrandLogo';
import { getMenuTree, type MenuItem } from '@/pages/system/menu/service';
import type { CurrentUser } from '@/services/zhul/auth';
import { type AppearanceInfo, getAppearance } from '@/services/zhul/public';
import { AppThemeSync, useAppTheme } from '@/theme/AppTheme';
import { buildShellSettings } from '@/theme/shell';
import { getThemeMode, getThemePreset } from '@/theme/store';
import { firstMenuPath, toProLayoutMenu } from '@/utils/menuOrder';
import { normalizePath } from '@/utils/tokenStore';
import defaultSettings from '../config/defaultSettings';
import { errorConfig } from './requestErrorConfig';

/** 主题切换时把外壳令牌（侧栏、顶栏、内容区）同步进 initialState.settings，ProLayout 从那里读 */
const ShellThemeSync: React.FC = () => {
  const { mode, preset } = useAppTheme();
  const { setInitialState } = useModel('@@initialState');
  // setInitialState 的引用会随 initialState 变化，依赖它会死循环，只在主题变化时同步
  const setterRef = React.useRef(setInitialState);
  setterRef.current = setInitialState;
  React.useEffect(() => {
    setterRef.current((s) => ({
      ...s,
      settings: {
        ...s?.settings,
        ...buildShellSettings(mode, preset),
      } as Partial<LayoutSettings>,
    }));
  }, [mode, preset]);
  return null;
};

/** 外壳设置 = 项目默认设置 + 当前主题对应的令牌（侧栏、顶栏、内容区） */
const initialShellSettings = () =>
  ({
    ...defaultSettings,
    ...buildShellSettings(getThemeMode(), getThemePreset()),
  }) as Partial<LayoutSettings>;
const loginPath = '/login';
const publicPaths = [
  loginPath,
  '/forget-password/step1',
  '/forget-password/step2',
  '/forget-password/step3',
  '/forget-password/done',
];

/**
 * @see https://umijs.org/docs/api/runtime-config#getinitialstate
 * */
export async function getInitialState(): Promise<{
  settings?: Partial<LayoutSettings>;
  currentUser?: CurrentUser & {
    permissions?: string[];
    tenantName?: string;
  };
  loading?: boolean;
  fetchUserInfo?: () => Promise<
    (CurrentUser & { permissions?: string[]; tenantName?: string }) | undefined
  >;
  // 侧边栏的顺序/名称/图标/层级全部来自「菜单管理」的原始树，而不是 routes.ts 里
  // 写死的书写顺序/英文 name——由 layout 里的 menu.request 直接转成 ProLayout 菜单数据
  menuTree?: MenuItem[];
  /** 外观（系统名称、Logo 等，平台统一），侧栏与浏览器标签使用 */
  appearance?: AppearanceInfo;
  /** 侧边栏是否收起：顶栏左侧的按钮切换（audit UI-041） */
  collapsed?: boolean;
  /** 收起侧栏时鼠标移上去临时浮出展开（SiderPeek） */
  siderPeek?: boolean;
}> {
  const fetchUserInfo = async () => {
    try {
      const userStr = localStorage.getItem('zhul_user');
      if (!userStr) {
        const { pathname, search, hash } = history.location;
        history.replace(
          `${loginPath}?redirect=${encodeURIComponent(pathname + search + hash)}`,
        );
        return undefined;
      }
      const currentUser = JSON.parse(userStr) as CurrentUser;

      // 权限列表统一由后端算好再给前端：已经把平台超管/租户套餐/角色三层限制都
      // 算进去了（管理员账号不再是前端直通的万能通行证，租户套餐没给的菜单/按钮，
      // 即使是租户自己的管理员登录也不会出现在这份列表里）。
      // 走统一的 request（而非裸 fetch），token 过期时才能命中刷新重放逻辑
      try {
        const [permissions, seesOthers] = await Promise.all([
          umiRequest('/api/v1/auth/menus', { method: 'GET' }).then(
            (res): string[] => res.data ?? [],
          ),
          // 取不到就不显示列表的「我的 / 全部」，照常看权限范围内的全部
          umiRequest('/api/v1/auth/sees-others', {
            method: 'GET',
            skipErrorHandler: true,
          }).then(
            (res) => !!res.data,
            () => false,
          ),
        ]);
        return { ...currentUser, permissions, seesOthers };
      } catch {
        return { ...currentUser, permissions: [] };
      }
    } catch (_error) {
      const { pathname, search, hash } = history.location;
      history.replace(
        `${loginPath}?redirect=${encodeURIComponent(pathname + search + hash)}`,
      );
      return undefined;
    }
  };
  // 外观与用户信息并行加载；接口失败时 getAppearance 返回默认值，不影响进入系统
  const appearancePromise = getAppearance();
  // 如果不是登录页面，执行
  const { location } = history;
  if (!publicPaths.includes(normalizePath(location.pathname))) {
    const currentUser = await fetchUserInfo();
    // 国家清单和菜单同时开始取，但不等它：国家接口慢时首屏不跟着等，
    // 国家列在清单到之前显示占位，不先显示英文再跳（UI-139 C7）。
    // 动态导入：静态导入会让 app.tsx 和商品 service 互相引用（测试里报「初始化前访问」）
    if (currentUser) {
      import('@/pages/product/components/useCountries').then(
        (m) => m.preloadCountries(),
        () => undefined,
      );
    }
    const menuTree = currentUser
      ? await getMenuTree().catch(() => [])
      : undefined;
    return {
      fetchUserInfo,
      currentUser,
      menuTree,
      appearance: await appearancePromise,
      settings: initialShellSettings(),
    };
  }
  return {
    fetchUserInfo,
    appearance: await appearancePromise,
    settings: initialShellSettings(),
  };
}

/** 固定在标签栏最左边的首页：工作台；没有工作台权限时为菜单里第一个能访问的页面 */
const homePath = (initialState?: {
  currentUser?: { permissions?: string[] };
  menuTree?: MenuItem[];
}) => {
  const allowed = new Set(initialState?.currentUser?.permissions ?? []);
  if (allowed.has('/dashboard')) return '/dashboard';
  return firstMenuPath(toProLayoutMenu(initialState?.menuTree ?? [], allowed));
};

/** 侧栏占位宽度：卡片宽 244 + 左边距 16；收起后图标栏 64 + 16 */
const SIDER_WIDTH = 260;
const SIDER_COLLAPSED_WIDTH = 80;

// ProLayout 支持的api https://procomponents.ant.design/components/layout
export const layout: RunTimeLayoutConfig = ({
  initialState,
  setInitialState,
}) => {
  /** 内容区外壳：样式同步、顶栏和主要内容容器，正常页面和无权限页共用 */
  const shell = (body: React.ReactNode) => (
    <>
      <ShellThemeSync />
      <ShellStyle />
      <PasteToUpload />
      <SiteFavicon
        siteName={initialState?.appearance?.siteName}
        logoUrl={initialState?.appearance?.logoUrl}
      />
      <SkipLink target="main-content" />
      <TopBar>
        <ThemeSettings />
        <LangDropdown />
        <NotificationBell />
        <UserMenu />
      </TopBar>
      {/* 内容区：「跳到主要内容」的目标；antd 的 Layout.Content 已是 <main>，这里用 div */}
      <div id="main-content" tabIndex={-1} style={{ outline: 'none' }}>
        {body}
      </div>
    </>
  );
  return {
    // 侧栏是悬浮卡片（外壳原型 F1）：宽 244，左侧留 16 的边距，所以占位 260；收起后图标栏 64，占位 80
    siderWidth: SIDER_WIDTH,
    // 收起按钮在侧栏 Logo 右侧（AppLogo）；ProLayout 自带的浮动圆钮压在侧栏边线上，不用
    // 收起后鼠标移上去浮出展开：按展开渲染，占位宽度保持收起时的宽度
    collapsed: !!initialState?.collapsed && !initialState?.siderPeek,
    onCollapse: (collapsed) =>
      setInitialState((s) => ({ ...s, collapsed, siderPeek: false })),
    menuRender: (_props, dom) => <SiderPeek>{dom}</SiderPeek>,
    collapsedButtonRender: false,
    // 侧边栏菜单树完全由「菜单管理」的数据 + 当前用户的有效权限决定，不再从 umi 由
    // routes.ts 派生出的 menuData 上打补丁（那棵树里混着重定向占位节点，容易把只用
    // 于路由跳转、本该隐藏的节点误当成真实菜单项渲染出来），也直接忽略传入的
    // menuData 参数、完全用后端数据重新生成一份。改了 sort/name/icon 或套餐/角色
    // 权限，刷新页面即生效。
    // 用同步的 menuDataRender 而不是 menu.request：initialState.menuTree 在
    // getInitialState 里已经 await 过了，这里不需要再异步请求一次——ProLayout 的
    // menu.request 是异步的，会让菜单树先以空数组挂载、请求成功后才二次渲染，这次
    // 排查发现这个额外的异步重渲染会把每个菜单项的宽度算错（图标+文字被压缩到只有
    // 几十像素，文字被省略号截断到只剩第一个字）。同步渲染没有这个问题。
    menuDataRender: () => {
      const allowed = new Set(initialState?.currentUser?.permissions ?? []);
      return toProLayoutMenu(initialState?.menuTree ?? [], allowed);
    },
    menu: { locale: false, collapsedWidth: SIDER_COLLAPSED_WIDTH },
    // 菜单组的箭头：收起时向右、展开时向下（外壳原型 F1）
    menuProps: {
      // 收起时不弹出子菜单：鼠标移上去整个侧栏会浮出展开
      triggerSubMenuAction: 'click',
      expandIcon: ({ isOpen }: { isOpen?: boolean }) =>
        isOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />,
    },
    menuItemRender: (item, dom) => {
      if (item.path) {
        return (
          // display:block + width:100%：<a> 默认是 inline，百分比宽度的子元素
          // （ProComponents 菜单项内部布局靠 width:100% 撑满）在 inline 容器里没有
          // 明确的包含块可以撑，会直接退化成按内容收缩——图标+文字被压缩到几十像素，
          // 文字用省略号只剩第一个字。这是这次改动之外一直存在的旧问题，只是之前
          // 只用无障碍树核对过文字内容，没有真的用截图看过侧边栏才没发现。
          <Link
            to={item.path}
            prefetch
            style={{ display: 'block', width: '100%', position: 'relative' }}
            onClick={(e) => {
              // 普通左键点菜单：切到该菜单的标签（没有就新建）；Ctrl/⌘/Shift/中键仍按浏览器方式在新窗口打开
              if (
                e.button !== 0 ||
                e.metaKey ||
                e.ctrlKey ||
                e.shiftKey ||
                e.altKey
              )
                return;
              e.preventDefault();
              tabsActions.openMenu(item.path as string);
            }}
          >
            {dom}
            <MenuCount path={item.path} />
          </Link>
        );
      }
      return dom;
    },
    // 侧栏顶部：Logo、站点名、公司名和收起按钮；当前用户在顶栏右端的头像菜单里
    // 点侧栏顶部（Logo、站点名）切到首页标签；ProLayout 默认跳到 /，会多开一个标签
    onMenuHeaderClick: () => {
      const home = homePath(initialState);
      if (home) tabsActions.openMenu(home);
    },
    menuHeaderRender: (_logo, _title, props) => (
      <AppLogo collapsed={props?.collapsed} />
    ),
    footerRender: () => <Footer />,
    onPageChange: () => {
      const { location } = history;
      // 如果没有登录，重定向到 login
      if (
        !initialState?.currentUser &&
        normalizePath(location.pathname) !== loginPath
      ) {
        history.replace(
          `${loginPath}?redirect=${encodeURIComponent(location.pathname + location.search + location.hash)}`,
        );
        return;
      }
      // 首页默认是工作台；没有工作台权限的账号（如兼职采购）改去菜单里第一个能访问的页面，避免 404
      const allowed = new Set(initialState?.currentUser?.permissions ?? []);
      if (
        initialState?.currentUser &&
        ['/', '/dashboard'].includes(normalizePath(location.pathname)) &&
        !allowed.has('/dashboard')
      ) {
        const home = firstMenuPath(
          toProLayoutMenu(initialState?.menuTree ?? [], allowed),
        );
        if (home) history.replace(home);
      }
    },
    bgLayoutImgList: [],
    links: [],
    // Replace ProLayout's default ErrorBoundary with our offline-aware version,
    // so chunk load errors show friendly messages instead of "Something went wrong."
    ErrorBoundary,
    // 没有页面权限：用公共空状态的「无权限」，不用 antd Result 的默认插画（UI-117，检查表 #20）；
    // umi 会用它替换整个内容区，所以外壳（顶栏、页签、样式）要一起渲染，否则顶栏消失、侧栏贴边（UI-129）
    unAccessible: shell(
      <Panel style={{ padding: 24 }}>
        <EmptyState
          kind="forbidden"
          title="没有这个页面的权限"
          description="需要管理员给你的角色开通这个页面"
          action={<Button onClick={() => history.push('/')}>回到首页</Button>}
        />
      </Panel>,
    ),
    childrenRender: (children) =>
      shell(
        initialState?.currentUser ? (
          <PageTabs
            userKey={String(initialState.currentUser.userid ?? '')}
            homePath={homePath(initialState)}
            canOpen={(p) =>
              (initialState.currentUser?.permissions ?? []).includes(p)
            }
          />
        ) : (
          children
        ),
      ),
    ...initialState?.settings,
    // 放在 settings 之后：浏览器标签标题「页面名称 - 系统名称」取外观，覆盖 defaultSettings 里写死的名称
    title: initialState?.appearance?.siteName ?? initialState?.settings?.title,
  };
};

/**
 * @name request 配置，可以配置错误处理
 * 它基于 axios 提供了一套统一的网络请求和错误处理方案。
 * @doc https://umijs.org/docs/max/request#配置
 */
export const request: RequestConfig = {
  baseURL: '',
  withCredentials: true,
  ...errorConfig,
};

/** 主题同步放在 innerProvider：它在 antd 的 ConfigProvider 之内，所有页面（含没有外壳的向导页）都被覆盖 */
export function innerProvider(container: React.ReactNode) {
  return <AppThemeSync>{container}</AppThemeSync>;
}

export function rootContainer(container: React.ReactNode) {
  return (
    <>
      <OfflineBanner />
      <ErrorBoundary>{container}</ErrorBoundary>
    </>
  );
}
