import {
  App,
  Button,
  Checkbox,
  DatePicker,
  Input,
  InputNumber,
  Modal,
  Segmented,
  Select,
  Space,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { Plus, Trash2, TriangleAlert } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import DuplicateRefundAlert from '@/pages/finance/refunds/DuplicateRefundAlert';
import {
  RefundInfoError,
  RefundMethodCards,
} from '@/pages/finance/refunds/RefundMethodCards';
import {
  DICT_REFUND_REASON,
  type RequestRefundable,
  refundRequestApi,
} from '@/pages/finance/refunds/service';
import { AttachmentWall } from '@/pages/warehouse/components';
import type { Attachment } from '@/pages/warehouse/service';
import { searchCustomers } from '@/services/zhul/masterdata';
import { useAppTheme } from '@/theme/AppTheme';
import { useDictTexts } from '@/utils/dict';
import { formatAmount } from '@/utils/format';
import { liveRequests } from '@/utils/liveRequests';
import { type Order, orderApi, readBizError } from '../service';
import {
  CANCEL_REASONS,
  CancelItemsField,
  type CancelMode,
} from './CancelItemsField';
import {
  type AfterSales,
  afterSalesApi,
  DICT_LEVEL,
  DICT_REASON,
  DICT_SOLUTION,
  type PlanBody,
} from './service';

const fmt = (d?: Dayjs | null) =>
  d ? d.second(0).format('YYYY-MM-DDTHH:mm:ss') : undefined;

/** 负责人候选：本租户启用的用户 */
export const useOwnerOptions = () => {
  const [users, setUsers] = useState<{ value: number; label: string }[]>([]);
  useEffect(() => {
    afterSalesApi
      .owners()
      .then((r) => setUsers(r.map((u) => ({ value: u.id, label: u.name }))))
      .catch(() => setUsers([]));
  }, []);
  return users;
};

/**
 * 等级按钮组（新建、处理方案两个弹窗共用）。
 * S1 的处理提醒只在选中 S1 时出现（UI-139：原来放在新建弹窗底部一直显示，改等级时又没有）
 */
const LevelPicker: React.FC<{
  value?: string;
  onChange: (v: string) => void;
}> = ({ value, onChange }) => {
  const { palette } = useAppTheme();
  const levels = useDictTexts(DICT_LEVEL);
  return (
    <>
      <Segmented
        aria-label="等级"
        value={value}
        onChange={(v) => onChange(String(v))}
        options={levels.map((l) => ({ value: l.code, label: l.name }))}
      />
      {value === 'S1' && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            marginTop: 6,
            fontSize: 12,
            color: palette.orange,
          }}
        >
          <TriangleAlert size={14} aria-hidden />
          安全或重大风险：先提醒客户停机断电，不等资料齐全
        </div>
      )}
    </>
  );
};

// ---------------------------------------------------------------- 新建售后单

type Line = {
  key: number;
  soItemId?: number;
  model?: string;
  brand?: string;
  quantity: number | null;
  max?: number;
  picked?: boolean;
};

