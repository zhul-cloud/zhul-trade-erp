import { App, Button, Modal, Skeleton, Tooltip } from 'antd';
import { Check, ImagePlus, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { readBizError } from '../service';
import type { DocPhoto, PhotoCandidates } from './service';

export const MAX_PHOTOS = 4;
const TILE = 88;

/**
 * 选图弹窗（openspec feedback-1215「清单照片可选」原型 P4）：上方已选，可拖动排序、去掉；下方按类别列出素材库里
 * 可发客户的图片，点一下加入或去掉，最多 6 张。到货清单可「恢复自动」，发货清单不选即不附商品图。
 */
const PhotoPicker: React.FC<{
  open: boolean;
  title: string;
  /** 到货清单有自动带的照片，可恢复自动 */
  canRestoreAuto?: boolean;
  load: () => Promise<PhotoCandidates>;
  /** refs 为 null 表示恢复自动 */
  onSave: (refs: string[] | null) => Promise<void>;
  onClose: () => void;
}> = ({ open, title, canRestoreAuto, load, onSave, onClose }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [data, setData] = useState<PhotoCandidates>();
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<DocPhoto[]>([]);
  const [auto, setAuto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState<number>();

  const fetch = () => {
    setData(undefined);
    setError('');
    setAuto(false);
    load()
      .then((r) => {
        setData(r);
        // 上限从 6 张改为 4 张前选过 5–6 张的，只留前 4 张（导出也只用前 4 张）
        setSelected(r.selected.slice(0, MAX_PHOTOS));
        // 自动带的照片原样点「确定」仍是自动，不固定成手动选择
        setAuto(!!canRestoreAuto && r.mode === 'AUTO');
      })
      .catch((e) => setError(readBizError(e).message));
  };
  useEffect(() => {
    if (open) fetch();
  }, [open]);

  const chosen = new Set(selected.map((p) => p.ref));
  const toggle = (p: DocPhoto) => {
    setAuto(false);
    if (chosen.has(p.ref)) {
      setSelected((s) => s.filter((x) => x.ref !== p.ref));
    } else if (selected.length < MAX_PHOTOS) {
      setSelected((s) => [...s, p]);
    }
  };
  const restoreAuto = () => {
    const autos = (data?.groups ?? [])
      .flatMap((g) => g.photos)
      .filter((p) => p.auto);
    setSelected(autos.slice(0, MAX_PHOTOS));
    setAuto(true);
  };
  const move = (from: number, to: number) => {
    if (from === to) return;
    setAuto(false);
    setSelected((s) => {
      const next = [...s];
      const [x] = next.splice(from, 1);
      next.splice(to, 0, x);
      return next;
    });
  };

  const save = async () => {
    setSaving(true);
    try {
      const refs = selected.map((p) => p.ref);
      // 发货清单不选图即不附，删掉记录
      await onSave(auto || (!canRestoreAuto && !refs.length) ? null : refs);
      onClose();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };

  const tile = (
    p: DocPhoto,
    picked: boolean,
    extra?: React.ReactNode,
  ): React.ReactNode => (
    <span
      style={{
        position: 'relative',
        display: 'block',
        width: TILE,
        height: TILE,
        borderRadius: 8,
        overflow: 'hidden',
        background: palette.inset,
        boxShadow: picked ? `0 0 0 2px ${palette.primary}` : undefined,
      }}
    >
      <img
        src={p.url}
        alt={p.fileName ?? '照片'}
        draggable={false}
        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
      />
      {extra}
    </span>
  );

  const total = (data?.groups ?? []).reduce((n, g) => n + g.photos.length, 0);
  const full = selected.length >= MAX_PHOTOS;

  return (
    <Modal
      open={open}
      title={title}
      width={720}
      onCancel={onClose}
      destroyOnHidden
      footer={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 12, color: palette.mute }}>
            只列可发客户的图片
          </span>
          <span style={{ flex: 1 }} />
          <Button onClick={onClose}>取消</Button>
          <Button
            type="primary"
            loading={saving}
            disabled={!data}
            onClick={save}
          >
            确定
          </Button>
        </div>
      }
    >
      {error ? (
        <ErrorHint message={error} onRetry={fetch} />
      ) : !data ? (
        <Skeleton active />
      ) : (
        <div style={{ maxHeight: '60vh', overflow: 'auto' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              gap: 8,
              marginBottom: 8,
            }}
          >
            <b>已选</b>
            <span className="num" style={{ fontSize: 13, color: palette.mute }}>
              {selected.length} / {MAX_PHOTOS}
              {selected.length > 1 ? ' · 拖动调整顺序' : ''}
            </span>
            {canRestoreAuto && auto && selected.length > 0 && (
              <span
                style={{
                  marginLeft: 'auto',
                  fontSize: 13,
                  color: palette.mute,
                }}
              >
                当前是自动带的照片
              </span>
            )}
            {canRestoreAuto && !auto && (
              <Button
                type="link"
                size="small"
                style={{ marginLeft: 'auto' }}
                onClick={restoreAuto}
              >
                恢复自动
              </Button>
            )}
          </div>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 10,
              padding: 12,
              borderRadius: 10,
              background: palette.inset,
              minHeight: TILE + 24,
            }}
          >
            {selected.map((p, i) => (
              <span
                key={p.ref}
                draggable
                onDragStart={() => setDragging(i)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragging != null) move(dragging, i);
                  setDragging(undefined);
                }}
                onDragEnd={() => setDragging(undefined)}
                style={{ cursor: 'grab', opacity: dragging === i ? 0.4 : 1 }}
              >
                {tile(
                  p,
                  false,
                  <button
                    type="button"
                    aria-label={`从已选去掉 ${p.fileName ?? '照片'}`}
                    onClick={() => toggle(p)}
                    style={{
                      position: 'absolute',
                      top: 4,
                      right: 4,
                      width: 20,
                      height: 20,
                      borderRadius: 10,
                      border: 'none',
                      cursor: 'pointer',
                      background: palette.card,
                      color: palette.ink,
                      boxShadow: `0 0 0 1px ${palette.hairline}`,
                      display: 'grid',
                      placeItems: 'center',
                      padding: 0,
                    }}
                  >
                    <X size={12} />
                  </button>,
                )}
              </span>
            ))}
            {!full && (
              <span
                style={{
                  width: TILE,
                  height: TILE,
                  borderRadius: 8,
                  border: `1px dashed ${palette.hairline}`,
                  color: palette.mute,
                  fontSize: 12,
                  display: 'grid',
                  placeItems: 'center',
                  textAlign: 'center',
                }}
              >
                {selected.length ? '从下面选' : '不放照片'}
              </span>
            )}
          </div>
          {data.unavailable > 0 && (
            <div style={{ marginTop: 8, fontSize: 12, color: palette.orange }}>
              之前选的有 {data.unavailable}{' '}
              张已不可用（素材被删或改为仅内部），已去掉
            </div>
          )}
          {total === 0 ? (
            <div
              style={{
                padding: '32px 0',
                textAlign: 'center',
                color: palette.mute,
              }}
            >
              <ImagePlus size={20} />
              <div style={{ marginTop: 6 }}>
                素材管理里这个型号还没有可发客户的图片
              </div>
            </div>
          ) : (
            data.groups.map((g) => (
              <div key={g.name} style={{ marginTop: 16 }}>
                <div
                  style={{
                    display: 'flex',
                    gap: 8,
                    alignItems: 'baseline',
                    marginBottom: 8,
                  }}
                >
                  <b>{g.name}</b>
                  <span
                    className="num"
                    style={{ fontSize: 13, color: palette.mute }}
                  >
                    {g.photos.length} 张
                  </span>
                  {g.photos.some((p) => p.auto) && (
                    <span
                      style={{
                        fontSize: 12,
                        padding: '0 6px',
                        borderRadius: 4,
                        background: palette.inset,
                        color: palette.sub,
                      }}
                    >
                      含自动带的
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {g.photos.map((p) => {
                    const picked = chosen.has(p.ref);
                    const blocked = !picked && full;
                    return (
                      <Tooltip
                        key={p.ref}
                        title={blocked ? `最多 ${MAX_PHOTOS} 张` : undefined}
                      >
                        <button
                          type="button"
                          aria-pressed={picked}
                          aria-label={`${picked ? '去掉' : '选择'} ${p.fileName ?? '照片'}`}
                          onClick={() => toggle(p)}
                          disabled={blocked}
                          style={{
                            padding: 0,
                            border: 'none',
                            background: 'none',
                            cursor: blocked ? 'not-allowed' : 'pointer',
                            opacity: blocked ? 0.5 : 1,
                          }}
                        >
                          {tile(
                            p,
                            picked,
                            picked && (
                              <span
                                style={{
                                  position: 'absolute',
                                  top: 4,
                                  right: 4,
                                  width: 20,
                                  height: 20,
                                  borderRadius: 10,
                                  background: palette.primary,
                                  color: palette.onPrimary,
                                  display: 'grid',
                                  placeItems: 'center',
                                }}
                              >
                                <Check size={12} />
                              </span>
                            ),
                          )}
                        </button>
                      </Tooltip>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </Modal>
  );
};

export default PhotoPicker;
