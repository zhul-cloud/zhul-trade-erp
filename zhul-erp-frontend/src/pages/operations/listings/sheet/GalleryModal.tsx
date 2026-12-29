import { App, Button, Modal, Select } from 'antd';
import { Plus, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { CellAlert } from '@/components/CellAlert';
import { useDirtyClose } from '@/components/ConfirmDanger';
import FileName from '@/components/FileName';
import { useAppTheme } from '@/theme/AppTheme';
import { useBusy } from '@/utils/useBusy';
import { ALBUMS, type GalleryPick, galleryOf, MAX_GALLERY } from './logic';
import { readBizError, type Sheet } from './service';

const TILE = 112;

/** 选产品图集（原型 L14）：上方已选，拖动或按左右方向键调整顺序、选类型；下方从其余素材里加入 */
export const GalleryModal: React.FC<{
  open: boolean;
  sheet: Sheet;
  onClose: () => void;
  /** null 表示恢复自动选择 */
  onSave: (items: GalleryPick[] | null) => Promise<unknown>;
}> = ({ open, sheet, onClose, onSave }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [picks, setPicks] = useState<GalleryPick[]>([]);
  const [dirty, setDirty] = useState(false);
  const [dragging, setDragging] = useState<number>();
  const [busy, run] = useBusy();
  useEffect(() => {
    if (!open) return;
    setPicks(
      galleryOf(sheet).map((m) => ({
        media: m.key,
        album: m.album ?? ALBUMS[2],
      })),
    );
    setDirty(false);
    // 打开那一刻为准，选图过程中刷新不冲掉
  }, [open]);
  const change = (next: GalleryPick[]) => {
    setPicks(next);
    setDirty(true);
  };
  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= picks.length) return;
    const next = [...picks];
    next.splice(to, 0, ...next.splice(from, 1));
    change(next);
  };
  const close = useDirtyClose({ open, onClose, dirty, what: '图集' });
  const save = (items: GalleryPick[] | null) =>
    run(async () => {
      try {
        await onSave(items);
        onClose();
      } catch (e) {
        message.error(readBizError(e).message);
      }
    })();
  const images = sheet.media.filter((m) => !m.video);
  const rest = images.filter((m) => !picks.some((p) => p.media === m.key));
  const full = picks.length >= MAX_GALLERY;
  const manual = sheet.fields.some((f) => f.key === 'gallery' && f.manual);
  const box: React.CSSProperties = {
    position: 'relative',
    display: 'block',
    width: TILE,
    height: TILE,
    padding: 0,
    border: 0,
    borderRadius: 8,
    overflow: 'hidden',
    background: palette.inset,
  };
  const img = (url?: string, name?: string, dim?: boolean) => (
    <img
      src={url}
      alt={name ?? '图片'}
      draggable={false}
      style={{
        width: '100%',
        height: '100%',
        objectFit: 'contain',
        opacity: dim ? 0.5 : 1,
      }}
    />
  );
  const grid: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: `repeat(auto-fill, ${TILE}px)`,
    gap: 12,
  };
  const corner: React.CSSProperties = {
    position: 'absolute',
    top: 4,
    width: 24,
    height: 24,
    display: 'grid',
    placeItems: 'center',
    padding: 0,
    border: 0,
    borderRadius: 12,
    background: palette.card,
    color: palette.ink,
    boxShadow: `0 0 0 1px ${palette.hairline}`,
  };
  return (
    <Modal
      open={open}
      width={720}
      mask={{ closable: false }}
      title="选产品图集"
      onCancel={close}
      footer={
        <div style={{ display: 'flex', gap: 8 }}>
          {manual && (
            <Button disabled={busy} onClick={() => save(null)}>
              恢复自动选择
            </Button>
          )}
          <span style={{ flex: 1 }} />
          <Button onClick={close}>取消</Button>
          <Button type="primary" loading={busy} onClick={() => save(picks)}>
            保存
          </Button>
        </div>
      }
    >
      <div style={{ maxHeight: '60vh', overflowY: 'auto', padding: 2 }}>
        <div style={{ marginBottom: 12, color: palette.sub }}>
          已选{' '}
          <span className="num">
            {picks.length} / {MAX_GALLERY}
          </span>
          {picks.length > 1 && '，拖动调整顺序'}
        </div>
        {picks.length > 0 && (
          <div style={{ ...grid, marginBottom: 20 }}>
            {picks.map((p, i) => {
              const m = images.find((x) => x.key === p.media);
              return (
                <div
                  key={p.media}
                  style={{ opacity: dragging === i ? 0.4 : 1 }}
                >
                  <div style={{ position: 'relative' }}>
                    <button
                      type="button"
                      draggable
                      aria-label={`第 ${i + 1} 张 ${m?.fileName ?? ''}，按左右方向键调整顺序`}
                      onDragStart={() => setDragging(i)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragging !== undefined) move(dragging, i);
                        setDragging(undefined);
                      }}
                      onDragEnd={() => setDragging(undefined)}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowLeft') move(i, i - 1);
                        if (e.key === 'ArrowRight') move(i, i + 1);
                      }}
                      style={{ ...box, cursor: 'grab' }}
                    >
                      {img(m?.url, m?.fileName)}
                    </button>
                    <span
                      className="num"
                      style={{ ...corner, left: 4, fontSize: 12 }}
                    >
                      {i + 1}
                    </span>
                    <button
                      type="button"
                      aria-label={`去掉第 ${i + 1} 张`}
                      onClick={() => change(picks.filter((_, j) => j !== i))}
                      style={{ ...corner, right: 4, cursor: 'pointer' }}
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <Select
                    size="small"
                    value={p.album}
                    onChange={(album) =>
                      change(
                        picks.map((x, j) => (j === i ? { ...x, album } : x)),
                      )
                    }
                    options={ALBUMS.map((a) => ({ value: a, label: a }))}
                    style={{ width: '100%', marginTop: 6 }}
                    aria-label={`第 ${i + 1} 张的类型`}
                  />
                </div>
              );
            })}
          </div>
        )}
        {rest.length > 0 && (
          <>
            <div
              style={{ marginBottom: 12, fontWeight: 600, color: palette.ink }}
            >
              其他素材
            </div>
            <div style={grid}>
              {rest.map((m) => (
                <div key={m.key} style={{ minWidth: 0 }}>
                  <button
                    type="button"
                    disabled={full || !!m.galleryProblem}
                    aria-label={`加入图集 ${m.fileName ?? ''}`}
                    onClick={() =>
                      change([...picks, { media: m.key, album: ALBUMS[2] }])
                    }
                    style={{
                      ...box,
                      cursor:
                        full || m.galleryProblem ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {img(m.url, m.fileName, !!m.galleryProblem)}
                    {!full && !m.galleryProblem && (
                      <span style={{ ...corner, right: 4 }}>
                        <Plus size={14} />
                      </span>
                    )}
                  </button>
                  <div
                    style={{ marginTop: 4, fontSize: 12, color: palette.mute }}
                  >
                    {m.galleryProblem ? (
                      <CellAlert>{m.galleryProblem}</CellAlert>
                    ) : m.name ? (
                      '已作主图'
                    ) : (
                      <FileName name={m.fileName ?? '图片'} />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
        {images.length === 0 && (
          <div style={{ color: palette.mute }}>
            还没有发品素材，先到「图片与视频」补素材
          </div>
        )}
      </div>
    </Modal>
  );
};