/** 新建售后单（spec sales/after-sales）：从订单发起时带出客户、订单与型号；也可以不选订单按型号追溯 */
export const CreateAfterSalesModal: React.FC<{
  open: boolean;
  order?: Order;
  /** 从客户跟进「有问题」打开时带入：订单按 soId 加载，问题现象预填 */
  defaults?: { soId?: number; symptom?: string };
  onClose: () => void;
  onDone: (a: AfterSales) => void;
}> = ({ open, order, defaults, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const owners = useOwnerOptions();
  const [mode, setMode] = useState<'order' | 'none'>('order');
  const [picked, setPicked] = useState<Order>();
  const [orderOptions, setOrderOptions] = useState<
    { value: number; label: string }[]
  >([]);
  const [customerId, setCustomerId] = useState<number>();
  const [customerOptions, setCustomerOptions] = useState<
    { value: number; label: string }[]
  >([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [level, setLevel] = useState('PENDING');
  const [symptom, setSymptom] = useState('');
  const [request, setRequest] = useState('');
  const [receivedAt, setReceivedAt] = useState<Dayjs | null>(dayjs());
  const [ownerId, setOwnerId] = useState<number>();
  const [nextAction, setNextAction] = useState('');
  const [nextUpdate, setNextUpdate] = useState<Dayjs | null>(null);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);

  const applyOrder = (o?: Order) => {
    setPicked(o);
    setLines(
      (o?.items ?? [])
        .filter((i) => i.quantity > 0)
        .map((i, n) => ({
          key: n,
          soItemId: i.id,
          model: i.model,
          brand: i.brand,
          quantity: null,
          max: i.quantity,
          picked: false,
        })),
    );
    setOwnerId(o?.ownerId);
  };

  useEffect(() => {
    if (!open) return;
    setMode('order');
    setCustomerId(undefined);
    setLevel('PENDING');
    setSymptom('');
    setRequest('');
    setReceivedAt(dayjs());
    setNextAction('');
    setNextUpdate(null);
    setFiles([]);
    applyOrder(order);
    if (defaults?.symptom) setSymptom(defaults.symptom);
    if (!order && defaults?.soId) {
      let alive = true;
      orderApi
        .detail(defaults.soId)
        .then((o) => {
          if (!alive) return;
          // 下拉框要有这一项才显示单号，否则只显示 id
          setOrderOptions([
            { value: o.id, label: `${o.soNo} · ${o.customerName ?? ''}` },
          ]);
          applyOrder(o);
        })
        .catch(() => undefined);
      return () => {
        alive = false;
      };
    }
    return undefined;
  }, [open, order, defaults]);

  const searchOrders = async (kw: string) => {
    try {
      const res = await orderApi.page({
        keyword: kw,
        page: 1,
        pageSize: 20,
      } as never);
      setOrderOptions(
        res.records
          .filter((r) => r.progressCode !== 'CANCELLED')
          .map((r) => ({
            value: r.id,
            label: `${r.soNo} · ${r.customerName}`,
          })),
      );
    } catch {
      setOrderOptions([]);
    }
  };
  const searchCust = async (kw: string) => {
    try {
      const res = await searchCustomers(kw);
      setCustomerOptions(
        res.map((c: { id: number; name?: string; companyName?: string }) => ({
          value: c.id,
          label: c.name ?? c.companyName ?? String(c.id),
        })),
      );
    } catch {
      setCustomerOptions([]);
    }
  };

  const errs = useFieldErrors(
    {
      order:
        mode === 'order' &&
        !picked &&
        '请选择订单，没有订单就切换为「没有订单」',
      customer: mode !== 'order' && !customerId && '请选择客户',
      symptom: !symptom.trim() && '请填写问题现象',
    },
    open,
  );
  const submit = async () => {
    const withOrder = mode === 'order';
    if (!errs.validate()) return;

    const items = withOrder
      ? lines
          .filter((l) => l.picked && (l.quantity ?? 0) > 0)
          .map((l) => ({
            soItemId: l.soItemId,
            quantity: l.quantity as number,
          }))
      : lines
          .filter((l) => l.model?.trim() && (l.quantity ?? 0) > 0)
          .map((l) => ({
            model: l.model?.trim(),
            brand: l.brand?.trim(),
            quantity: l.quantity as number,
          }));
    setBusy(true);
    try {
      const a = await afterSalesApi.create({
        customerId: withOrder
          ? (picked?.customerId as number)
          : (customerId as number),
        soId: withOrder ? picked?.id : undefined,
        items,
        levelCode: level,
        symptom: symptom.trim(),
        customerRequest: request.trim() || undefined,
        receivedAt: fmt(receivedAt),
        ownerId,
        nextAction: nextAction.trim() || undefined,
        nextUpdateAt: fmt(nextUpdate),
        attachmentIds: files.map((f) => f.id),
      });
      message.success(`已创建售后单 ${a.asNo}`);
      onDone(a);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const grid2: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 16,
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={760}
      title={
        <div>
          <div>新建售后单</div>
          <div style={{ fontSize: 12, color: palette.mute, fontWeight: 400 }}>
            从订单详情点「售后」时，客户、订单与型号自动带出
          </div>
        </div>
      }
      okText="创建售后单"
      okButtonProps={{ loading: busy }}
      onOk={submit}
      destroyOnHidden
    >
      <Space orientation="vertical" size={16} style={{ width: '100%' }}>
        {!order && (
          <Segmented<'order' | 'none'>
            aria-label="关联订单"
            value={mode}
            onChange={(v) => {
              setMode(v);
              applyOrder(undefined);
              if (v === 'none') {
                setLines([{ key: 0, quantity: 1 }]);
              }
            }}
            options={[
              { value: 'order', label: '有订单' },
              { value: 'none', label: '没有订单（按型号追溯）' },
            ]}
          />
        )}
        {mode === 'order' ? (
          <div>
            <FieldLabel required>订单</FieldLabel>
            {order ? (
              <b style={{ color: palette.ink }}>
                {order.soNo} · {order.customerName}
              </b>
            ) : (
              <>
                <Select
                  status={errs.status('order')}
                  showSearch={{ filterOption: false, onSearch: searchOrders }}
                  style={{ width: '100%' }}
                  placeholder="按订单号或客户搜索"
                  value={picked?.id}
                  onChange={async (id) => {
                    try {
                      applyOrder(await orderApi.detail(id));
                    } catch (e) {
                      message.error(readBizError(e).message);
                    }
                  }}
                  options={orderOptions}
                  aria-label="订单"
                />
                {errs.error('order')}
              </>
            )}
          </div>
        ) : (
          <div>
            <FieldLabel required>客户</FieldLabel>
            <Select
              status={errs.status('customer')}
              showSearch={{ filterOption: false, onSearch: searchCust }}
              style={{ width: '100%' }}
              placeholder="搜索客户"
              value={customerId}
              onChange={setCustomerId}
              options={customerOptions}
              aria-label="客户"
            />
            {errs.error('customer')}
          </div>
        )}
        <div>
          <FieldLabel>有问题的型号</FieldLabel>
          <div
            style={{
              border: `1px solid ${palette.hairline}`,
              borderRadius: 12,
              overflow: 'hidden',
            }}
          >
            {lines.length === 0 && (
              <div style={{ padding: 14, fontSize: 12, color: palette.mute }}>
                先选订单
              </div>
            )}
            {lines.map((l, n) => (
              <div
                key={l.key}
                style={{
                  display: 'flex',
                  gap: 12,
                  alignItems: 'center',
                  padding: '10px 14px',
                  borderTop: n ? `1px solid ${palette.hairline}` : undefined,
                }}
              >
                {mode === 'order' ? (
                  <>
                    <Checkbox
                      checked={l.picked}
                      onChange={(e) =>
                        setLines((s) =>
                          s.map((x) =>
                            x.key === l.key
                              ? {
                                  ...x,
                                  picked: e.target.checked,
                                  quantity: e.target.checked
                                    ? (x.quantity ?? 1)
                                    : x.quantity,
                                }
                              : x,
                          ),
                        )
                      }
                      aria-label={`选择 ${l.model}`}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, color: palette.ink }}>
                        {l.model}
                      </div>
                      <div style={{ fontSize: 12, color: palette.mute }}>
                        {[l.brand, `订单 ${l.max} 个`]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <Input
                      placeholder="型号"
                      value={l.model}
                      onChange={(e) =>
                        setLines((s) =>
                          s.map((x) =>
                            x.key === l.key
                              ? { ...x, model: e.target.value }
                              : x,
                          ),
                        )
                      }
                      style={{ flex: 2 }}
                      aria-label="型号"
                    />
                    <Input
                      placeholder="品牌"
                      value={l.brand}
                      onChange={(e) =>
                        setLines((s) =>
                          s.map((x) =>
                            x.key === l.key
                              ? { ...x, brand: e.target.value }
                              : x,
                          ),
                        )
                      }
                      style={{ flex: 1 }}
                      aria-label="品牌"
                    />
                  </>
                )}
                <InputNumber<number>
                  min={1}
                  max={l.max}
                  precision={0}
                  value={l.quantity}
                  disabled={mode === 'order' && !l.picked}
                  onChange={(v) =>
                    setLines((s) =>
                      s.map((x) =>
                        x.key === l.key ? { ...x, quantity: v } : x,
                      ),
                    )
                  }
                  style={{ width: 100 }}
                  aria-label={`${l.model ?? '型号'} 数量`}
                />
                {mode === 'none' && lines.length > 1 && (
                  <Button
                    type="text"
                    icon={<Trash2 size="1em" />}
                    aria-label="删除这一行"
                    onClick={() =>
                      setLines((s) => s.filter((x) => x.key !== l.key))
                    }
                  />
                )}
              </div>
            ))}
          </div>
          {mode === 'none' && (
            <Button
              type="dashed"
              icon={<Plus size="1em" />}
              style={{ marginTop: 8 }}
              onClick={() =>
                setLines((s) => [...s, { key: Date.now(), quantity: 1 }])
              }
            >
              加一个型号
            </Button>
          )}
        </div>
        <div>
          <FieldLabel hint="等级与责任分开记录，之后可以调整并留痕">
            问题等级
          </FieldLabel>
          <LevelPicker value={level} onChange={setLevel} />
        </div>
        <div>
          <FieldLabel required>问题现象</FieldLabel>
          <Input.TextArea
            status={errs.status('symptom')}
            rows={2}
            maxLength={1000}
            value={symptom}
            onChange={(e) => setSymptom(e.target.value)}
            placeholder="如 伺服报警 AL.16，轴无法运行；客户已断电"
            aria-label="问题现象"
          />
          {errs.error('symptom')}
        </div>
        <div style={grid2}>
          <div>
            <FieldLabel>客户诉求</FieldLabel>
            <Input
              maxLength={500}
              value={request}
              onChange={(e) => setRequest(e.target.value)}
              placeholder="如 尽快换新，产线停机中"
              aria-label="客户诉求"
            />
          </div>
          <div>
            <FieldLabel>收到时间</FieldLabel>
            <DatePicker
              showTime={{ format: 'HH:mm' }}
              format="YYYY-MM-DD HH:mm"
              value={receivedAt}
              onChange={setReceivedAt}
              style={{ width: '100%' }}
              aria-label="收到时间"
            />
          </div>
        </div>
        <div>
          <FieldLabel>证据附件（图片、视频、PDF）</FieldLabel>
          <AttachmentWall
            ownerType="AFTER_SALES"
            value={files}
            onChange={setFiles}
            max={20}
            accept="image/*,video/mp4,video/quicktime,application/pdf"
          />
        </div>
        <div style={grid2}>
          <div>
            <FieldLabel>负责人</FieldLabel>
            <Select
              showSearch={{ optionFilterProp: 'label' }}
              style={{ width: '100%' }}
              placeholder="默认订单业务员"
              value={ownerId}
              onChange={setOwnerId}
              options={owners}
              aria-label="负责人"
            />
          </div>
          <div>
            <FieldLabel>下次更新客户时间</FieldLabel>
            <DatePicker
              showTime={{ format: 'HH:mm' }}
              format="YYYY-MM-DD HH:mm"
              value={nextUpdate}
              onChange={setNextUpdate}
              style={{ width: '100%' }}
              aria-label="下次更新客户时间"
            />
          </div>
        </div>
        {/* 和其他字段一样标签在上（UI-139：原来只有占位符） */}
        <div>
          <FieldLabel>下一步行动</FieldLabel>
          <Input
            maxLength={300}
            value={nextAction}
            onChange={(e) => setNextAction(e.target.value)}
            placeholder="选填，如 等供应商检测报告"
            aria-label="下一步行动"
          />
        </div>
      </Space>
    </Modal>
  );
};

// ---------------------------------------------------------------- 编辑处理

export const PlanModal: React.FC<{
  open: boolean;
  data: AfterSales;
  onClose: () => void;
  onDone: (a: AfterSales) => void;
}> = ({ open, data, onClose, onDone }) => {
  const { message } = App.useApp();
  const reasons = useDictTexts(DICT_REASON);
  const solutions = useDictTexts(DICT_SOLUTION);
  const owners = useOwnerOptions();
  const [level, setLevel] = useState(data.levelCode);
  const [levelNote, setLevelNote] = useState('');
  const [reason, setReason] = useState(data.reasonCode);
  const [sol, setSol] = useState<string[]>(data.solutions);
  const [ownerId, setOwnerId] = useState(data.ownerId);
  const [nextAction, setNextAction] = useState(data.nextAction ?? '');
  const [nextUpdate, setNextUpdate] = useState<Dayjs | null>(
    data.nextUpdateAt ? dayjs(data.nextUpdateAt) : null,
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLevel(data.levelCode);
    setLevelNote('');
    setReason(data.reasonCode);
    setSol(data.solutions);
    setOwnerId(data.ownerId);
    setNextAction(data.nextAction ?? '');
    setNextUpdate(data.nextUpdateAt ? dayjs(data.nextUpdateAt) : null);
  }, [open, data]);

  const levelChanged = level !== data.levelCode;
  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={720}
      title={`处理 ${data.asNo}`}
      okText="保存"
      okButtonProps={{
        loading: busy,
        disabled: levelChanged && !levelNote.trim(),
      }}
      onOk={async () => {
        // 只提交改过的字段，没改的不带，避免用打开时的旧值覆盖他人刚改的内容（audit BUS-052）
        const body: PlanBody = {};
        if (levelChanged) {
          body.levelCode = level;
          body.levelNote = levelNote.trim();
        }
        if (reason !== data.reasonCode) body.reasonCode = reason;
        if (sol.join(',') !== data.solutions.join(',')) body.solutions = sol;
        if (ownerId !== data.ownerId) body.ownerId = ownerId;
        const nextAt = fmt(nextUpdate) ?? null;
        const nextBefore =
          fmt(data.nextUpdateAt ? dayjs(data.nextUpdateAt) : null) ?? null;
        if (
          nextAction.trim() !== (data.nextAction ?? '') ||
          nextAt !== nextBefore
        ) {
          body.nextAction = nextAction.trim();
          body.nextUpdateAt = nextAt;
        }
        setBusy(true);
        try {
          onDone(await afterSalesApi.plan(data.id, body));
          message.success('已保存');
        } catch (e) {
          message.error(readBizError(e).message);
        } finally {
          setBusy(false);
        }
      }}
      destroyOnHidden
    >
      <Space orientation="vertical" size={16} style={{ width: '100%' }}>
        <div>
          <FieldLabel>问题等级</FieldLabel>
          <LevelPicker value={level} onChange={setLevel} />
          {levelChanged && (
            <Input
              style={{ marginTop: 8 }}
              maxLength={200}
              value={levelNote}
              onChange={(e) => setLevelNote(e.target.value)}
              placeholder="调整等级的原因（必填，写入跟进记录）"
              aria-label="调整等级的原因"
            />
          )}
        </div>
        <div>
          <FieldLabel>原因与责任</FieldLabel>
          <Select
            style={{ width: '100%' }}
            value={reason}
            onChange={setReason}
            options={reasons.map((r) => ({ value: r.code, label: r.name }))}
            aria-label="原因与责任"
          />
        </div>
        <div>
          <FieldLabel>处理方案（可多选）</FieldLabel>
          <Checkbox.Group
            value={sol}
            onChange={(v) => setSol(v as string[])}
            options={solutions.map((s) => ({ value: s.code, label: s.name }))}
          />
        </div>
        <div
          style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}
        >
          <div>
            <FieldLabel>负责人</FieldLabel>
            <Select
              showSearch={{ optionFilterProp: 'label' }}
              style={{ width: '100%' }}
              value={ownerId}
              onChange={setOwnerId}
              options={owners}
              aria-label="负责人"
            />
          </div>
          <div>
            <FieldLabel>下次更新客户时间</FieldLabel>
            <DatePicker
              showTime={{ format: 'HH:mm' }}
              format="YYYY-MM-DD HH:mm"
              value={nextUpdate}
              onChange={setNextUpdate}
              style={{ width: '100%' }}
              aria-label="下次更新客户时间"
            />
          </div>
        </div>
        <div>
          <FieldLabel>下一步行动</FieldLabel>
          <Input
            maxLength={300}
            value={nextAction}
            onChange={(e) => setNextAction(e.target.value)}
            aria-label="下一步行动"
          />
        </div>
      </Space>
    </Modal>
  );
};

