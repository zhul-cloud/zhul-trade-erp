import { render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { forwarderSelectOptions } from '@/pages/logistics/forwarderOptions';
import ChangeForwarderModal from './ChangeForwarderModal';

jest.mock('@umijs/max', () => ({ request: jest.fn() }));
jest.mock('@/pages/logistics/service', () => ({
  HANDOVER: { DELIVER: 1, PICKUP: 2 },
  forwarderApi: { list: jest.fn(() => Promise.resolve([])) },
  outboundApi: { changeForwarder: jest.fn() },
  readBizError: (e: Error) => e,
}));

const h = React.createElement;

describe('货代下拉（feedback-1211）', () => {
  it('有客户指定货代时分两组，当前货代置灰并标当前', () => {
    const opts = forwarderSelectOptions(
      [
        { id: 1, name: '深圳捷运' },
        { id: 2, name: 'ACRO DHL', customerOwned: true, handoverMode: 2 },
        { id: 3, name: 'ACRO FedEx', customerOwned: true, handoverMode: 2 },
      ],
      1,
    ) as { label: string; options: { label: string; disabled: boolean }[] }[];
    expect(opts.map((g) => g.label)).toEqual(['客户指定', '公司货代']);
    expect(opts[0].options[0].label).toBe('ACRO DHL（上门取件）');
    expect(
      (
        forwarderSelectOptions(
          [{ id: 3, name: 'ACRO FedEx', customerOwned: true, handoverMode: 2 }],
          3,
        ) as { options: { label: string }[] }[]
      )[0].options[0].label,
    ).toBe('ACRO FedEx（上门取件 · 当前）');
    expect(opts[1].options[0]).toMatchObject({
      label: '深圳捷运（当前）',
      disabled: true,
    });
  });

  it('只有公司货代时不分组', () => {
    expect(forwarderSelectOptions([{ id: 1, name: '深圳捷运' }])).toEqual([
      { value: 1, label: '深圳捷运', disabled: false },
    ]);
  });
});

describe('改货代弹窗', () => {
  const base = {
    id: 9,
    obNo: 'OB20261207004',
    customerId: 3,
    forwarderId: 1,
    forwarderName: 'YC/AL/AMJID/BTM/AIR',
  };
  it('已交货代时说明快递和库存一起改，合并打包时列出整组', async () => {
    render(
      h(ChangeForwarderModal, {
        open: true,
        outbound: {
          ...base,
          status: 3,
          courier: { id: 5, carrier: '顺丰', trackingNo: 'SF1428803921' },
          packMates: [{ id: 10, obNo: 'OB20261207005', status: 3 }],
        } as never,
        onClose: jest.fn(),
        onDone: jest.fn(),
      }),
    );
    await waitFor(() =>
      expect(screen.getByText('YC/AL/AMJID/BTM/AIR')).toBeTruthy(),
    );
    expect(screen.getByText(/顺丰 SF1428803921/)).toBeTruthy();
    expect(screen.getByText(/OB20261207004、OB20261207005/)).toBeTruthy();
  });

  it('待打包的单张不显示快递与合并说明', async () => {
    render(
      h(ChangeForwarderModal, {
        open: true,
        outbound: { ...base, status: 1 } as never,
        onClose: jest.fn(),
        onDone: jest.fn(),
      }),
    );
    await waitFor(() => expect(screen.getByText('当前货代')).toBeTruthy());
    expect(screen.queryByText(/已交货代/)).toBeNull();
    expect(screen.queryByText(/合并打包/)).toBeNull();
  });
});
