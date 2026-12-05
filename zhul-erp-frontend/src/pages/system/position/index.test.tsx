import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import PositionPage from './index';
import { getPositionList } from './service';

jest.mock('@umijs/max', () => ({
  useAccess: () => ({
    'system:position:add': true,
    'system:position:edit': true,
  }),
  useLocation: () => ({ pathname: '/system/position' }),
  useModel: () => ({ initialState: {} }),
  Link: () => null,
  request: jest.fn(),
}));

jest.mock('./service', () => ({
  getPositionList: jest.fn(),
  getPositionDeleteCheck: jest.fn(),
  createPosition: jest.fn(),
  updatePosition: jest.fn(),
  updatePositionStatus: jest.fn(),
  deletePosition: jest.fn(),
}));

const position = (id: number, name: string, sort: number) => ({
  id,
  code: `PS${id}`,
  name,
  sort,
  status: 1,
  remark: '',
  createBy: 'admin',
  createTime: '2026-11-01T10:00:00',
  updateBy: 'admin',
  updateTime: '2026-11-01T10:00:00',
});

const renderPage = () =>
  render(React.createElement(App, null, React.createElement(PositionPage)));

/** 点某一行的「编辑」，返回打开的弹窗 */
const openEdit = async (name: string) => {
  const row = (await screen.findByText(name)).closest('tr') as HTMLElement;
  fireEvent.click(within(row).getByRole('button', { name: /编\s*辑/ }));
  return screen.findByRole('dialog');
};

const nameInput = (dialog: HTMLElement) =>
  within(dialog).getByLabelText('岗位名称') as HTMLInputElement;
const sortInput = (dialog: HTMLElement) =>
  within(dialog).getByLabelText('排序号') as HTMLInputElement;

const cancel = (dialog: HTMLElement) =>
  fireEvent.click(within(dialog).getByRole('button', { name: /取\s*消/ }));

describe('岗位编辑弹窗（UI-139 第 6 批复审）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getPositionList as jest.Mock).mockResolvedValue({
      data: [position(1, '采购专员', 5), position(2, '跟单员', 9)],
      total: 2,
      success: true,
    });
  });

  it('连续编辑两条，第二次显示第二条的值，不带出上一条', async () => {
    renderPage();
    const first = await openEdit('采购专员');
    expect(nameInput(first).value).toBe('采购专员');
    expect(sortInput(first).value).toBe('5');
    cancel(first);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    const second = await openEdit('跟单员');
    await waitFor(() => expect(nameInput(second).value).toBe('跟单员'));
    expect(sortInput(second).value).toBe('9');
  });

  it('没动过直接关；动过先确认，点「放弃」才关', async () => {
    renderPage();
    const dialog = await openEdit('采购专员');
    cancel(dialog);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByText('放弃填写的岗位？')).toBeNull();

    const again = await openEdit('采购专员');
    fireEvent.change(nameInput(again), { target: { value: '采购主管' } });
    cancel(again);
    expect(
      (await screen.findAllByText('放弃填写的岗位？')).length,
    ).toBeGreaterThan(0);
    // 确认框出现时编辑弹窗还开着
    expect(screen.getByText('编辑岗位')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /放\s*弃/ }));
    await waitFor(() => expect(screen.queryByText('编辑岗位')).toBeNull());
  });
});
