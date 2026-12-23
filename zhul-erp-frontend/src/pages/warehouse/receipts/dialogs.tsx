import {
  App,
  Button,
  DatePicker,
  Drawer,
  Input,
  InputNumber,
  Select,
  Skeleton,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { Camera, Check, Info, TriangleAlert } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useDirtyClose } from '@/components/ConfirmDanger';
import { ErrorState } from '@/components/EmptyState';
import { HelpTip } from '@/components/ListLayout';
import { useAppTheme } from '@/theme/AppTheme';
import {
  ACCEPT_IMAGE,
  AttachmentWall,
  attachmentModels,
  type DocModel,
  type ModelTagMap,
  ModelTags,
  receiptPhotoLimit,
  sub,
  trackingText,
} from '../components';
import {
  type Attachment,
  type QtyLine,
  type ReceiptDetail,
  type ReceivableOrder,
  readBizError,
  receiptApi,
  type ShipmentDetail,
} from '../service';

// ---------------------------------------------------------------- 数量行

interface Row {
  key: number;
  model: string;
  brand?: string;
  category?: string;
  /** 发货数量；直接收货时为未发数量 */
  shipped: number;
  qty: QtyLine;
}

/**
 * 将生成的差异：少发、不良、多发。
 * direct（直接收货，没有发货单）：「未发」不是这次应到的数量，部分到货不算少发，只提示不良、多发；
 * 后端补的发货单按实收登记（UI-139 第 6 批：原来每行都显示假的「少发 N」）
 */
export const diffText = (shipped: number, q: QtyLine, direct?: boolean) => {
  const parts: string[] = [];
  if (!direct && q.receivedQty < shipped)
    parts.push(`少发 ${shipped - q.receivedQty}`);
  if (q.defectiveQty > 0) parts.push(`不良 ${q.defectiveQty}`);
  if (q.receivedQty > shipped) parts.push(`多发 ${q.receivedQty - shipped}`);
  return parts.join('、');
};

/** 合格不能多于实收（不良 = 实收 − 合格，自动算） */
const lineBad = (q: QtyLine) => q.qualifiedQty > q.receivedQty;

const withDefective = (q: QtyLine): QtyLine => ({
  ...q,
  defectiveQty: Math.max(0, q.receivedQty - q.qualifiedQty),
});

