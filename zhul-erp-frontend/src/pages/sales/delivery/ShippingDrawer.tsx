import { useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  App,
  Button,
  Drawer,
  Dropdown,
  Image,
  Skeleton,
  Table,
  Upload,
} from 'antd';
import { Camera, Download, Pencil, Plus, Sheet, Trash2 } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { CellAlert } from '@/components/CellAlert';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { attachmentApi } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { readBizError } from '../service';
import PhotoPicker from './PhotoPicker';
import {
  downloadExport,
  ExportHistory,
  SectionTitle,
  SummaryStrip,
  Thumbs,
} from './parts';
import {
  type Box,
  boxLine,
  deliveryApi,
  type Photo,
  type ShipItem,
  type ShippingDetail,
  SLOT,
} from './service';

/** 照片现在所在的位置，与「归到…」菜单的 key 对应 */
const placeOf = (p: Photo) =>
  p.slot === SLOT.BOX
    ? `box-${p.boxNo}`
    : p.slot === SLOT.GROUP
      ? 'group'
      : 'none';

/** 一张照片：点开预览；可改归属、删除 */
const PhotoTile: React.FC<{
  p: Photo;
  size: number;
  editable: boolean;
  targets: { key: string; label: string }[];
  onMove: (p: Photo, key: string) => void;
  onRemove: (p: Photo) => void;
}> = ({ p, size, editable, targets, onMove, onRemove }) => {
  const { palette } = useAppTheme();
  return (
    <div style={{ position: 'relative', width: size }}>
      <Image
        src={p.url}
        alt={p.fileName ?? '箱照'}
        width={size}
        height={size}
        style={{ objectFit: 'cover', borderRadius: 6 }}
      />
      {editable && (
        <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
          <Dropdown
            trigger={['click']}
            menu={{
              // 不列照片现在所在的位置
              items: targets
                .filter((t) => t.key !== placeOf(p))
                .map((t) => ({ key: t.key, label: t.label })),
              onClick: ({ key }) => onMove(p, key),
            }}
          >
            <Button size="small" style={{ flex: 1, fontSize: 12 }}>
              归到…
            </Button>
          </Dropdown>
          <Button
            size="small"
            aria-label="删除照片"
            icon={<Trash2 size={14} />}
            style={{ color: palette.mute }}
            onClick={() => onRemove(p)}
          />
        </div>
      )}
    </div>
  );
};