// ---------------------------------------------------------------- 结案

export const CloseModal: React.FC<{
  open: boolean;
  data: AfterSales;
  onClose: () => void;
  onDone: (a: AfterSales) => void;
}> = ({ open, data, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const reasons = useDictTexts(DICT_REASON);
  const [reason, setReason] = useState<string>();
  const [result, setResult] = useState('');
  const [caseNote, setCaseNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setReason(
        data.reasonCode === 'INVESTIGATING' ? undefined : data.reasonCode,
      );
      setResult('');
      setCaseNote('');
    }
  }, [open, data]);
  const errs = useFieldErrors(
    {
      reason: !reason && '请选择最终原因与责任',
      result: !result.trim() && '请填写处理结果',
    },
    open,
  );
  const total =
    Number(data.refundCny ?? 0) +
    Number(data.expenseCny ?? 0) +
    Number(data.returnFreightCny ?? 0);
  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={560}
      title={`结案 ${data.asNo}`}
      okText="结案"
      okButtonProps={{ loading: busy }}
      onOk={async () => {
        if (!errs.validate() || !reason) return;
        setBusy(true);
        try {
          onDone(
            await afterSalesApi.close(
              data.id,
              reason,
              result.trim(),
              caseNote.trim() || undefined,
            ),
          );
          message.success('已结案');
        } catch (e) {
          message.error(readBizError(e).message);
        } finally {
          setBusy(false);
        }
      }}
      destroyOnHidden
    >
      <Space orientation="vertical" size={16} style={{ width: '100%' }}>
        <div>
          <FieldLabel required>最终原因与责任</FieldLabel>
          <Select
            status={errs.status('reason')}
            style={{ width: '100%' }}
            value={reason}
            onChange={setReason}
            options={reasons
              .filter((r) => r.code !== 'INVESTIGATING')
              .map((r) => ({ value: r.code, label: r.name }))}
            aria-label="最终原因与责任"
          />
          {errs.error('reason')}
        </div>
        <div>
          <FieldLabel required>处理结果</FieldLabel>
          <Input.TextArea
            status={errs.status('result')}
            rows={3}
            maxLength={1000}
            value={result}
            onChange={(e) => setResult(e.target.value)}
            placeholder="如 供应商检测确认编码器故障，换新发出；客户确认运行正常"
            aria-label="处理结果"
          />
          {errs.error('result')}
        </div>
        <div>
          <FieldLabel>案例沉淀（选填）</FieldLabel>
          <Input.TextArea
            rows={2}
            maxLength={500}
            showCount
            value={caseNote}
            onChange={(e) => setCaseNote(e.target.value)}
            placeholder="这次问题的原因和下次怎么避免，会记进客户的跟进时间线"
            aria-label="案例沉淀"
          />
        </div>
        <div
          style={{
            padding: '12px 14px',
            borderRadius: 12,
            background: palette.inset,
            fontSize: 13,
            display: 'grid',
            gap: 4,
          }}
        >
          <div>退款 {formatAmount(data.refundCny ?? 0, 'CNY')}</div>
          <div>费用 {formatAmount(data.expenseCny ?? 0, 'CNY')}</div>
          {Number(data.returnCreditCny ?? 0) > 0 && (
            <div style={{ color: palette.greenInk }}>
              退货冲减订单成本{' '}
              {formatAmount(-(data.returnCreditCny ?? 0), 'CNY')}
            </div>
          )}
          <b>已发生 {formatAmount(total, 'CNY')}</b>
        </div>
        <div style={{ fontSize: 12, color: palette.mute }}>
          结案后只能添加跟进记录。有没处理完的退货单、待处理的退款申请或还没出运的补发订单时不能结案。
        </div>
      </Space>
    </Modal>
  );
};