const QtyRows: React.FC<{
  rows: Row[];
  shippedLabel: string;
  purchaser?: string;
  /** 直接收货：不算少发，实收为 0 的行是「本次不收」 */
  direct?: boolean;
  onChange: (key: number, q: QtyLine) => void;
}> = ({ rows, shippedLabel, purchaser, direct, onChange }) => {
  const { palette } = useAppTheme();
  const num = (
    label: string,
    value: number,
    set: (n: number) => void,
    bad?: boolean,
  ) => (
    <div>
      <div style={{ fontSize: 12, color: palette.mute, marginBottom: 4 }}>
        {label}
      </div>
      <InputNumber
        min={0}
        precision={0}
        value={value}
        status={bad ? 'error' : undefined}
        onChange={(n) => set(n ?? 0)}
        style={{ width: 84 }}
        aria-label={label}
      />
    </div>
  );
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {rows.map((r) => {
        const q = r.qty;
        const bad = lineBad(q);
        const diff = diffText(r.shipped, q, direct);
        const skipped = direct && q.receivedQty === 0;
        return (
          <div
            key={r.key}
            style={{
              padding: '12px 14px',
              borderRadius: 10,
              background: palette.inset,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-end',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ flex: 1, minWidth: 160 }}>
                <b style={{ color: skipped ? palette.sub : palette.ink }}>
                  {r.model}
                </b>
                {sub(
                  palette.mute,
                  [r.brand, r.category].filter(Boolean).join(' · ') || '—',
                )}
              </div>
              <span
                style={{ fontSize: 12, color: palette.sub, paddingBottom: 6 }}
              >
                {shippedLabel} {r.shipped}
              </span>
              {num('实收', q.receivedQty, (n) =>
                // 不良数保持不变，合格跟着实收走（默认全部合格）
                onChange(
                  r.key,
                  withDefective({
                    ...q,
                    receivedQty: n,
                    qualifiedQty: Math.max(0, n - q.defectiveQty),
                  }),
                ),
              )}
              {num(
                '合格',
                q.qualifiedQty,
                (n) =>
                  onChange(r.key, withDefective({ ...q, qualifiedQty: n })),
                bad,
              )}
              <div>
                <div
                  style={{ fontSize: 12, color: palette.mute, marginBottom: 4 }}
                >
                  不良（自动）
                </div>
                <output
                  aria-label="不良"
                  style={{
                    display: 'block',
                    width: 84,
                    height: 32,
                    lineHeight: '32px',
                    padding: '0 11px',
                    borderRadius: 8,
                    background: palette.hover,
                    color: q.defectiveQty > 0 ? palette.red : palette.mute,
                    fontWeight: 600,
                  }}
                >
                  {bad ? '—' : q.defectiveQty}
                </output>
              </div>
            </div>
            {bad ? (
              <div
                style={{ marginTop: 8, fontSize: 12, color: palette.redInk }}
              >
                <TriangleAlert size="1em" /> 合格数量不能多于实收
              </div>
            ) : (
              diff && (
                <div
                  style={{ marginTop: 8, fontSize: 12, color: palette.orange }}
                >
                  <TriangleAlert size="1em" /> 将生成差异：{diff}
                  {purchaser
                    ? `（交给采购员${purchaser}处理）`
                    : '（交给采购员处理）'}
                </div>
              )
            )}
          </div>
        );
      })}
    </div>
  );
};

const Label: React.FC<{ children: React.ReactNode; extra?: string }> = ({
  children,
  extra,
}) => {
  const { palette } = useAppTheme();
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        margin: '18px 0 8px',
        color: palette.sub,
      }}
    >
      {children}
      <span style={{ flex: 1 }} />
      {extra && (
        <span style={{ fontSize: 12, color: palette.mute }}>{extra}</span>
      )}
    </div>
  );
};

/** 验收照片与视频（验收、直接收货共用）：标题右侧写「已传 / 上限」，下面标注每个文件的型号 */
export const ReceiptPhotos: React.FC<{
  files: Attachment[];
  onFiles: (list: Attachment[]) => void;
  /** 这张入库单会有的型号：上限按它算 */
  models: DocModel[];
  tags: ModelTagMap;
  onTags: (v: ModelTagMap) => void;
}> = ({ files, onFiles, models, tags, onTags }) => {
  const { palette } = useAppTheme();
  const max = receiptPhotoLimit(models);
  const over = files.length > max;
  return (
    <>
      <Label>
        <Camera size="1em" style={{ color: palette.link }} />
        <b style={{ color: palette.ink }}>验收照片与视频</b>
        <span style={{ fontSize: 12, color: palette.mute }}>选填</span>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            marginLeft: 'auto',
            color: over ? palette.redInk : palette.sub,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {files.length} / {max}
          <HelpTip
            label="照片和视频上限"
            title="一张入库单最多传 型号数 × 6 个照片和视频，至少可传 20 个"
          />
        </span>
      </Label>
      <AttachmentWall
        ownerType="RECEIPT"
        value={files}
        onChange={onFiles}
        max={max}
      />
      {over && (
        <div style={{ marginTop: 6, fontSize: 12, color: palette.redInk }}>
          超出上限 {files.length - max} 个，请先移除
        </div>
      )}
      <ModelTags files={files} models={models} value={tags} onChange={onTags} />
    </>
  );
};

const Footer: React.FC<{
  hint: string;
  busy: boolean;
  disabled: boolean;
  onCancel: () => void;
  onOk: () => void;
}> = ({ hint, busy, disabled, onCancel, onOk }) => {
  const { palette } = useAppTheme();
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ fontSize: 12, color: palette.mute }}>
        <Info size="1em" /> {hint}
      </span>
      <span style={{ flex: 1 }} />
      <Button onClick={onCancel}>取消</Button>
      <Button
        type="primary"
        icon={<Check size="1em" />}
        loading={busy}
        disabled={disabled}
        onClick={onOk}
      >
        入库
      </Button>
    </div>
  );
};

