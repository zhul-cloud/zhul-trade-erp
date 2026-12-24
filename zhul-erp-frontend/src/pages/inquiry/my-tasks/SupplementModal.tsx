import { App, Button, Modal } from 'antd';
import { Plus } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import { useQuoteDicts } from '../shared/components';
import { channelLabel } from '../shared/constants';
import { type MyTaskItem, myTaskApi, readBizError } from '../shared/service';
import QuoteEntryCard, {
  type DraftEntry,
  entryError,
  newEntry,
  patchDraft,
  toDraft,
  toEntry,
} from './QuoteEntryCard';

/** 每次最多补充的条数，与后端一致 */
const MAX = 20;

/** 被退回、还没重新提交的补充记录 */
export const rejectedSupplements = (item: MyTaskItem) =>
  item.quotes.filter((q) => q.supplement && q.status === 1);

/**
 * 补充新渠道（spec inquiry/sourcing-quote「报价后补充新渠道价」）：型号报给客户后、开 PI 前新增回价，原来的回价不变。
 * 新记录默认设为推荐；回价需审核的账号不标推荐，被退回的在这里改好重新提交。
 */
const SupplementModal: React.FC<{
  taskId: number;
  /** 为空时关闭 */
  item?: MyTaskItem;
  /** 回价需要审核（兼职采购） */
  review: boolean;
  onClose: () => void;
  onDone: () => void;
}> = ({ taskId, item, review, onClose, onDone }) => {
  const { message } = App.useApp();
  const [drafts, setDrafts] = useState<DraftEntry[]>([]);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const { palette } = useAppTheme();
  const { conditionLabel, leadTimeLabel } = useQuoteDicts();
  const current = item?.quotes.find(
    (q) => q.recommended && q.status === 2 && !q.noStock,
  );

  useEffect(() => {
    if (!item) return;
    const rejected = rejectedSupplements(item);
    setDrafts(
      rejected.length > 0
        ? rejected.map(toDraft)
        : [{ ...newEntry(), recommended: !review }],
    );
    setTried(false);
  }, [item, review]);

  const submit = async () => {
    if (!item) return;
    setTried(true);
    const bad = drafts.map(entryError).find(Boolean);
    if (bad) {
      message.error(bad);
      return;
    }
    setBusy(true);
    try {
      await myTaskApi.supplement(taskId, item.id, drafts.map(toEntry));
      message.success(
        review
          ? '已提交，等采购负责人审核后业务员就能看到'
          : `已补充 ${drafts.length} 条报价`,
      );
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={!!item}
      title={`补充新渠道 · ${item?.model ?? ''}`}
      width={960}
      okText="提交"
      cancelText="取消"
      confirmLoading={busy}
      onOk={submit}
      onCancel={onClose}
      mask={{ closable: false }}
      destroyOnHidden
    >
      <div style={{ display: 'grid', gap: 12 }}>
        {current && (
          <span style={{ color: palette.sub, fontSize: 13 }}>
            当前推荐 <b className="num">{formatAmount(current.unitPrice)}</b>
            {[
              conditionLabel(current.itemCondition),
              leadTimeLabel(current.leadTime),
              `${channelLabel(current.channel)}${current.shopName ? ` ${current.shopName}` : ''}`,
            ]
              .filter(Boolean)
              .map((t) => ` · ${t}`)}
          </span>
        )}
        {item?.costManual && (
          <Callout>成本价由采购负责人指定，需要时请负责人改选</Callout>
        )}
        {review && (
          <Callout>提交后由采购负责人审核，通过前业务员看不到</Callout>
        )}
        {drafts.map((d) => (
          <QuoteEntryCard
            key={d.key}
            value={d}
            recommendable={!review}
            showErrors={tried}
            onChange={(p) => setDrafts((prev) => patchDraft(prev, d.key, p))}
            onRemove={
              drafts.length > 1
                ? () => setDrafts((prev) => prev.filter((x) => x.key !== d.key))
                : undefined
            }
          />
        ))}
        {drafts.length < MAX && (
          <Button
            block
            type="dashed"
            icon={<Plus size="1em" />}
            onClick={() => setDrafts((prev) => [...prev, newEntry()])}
          >
            再加一条报价
          </Button>
        )}
      </div>
    </Modal>
  );
};

export default SupplementModal;