// ---------------------------------------------------------------- 申请退款

const METHOD_HINTS: Record<number, string> = {
  1: '退回客户付款的平台',
  2: '财务按银行汇款退回',
  3: '不退现金，留作下一单抵扣',
};

export const RefundRequestModal: React.FC<{
  open: boolean;
  soId: number;
  afterSalesId?: number;
  onClose: () => void;
  onDone: () => void;
}> = ({ open, soId, afterSalesId, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const reasons = useDictTexts(DICT_REFUND_REASON);
  const [info, setInfo] = useState<RequestRefundable>();
  const [amount, setAmount] = useState<number | null>(null);
  const [reason, setReason] = useState<string>();
  const [method, setMethod] = useState(3);
  const [payee, setPayee] = useState('');
  const [remark, setRemark] = useState('');
  const [mode, setMode] = useState<CancelMode>();
  const [cut, setCut] = useState<Record<number, number | null>>({});
  /** 申请人自己改过金额后，不再按取消的型号带出 */
  const amountTouched = useRef(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!open) return;
    setAmount(null);
    setReason(undefined);
    setPayee('');
    setRemark('');
    setMethod(3);
    setMode(undefined);
    setCut({});
    amountTouched.current = false;
  }, [open, soId]);
  // 单独取数：重试时不清掉已经填的内容；retry 只用来触发重新取数
  useEffect(() => {
    if (!open) return undefined;
    const { live, cancel } = liveRequests();
    setInfo(undefined);
    setLoadError(undefined);
    live(refundRequestApi.refundable(soId))
      .then((r) => {
        setInfo(r);
        setMethod(r.hasPlatformReceipt ? 1 : 3);
      })
      .catch((e) => setLoadError(readBizError(e).message));
    return cancel;
  }, [open, soId, retry]);
  const cur = info?.currencyCode ?? 'USD';
  const unshipped = info?.cancellableItems ?? [];
  const askCancel = !!reason && unshipped.length > 0;
  /** 少发、取消部分型号必须选还发不发；其他原因默认只退钱，也可以选型号 */
  const cancelReason = !!reason && CANCEL_REASONS.includes(reason);
  const cancelMode = mode ?? (cancelReason ? undefined : 'keep');
  const cancelItems =
    askCancel && cancelMode === 'cancel'
      ? unshipped
          .filter((i) => (cut[i.itemId] ?? 0) > 0)
          .map((i) => ({ itemId: i.itemId, quantity: cut[i.itemId] as number }))
      : [];
  const cancelKey = JSON.stringify(cancelItems);
  // 金额默认为取消使订单合计减少的金额（折扣由后端按部分取消重算），改过金额后不再跟着变
  const available = info?.available;
  /** 金额没算出来之前不能提交，否则会带着上一次的金额 */
  const [calc, setCalc] = useState<{ busy?: boolean; error?: string }>({});
  const [calcRetry, setCalcRetry] = useState(0);
  // calcRetry 只用来触发重算
  useEffect(() => {
    const items = JSON.parse(cancelKey) as typeof cancelItems;
    setCalc({});
    if (!items.length || amountTouched.current) return undefined;
    const { live, cancel } = liveRequests();
    setCalc({ busy: true });
    live(orderApi.partialCancelPreview(soId, { items, reason: 'OUT_OF_STOCK' }))
      .then((p) => {
        setCalc({});
        if (amountTouched.current) return;
        const drop = Number(p.totalBefore) - Number(p.totalAfter);
        setAmount(
          Math.round(Math.min(drop, Number(available ?? drop)) * 100) / 100,
        );
      })
      .catch((e) => {
        // 按旧型号算的金额作废，改了型号或自己填写后再提交
        if (!amountTouched.current) setAmount(null);
        setCalc({ error: readBizError(e).message });
      });
    return cancel;
  }, [cancelKey, soId, available, calcRetry]);
  const errs = useFieldErrors(
    {
      amount: !amount && '请填写申请金额',
      reason: !reason && '请选择原因',
      mode: askCancel && !cancelMode && '请选择型号还发不发',
      cut:
        askCancel &&
        cancelMode === 'cancel' &&
        cancelItems.length === 0 &&
        '请填写取消数量',
    },
    open,
  );
  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={600}
      title="申请退款"
      okText="提交申请"
      okButtonProps={{ loading: busy, disabled: !info || calc.busy }}
      onOk={async () => {
        if (!errs.validate() || !amount || !reason || calc.busy) return;
        setBusy(true);
        try {
          const q = await refundRequestApi.apply({
            soId,
            afterSalesId,
            amount,
            reason,
            method,
            payeeInfo: (method === 2 && payee.trim()) || undefined,
            remark: remark.trim() || undefined,
            cancelItems: cancelItems.length ? cancelItems : undefined,
            keepItems: (askCancel && cancelMode === 'keep') || undefined,
          });
          message.success(`已提交 ${q.requestNo}（${q.statusName}）`);
          onDone();
        } catch (e) {
          message.error(readBizError(e).message);
        } finally {
          setBusy(false);
        }
      }}
      destroyOnHidden
    >
      <Space orientation="vertical" size={14} style={{ width: '100%' }}>
        <RefundInfoError
          error={loadError}
          onRetry={() => setRetry((n) => n + 1)}
        />
        {info && (
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 12,
              background: palette.inset,
              fontSize: 13,
              display: 'grid',
              gap: 4,
            }}
          >
            <div>
              {info.soNo} · 已到账 {formatAmount(info.received, cur)}
            </div>
            <div style={{ color: palette.sub }}>
              已退款 {formatAmount(info.refunded, cur)} · 待处理申请{' '}
              {formatAmount(info.pending, cur)}
            </div>
            <b style={{ color: palette.green }}>
              最多还能申请 {formatAmount(info.available, cur)}
            </b>
          </div>
        )}
        {info && (
          <DuplicateRefundAlert
            refunds={info.refunds}
            requests={info.pendingRequests}
            currency={cur}
            soNo={info.soNo}
            verb="提交"
          />
        )}
        <div
          style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}
        >
          <div>
            <FieldLabel required>原因</FieldLabel>
            <Select
              status={errs.status('reason')}
              style={{ width: '100%' }}
              value={reason}
              onChange={setReason}
              options={reasons.map((r) => ({ value: r.code, label: r.name }))}
              aria-label="原因"
            />
            {errs.error('reason')}
          </div>
          <div>
            <FieldLabel required>{`金额（${cur}）`}</FieldLabel>
            <InputNumber<number>
              status={errs.status('amount')}
              min={0.01}
              max={info?.available}
              precision={2}
              value={amount}
              onChange={(v) => {
                amountTouched.current = true;
                setCalc({});
                setAmount(v);
              }}
              style={{ width: '100%' }}
              aria-label="申请金额"
            />
            {calc.error ? (
              <div
                role="alert"
                style={{ marginTop: 4, fontSize: 12, color: palette.redInk }}
              >
                金额没算出来：{calc.error}{' '}
                <button
                  type="button"
                  className="zhul-link"
                  style={{ fontSize: 12 }}
                  onClick={() => setCalcRetry((n) => n + 1)}
                >
                  重试
                </button>
              </div>
            ) : (
              errs.error('amount')
            )}
          </div>
        </div>
        {askCancel && (
          <CancelItemsField
            items={unshipped}
            currency={cur}
            mode={cancelMode}
            onMode={(m) => {
              setMode(m);
              // 按型号带出的金额在改成「只退钱」后不再适用
              if (m === 'keep' && !amountTouched.current) setAmount(null);
            }}
            quantities={cut}
            onQuantity={(id, v) => setCut((c) => ({ ...c, [id]: v }))}
            modeError={errs.error('mode')}
            quantityError={errs.error('cut')}
          />
        )}
        {cancelReason && info?.cancelNote && (
          <Callout>{info.cancelNote}</Callout>
        )}
        <div>
          <FieldLabel>建议去向</FieldLabel>
          <RefundMethodCards
            info={info}
            value={method}
            hints={METHOD_HINTS}
            onChange={setMethod}
          />
        </div>
        {method === 2 && (
          <div>
            <FieldLabel>客户收款信息（选填）</FieldLabel>
            <Input
              value={payee}
              maxLength={300}
              onChange={(e) => setPayee(e.target.value)}
              placeholder="银行名称、账号、收款人"
              aria-label="客户收款信息"
            />
          </div>
        )}
        <div>
          <FieldLabel>说明（选填）</FieldLabel>
          <Input
            value={remark}
            maxLength={500}
            onChange={(e) => setRemark(e.target.value)}
            placeholder="如 客户同意下一单抵扣"
            aria-label="说明"
          />
        </div>
        <div style={{ fontSize: 12, color: palette.mute }}>
          {info?.approvalRequired
            ? '系统设置打开了审批：提交后先由审批人通过，再交财务处理。'
            : '提交后交财务在「退款管理 → 退款申请」执行。'}
        </div>
      </Space>
    </Modal>
  );
};

