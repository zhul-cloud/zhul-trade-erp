import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import ConfigPage from './index';
import { deleteConfig, getConfigs, updateConfigValue } from './service';

let mockAccess: Record<string, boolean> = {};
let mockPlatform = true;

jest.mock('@umijs/max', () => ({
  useAccess: () => mockAccess,
  useLocation: () => ({ pathname: '/system/config' }),
  useModel: () => ({ initialState: {} }),
  Link: () => null,
  request: jest.fn(() => Promise.resolve({ data: { zhangmin: '张敏' } })),
}));

jest.mock('@/utils/platform', () => ({
  isPlatformAccount: () => mockPlatform,
}));

jest.mock('./service', () => ({
  getConfigs: jest.fn(),
  updateConfigValue: jest.fn(() => Promise.resolve()),
  deleteConfig: jest.fn(() => Promise.resolve()),
  createConfig: jest.fn(() => Promise.resolve()),
  uploadConfigImage: jest.fn(),
}));

// 类型注解里不用导入的名字：这个文件 jest.mock 了 './service'，测试转译遇到会报「imported binding used in a type annotation」
const cfg = (o: Record<string, unknown>) => ({
  id: 1,
  configKey: 'custom.demo',
  configName: '示例',
  configValue: '',
  configType: 'STRING',
  isBuiltin: 1,
  isEncrypted: 0,
  configGroup: 'custom',
  remark: '',
  createBy: 'sys',
  createTime: '2026-12-01 10:00:00',
  updateBy: 'sys',
  updateTime: '2026-12-01 10:00:00',
  own: true,
  ...o,
});

/** 接口按写入先后给，故意打乱分组：页面按业务流程排 */
const LIST = [
  cfg({
    id: 1,
    configKey: 'sys.site.name',
    configName: '系统名称',
    configValue: '烛龙ERP',
    configGroup: 'sys',
  }),
  cfg({
    id: 2,
    configKey: 'inquiry.sourcing.auto-assign',
    configName: '询价任务自动分配',
    configValue: 'false',
    configType: 'BOOLEAN',
    configGroup: 'inquiry',
    remark: '开启后新任务按分配规则自动分配',
  }),
  cfg({
    id: 3,
    configKey: 'inquiry.sourcing.timeout-hours',
    configName: '询价任务超时（小时）',
    configValue: '24',
    configType: 'INTEGER',
    configGroup: 'inquiry',
    remark: '分配后超过该时长仍未回齐即标记超时',
  }),
  cfg({
    id: 4,
    configKey: 'supply.evidence-valid-days',
    configName: '供应证据有效天数',
    configValue: '30',
    configType: 'INTEGER',
    configGroup: 'supply',
  }),
  cfg({
    id: 5,
    configKey: 'customer.grade.weights',
    configName: '经营等级权重 R,F,M',
    configValue: '0.3,0.4,0.3',
    configGroup: 'customer',
    updateBy: 'zhangmin',
    updateTime: '2026-12-02 09:30:00',
  }),
  cfg({
    id: 6,
    configKey: 'purchase.requirement.overdue-hours',
    configName: '采购需求超时小时数',
    configValue: '24',
    configType: 'INTEGER',
    configGroup: 'purchase',
    remark: '订单生成后超过这么多小时还没下单的采购需求在列表中标红',
  }),
  cfg({
    id: 7,
    configKey: 'document.company.name-en',
    configName: '公司英文名',
    configGroup: 'document',
  }),
];

const renderPage = async () => {
  render(React.createElement(App, null, React.createElement(ConfigPage)));
  await screen.findByRole('navigation', { name: '设置分组' });
};

const toc = () =>
  Array.from(
    screen
      .getByRole('navigation', { name: '设置分组' })
      .querySelectorAll('.zhul-fs-label'),
  ).map((x) => x.textContent);

const search = (text: string) =>
  fireEvent.change(screen.getByRole('textbox', { name: '搜索设置' }), {
    target: { value: text },
  });

beforeEach(() => {
  mockAccess = {
    'system:config:add': true,
    'system:config:edit': true,
    'system:config:delete': true,
  };
  mockPlatform = true;
  (getConfigs as jest.Mock).mockResolvedValue(LIST);
  (updateConfigValue as jest.Mock).mockClear();
  (deleteConfig as jest.Mock).mockClear();
  (getConfigs as jest.Mock).mockClear();
});

