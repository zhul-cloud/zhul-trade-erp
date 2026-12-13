import {
  confirmFeeError,
  prefillFromSlip,
  slipFeeCurrency,
  slipFeeError,
} from './slipFee';

const fmt = (v: number, c: string) => `${c} ${v.toFixed(2)}`;

describe('水单手续费（feedback-1211）', () => {
  it('币种跟着客户实际付的钱', () => {
    expect(slipFeeCurrency('USD', 7150)).toBe('CNY');
    expect(slipFeeCurrency('USD', null)).toBe('USD');
    expect(slipFeeCurrency('CNY', 7150)).toBe('CNY');
  });

  it('上传水单的校验', () => {
    expect(slipFeeError(null, 100, null, false)).toBeUndefined();
    expect(slipFeeError(0, 100, null, false)).toBe('手续费需要大于 0');
    expect(slipFeeError(120, 100, null, false)).toBe('手续费不能大于付款金额');
    expect(slipFeeError(8000, 1000, 7150, true)).toBe(
      '手续费不能大于客户实付人民币',
    );
    expect(slipFeeError(7.15, 1000, 7150, true)).toBeUndefined();
  });

  it('同币种收款：到账金额 = 水单金额 − 手续费，手续费带出', () => {
    expect(
      prefillFromSlip(
        { amount: 1000, slipFee: 25, slipFeeCurrency: 'USD' },
        'USD',
        false,
      ),
    ).toEqual({ amount: 975, fee: 25, received: null });
  });

  it('人民币收款：实收人民币扣掉手续费，抵扣金额不变', () => {
    expect(
      prefillFromSlip(
        {
          amount: 1000,
          receivedAmount: 7150,
          slipFee: 7.15,
          slipFeeCurrency: 'CNY',
        },
        'USD',
        true,
      ),
    ).toEqual({ amount: 1000, fee: null, received: 7142.85 });
  });

  it('币种对不上时不带出手续费', () => {
    expect(
      prefillFromSlip(
        {
          amount: 1000,
          receivedAmount: 7150,
          slipFee: 7.15,
          slipFeeCurrency: 'CNY',
        },
        'USD',
        false,
      ),
    ).toEqual({ amount: 1000, fee: null, received: 7150 });
  });

  it('登记到账的校验：上限、本次到账后剩余', () => {
    expect(confirmFeeError(15, 715, 50, 'USD', fmt)).toBeUndefined();
    expect(confirmFeeError(60, 360, 50, 'USD', fmt)).toBe(
      '手续费不能超过 USD 50.00（系统设置的上限）',
    );
    expect(confirmFeeError(30, 25, 50, 'USD', fmt)).toBe(
      '手续费不能超过 USD 25.00（本次到账后剩余）',
    );
    expect(confirmFeeError(0, 25, 50, 'USD', fmt)).toBe('手续费需要大于 0');
  });
});