/** 发货清单抽屉（spec「发货清单」「打包照片」「导出客户清单」） */
const ShippingDrawer: React.FC<{
  outboundId?: number;
  onClose: () => void;
  onChanged: () => void;
}> = ({ outboundId, onClose, onChanged }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const confirmDanger = useConfirmDanger();
  const access = useAccess() as Record<string, boolean>;
  const canExport = !!access['sales:delivery:export'];
  const canPhoto = !!access['sales:delivery:photo'];
  const [d, setD] = useState<ShippingDetail>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'pdf' | 'xlsx'>();
  /** 正在选商品图的型号 */
  const [picking, setPicking] = useState<ShipItem>();
  const [uploading, setUploading] = useState(0);

  const load = useCallback(async () => {
    if (!outboundId) return;
    setError('');
    try {
      setD(await deliveryApi.shipping(outboundId));
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [outboundId]);
  useEffect(() => {
    setD(undefined);
    load();
  }, [load]);

  const apply = async (fn: () => Promise<ShippingDetail>) => {
    try {
      setD(await fn());
      onChanged();
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  /** 上传后直接归到目标位置；一次选多张时逐张传，最后一起归位 */
  const upload = async (files: File[], slot: number, boxNo?: number) => {
    if (!d) return;
    setUploading((n) => n + files.length);
    const ids: number[] = [];
    try {
      for (const f of files) {
        const a = await attachmentApi.upload('PACKING', f);
        ids.push(a.id);
        setUploading((n) => n - 1);
      }
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setUploading(0);
    }
    if (ids.length) {
      await apply(() => deliveryApi.assignPhotos(d.anchorId, ids, slot, boxNo));
    }
  };

  const targets = (d?.boxes ?? []).map((b) => ({
    key: `box-${b.boxNo}`,
    label: `第 ${b.boxNo} 箱`,
  }));
  if (d && d.boxes.length > 1) targets.push({ key: 'group', label: '合照' });
  targets.push({ key: 'none', label: '先不归箱' });

  const move = (p: Photo, key: string) => {
    if (!d) return;
    const [slot, boxNo] =
      key === 'group'
        ? [SLOT.GROUP, undefined]
        : key === 'none'
          ? [SLOT.NONE, undefined]
          : [SLOT.BOX, Number(key.slice(4))];
    apply(() =>
      deliveryApi.assignPhotos(d.anchorId, [p.attachmentId], slot, boxNo),
    );
  };
  const remove = (p: Photo) => {
    if (!d) return;
    confirmDanger({
      title: '删除这张照片？',
      content: '删除后不会出现在发货清单里，已导出的清单不受影响。',
      okText: '删除',
      onOk: () =>
        apply(() => deliveryApi.removePhoto(d.anchorId, p.attachmentId)),
    });
  };

  const uploadButton = (label: string, slot: number, boxNo?: number) =>
    canPhoto && (
      <Upload
        // 后端只收 JPG、PNG、WEBP（手机的 HEIC 先在相册里导出成 JPG）
        accept=".jpg,.jpeg,.png,.webp"
        multiple
        showUploadList={false}
        beforeUpload={(_, list) => {
          // antd 对每个文件都调一次 beforeUpload：只在最后一个上处理整批
          if (_ === list[list.length - 1]) upload(list, slot, boxNo);
          return false;
        }}
      >
        <Button
          size="small"
          icon={<Camera size={14} />}
          disabled={uploading > 0}
        >
          {label}
        </Button>
      </Upload>
    );

  const doExport = async (want: 'pdf' | 'xlsx') => {
    if (!d) return;
    setBusy(want);
    try {
      const rec = await deliveryApi.exportShipping(d.anchorId);
      const got = await downloadExport(rec, want);
      if (want === 'pdf' && got === 'xlsx') {
        message.warning(
          `PDF 暂时无法生成，已导出 Excel 并留档${rec.pdfError ? `（${rec.pdfError}）` : ''}`,
        );
      } else {
        message.success('已导出并留档');
      }
      await load();
      onChanged();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(undefined);
    }
  };

  const photoTiles = (list: Photo[], size: number) =>
    list.map((p) => (
      <PhotoTile
        key={p.attachmentId}
        p={p}
        size={size}
        editable={canPhoto}
        targets={targets}
        onMove={move}
        onRemove={remove}
      />
    ));

  const boxCard = (b: Box) => (
    <div
      key={b.boxNo}
      style={{
        border: `1px solid ${palette.hairline}`,
        borderRadius: 8,
        padding: 12,
        display: 'grid',
        gridTemplateRows: 'auto auto 1fr',
        gap: 8,
        minWidth: 0,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <b>第 {b.boxNo} 箱</b>
        <span style={{ fontSize: 12, color: palette.mute }}>{boxLine(b)}</span>
      </div>
      <div style={{ fontSize: 13, color: palette.sub }}>
        {b.contents.map((c, k) => (
          // 合并打包时两张订单可能有同一型号
          // biome-ignore lint/suspicious/noArrayIndexKey: 箱内内容只读、不重排
          <div key={k}>
            {c.model} <span className="num">× {c.quantity}</span>
          </div>
        ))}
      </div>
      <div
        style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'end' }}
      >
        {photoTiles(b.photos, 72)}
        {b.photos.length === 0 && <CellAlert>还没拍</CellAlert>}
        <span style={{ marginLeft: 'auto' }}>
          {uploadButton(
            b.photos.length ? '加照片' : '上传箱照',
            SLOT.BOX,
            b.boxNo,
          )}
        </span>
      </div>
    </div>
  );

  const itemColumns: TableColumnsType<ShipItem> = [
    {
      title: '型号 · 品牌',
      key: 'model',
      render: (_, i) => (
        <div>
          <div style={{ fontWeight: 600, color: palette.ink }}>{i.model}</div>
          <div style={{ fontSize: 12, color: palette.mute }}>
            {[
              i.brand,
              i.customerModel && `客户型号 ${i.customerModel}`,
              d && d.soNos.length > 1 && i.soNo,
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>
      ),
    },
    {
      title: '订购',
      dataIndex: 'ordered',
      align: 'right',
      width: 72,
      render: (v) => <span className="num">{v}</span>,
    },
    {
      title: '本次发',
      dataIndex: 'thisQty',
      align: 'right',
      width: 72,
      render: (v) => <b className="num">{v}</b>,
    },
    {
      title: '累计已发',
      dataIndex: 'shippedToDate',
      align: 'right',
      width: 88,
      render: (v) => <span className="num">{v}</span>,
    },
    {
      title: '剩余未发',
      dataIndex: 'remaining',
      align: 'right',
      width: 88,
      render: (v: number) => (
        <span
          className="num"
          style={{
            color: v > 0 ? palette.orange : palette.mute,
            fontWeight: v > 0 ? 600 : undefined,
          }}
        >
          {v}
        </span>
      ),
    },
    {
      title: '商品图',
      key: 'photos',
      width: 220,
      render: (_, i) => (
        <div>
          <span
            style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}
          >
            {i.photos.length > 0 && <Thumbs photos={i.photos} size={32} />}
            {canExport ? (
              <Button
                type="link"
                size="small"
                icon={
                  i.photos.length ? <Pencil size={14} /> : <Plus size={14} />
                }
                onClick={() => setPicking(i)}
              >
                {i.photos.length ? '修改' : '选图'}
              </Button>
            ) : (
              !i.photos.length && <span style={{ color: palette.mute }}>—</span>
            )}
          </span>
          {!!i.photoUnavailable && (
            <div style={{ fontSize: 12, color: palette.orange }}>
              有 {i.photoUnavailable} 张已不可用，导出时跳过
            </div>
          )}
        </div>
      ),
    },
  ];

  const photoBoxes = d ? d.boxes.filter((b) => b.photos.length).length : 0;
  const missing = d
    ? [
        photoBoxes < d.boxes.length &&
          `第 ${d.boxes
            .filter((b) => !b.photos.length)
            .map((b) => b.boxNo)
            .join('、')} 箱还没有箱照`,
        d.boxes.length > 1 && !d.groupPhotos.length && '缺合照',
      ].filter(Boolean)
    : [];

  const footer = d && (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <ExportHistory records={d.exports} />
      <span style={{ flex: 1 }} />
      {busy ? (
        <span style={{ fontSize: 13, color: palette.mute }}>
          正在生成{busy === 'pdf' ? ' PDF' : ' Excel'}…
        </span>
      ) : (
        missing.length > 0 && (
          // 照片不全也能导出（用户决定：暂时不拦），只提示
          <CellAlert>{missing.join(' · ')}，仍可导出</CellAlert>
        )
      )}
      {canExport && (
        <>
          <Button
            icon={<Sheet size={16} />}
            loading={busy === 'xlsx'}
            disabled={!!busy || uploading > 0}
            onClick={() => doExport('xlsx')}
          >
            导出 Excel
          </Button>
          <Button
            type="primary"
            icon={<Download size={16} />}
            loading={busy === 'pdf'}
            disabled={!!busy || uploading > 0}
            onClick={() => doExport('pdf')}
          >
            导出 PDF
          </Button>
        </>
      )}
    </div>
  );

  return (
    <Drawer
      open={!!outboundId}
      onClose={() => !busy && onClose()}
      size="min(960px, 96vw)"
      destroyOnHidden
      title={
        d ? (
          <div>
            <div>发货清单 · {d.obNos.join('、')}</div>
            <div style={{ fontSize: 13, fontWeight: 400, color: palette.mute }}>
              {[
                d.customerName,
                d.soNos.join('、'),
                d.shippedDate
                  ? `${d.shippedDate} 出运${d.carrier ? ` · ${d.carrier}` : ''}${d.waybillNo ? ` ${d.waybillNo}` : ''}`
                  : '还没出运',
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          </div>
        ) : (
          '发货清单'
        )
      }
      footer={footer}
    >
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : !d ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : (
        <>
          <SummaryStrip
            items={[
              { label: '箱数', value: `${d.boxCount} 箱` },
              {
                label: '毛重 · 净重',
                value: `${Number(d.grossWeight).toFixed(2)} kg`,
                sub: `净 ${Number(d.netWeight).toFixed(2)}`,
              },
              { label: '体积', value: `${Number(d.volume).toFixed(3)} m³` },
              {
                label: '箱照',
                value: `${photoBoxes} / ${d.boxCount} 箱`,
                sub:
                  d.boxes.length > 1
                    ? d.groupPhotos.length
                      ? '有合照'
                      : '缺合照'
                    : undefined,
                hl: photoBoxes === d.boxCount,
              },
            ]}
          />
          <SectionTitle
            title="逐箱照片"
            sub={
              uploading > 0
                ? `正在上传 ${uploading} 张…`
                : '每箱至少一张；多箱时加一张合照'
            }
          />
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
              gap: 12,
            }}
          >
            {d.boxes.map(boxCard)}
          </div>
          {d.boxes.length > 1 && (
            <>
              <SectionTitle
                title="合照"
                sub="全部打包后的一张"
                extra={uploadButton('上传合照', SLOT.GROUP)}
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {d.groupPhotos.length ? (
                  photoTiles(d.groupPhotos, 96)
                ) : (
                  <span style={{ color: palette.mute }}>还没有合照</span>
                )}
              </div>
            </>
          )}
          {(d.unassigned.length > 0 || canPhoto) && (
            <>
              <SectionTitle
                title="未归箱"
                sub={
                  d.unassigned.length
                    ? `${d.unassigned.length} 张 · 用「归到…」放进对应的箱子`
                    : '不确定是哪一箱时先传到这里'
                }
                extra={uploadButton('批量上传', SLOT.NONE)}
              />
              {d.unassigned.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {photoTiles(d.unassigned, 72)}
                </div>
              )}
            </>
          )}
          <SectionTitle
            title="本次发货"
            sub={`${d.items.length} 个型号 · 剩余未发按订单累计 · 商品图附在清单的型号汇总后面`}
          />
          <Table<ShipItem>
            rowKey={(i) => `${i.soNo}-${i.soItemId}`}
            size="middle"
            pagination={false}
            columns={itemColumns}
            dataSource={d.items}
          />
        </>
      )}
      {d && picking && (
        <PhotoPicker
          open
          title={`选择商品图 · ${picking.customerModel ?? picking.model}`}
          load={() =>
            deliveryApi.shippingPhotoCandidates(d.anchorId, picking.soItemId)
          }
          onSave={async (refs) =>
            setD(
              await deliveryApi.saveShippingPhotos(
                d.anchorId,
                picking.soItemId,
                refs,
              ),
            )
          }
          onClose={() => setPicking(undefined)}
        />
      )}
    </Drawer>
  );
};

export default ShippingDrawer;
