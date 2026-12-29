import { Link } from '@umijs/max';
import { App, Modal } from 'antd';
import { CircleCheck, Sparkles } from 'lucide-react';
import React, { useState } from 'react';
import { ReasonButton } from '@/components/ReasonButton';
import { useAppTheme } from '@/theme/AppTheme';
import { hasSheet, platformShort } from '../components';
import type { ListingProduct, ListingTask } from '../service';
import { type BatchResult, readBizError, sheetApi } from './service';

const MAX = 20;

/** 勾选商品后的「AI 填写」「批量审核」：一次最多 20 张发品单，没处理的逐条写原因 */
export const BatchActions: React.FC<{
  selected: ListingProduct[];
  onDone: () => void;
}> = ({ selected, onDone }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [busy, setBusy] = useState<string>();
  const [skipped, setSkipped] = useState<{
    title: string;
    list: BatchResult[];
    tasks: Map<number, ListingTask>;
  }>();
  const tasks = selected
    .flatMap((r) => r.tasks)
    .filter((t) => hasSheet(t) && t.sheetStatus !== 3);
  const reason =
    tasks.length === 0
      ? '选中的商品没有待审核的发品单'
      : tasks.length > MAX
        ? `一次最多 ${MAX} 张发品单，选中的有 ${tasks.length} 张`
        : undefined;
  const run = async (
    key: string,
    done: string,
    fn: (ids: number[]) => Promise<{ ok: number; skipped: BatchResult[] }>,
  ) => {
    setBusy(key);
    try {
      const r = await fn(tasks.map((t) => t.id));
      if (r.skipped.length === 0) {
        message.success(`${done} ${r.ok} 张发品单`);
        onDone();
      }
      // onDone 会清掉选择、让批量栏连同弹窗一起消失，所以等看完关闭再调
      else
        setSkipped({
          title: `${done} ${r.ok} 张，${r.skipped.length} 张没有处理`,
          list: r.skipped,
          tasks: new Map(tasks.map((t) => [t.id, t])),
        });
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(undefined);
    }
  };
  return (
    <>
      <ReasonButton
        icon={<Sparkles size="1em" />}
        loading={busy === 'ai'}
        disabledReason={reason}
        onClick={() =>
          run('ai', '已提交 AI 填写', async (ids) => {
            const r = await sheetApi.ai(ids);
            return { ok: r.submitted + r.filled, skipped: r.skipped };
          })
        }
      >
        AI 填写
      </ReasonButton>
      <ReasonButton
        icon={<CircleCheck size="1em" />}
        loading={busy === 'review'}
        disabledReason={reason}
        onClick={() =>
          run('review', '已审核', async (ids) => {
            const r = await sheetApi.batchReview(ids);
            return {
              ok: r.filter((x) => x.ok).length,
              skipped: r.filter((x) => !x.ok),
            };
          })
        }
      >
        批量审核
      </ReasonButton>
      <Modal
        open={!!skipped}
        width={600}
        title={skipped?.title}
        footer={null}
        onCancel={() => {
          setSkipped(undefined);
          onDone();
        }}
      >
        {skipped?.list.map((x) => {
          const t = skipped.tasks.get(x.taskId);
          return (
            <div
              key={x.taskId}
              style={{
                display: 'grid',
                gridTemplateColumns: '220px minmax(0, 1fr)',
                gap: 16,
                padding: '10px 0',
                borderBottom: `1px solid ${palette.hairline}`,
              }}
            >
              <Link
                to={`/operations/listings/${t?.productId}?task=${x.taskId}`}
              >
                {t?.model} · {t ? platformShort(t) : ''}
              </Link>
              <span style={{ color: palette.sub }}>{x.message}</span>
            </div>
          );
        })}
      </Modal>
    </>
  );
};
