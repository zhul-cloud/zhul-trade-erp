import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';

/** openspec listing-sheet-refine：店内分组两级维护、公司介绍多份 */
jest.mock('@umijs/max', () => ({
  history: { push: jest.fn(), location: { pathname: '/', search: '' } },
  useLocation: () => ({ pathname: '/', search: '' }),
  useIntl: () => ({ formatMessage: (m: { id: string }) => m.id }),
  request: jest.fn(),
}));
jest.mock('@/components/PageTabs/store', () => ({
  tabsActions: { setDirty: jest.fn(), setTitle: jest.fn() },
}));

import { GroupsModal, IntrosModal } from './templateDialogs';

const h = React.createElement;
afterEach(cleanup);

const platform = (template: object): any => ({
  platform: 'alibaba',
  label: '阿里国际站',
  mappings: [
    { erpCategoryId: 5, erpCategoryName: '控制器' },
    { erpCategoryId: 7, erpCategoryName: '变频器' },
  ],
  template,
});
const open = (Modal: any, template: object) => {
  const onSave = jest.fn((_: any) => Promise.resolve());
  render(
    h(
      App,
      null,
      h(Modal, {
        open: true,
        platform: platform(template),
        onClose: jest.fn(),
        onSave,
      }),
    ),
  );
  return onSave;
};
const save = () =>
  fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }));

describe('店内分组', () => {
  const tree = {
    groupTree: [
      {
        id: 'a',
        name: 'Industrial',
        children: [{ id: 'a1', name: 'PLC', children: [] }],
      },
    ],
    groupIds: { 5: 'a1' },
  };

  it('添加子组：重名不能加；没点确定直接保存也会带上', async () => {
    const onSave = open(GroupsModal, tree);
    fireEvent.click(
      screen.getByRole('button', { name: '给 Industrial 添加子组' }),
    );
    const input = screen.getByRole('textbox', { name: '子组名称' });
    fireEvent.change(input, { target: { value: 'plc' } });
    expect(screen.getByText('同一级已经有这个名称')).toBeTruthy();
    save();
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: ' VFD ' } });
    save();
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const body = onSave.mock.calls[0][0];
    expect(body.groupTree[0].children.map((c: any) => c.name)).toEqual([
      'PLC',
      'VFD',
    ]);
    expect(body.groupIds).toEqual({ 5: 'a1' });
  });

  it('正在使用的分组不能删，连同上级', async () => {
    open(GroupsModal, tree);
    fireEvent.click(screen.getByRole('button', { name: '删除 Industrial' }));
    expect(await screen.findByText(/正在使用.*控制器/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '删除 PLC' })).toBeTruthy();
  });
});

describe('公司介绍', () => {
  const one = { id: 'x', name: '通用介绍', categoryIds: [], text: 'General' };

  it('第一份自动为默认；没填正文不能保存', async () => {
    const onSave = open(IntrosModal, { intros: [] });
    fireEvent.click(screen.getByRole('button', { name: /添加介绍/ }));
    fireEvent.change(screen.getByRole('textbox', { name: '名称' }), {
      target: { value: '通用介绍' },
    });
    save();
    expect(await screen.findByText('请填写英文正文')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('textbox', { name: '英文正文' }), {
      target: { value: 'General' },
    });
    save();
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].intros[0]).toMatchObject({
      name: '通用介绍',
      text: 'General',
      fallback: true,
    });
  });

  it('改默认后只有一份默认；默认的不能删', async () => {
    const onSave = open(IntrosModal, {
      intros: [
        { ...one, fallback: true },
        { ...one, id: 'y', name: '变频器介绍', fallback: false },
      ],
    });
    expect(screen.queryByRole('button', { name: '删除' })).toBeNull();
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /变频器介绍/ }));
    fireEvent.click(screen.getByRole('button', { name: '设为默认' }));
    save();
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].intros.map((i: any) => i.fallback)).toEqual([
      false,
      true,
    ]);
  });
});