/** 有行的不良数量大于 0（实收 − 合格） */
const hasDefect = (rows: Row[]) =>
  rows.some((r) => r.qty.receivedQty - r.qty.qualifiedQty > 0);

const HINT =
  '确认后生成采购入库单；还没有营销图的合格型号会生成实拍任务，订单型号的合格数量到齐后自动变「已入库」';

// ---------------------------------------------------------------- 验收入库

export const AcceptDrawer: React.FC<{
  shipmentId?: number;
  onClose: () => void;
  onDone: (d: ReceiptDetail) => void;
}> = ({ shipmentId, onClose, onDone }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [ship, setShip] = useState<ShipmentDetail>();
  const [rows, setRows] = useState<Row[]>([]);
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [defects, setDefects] = useState<Attachment[]>([]);
  const [tags, setTags] = useState<ModelTagMap>({});
  const [busy, setBusy] = useState(false);

  /** 发货单取失败：抽屉里写原因加重试，不一直停在骨架屏；「入库」保持不可点（UI-139 第 6 批 C6） */
  const [loadError, setLoadError] = useState<string>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (shipmentId === undefined) return;
    setShip(undefined);
    setLoadError(undefined);
    setDate(dayjs());
    setNote('');
    setFiles([]);
    setDefects([]);
    setTags({});
    receiptApi
      .shipment(shipmentId)
      .then((d) => {
        setShip(d);
        setRows(
          d.shipment.items.map((i) => ({
            key: i.id,
            model: i.model,
            brand: i.brand,
            category: i.category,
            shipped: i.quantity,
            qty: {
              receivedQty: i.quantity,
              qualifiedQty: i.quantity,
              defectiveQty: 0,
            },
          })),
        );
      })
      .catch((e) => setLoadError(readBizError(e).message));
    // retry 只用来触发重新取数
  }, [shipmentId, retry]);

  // 改过数量、日期、备注或传过照片才算有已填内容，关闭前确认（UI-139 第 6 批 N3）
  const requestAccept = useDirtyClose({
    open: shipmentId !== undefined,
    onClose,
    dirty:
      !!ship &&
      (!!note.trim() ||
        files.length > 0 ||
        defects.length > 0 ||
        !date.isSame(dayjs(), 'day') ||
        rows.some(
          (r) =>
            r.qty.receivedQty !== r.shipped || r.qty.qualifiedQty !== r.shipped,
        )),
    what: '验收',
  });
  const s = ship?.shipment;
  return (
    <Drawer
      mask={{ closable: false }}
      open={shipmentId !== undefined}
      onClose={requestAccept}
      size="min(860px, 96vw)"
      destroyOnHidden
      title={
        <span>
          验收入库
          {s && (
            <span
              style={{
                marginLeft: 10,
                fontSize: 13,
                fontWeight: 400,
                color: palette.mute,
              }}
            >
              {s.sdNo} · {s.poNo} · {s.supplierName} ·{' '}
              {trackingText(s.carrier, s.trackingNo)}
            </span>
          )}
        </span>
      }
      footer={
        <Footer
          hint={HINT}
          busy={busy}
          disabled={!s || rows.some((r) => lineBad(r.qty))}
          onCancel={requestAccept}
          onOk={async () => {
            if (!s) return;
            setBusy(true);
            try {
              const d = await receiptApi.accept({
                shipmentId: s.id,
                receivedDate: date.format('YYYY-MM-DD'),
                note: note.trim(),
                items: rows.map((r) => ({ shipmentItemId: r.key, ...r.qty })),
                attachmentIds: files.map((f) => f.id),
                defectAttachmentIds: hasDefect(rows)
                  ? defects.map((f) => f.id)
                  : [],
                attachmentModels: attachmentModels(
                  [...files, ...defects],
                  tags,
                  rows,
                ),
              });
              message.success(`已入库 ${d.receipt.grNo}`);
              onDone(d);
            } catch (e) {
              message.error(readBizError(e).message);
            } finally {
              setBusy(false);
            }
          }}
        />
      }
    >
      {loadError ? (
        <ErrorState
          message={`发货单没能加载：${loadError}`}
          onRetry={() => setRetry((n) => n + 1)}
        />
      ) : !s || !ship ? (
        <Skeleton active />
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <AttachmentWall
              ownerType="SHIPMENT"
              value={ship.attachments}
              empty="采购员没有上传发货图片"
            />
            {ship.attachments.length > 0 && (
              <span style={{ fontSize: 12, color: palette.mute }}>
                采购员登记的发货图片和视频
              </span>
            )}
          </div>
          {s.note && sub(palette.mute, `发货备注：${s.note}`)}
          <Label>收货日期</Label>
          <DatePicker
            value={date}
            allowClear={false}
            disabledDate={(d) => d.isAfter(dayjs(), 'day')}
            onChange={(d) => d && setDate(d)}
            style={{ width: 220 }}
            aria-label="收货日期"
          />
          <Label extra="只填实收和合格，不良 = 实收 − 合格 自动算；实收可以多于发货数">
            逐个型号核对
          </Label>
          <QtyRows
            rows={rows}
            shippedLabel="发货"
            purchaser={s.purchaserName}
            onChange={(key, qty) =>
              setRows((list) =>
                list.map((r) => (r.key === key ? { ...r, qty } : r)),
              )
            }
          />
          <Label>差异说明</Label>
          <Input
            value={note}
            maxLength={300}
            onChange={(e) => setNote(e.target.value)}
            placeholder="如：2 个外壳有裂纹，少了 2 个"
            aria-label="差异说明"
          />
          <ReceiptPhotos
            files={files}
            onFiles={setFiles}
            models={rows}
            tags={tags}
            onTags={setTags}
          />
          {hasDefect(rows) && (
            <>
              <Label extra="选填，有不良时才能上传；进素材库「到货异常」，仅内部可见">
                <b style={{ color: palette.ink }}>不良品照片</b>
              </Label>
              <AttachmentWall
                ownerType="RECEIPT_DEFECT"
                value={defects}
                onChange={setDefects}
                accept={ACCEPT_IMAGE}
              />
              <ModelTags
                files={defects}
                models={rows}
                value={tags}
                onChange={setTags}
              />
            </>
          )}
        </>
      )}
    </Drawer>
  );
};