// ---------------------------------------------------------------- 补发

interface ReplacementRow {
  key: string;
  soItemId?: number;
  model: string;
  brand: string;
  hint?: string;
  checked: boolean;
  quantity: number | null;
  max?: number;
  declaredPrice: number | null;
  purchaserId?: number | null;
}

/** 发起补发（spec sales/after-sales「发起补发」）：生成 0 元的售后补发订单，成本计入原订单 */
export const ReplacementModal: React.FC<{
  open: boolean;
  data: AfterSales;
  onClose: () => void;
  onDone: (next: AfterSales) => void;
}> = ({ open, data, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const users = useOwnerOptions();
  const [order, setOrder] = useState<Order>();
  const [rows, setRows] = useState<ReplacementRow[]>([]);
  const [remark, setRemark] = useState('');
  const [busy, setBusy] = useState(false);
  const cur = order?.currencyCode ?? data.currencyCode ?? 'USD';
  useEffect(() => {
    if (!open || !data.soId) return undefined;
    const { live, cancel } = liveRequests();
    setRemark('');
    const picked = new Map(
      (data.items ?? [])
        .filter((i) => i.soItemId)
        .map((i) => [i.soItemId as number, i.quantity]),
    );
    live(orderApi.detail(data.soId))
      .then((o) => {
        setOrder(o);
        setRows(
          o.items
            .filter((i) => i.quantity > 0)
            .map((i) => ({
              key: `so${i.id}`,
              soItemId: i.id,
              model: i.model,
              brand: i.brand ?? '',
              hint: [
                i.brand,
                `订单 ${i.quantity} 个`,
                `原单价 ${formatAmount(i.declaredPrice ?? i.unitPrice, o.currencyCode)}`,
              ]
                .filter(Boolean)
                .join(' · '),
              checked: picked.has(i.id),
              quantity: picked.get(i.id) ?? 1,
              max: i.quantity,
              declaredPrice: Number(i.declaredPrice ?? i.unitPrice),
              purchaserId: i.purchaserId ?? null,
            })),
        );
      })
      .catch((e) => message.error(readBizError(e).message));
    return cancel;
  }, [open, data, message]);

  const patch = (key: string, p: Partial<ReplacementRow>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const chosen = rows.filter((r) => r.checked);
  const errs = useFieldErrors(
    { chosen: chosen.length === 0 && '请至少选择一个补发型号' },
    open,
  );
  const declaredTotal = chosen.reduce(
    (s, r) => s + (r.quantity ?? 0) * (r.declaredPrice ?? 0),
    0,
  );

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={860}
      title={
        <div>
          <div>补发 · {data.asNo}</div>
          <div style={{ fontSize: 12, color: palette.mute, fontWeight: 400 }}>
            原订单 {data.soNo} · {data.customerName} · {cur}
          </div>
        </div>
      }
      okText="生成补发订单"
      okButtonProps={{ loading: busy }}
      onOk={async () => {
        if (!errs.validate()) return;
        setBusy(true);
        try {
          const next = await afterSalesApi.replace(
            data.id,
            chosen.map((r) => ({
              soItemId: r.soItemId,
              model: r.soItemId ? undefined : r.model.trim(),
              brand: r.soItemId ? undefined : r.brand.trim(),
              quantity: r.quantity ?? 0,
              declaredPrice: r.declaredPrice ?? undefined,
              purchaserId: r.purchaserId ?? undefined,
            })),
            remark.trim() || undefined,
          );
          message.success(
            `已生成补发订单 ${next.replacements?.[0]?.soNo ?? ''}`,
          );
          onDone(next);
        } catch (e) {
          message.error(readBizError(e).message);
        } finally {
          setBusy(false);
        }
      }}
      destroyOnHidden
    >
      <Space orientation="vertical" size={14} style={{ width: '100%' }}>
        <Callout>
          <b style={{ color: palette.ink }}>生成一张 0 元的售后补发订单</b>
          <div>
            客户、币种、事业部、业务员取原订单；不出
            PI、不收款，照常生成采购需求走采购和出运。补发的成本计入原订单。
          </div>
        </Callout>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '24px 1fr 90px 130px 120px 24px',
            gap: 10,
            fontSize: 12,
            color: palette.mute,
          }}
        >
          <span />
          <span>型号</span>
          <span>数量</span>
          <span>申报单价（{cur}）</span>
          <span>采购员</span>
          <span />
        </div>
        {rows.map((r) => (
          <div
            key={r.key}
            style={{
              display: 'grid',
              gridTemplateColumns: '24px 1fr 90px 130px 120px 24px',
              gap: 10,
              alignItems: 'center',
            }}
          >
            {r.soItemId ? (
              <Checkbox
                checked={r.checked}
                onChange={(e) => patch(r.key, { checked: e.target.checked })}
                aria-label={`补发 ${r.model}`}
              />
            ) : (
              <span />
            )}
            {r.soItemId ? (
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, color: palette.ink }}>
                  {r.model}
                </div>
                <div style={{ fontSize: 12, color: palette.mute }}>
                  {r.hint}
                </div>
              </div>
            ) : (
              <Space.Compact style={{ width: '100%' }}>
                <Input
                  value={r.model}
                  maxLength={128}
                  placeholder="配件型号"
                  onChange={(e) => patch(r.key, { model: e.target.value })}
                  aria-label="配件型号"
                />
                <Input
                  value={r.brand}
                  maxLength={64}
                  placeholder="品牌"
                  style={{ width: 110 }}
                  onChange={(e) => patch(r.key, { brand: e.target.value })}
                  aria-label="配件品牌"
                />
              </Space.Compact>
            )}
            <InputNumber<number>
              min={1}
              max={r.max}
              precision={0}
              disabled={!r.checked}
              value={r.quantity}
              onChange={(v) => patch(r.key, { quantity: v })}
              style={{ width: '100%' }}
              aria-label={`${r.model || '配件'} 补发数量`}
            />
            <InputNumber<number>
              min={0.01}
              precision={2}
              disabled={!r.checked}
              value={r.declaredPrice}
              onChange={(v) => patch(r.key, { declaredPrice: v })}
              style={{ width: '100%' }}
              aria-label={`${r.model || '配件'} 申报单价`}
            />
            <Select
              allowClear
              showSearch={{ optionFilterProp: 'label' }}
              disabled={!r.checked}
              value={r.purchaserId ?? undefined}
              options={users}
              placeholder="采购员"
              onChange={(v) => patch(r.key, { purchaserId: v ?? null })}
              aria-label={`${r.model || '配件'} 采购员`}
            />
            {r.soItemId ? (
              <span />
            ) : (
              <Button
                type="text"
                size="small"
                icon={<Trash2 size="1em" />}
                aria-label="删除配件"
                onClick={() =>
                  setRows((rs) => rs.filter((x) => x.key !== r.key))
                }
              />
            )}
          </div>
        ))}
        <Button
          type="link"
          icon={<Plus size="1em" />}
          style={{ padding: 0 }}
          onClick={() =>
            setRows((rs) => [
              ...rs,
              {
                key: `m${Date.now()}`,
                model: '',
                brand: '',
                checked: true,
                quantity: 1,
                declaredPrice: null,
              },
            ])
          }
        >
          手填型号（补寄配件）
        </Button>
        {errs.error('chosen')}
        <div
          style={{
            padding: '12px 14px',
            borderRadius: 12,
            background: palette.inset,
            fontSize: 13,
            display: 'grid',
            gap: 4,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: palette.sub }}>订单金额</span>
            <span>{formatAmount(0, cur)}（售后补发不收款）</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: palette.sub }}>申报货值（CI / PL 用）</span>
            <b>{formatAmount(declaredTotal, cur)}</b>
          </div>
          <div style={{ color: palette.info, fontWeight: 600 }}>
            出运单据注明 Free of charge replacement, no commercial value
          </div>
        </div>
        <Input
          value={remark}
          maxLength={300}
          onChange={(e) => setRemark(e.target.value)}
          placeholder="选填，如 换新 1 台伺服电机"
          aria-label="补发说明"
        />
      </Space>
    </Modal>
  );
};
