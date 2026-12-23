import { act, fireEvent, render, screen } from '@testing-library/react';
import { request } from '@umijs/max';
import { App } from 'antd';
import React from 'react';
import { poolOf, poolOfDuplicate, useClaimCustomer } from './index';

jest.mock('@umijs/max', () => ({
  request: jest.fn(),
  useModel: () => ({ initialState: {} }),
}));

const h = React.createElement;
const pool = {
  id: 9,
  name: 'ACME',
  lastOwnerName: '刘洋',
  poolAt: '2026-11-02 10:00:00',
  poolReason: '长期没跟进',
  claimable: true,
};
const results: boolean[] = [];
const Page = ({ customer }: { customer: typeof pool }) => {
  const claim = useClaimCustomer();
  return h(
    'button',
    { onClick: async () => results.push(await claim(customer)) },
    '选客户',
  );
};
const open = async (customer = pool) => {
  render(h(App, null, h(Page, { customer })));
  await act(async () => {
    fireEvent.click(screen.getByText('选客户'));
  });
};
const press = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });

beforeEach(() => {
  results.length = 0;
  (request as jest.Mock).mockReset().mockResolvedValue({ data: {} });
});

describe('建单时认领公海客户（openspec feedback-1223-flow）', () => {
  it('说明在公海和放入原因，认领成功后接着原来的操作', async () => {
    await open();
    expect(screen.getAllByText('「ACME」在公海')).not.toHaveLength(0);
    expect(screen.getByText('刘洋')).toBeTruthy();
    expect(screen.getByText('2026-11-02')).toBeTruthy();
    expect(request).not.toHaveBeenCalled();
    await press('认领并继续');
    expect(request).toHaveBeenCalledTimes(1);
    expect(results).toEqual([true]);
  });

  it('取消时不认领', async () => {
    await open();
    await press(/取\s?消/);
    expect(request).not.toHaveBeenCalled();
    expect(results).toEqual([false]);
  });

  it('被别人抢先认领时提示原因，不继续', async () => {
    (request as jest.Mock).mockRejectedValue({
      message: '客户已被陈晨认领',
      info: { data: { message: '客户已被陈晨认领' } },
    });
    await open();
    await press('认领并继续');
    expect(await screen.findByText('客户已被陈晨认领')).toBeTruthy();
    expect(results).toEqual([false]);
  });

  it('没有业务员档案的账号只提示，没有认领按钮', async () => {
    await open({ ...pool, claimable: false });
    expect(screen.getByText(/你不能认领客户/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '认领并继续' })).toBeNull();
    await press('知道了');
    expect(results).toEqual([false]);
  });

  it('不在公海的客户不触发认领', () => {
    expect(
      poolOf({ id: 1, name: 'A', inPool: false } as never),
    ).toBeUndefined();
    expect(poolOfDuplicate({ existingId: 1 })).toBeUndefined();
    expect(poolOfDuplicate({ existingId: 1, inPool: true })?.id).toBe(1);
  });
});