// ---------------------------------------------------------------- 直接收货

export const DirectReceiveDrawer: React.FC<{
  open: boolean;
  onClose: () => void;
  onDone: (d: ReceiptDetail) => void;
}> = ({ open, onClose, onDone }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [options, setOptions] = useState<ReceivableOrder[]>([]);
  const [searching, setSearching] = useState(false);
  const [po, setPo] = useState<ReceivableOrder>();
  const [rows, setRows] = useState<Row[]>([]);
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [defects, setDefects] = useState<Attachment[]>([]);
  const [tags, setTags] = useState<ModelTagMap>({});
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const search = (keyword: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setSearching(true);
      try {
        setOptions(await receiptApi.orders(keyword.trim() || undefined));
      } catch {
        setOptions([]);
      } finally {
        setSearching(false);
      }
    }, 250);
  };

  useEffect(() => {
    if (!open) return;
    setPo(undefined);
    setRows([]);
    setDate(dayjs());
    setNote('');
    setFiles([]);
    setDefects([]);
    setTags({});
    search('');
  }, [open]);

  const pick = (id: number) => {
    const p = options.find((o) => o.poId === id);
    setPo(p);
    setTags({});
    setRows(
      (p?.lines ?? []).map((l) => ({
        key: l.poItemId,
        model: l.model,
        brand: l.brand,
        category: l.category,
        shipped: l.unshippedQty,
        qty: { receivedQty: 0, qualifiedQty: 0, defectiveQty: 0 },
      })),
    );
  };

  const filled = rows.filter((r) => r.qty.receivedQty > 0);
  // 选了采购订单、填了数量、备注或传过照片才算有已填内容，关闭前确认（UI-139 第 6 批 N3）
  const requestDirect = useDirtyClose({
    open,
    onClose,
    dirty:
      filled.length > 0 ||
      !!note.trim() ||
      files.length > 0 ||
      defects.length > 0,
    what: '收货',
  });
  return (
    <Drawer
      mask={{ closable: false }}
      open={open}
      onClose={requestDirect}
      size="min(860px, 96vw)"
      destroyOnHidden
      title="直接收货"
      footer={
        <Footer
          hint="没有发货单的货：系统补一张「仓库补登」的发货单再入库"
          busy={busy}
          disabled={
            !po ||
            filled.length === 0 ||
            files.length > receiptPhotoLimit(filled) ||
            rows.some((r) => lineBad(r.qty))
          }
          onCancel={requestDirect}
          onOk={async () => {
            if (!po) return;
            setBusy(true);
            try {
              const d = await receiptApi.direct({
                poId: po.poId,
                receivedDate: date.format('YYYY-MM-DD'),
                note: note.trim(),
                items: filled.map((r) => ({ poItemId: r.key, ...r.qty })),
                attachmentIds: files.map((f) => f.id),
                defectAttachmentIds: hasDefect(rows)
                  ? defects.map((f) => f.id)
                  : [],
                attachmentModels: attachmentModels(
                  [...files, ...defects],
                  tags,
                  filled,
                ),
              });
              message.success(`已入库 ${d.receipt.grNo}`);
              onDone(d);
            } catch (e) {
              message.error(readBizError(e).message);
            } finally {
              setBusy(false);
            }
          }}
        />
      }
    >
      <Label>采购订单</Label>
      <Select
        showSearch={{ onSearch: search, filterOption: false }}
        loading={searching}
        value={po?.poId}
        onChange={pick}
        placeholder="采购订单号、采购对象或型号"
        style={{ width: '100%' }}
        notFoundContent={searching ? '搜索中…' : '没有找到已下单的采购订单'}
        options={options.map((o) => ({
          value: o.poId,
          label: `${o.poNo} · ${o.supplierName ?? ''} · ${o.purchaserName ?? ''}`,
        }))}
        aria-label="采购订单"
      />
      {po && (
        <>
          <Label>收货日期</Label>
          <DatePicker
            value={date}
            allowClear={false}
            disabledDate={(d) => d.isAfter(dayjs(), 'day')}
            onChange={(d) => d && setDate(d)}
            style={{ width: 220 }}
            aria-label="收货日期"
          />
          <Label extra="只填到了的型号，实收 0 的本次不收；部分到货不算少发，超出未发数量的部分计为多发">
            逐个型号核对
          </Label>
          <QtyRows
            rows={rows}
            shippedLabel="未发"
            purchaser={po.purchaserName}
            direct
            onChange={(key, qty) =>
              setRows((list) =>
                list.map((r) => (r.key === key ? { ...r, qty } : r)),
              )
            }
          />
          <Label>差异说明</Label>
          <Input
            value={note}
            maxLength={300}
            onChange={(e) => setNote(e.target.value)}
            placeholder="如：供应商没给快递单号"
            aria-label="差异说明"
          />
          <ReceiptPhotos
            files={files}
            onFiles={setFiles}
            models={filled}
            tags={tags}
            onTags={setTags}
          />
          {hasDefect(rows) && (
            <>
              <Label extra="选填，有不良时才能上传；进素材库「到货异常」，仅内部可见">
                <b style={{ color: palette.ink }}>不良品照片</b>
              </Label>
              <AttachmentWall
                ownerType="RECEIPT_DEFECT"
                value={defects}
                onChange={setDefects}
                accept={ACCEPT_IMAGE}
              />
              <ModelTags
                files={defects}
                models={filled}
                value={tags}
                onChange={setTags}
              />
            </>
          )}
        </>
      )}
    </Drawer>
  );
};
