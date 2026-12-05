import { Link, useAccess } from '@umijs/max';
import { ArrowRight } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { StatusCell } from './components';
import { engineLabel, INDEX_PATH, type IndexRecord, indexApi } from './service';

/** 比较链接时统一小写主机名、去掉查询参数（与后端 IndexUrls.normalize 一致） */
const norm = (url: string) => {
  try {
    const u = new URL(url.trim());
    return `${u.protocol}//${u.host.toLowerCase()}${u.pathname}`;
  } catch {
    return url.trim();
  }
};

/** 发品详情「上线链接」：取这个商品的收录记录，按链接分组；有收录任务菜单时给出跳转 */
export const useProductIndex = (productId?: number, siteId?: number) => {
  const access = useAccess() as Record<string, boolean>;
  const [records, setRecords] = useState<IndexRecord[]>([]);
  useEffect(() => {
    if (!productId) return;
    indexApi
      .ofProduct(productId)
      .then((rs) =>
        setRecords(siteId ? rs.filter((r) => r.siteId === siteId) : rs),
      )
      // lint-ui-ignore swallow-error: 附属卡片，待补错误态（UI-139 第 6 批跳过项）
      .catch(() => setRecords([]));
  }, [productId, siteId]);
  return {
    of: (url: string) => records.filter((r) => norm(r.url) === norm(url)),
    link:
      productId && records.length > 0 && access.operationsIndexTasks ? (
        <Link
          to={`${INDEX_PATH}?productId=${productId}`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
        >
          在收录任务里查看 <ArrowRight size="1em" />
        </Link>
      ) : undefined,
  };
};

/** 一条上线链接在各搜索引擎的状态：「Google 已提交 超期 15 天 · Bing 已推送」 */
export const LiveIndexLine: React.FC<{ records: IndexRecord[] }> = ({
  records,
}) =>
  records.length > 0 ? (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 20px' }}>
      {records.map((r) => (
        <span
          key={r.id}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
        >
          {engineLabel(r.engine)}
          <StatusCell r={r} note={false} />
        </span>
      ))}
    </div>
  ) : null;
