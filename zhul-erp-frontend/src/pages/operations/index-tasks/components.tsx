import { App, Input, Modal } from 'antd';
import { Clock } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Pill } from '@/components/Pill';
import { formatShortTime, UserName } from '@/components/UserName';
import { useAppTheme } from '@/theme/AppTheme';
import {
  type IndexRecord,
  indexApi,
  MAX_REMARK,
  readBizError,
  ST,
  STATUS_META,
} from './service';

/** 状态标签 + 超期天数；下一行是自动查询的说明或推送失败的原因 */
export const StatusCell: React.FC<{ r: IndexRecord; note?: boolean }> = ({
  r,
  note = true,
}) => {
  const { palette } = useAppTheme();
  const m = STATUS_META[r.status] ?? { label: '未知', tone: 'gray' as const };
  const sub =
    r.status === ST.failed
      ? r.pushError
      : r.status !== ST.indexed
        ? r.lastCheckNote
        : undefined;
  return (
    <div style={{ minWidth: 0 }}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        <Pill
          tone={m.tone}
          title={r.status === ST.failed ? r.pushError : undefined}
        >
          {m.label}
        </Pill>
        {!!r.overdueDays && <OverdueTag days={r.overdueDays} />}
      </span>
      {note && sub && (
        <div
          style={{
            fontSize: 12,
            color: palette.mute,
            marginTop: 2,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
          title={sub}
        >
          {sub}
        </div>
      )}
    </div>
  );
};

export const OverdueTag: React.FC<{ days: number }> = ({ days }) => {
  const { palette } = useAppTheme();
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        fontSize: 12,
        fontWeight: 600,
        color: palette.orange,
        whiteSpace: 'nowrap',
      }}
    >
      <Clock size={12} aria-hidden />
      超期 {days} 天
    </span>
  );
};

/** 时间 + 人：Google 已提交写提交人，Bing、Yandex 写「自动推送」，已收录写确认人 */
export const ProgressCell: React.FC<{ r: IndexRecord }> = ({ r }) => {
  const { palette } = useAppTheme();
  let time: string | undefined;
  let who: React.ReactNode;
  if (r.status === ST.indexed) {
    time = r.indexedTime;
    who =
      r.indexedBy === '自动检查' ? (
        '自动检查'
      ) : (
        <UserName value={r.indexedBy} />
      );
  } else if (r.engine === 'google') {
    time = r.submitTime;
    who = r.submitBy ? <UserName value={r.submitBy} /> : undefined;
  } else {
    time = r.pushTime;
    who = r.pushTime ? '自动推送' : undefined;
  }
  if (!time) return <span style={{ color: palette.mute }}>—</span>;
  return (
    <div>
      <div className="num">{formatShortTime(time)}</div>
      {who && <div style={{ fontSize: 12, color: palette.mute }}>{who}</div>}
    </div>
  );
};

/** 上线时间 */
export const OnlineCell: React.FC<{ r: IndexRecord }> = ({ r }) => (
  <span className="num">{formatShortTime(r.onlineTime)}</span>
);

/** 备注弹窗 */
export const RemarkModal: React.FC<{
  record?: IndexRecord;
  onClose: (saved?: boolean) => void;
}> = ({ record, onClose }) => {
  const { message } = App.useApp();
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (record) setValue(record.remark ?? '');
  }, [record]);
  return (
    <Modal
      title="备注"
      open={!!record}
      onCancel={() => onClose()}
      okText="保存"
      confirmLoading={saving}
      onOk={async () => {
        if (!record) return;
        setSaving(true);
        try {
          await indexApi.remark(record.id, value.trim());
          message.success('已保存');
          onClose(true);
        } catch (e) {
          message.error(readBizError(e).message);
        } finally {
          setSaving(false);
        }
      }}
    >
      <Input.TextArea
        value={value}
        onChange={(e) => setValue(e.target.value)}
        maxLength={MAX_REMARK}
        showCount
        autoSize={{ minRows: 3, maxRows: 8 }}
        placeholder="如：内容已更新，等下次抓取"
        aria-label="备注"
      />
    </Modal>
  );
};

/** 复制多条链接，一行一条 */
export const copyLinks = (
  urls: string[],
  message: ReturnType<typeof App.useApp>['message'],
) => {
  const fail = () => message.error('复制失败，请选中文字手动复制');
  if (!navigator.clipboard?.writeText) {
    fail();
    return;
  }
  navigator.clipboard
    .writeText(urls.join('\n'))
    .then(
      () =>
        message.success(
          urls.length === 1 ? '已复制链接' : `已复制 ${urls.length} 条链接`,
        ),
      fail,
    );
};
