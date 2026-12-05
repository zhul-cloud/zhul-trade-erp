import { Link, useAccess } from '@umijs/max';
import { ArrowRight } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { StatusCell } from './components';
import {
  engineLabel,
  INDEX_PATH,
  type IndexRecord,
  indexApi,
  readBizError,
} from './service';

/** 比较链接时统一小写主机名、去掉查询参数（与后端 IndexUrls.normalize 一致） */
const norm = (url: string) => {
  try {
    const u = new URL(url.trim());
    return `${u.protocol}//${u.host.toLowerCase()}${u.pathname}`;
  } catch {
    return url.trim();
  }
};

/**
 * 发品详情「上线链接」：取这个商品的收录记录，按链接分组；有收录任务菜单时给出跳转。
 * 取失败时给出 error 和 retry，由调用方就地说明（不能当作「还没有收录记录」，UI-139 第 6 批复审 C6）
 */
export const useProductIndex = (productId?: number, siteId?: number) => {
  const access = useAccess() as Record<string, boolean>;
  const [records, setRecords] = useState<IndexRecord[]>([]);
  const [error, setError] = useState<string>();
  const [retry, setRetry] = useState(0);
  // retry 只用来触发重新取数
  useEffect(() => {
    if (!productId) return undefined;
    let live = true;
    setError(undefined);
    indexApi
      .ofProduct(productId)
      .then((rs) => {
        if (live)
          setRecords(siteId ? rs.filter((r) => r.siteId === siteId) : rs);
      })
      .catch((e) => {
        if (!live) return;
        setRecords([]);
        setError(readBizError(e).message);
      });
    return () => {
      live = false;
    };
  }, [productId, siteId, retry]);
  return {
    error,
    retry: () => setRetry((n) => n + 1),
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
