import { Alert, App, Button, Modal } from 'antd';
import { Download, Image as ImageIcon } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { useDocPreview } from '@/components/DocFiles';
import FileName from '@/components/FileName';
import {
  ACCEPT_IMAGE,
  MediaTile,
  UploadTile,
} from '@/pages/warehouse/components';
import type { Attachment } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { downloadFile } from '@/utils/fileLink';
import { formatDateTime } from '@/utils/format';
import { myTaskApi, readBizError } from './service';

/** 每个型号最多 20 张实物图（与后端 AttachmentService.SOURCING_PHOTO 一致） */
export const MAX_PHOTOS = 20;
/** 默认显示的张数，更多的点「+N」展开 */
const FOLD = 10;
const TILE = 64;
/** 一次选多张时逐张上传，停下来这么久后合成一次提交：任务记录和通知只有一条 */
const BATCH_MS = 600;
const PHOTO_HINT =
  '业务员可以直接发给客户，不要带供应商名称、店铺水印和联系方式';

/** 我的询价：型号的实物图，已报给客户后仍可补传（openspec feedback-1223-flow） */
export const ItemPhotos: React.FC<{
  taskId: number;
  itemId: number;
  model: string;
  photos: Attachment[];
  editable?: boolean;
  /** 按最新列表计算新列表：多次提交先后返回时不互相覆盖 */
  onChange: (update: (list: Attachment[]) => Attachment[]) => void;
}> = ({ taskId, itemId, model, photos, editable, onChange }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const confirmDanger = useConfirmDanger();
  const preview = useDocPreview();
  const [all, setAll] = useState(false);
  /** 图片已上传但没保存到型号上（断网、超时）：留着重试，不用重新选图 */
  const [failed, setFailed] = useState<{ count: number; reason: string }>();
  const change = useRef(onChange);
  change.current = onChange;
  /** 已上传、等着一起提交的图片 */
  const queue = useRef<number[]>([]);
  const timer = useRef<number>(undefined);

  const submit = async () => {
    window.clearTimeout(timer.current);
    const ids = queue.current;
    queue.current = [];
    if (!ids.length) return;
    try {
      const saved = await myTaskApi.addPhotos(taskId, itemId, ids);
      change.current((list) => [
        ...list,
        ...saved.filter((s) => !list.some((p) => p.id === s.id)),
      ]);
      setFailed(undefined);
    } catch (e) {
      const reason = readBizError(e).message;
      // 有业务返回的是被拒绝（超过张数、询盘已取消），重试也不会成功
      if ((e as { info?: unknown }).info) {
        setFailed(undefined);
        message.error(`实物图没有保存：${reason}`);
      } else {
        queue.current.unshift(...ids);
        setFailed({ count: ids.length, reason });
      }
    }
  };
  // 上传完马上切到别的任务时，等着的图片照样提交
  const flush = useRef(submit);
  flush.current = submit;
  useEffect(
    () => () => {
      flush.current();
    },
    [],
  );

  const uploaded = (a: Attachment) => {
    queue.current.push(a.id);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(submit, BATCH_MS);
  };
  const remove = (a: Attachment) =>
    confirmDanger({
      title: '删除这张实物图？',
      content: '业务员和素材库里也会看不到这张图。',
      onOk: async () => {
        try {
          await myTaskApi.removePhoto(taskId, itemId, a.id);
          change.current((list) => list.filter((p) => p.id !== a.id));
        } catch (e) {
          message.error(readBizError(e).message);
        }
      },
    });

  if (!editable && !photos.length) return null;
  const shown = all ? photos : photos.slice(0, FOLD);
  const full = photos.length >= MAX_PHOTOS;
  return (
    <section
      aria-label={`${model} 实物图`}
      style={{
        marginTop: 16,
        paddingTop: 16,
        borderTop: `1px solid ${palette.hairline}`,
        display: 'grid',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: palette.ink }}>
          实物图
        </span>
        <span style={{ fontSize: 12, color: palette.mute }}>
          {photos.length} / {MAX_PHOTOS}
        </span>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        {shown.map((a, i) => (
          <MediaTile
            key={a.id}
            attachment={a}
            size={TILE}
            onOpen={() => preview.open(photos, i)}
            onRemove={editable && a.mine ? () => remove(a) : undefined}
          />
        ))}
        {photos.length > FOLD && (
          <Button
            style={{ width: TILE, height: TILE, padding: 0 }}
            aria-expanded={all}
            onClick={() => setAll((v) => !v)}
          >
            {all ? '收起' : `+${photos.length - FOLD}`}
          </Button>
        )}
        {editable && !full && (
          <UploadTile
            ownerType="SOURCING_PHOTO"
            accept={ACCEPT_IMAGE}
            size={TILE}
            width={photos.length ? undefined : 160}
            label={photos.length ? '上传' : '上传或粘贴实物图'}
            remaining={MAX_PHOTOS - photos.length}
            onUploaded={uploaded}
          />
        )}
      </div>
      {failed && (
        <Alert
          type="error"
          showIcon
          title={`${failed.count} 张实物图没有保存：${failed.reason}`}
          action={
            <Button size="small" onClick={submit}>
              重试
            </Button>
          }
        />
      )}
      {editable && (
        <span style={{ fontSize: 12, color: palette.mute }}>
          {full ? `已满 ${MAX_PHOTOS} 张，删掉自己传的才能再传` : PHOTO_HINT}
        </span>
      )}
      {preview.node}
    </section>
  );
};

