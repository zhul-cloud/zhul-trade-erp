import fs from 'node:fs';
import path from 'node:path';
import { DOC_FIELD_LABEL } from './contentDiff';

/**
 * 操作日志「单据」列的键（后端 OperateLogDocs 的 NO_KEYS、CODE_KEYS）与详情对照表的中文名（DOC_FIELD_LABEL）
 * 是同一份清单：后端多认一个键而前端没有中文名，详情里就露出英文键；前端多一个，说明后端漏了。直接读后端源码比对。
 */
const SRC = path.resolve(
  __dirname,
  '../../../../../../zhul-erp-backend/src/main/java/com/zhul/erp/modules/system/service/impl/OperateLogDocs.java',
);

const setOf = (src: string, name: string): string[] => {
  const m = new RegExp(String.raw`${name}\s*=\s*Set\.of\(([^)]*)\)`).exec(src);
  if (!m) throw new Error(`OperateLogDocs 里找不到 ${name}`);
  return [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
};

describe('操作日志单据键前后端一致', () => {
  it('NO_KEYS + CODE_KEYS 与 DOC_FIELD_LABEL 的键相同', () => {
    const src = fs.readFileSync(SRC, 'utf8');
    const backend = [...setOf(src, 'NO_KEYS'), ...setOf(src, 'CODE_KEYS')];
    expect(backend.length).toBeGreaterThan(0);
    expect([...backend].sort()).toEqual(Object.keys(DOC_FIELD_LABEL).sort());
  });
});
