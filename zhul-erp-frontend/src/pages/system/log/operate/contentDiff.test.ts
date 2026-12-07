import fs from 'node:fs';
import path from 'node:path';
import { diffRows, FIELD_LABEL, fieldLabel } from './contentDiff';

/**
 * 操作日志详情的字段对照（UI-139 第 6 批 C17）：
 * - 后端 recordOperateLog 调用处直接写出的键都要有中文名，不在详情里露出 user、pieces 这类英文键；
 * - 同名键在不同业务里含义不同时按操作名区分（兼职结算的 settleNo 不能标成「结汇单」）。
 * 直接读后端源码扫键，后端新增键忘了补中文名时这里失败。
 */
const MODULES = path.resolve(
  __dirname,
  '../../../../../../zhul-erp-backend/src/main/java/com/zhul/erp/modules',
);

const javaFiles = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return javaFiles(p);
    return e.name.endsWith('.java') ? [p] : [];
  });

/** 每个 recordOperateLog( 调用到语句结束为止，取 "键", 这种写法的键名 */
const backendKeys = (): Set<string> => {
  const keys = new Set<string>();
  for (const f of javaFiles(MODULES)) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(/recordOperateLog\(/g)) {
      const rest = src.slice((m.index ?? 0) + m[0].length);
      const end = rest.indexOf(');\n');
      const call = rest.slice(0, end > 0 ? end : 900);
      for (const k of call.matchAll(/"([a-zA-Z][a-zA-Z0-9]*)"\s*,/g))
        keys.add(k[1]);
    }
  }
  return keys;
};

describe('操作日志字段中文名', () => {
  it('后端 recordOperateLog 写出的键都有中文名', () => {
    const keys = backendKeys();
    expect(keys.size).toBeGreaterThan(20);
    const missing = [...keys].filter((k) => !(k in FIELD_LABEL)).sort();
    expect(missing).toEqual([]);
  });

  it('兼职结算的 settleNo 标成兼职结算单，结汇仍是结汇单', () => {
    expect(fieldLabel('settleNo', '兼职结算')).toBe('兼职结算单');
    expect(fieldLabel('settleNo', '作废兼职结算单')).toBe('兼职结算单');
    expect(fieldLabel('settleNo', '登记结汇')).toBe('结汇单');
    expect(fieldLabel('settleNo')).toBe('结汇单');
  });

  it('一键多义的 received、value 按操作名区分', () => {
    expect(fieldLabel('received', '确认直发货')).toBe('收货行数');
    expect(fieldLabel('received', '取消销售订单')).toBe(FIELD_LABEL.received);
    expect(fieldLabel('value', '转给客户')).toBe('账面人民币');
  });

  it('user、pieces 翻成中文，没收录的键原样显示', () => {
    const rows = diffRows(
      null,
      { settleNo: 'JZ001', user: '张三', pieces: 12, someNewKey: 1 },
      '兼职结算',
    );
    expect(rows?.map((r) => r.label)).toEqual([
      '兼职结算单',
      '人员',
      '件数',
      'someNewKey',
    ]);
  });
});