/** 询盘详情型号行的「实物图 N」：点开预览，单张或全部下载，不显示来自哪家供应商 */
export const ItemPhotosLink: React.FC<{
  model: string;
  photos?: Attachment[];
}> = ({ model, photos = [] }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const preview = useDocPreview();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!photos.length) return null;
  const download = async (list: Attachment[]) => {
    setBusy(true);
    try {
      for (const a of list) {
        await downloadFile(`/api/v1/attachments/${a.id}`);
        // 连续触发下载时浏览器会丢掉前一个，隔开一点
        if (list.length > 1) await new Promise((r) => setTimeout(r, 400));
      }
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {/* 与同一格里的「查看素材」同一种写法 */}
      <button
        type="button"
        className="zhul-link"
        style={{ alignSelf: 'flex-start', fontSize: 12 }}
        onClick={() => setOpen(true)}
      >
        <ImageIcon size="1em" /> 实物图 {photos.length}
      </button>
      <Modal
        open={open}
        title={`实物图 · ${model}`}
        width={560}
        onCancel={() => setOpen(false)}
        destroyOnHidden
        footer={[
          <Button key="close" onClick={() => setOpen(false)}>
            关闭
          </Button>,
          <Button
            key="all"
            type="primary"
            icon={<Download size={16} />}
            loading={busy}
            onClick={() => download(photos)}
          >
            全部下载
          </Button>,
        ]}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(144px, 1fr))',
            gap: 16,
            maxHeight: '60vh',
            overflowY: 'auto',
          }}
        >
          {photos.map((a, i) => (
            <div key={a.id} style={{ display: 'grid', gap: 6, width: 144 }}>
              <MediaTile
                attachment={a}
                size={144}
                onOpen={() => preview.open(photos, i)}
              />
              <div style={{ display: 'flex', alignItems: 'start', gap: 4 }}>
                <span style={{ flex: 1, minWidth: 0, color: palette.ink }}>
                  <FileName name={a.fileName} />
                  <span style={{ fontSize: 12, color: palette.mute }}>
                    {formatDateTime(a.createTime).slice(5, 16)}
                  </span>
                </span>
                <Button
                  type="text"
                  size="small"
                  icon={<Download size={14} />}
                  aria-label={`下载 ${a.fileName}`}
                  onClick={() => download([a])}
                />
              </div>
            </div>
          ))}
        </div>
      </Modal>
      {preview.node}
    </>
  );
};
