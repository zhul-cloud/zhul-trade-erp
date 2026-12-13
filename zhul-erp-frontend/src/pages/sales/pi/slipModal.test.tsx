import { act, fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { SlipModal } from './dialogs';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: () => null,
  request: jest.fn().mockResolvedValue({ data: [] }),
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/sales/pi/1', search: '' }),
  useModel: () => ({ initialState: {} }),
}));

// 付款方式下拉只换成一个按钮：点一下选支付宝
jest.mock('./receiptDialogs', () => ({
  ...jest.requireActual('./receiptDialogs'),
  PaymentMethodSelect: ({ onChange }: { onChange: (c: string) => void }) =>
    jest
      .requireActual('react')
      .createElement(
        'button',
        { type: 'button', onClick: () => onChange('ALIPAY') },
        '选支付宝',
      ),
}));

const renderModal = async (uploadSlip: jest.Mock) => {
  await act(async () => {
    render(
      React.createElement(
        App,
        null,
        React.createElement(SlipModal, {
          owner: {
            currencyCode: 'USD',
            totalAmount: 1000,
            receivedAmount: 0,
            remainingAmount: 1000,
            receipts: [],
            uploadSlip,
          } as never,
          open: true,
          onClose: () => undefined,
          onDone: () => undefined,
        }),
      ),
    );
  });
};

/** BUS-124：外币单据选了支付宝，客户实付人民币必填 */
it('外币单据选支付宝时客户实付人民币必填，没填不上传', async () => {
  const upload = jest.fn().mockResolvedValue({});
  await renderModal(upload);
  const input = document.querySelector('.ant-upload input[type=file]');
  await act(async () => {
    fireEvent.change(input as Element, {
      target: { files: [new File(['x'], 'slip.png', { type: 'image/png' })] },
    });
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '选支付宝' }));
  });
  const cny = screen.getByRole('spinbutton', { name: '客户实付人民币' });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /上\s*传/ }));
  });
  expect(upload).not.toHaveBeenCalled();
  expect(screen.getByText('请填写客户实付人民币')).toBeTruthy();

  await act(async () => {
    fireEvent.change(cny, { target: { value: '7150' } });
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /上\s*传/ }));
  });
  expect(upload).toHaveBeenCalledWith(
    expect.any(Array),
    1000,
    expect.any(String),
    undefined,
    'ALIPAY',
    7150,
    undefined,
  );
});
