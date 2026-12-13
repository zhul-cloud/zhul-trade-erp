import { reorderable, STATUS } from '../shared/constants';
import { reorderDefaultOpp } from './NewInquiryModal';

jest.mock('@umijs/max', () => ({ request: jest.fn() }));

const opp = (id: number) => ({ id }) as never;

describe('再下一单（feedback-1211）', () => {
  it('来源询盘的商机还在进行中就默认选它', () => {
    expect(reorderDefaultOpp([opp(3), opp(7)], 7)).toBe(7);
  });

  it('来源商机已结束或没有商机时选最近一条进行中的，都没有就不关联', () => {
    expect(reorderDefaultOpp([opp(3), opp(7)], 9)).toBe(3);
    expect(reorderDefaultOpp([opp(3)], undefined)).toBe(3);
    expect(reorderDefaultOpp([], 9)).toBe(0);
  });

  it('确认过型号的询盘才能再下一单', () => {
    expect(reorderable(STATUS.PENDING_PARSE)).toBe(false);
    expect(reorderable(STATUS.PENDING_CONFIRM)).toBe(false);
    expect(reorderable(STATUS.PARSE_FAILED)).toBe(false);
    expect(reorderable(STATUS.SOURCING)).toBe(true);
    expect(reorderable(STATUS.WON)).toBe(true);
    expect(reorderable(STATUS.CANCELLED)).toBe(true);
  });
});
