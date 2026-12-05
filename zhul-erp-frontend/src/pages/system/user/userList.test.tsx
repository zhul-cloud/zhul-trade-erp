import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { request } from '@umijs/max';
import { App } from 'antd';
import React from 'react';
import UserPage from './index';

/** 用户管理：ProTable 搜索表单换成统一搜索条件区，启用、禁用数量并入状态下拉（openspec ui-redesign 任务 7.7） */
let mockAccess: Record<string, boolean> = {};
let mockInitial: object = {};
jest.mock('@umijs/max', () => ({
  request: jest.fn(),
  useAccess: () => mockAccess,
  useLocation: () => ({ pathname: '/system/user', search: '' }),
  useModel: () => ({ initialState: mockInitial }),
}));

const listCalls = () =>
  (request as jest.Mock).mock.calls.filter(
    ([url]) => url === '/api/v1/system/users',
  );
const lastParams = () => {
  const calls = listCalls();
  return calls[calls.length - 1][1].params;
};

beforeEach(() => {
  mockAccess = {};
  mockInitial = {};
  (request as jest.Mock).mockReset();
  (request as jest.Mock).mockImplementation((url: string) => {
    if (url === '/api/v1/system/users/stats')
      return Promise.resolve({
        data: { total: 5, enabled: 4, disabled: 1, newThisMonth: 2 },
      });
    if (url === '/api/v1/system/users')
      return Promise.resolve({ data: { records: [], total: 0 } });
    return Promise.resolve({ data: [] });
  });
});

it('状态下拉带启用、禁用数量，切换后立即查询；关键词点「查询」才生效', async () => {
  render(React.createElement(App, null, React.createElement(UserPage)));
  await waitFor(() => expect(listCalls().length).toBeGreaterThan(0));
  expect(await screen.findByText('本月新增')).toBeTruthy();

  await act(async () => {
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '状态' }));
  });
  expect(await screen.findByTitle('启用 · 4')).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByTitle('禁用 · 1'));
  });
  await waitFor(() => expect(lastParams().status).toBe(0));

  fireEvent.change(screen.getByLabelText('用户'), {
    target: { value: '张三' },
  });
  expect(lastParams().keyword).toBeUndefined();
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /查\s*询/ }));
  });
  await waitFor(() =>
    expect(lastParams()).toMatchObject({ keyword: '张三', status: 0 }),
  );
});

/** UI-139 第 6 批：当前登录的账号不能在「更多」里禁用、删除自己 */
it('自己那一行的禁用、删除置灰并写原因', async () => {
  mockAccess = { 'system:user:status': true, 'system:user:delete': true };
  mockInitial = { currentUser: { userid: 'admin@test.com' } };
  const row = (id: number, username: string) => ({
    id,
    name: username,
    username,
    status: 1,
    roleName: '管理员',
  });
  (request as jest.Mock).mockImplementation((url: string) => {
    if (url === '/api/v1/system/users')
      return Promise.resolve({
        data: {
          records: [row(1, 'admin@test.com'), row(2, 'other@test.com')],
          total: 2,
        },
      });
    return Promise.resolve({ data: [] });
  });
  render(React.createElement(App, null, React.createElement(UserPage)));
  await screen.findAllByText('other@test.com');
  const more = screen.getAllByRole('button', { name: '更多' });
  await act(async () => {
    fireEvent.click(more[0]);
  });
  expect(await screen.findByText('不能禁用自己的账号')).toBeTruthy();
  expect(screen.getByText('不能删除自己的账号')).toBeTruthy();
});
