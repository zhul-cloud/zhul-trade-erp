jest.mock('@umijs/max', () => ({
  history: { push: jest.fn(), listen: jest.fn() },
  request: jest.fn(),
  useAccess: () => ({}),
}));

import { DEFAULT_FORM, toBody } from './TextQuoteModal';

it('默认按毛利率 10%、USD、1 件', () => {
  expect(toBody(DEFAULT_FORM)).toEqual({
    marginRate: 10,
    currencyCode: 'USD',
    quantity: 1,
    condition: undefined,
    leadTime: 'shift',
  });
});

it('改了单价按单价，不再带毛利率', () => {
  const body = toBody({ ...DEFAULT_FORM, by: 'price', price: 400 });
  expect(body?.unitPrice).toBe(400);
  expect(body?.marginRate).toBeUndefined();
});

it('数字还空着时不请求', () => {
  expect(toBody({ ...DEFAULT_FORM, margin: null })).toBeUndefined();
  expect(toBody({ ...DEFAULT_FORM, quantity: null })).toBeUndefined();
});
