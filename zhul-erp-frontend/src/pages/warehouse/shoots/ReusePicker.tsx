import { App, Button, Checkbox, Modal, Skeleton } from 'antd';
import { Check, Images } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import {
  readBizError,
  type ShootDetail,
  type ShootReusable,
  shootApi,
} from '../service';

const TILE = 104;

/** 实拍任务抽屉里「选已有图片」的入口：与上传按钮同尺寸的虚线格 */
export const ReuseTile: React.FC<{ size?: number; onClick: () => void }> = ({
  size = 76,
  onClick,
}) => {
  const { palette } = useAppTheme();
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        width: size,
        height: size,
        borderRadius: 10,
        border: `1px dashed ${palette.hairline}`,
        background: 'transparent',
        color: palette.link,
        cursor: 'pointer',
        display: 'grid',
        placeItems: 'center',
        fontSize: 12,
        padding: 4,
      }}
    >
      <span style={{ display: 'grid', placeItems: 'center', gap: 2 }}>
        <Images size="1em" />
        选已有图片
      </span>
    </button>
  );
};

/**
 * 从这个型号已有的图片里选营销图（12-04 反馈第 1 条）：验货照片、商品档案图片等按类别分组，
 * 选中的与原图共用文件加入营销图，原来的单据里照样保留。
 */
const ReusePicker: React.FC<{
  open: boolean;
  taskId: number;
  /** 标题下的说明：品牌型号 · 营销图还差几张 */
  subtitle: string;
  /** 现有营销图张数 */
  count: number;
  need: number;
  onClose: () => void;
  onDone: (next: ShootDetail) => void;
}> = ({ open, taskId, subtitle, count, need, onClose, onDone }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [rows, setRows] = useState<ShootReusable[]>();
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);

  const load = () => {
    setRows(undefined);
    setError('');
    shootApi
      .reusable(taskId)
      .then(setRows)
      .catch((e) => setError(readBizError(e).message));
  };
  useEffect(() => {
    if (open) {
      setPicked([]);
      load();
    }
  }, [open, taskId]);

  const groups = useMemo(() => {
    const m = new Map<string, ShootReusable[]>();
    for (const r of rows ?? []) {
      m.set(r.categoryName, [...(m.get(r.categoryName) ?? []), r]);
    }
    return [...m.entries()];
  }, [rows]);

  const toggle = (id: number) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const submit = async () => {
    setSaving(true);
    try {
      const next = await shootApi.reuse(taskId, picked);
      message.success(`已加入 ${picked.length} 张营销图`);
      onDone(next);
      onClose();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };

  const tile = (r: ShootReusable) => {
    const on = picked.includes(r.itemId);
    return (
      <button
        key={r.itemId}
        type="button"
        disabled={r.added}
        onClick={() => toggle(r.itemId)}
        aria-pressed={on}
        aria-label={`${r.categoryName} ${r.fileName}`}
        style={{
          position: 'relative',
          width: TILE,
          height: TILE,
          padding: 0,
          borderRadius: 10,
          overflow: 'hidden',
          border: on
            ? `2px solid ${palette.primary}`
            : `1px solid ${palette.hairline}`,
          background: palette.inset,
          cursor: r.added ? 'default' : 'pointer',
        }}
      >
        <img
          src={r.url}
          alt={r.fileName}
          loading="lazy"
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            opacity: r.added ? 0.45 : 1,
          }}
        />
        {r.added ? (
          <span
            style={{
              position: 'absolute',
              left: 6,
              bottom: 6,
              padding: '1px 6px',
              borderRadius: 4,
              fontSize: 12,
              color: palette.sub,
              background: palette.card,
            }}
          >
            已在营销图里
          </span>
        ) : (
          <Checkbox
            checked={on}
            tabIndex={-1}
            style={{ position: 'absolute', top: 6, left: 6 }}
          />
        )}
      </button>
    );
  };

  const total = count + picked.length;
  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={820}
      destroyOnHidden
      title={
        <div style={{ display: 'grid', gap: 2 }}>
          <span>从已有图片选</span>
          <span style={{ fontSize: 13, fontWeight: 400, color: palette.sub }}>
            {subtitle}
          </span>
        </div>
      }
      footer={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ flex: 1, textAlign: 'left', color: palette.sub }}>
            {picked.length > 0 &&
              `已选 ${picked.length} 张，加入后营销图 ${total}/${need}`}
          </span>
          <Button onClick={onClose}>取消</Button>
          <Button
            type="primary"
            disabled={picked.length === 0}
            loading={saving}
            onClick={submit}
          >
            加入营销图
          </Button>
        </div>
      }
    >
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : !rows ? (
        <Skeleton active />
      ) : rows.length === 0 ? (
        <div
          style={{
            padding: '32px 0',
            textAlign: 'center',
            color: palette.mute,
          }}
        >
          这个型号还没有可以引用的图片，验收入库或商品档案上传后会出现在这里
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 16 }}>
          {groups.map(([name, list]) => (
            <section key={name} style={{ display: 'grid', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                <b style={{ color: palette.ink }}>{name}</b>
                <span style={{ fontSize: 12, color: palette.mute }}>
                  {list.length} 张
                </span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                {list.map(tile)}
              </div>
            </section>
          ))}
          <div style={{ fontSize: 12, color: palette.mute }}>
            <Check size="1em" />{' '}
            选中的图片加入营销图后进素材库「营销实拍」并用于发品；原来的单据里照样保留。
          </div>
        </div>
      )}
    </Modal>
  );
};

export default ReusePicker;