describe('系统配置分组设置页（UI-139 第 8 批 R56）', () => {
  it('按业务流程分组，单据、供应并进基础；目录写每组项数', async () => {
    await renderPage();
    expect(toc()).toEqual(['客户', '询价', '采购', '基础', '系统']);
    const nav = screen.getByRole('navigation', { name: '设置分组' });
    expect(
      within(nav).getByRole('button', { name: /基础/ }).textContent,
    ).toContain('2');
    // 经营等级按段显示，整数带单位
    expect(screen.getByText('R 0.3 · F 0.4 · M 0.3')).toBeTruthy();
    expect(screen.getByText('30 天')).toBeTruthy();
    expect(screen.getAllByText('未设置')).toHaveLength(1);
  });

  it('有人改过的项写「谁 · 什么时候改的」，初始化写入的不写', async () => {
    await renderPage();
    await waitFor(() =>
      expect(screen.getByText(/张敏 ·/).textContent).toContain('修改'),
    );
    // 只有这一项写了修改人（「修改」按钮不算）
    expect(screen.getAllByText(/ · .*修改$/)).toHaveLength(1);
  });

  it('搜索：名称、说明里的命中都高亮，目录只列有命中的组并写命中数', async () => {
    await renderPage();
    search('超时');
    expect(toc()).toEqual(['询价', '采购']);
    const marks = Array.from(document.querySelectorAll('mark'));
    // 询价任务超时的名称、说明，采购需求超时的名称（说明里是「超过」，不算）
    expect(marks.length).toBe(3);
    expect(marks.every((m) => m.textContent === '超时')).toBe(true);
    expect(screen.queryByText('系统名称')).toBeNull();
  });

  it('没有结果时写「没有找到」并能清除关键词', async () => {
    await renderPage();
    search('运费');
    expect(screen.getByText('没有找到“运费”')).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: '设置分组' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '清除关键词' }));
    expect(toc()).toEqual(['客户', '询价', '采购', '基础', '系统']);
  });

  it('没有修改权限：不显示「修改」，开关写「开启 / 关闭」，不能新增', async () => {
    mockAccess = {};
    await renderPage();
    expect(screen.queryByRole('button', { name: /^修改/ })).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByText('关闭')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /新增自定义配置/ })).toBeNull();
  });

  it('「新增自定义配置」只对平台管理员显示', async () => {
    mockPlatform = false;
    await renderPage();
    expect(screen.queryByRole('button', { name: /新增自定义配置/ })).toBeNull();
    expect(
      screen.getByRole('button', { name: '修改询价任务超时（小时）' }),
    ).toBeTruthy();
  });

  it('拨开关立即保存，提示「已开启 xx」，点撤销改回原值', async () => {
    await renderPage();
    await act(async () => {
      fireEvent.click(screen.getByRole('switch', { name: '询价任务自动分配' }));
    });
    expect(updateConfigValue).toHaveBeenCalledWith(2, 'true');
    const undo = await screen.findByRole('button', { name: '撤销' });
    expect(undo.parentElement?.textContent).toContain('已开启询价任务自动分配');
    await act(async () => {
      fireEvent.click(undo);
    });
    expect(updateConfigValue).toHaveBeenLastCalledWith(2, 'false');
  });

  it('普通值点「修改」在浮层里改，没改时不能保存', async () => {
    await renderPage();
    fireEvent.click(
      screen.getByRole('button', { name: '修改询价任务超时（小时）' }),
    );
    const input = await screen.findByRole('spinbutton', {
      name: '询价任务超时（小时）',
    });
    const save = () =>
      screen.getByRole('button', { name: /保\s*存/ }) as HTMLButtonElement;
    expect(save().disabled).toBe(true);
    fireEvent.change(input, { target: { value: '12' } });
    await waitFor(() => expect(save().disabled).toBe(false));
    await act(async () => {
      fireEvent.click(save());
    });
    expect(updateConfigValue).toHaveBeenCalledWith(3, '12');
  });
  it('帮助图标的读屏描述里有配置键（复审：传组件元素时取不到文字）', async () => {
    await renderPage();
    const btn = screen.getByRole('button', {
      name: '询价任务超时（小时）的配置键',
    });
    const descId = btn.getAttribute('aria-describedby');
    expect(descId).toBeTruthy();
    expect(document.getElementById(descId as string)?.textContent).toBe(
      '配置键：inquiry.sourcing.timeout-hours',
    );
  });

  it('取数失败写原因，点「重试」重新取', async () => {
    (getConfigs as jest.Mock).mockRejectedValueOnce(
      new Error('服务暂时不可用，请稍后重试'),
    );
    render(React.createElement(App, null, React.createElement(ConfigPage)));
    const retry = await screen.findByRole('button', { name: /重\s*试/ });
    expect(screen.getByText('服务暂时不可用，请稍后重试')).toBeTruthy();
    fireEvent.click(retry);
    await screen.findByRole('navigation', { name: '设置分组' });
    expect(getConfigs).toHaveBeenCalledTimes(2);
  });

  it('只有本公司的自定义项给「更多 → 删除」，确认后删除', async () => {
    (getConfigs as jest.Mock).mockResolvedValue([
      cfg({
        id: 11,
        configKey: 'custom.mine',
        configName: '本公司自建',
        isBuiltin: 0,
      }),
      cfg({
        id: 12,
        configKey: 'custom.platform',
        configName: '平台自建',
        isBuiltin: 0,
        own: false,
      }),
      cfg({ id: 13, configKey: 'custom.builtin', configName: '内置项' }),
    ]);
    await renderPage();
    expect(
      screen.queryByRole('button', { name: '更多操作：平台自建' }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: '更多操作：内置项' }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: '更多操作：本公司自建' }),
    );
    fireEvent.click(await screen.findByText('删除'));
    const ok = await screen.findByRole('button', { name: /删\s*除/ });
    await act(async () => {
      fireEvent.click(ok);
    });
    await waitFor(() => expect(deleteConfig).toHaveBeenCalledWith(11));
  });

  it('JSON 在弹窗里改，保存后重新取数', async () => {
    (getConfigs as jest.Mock).mockResolvedValue([
      cfg({
        id: 21,
        configKey: 'quotation.tiers',
        configName: '分层毛利',
        configType: 'JSON',
        configValue: '[1]',
        configGroup: 'quotation',
      }),
    ]);
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: '修改分层毛利' }));
    const box = (await screen.findByRole('textbox', {
      name: '配置值',
    })) as HTMLTextAreaElement;
    expect(box.value).toBe('[1]');
    fireEvent.change(box, { target: { value: '[1,2]' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    });
    await waitFor(() =>
      expect(updateConfigValue).toHaveBeenCalledWith(21, '[1,2]'),
    );
    expect(getConfigs).toHaveBeenCalledTimes(2);
  });

  it('加密的 JSON 弹窗里不预填「****」', async () => {
    (getConfigs as jest.Mock).mockResolvedValue([
      cfg({
        id: 22,
        configKey: 'custom.secret-json',
        configName: '加密 JSON',
        configType: 'JSON',
        configValue: '****',
        isEncrypted: 1,
        isBuiltin: 0,
      }),
    ]);
    await renderPage();
    expect(screen.getByText('已设置')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '修改加密 JSON' }));
    const box = (await screen.findByRole('textbox', {
      name: '配置值',
    })) as HTMLTextAreaElement;
    expect(box.value).toBe('');
  });

  it('图片有图时入口叫「更换」，没有时叫「设置」', async () => {
    (getConfigs as jest.Mock).mockResolvedValue([
      cfg({
        id: 31,
        configKey: 'sys.site.logo',
        configName: '系统 Logo',
        configType: 'URL',
        configValue: '/logo.png',
        configGroup: 'sys',
      }),
      cfg({
        id: 32,
        configKey: 'sys.login.background',
        configName: '登录页背景',
        configType: 'URL',
        configValue: '',
        configGroup: 'sys',
      }),
    ]);
    await renderPage();
    expect(screen.getByRole('button', { name: '更换系统 Logo' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '设置登录页背景' })).toBeTruthy();
  });
});
