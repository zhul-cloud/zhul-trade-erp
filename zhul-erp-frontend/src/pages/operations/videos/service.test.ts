import { queueProblem } from './service';

jest.mock('@umijs/max', () => ({ request: jest.fn() }));

const shots = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    attachmentId: i + 1,
    caption: 'word word word word word word word word word word',
  }));
const script = (n = 4) => ({ title: 'Demo', shots: shots(n) });
const used = [1, 2, 3, 4];

describe('queueProblem 加入队列前检查（顺序照后端 queueChecked、ScriptRules.problem）', () => {
  it('都满足时没有原因', () => {
    expect(queueProblem(script(), used, 2, 16)).toBeUndefined();
  });

  it('先查选用张数，再查脚本是否正在生成', () => {
    expect(queueProblem(script(), [1, 2, 3], 1, 16)).toBe(
      '选用 3 张，至少要 4 张',
    );
    expect(queueProblem(script(), used, 1, 16)).toBe(
      '脚本正在生成，请稍后再加入队列',
    );
  });

  it('逐个镜头先查图片再查字幕：镜头 1 缺字幕、镜头 2 缺图时报镜头 1', () => {
    const s = script();
    s.shots[0].caption = ' ';
    s.shots[1].attachmentId = 99;
    expect(queueProblem(s, used, 2, 16)).toBe('镜头 1 没有字幕');
  });

  it('标题、字幕超长与时长', () => {
    expect(
      queueProblem({ ...script(), title: 'x'.repeat(101) }, used, 2, 16),
    ).toBe('标题不能超过 100 个字符');
    const s = script();
    s.shots[2].caption = 'x'.repeat(121);
    expect(queueProblem(s, used, 2, 16)).toBe('镜头 3 的字幕超过 120 个字符');
    expect(queueProblem(script(), used, 2, 21)).toBe(
      '估算时长 21 秒，需要 15–20 秒，请精简字幕',
    );
  });
});
