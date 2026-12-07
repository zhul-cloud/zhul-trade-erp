import { defaultDestination, placeIsDestination } from './constants';

/** 用户决定 10（UI-139 第 6 批）：C、D 组术语的地点就是目的港，E、F 组才单独填目的港 */
describe('术语地点与目的港', () => {
  it('C、D 组术语的地点是目的港', () => {
    for (const t of ['CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'])
      expect(placeIsDestination(t)).toBe(true);
    for (const t of ['EXW', 'FCA', 'FOB', '', undefined, null])
      expect(placeIsDestination(t)).toBe(false);
  });
  it('默认目的港：C、D 组取术语地点，其余取单独填的目的港', () => {
    expect(
      defaultDestination({
        incoterm: 'CIF',
        incotermPlace: ' Hamburg ',
        destinationPort: 'Rotterdam',
      }),
    ).toBe('Hamburg');
    expect(
      defaultDestination({
        incoterm: 'FOB',
        incotermPlace: 'Shanghai',
        destinationPort: 'Hamburg',
      }),
    ).toBe('Hamburg');
    expect(
      defaultDestination({ incoterm: 'FOB', incotermPlace: 'Shanghai' }),
    ).toBeUndefined();
  });
});
