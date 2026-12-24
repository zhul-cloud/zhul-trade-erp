import type { ConfigItem } from './service';
import {
  checkLimit,
  displayValue,
  editKind,
  filterConfigs,
  groupConfigs,
  keyOnlyHit,
  needsRestart,
  userModified,
  valueUnit,
} from './settings';

const cfg = (o: Partial<ConfigItem>): ConfigItem => ({
  id: 1,
  configKey: 'custom.demo',
  configName: '示例',
  configValue: '',
  configType: 'STRING',
  isBuiltin: 1,
  isEncrypted: 0,
  configGroup: 'custom',
  remark: '',
  createBy: 'sys',
  createTime: '2026-12-01 10:00:00',
  updateBy: 'sys',
  updateTime: '2026-12-01 10:00:00',
  own: true,
  ...o,
});

describe('系统配置设置页的规则（UI-139 第 8 批 R56）', () => {
  it('按显示分组成节：单据、商品、供应并进基础，节按业务流程排，组内保持接口顺序', () => {
    const list = [
      cfg({ id: 1, configKey: 'sys.site.name', configGroup: 'sys' }),
      cfg({ id: 2, configKey: 'supply.a', configGroup: 'supply' }),
      cfg({ id: 3, configKey: 'inquiry.a', configGroup: 'inquiry' }),
      cfg({ id: 4, configKey: 'document.a', configGroup: 'document' }),
      cfg({ id: 5, configKey: 'customer.a', configGroup: 'customer' }),
      cfg({ id: 6, configKey: 'inquiry.b', configGroup: 'inquiry' }),
    ];
    const sections = groupConfigs(list);
    expect(sections.map((s) => s.title)).toEqual([
      '客户',
      '询价',
      '基础',
      '系统',
    ]);
    expect(sections[1].items.map((c) => c.id)).toEqual([3, 6]);
    expect(sections[2].items.map((c) => c.id)).toEqual([2, 4]);
  });

  it('搜索名称、说明、配置键（不区分大小写）；只有键命中时另外写出配置键', () => {
    const a = cfg({ configName: '询价任务超时（小时）', remark: '超时标记' });
    const b = cfg({ configKey: 'video.queue.window', configName: '夜间时段' });
    const c = cfg({ configName: '公司英文名' });
    expect(filterConfigs([a, b, c], '超时')).toEqual([a]);
    expect(filterConfigs([a, b, c], 'QUEUE')).toEqual([b]);
    expect(filterConfigs([a, b, c], '  ')).toEqual([a, b, c]);
    expect(keyOnlyHit(b, 'queue')).toBe(true);
    expect(keyOnlyHit(a, '超时')).toBe(false);
  });

  it('改过的项：更新人不是初始化（sys）或系统任务写入的', () => {
    expect(userModified(cfg({ updateBy: 'sys' }))).toBe(false);
    expect(userModified(cfg({ updateBy: 'system' }))).toBe(false);
    expect(userModified(cfg({ updateBy: 'anonymousUser' }))).toBe(false);
    expect(userModified(cfg({ updateBy: 'zhangmin' }))).toBe(true);
  });

  it('说明写了要重启的才标「重启后生效」', () => {
    expect(needsRestart('修改后需要重启服务')).toBe(true);
    expect(needsRestart('修改后无需重启')).toBe(false);
    expect(needsRestart('')).toBe(false);
  });

  it('显示值：空写未设置、加密写已设置、经营等级按段、整数带单位', () => {
    expect(displayValue(cfg({ configValue: '' }))).toBeUndefined();
    expect(displayValue(cfg({ configValue: '****', isEncrypted: 1 }))).toBe(
      '已设置',
    );
    expect(
      displayValue(
        cfg({
          configKey: 'customer.grade.weights',
          configValue: '0.3,0.4,0.3',
        }),
      ),
    ).toBe('R 0.3 · F 0.4 · M 0.3');
    const hours = cfg({
      configType: 'INTEGER',
      configName: '询价任务超时（小时）',
      configValue: '24',
    });
    expect(valueUnit(hours)).toBe('小时');
    expect(displayValue(hours)).toBe('24 小时');
    expect(
      displayValue(
        cfg({
          configType: 'INTEGER',
          configName: '供应证据有效天数',
          configValue: '30',
        }),
      ),
    ).toBe('30 天');
    expect(
      displayValue(
        cfg({
          configType: 'INTEGER',
          configName: '事业部最低分摊比例（%）',
          configValue: '20',
        }),
      ),
    ).toBe('20%');
    // 名称里没有单位的照原样
    expect(
      displayValue(
        cfg({
          configType: 'INTEGER',
          configName: '到账差额可记为手续费的上限',
          configValue: '50',
        }),
      ),
    ).toBe('50');
    // 文本类不按名称加单位
    expect(valueUnit(cfg({ configName: '时段（小时）' }))).toBeUndefined();
  });

  it('改值方式：开关直接拨，JSON、图片地址开弹窗，其余小浮层', () => {
    expect(editKind(cfg({ configType: 'BOOLEAN' }))).toBe('switch');
    expect(editKind(cfg({ configType: 'JSON' }))).toBe('dialog');
    expect(editKind(cfg({ configType: 'URL' }))).toBe('dialog');
    expect(editKind(cfg({ configType: 'INTEGER' }))).toBe('popover');
    expect(editKind(cfg({ configType: 'STRING' }))).toBe('popover');
  });
});

/** openspec fx-difference-confirm：三项确认上限要大于 0、最多两位小数 */
it('确认上限：0、负数、空、文字都不合法，值带单位', () => {
  for (const bad of ['', '0', '0.00', '-1', 'abc', '1.234', '1e2'])
    expect(checkLimit(bad)).toBeTruthy();
  for (const good of ['2', '0.5', '500', '5.25'])
    expect(checkLimit(good)).toBeUndefined();
  const limit = {
    configKey: 'finance.fx.deviation-limit',
    configName: '结汇汇率偏离上限（%）',
    configValue: '2',
    configType: 'STRING',
  } as ConfigItem;
  expect(displayValue(limit)).toBe('2%');
});
