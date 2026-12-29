import {
  App,
  Button,
  Checkbox,
  Input,
  InputNumber,
  Modal,
  Radio,
  Select,
} from 'antd';
import { CircleCheck } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useDirtyClose } from '@/components/ConfirmDanger';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import type { Attachment } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { useBusy } from '@/utils/useBusy';
import { type AddRow, isOther, type SheetRow, tierText } from './logic';
import { PictureUpload } from './parts';
import {
  readBizError,
  type Sheet,
  type SheetField,
  type SheetPack,
  type SubmitBody,
} from './service';

/** 保存一项：values 为 null 恢复自动填写 */
export type SaveField = (
  key: string,
  values: string[] | null,
  extra?: string,
) => Promise<unknown>;

interface Draft {
  values: string[];
  extra: string;
}

const ValueInput: React.FC<{
  field: Pick<SheetField, 'control' | 'options' | 'maxLength' | 'label'> & {
    key: string;
  };
  value: Draft;
  onChange: (d: Draft) => void;
}> = ({ field: f, value: d, onChange }) => {
  const one = d.values[0] ?? '';
  const options = f.options?.map((o) => ({ value: o, label: o }));
  const set = (values: string[]) => onChange({ ...d, values });
  if (options && f.control === 'multiple')
    return options.length <= 12 ? (
      <Checkbox.Group
        options={options}
        value={d.values}
        onChange={(v) => set(v as string[])}
        style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}
      />
    ) : (
      <Select
        mode="multiple"
        placeholder="可以选多项"
        value={d.values}
        onChange={set}
        options={options}
        optionFilterProp="label"
        style={{ width: '100%' }}
        aria-label={f.label}
      />
    );
  if (options)
    return options.length <= 8 ? (
      <Radio.Group
        options={options}
        value={one || undefined}
        onChange={(e) => set([e.target.value])}
        style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}
      />
    ) : (
      <Select
        showSearch={{ optionFilterProp: 'label' }}
        allowClear
        placeholder="请选择"
        value={one || undefined}
        onChange={(v) => set(v ? [v] : [])}
        options={options}
        style={{ width: '100%' }}
        aria-label={f.label}
      />
    );
  if (f.key === 'payments')
    return (
      <Select
        mode="tags"
        value={d.values}
        onChange={set}
        placeholder="输入后按回车，可以填多项"
        style={{ width: '100%' }}
        aria-label={f.label}
      />
    );
  const count = f.maxLength ? { show: true, max: f.maxLength } : undefined;
  return f.control === 'textarea' ? (
    <Input.TextArea
      autoSize={{ minRows: 4, maxRows: 16 }}
      value={one}
      count={count}
      onChange={(e) => set([e.target.value])}
      aria-label={f.label}
    />
  ) : (
    <Input
      value={one}
      count={count}
      onChange={(e) => set([e.target.value])}
      aria-label={f.label}
    />
  );
};

/** 修改一行：单个字段，或成对的属性、问答 */
export const FieldModal: React.FC<{
  row?: SheetRow;
  add?: AddRow;
  onClose: () => void;
  onSave: SaveField;
}> = ({ row, add, onClose, onSave }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const open = !!row || !!add;
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [dirty, setDirty] = useState(false);
  const [busy, run] = useBusy();
  const fields: React.ComponentProps<typeof ValueInput>['field'][] =
    row?.fields.map((f) => ({
      ...f,
      label: row.pair === undefined ? f.label : f.label.replace(/\s*\d+$/, ''),
    })) ??
    add?.keys.map((k) => ({
      key: k.key,
      label: k.label,
      control: k.area ? 'textarea' : 'text',
    })) ??
    [];
  useEffect(() => {
    setDirty(false);
    setDrafts(
      Object.fromEntries(
        (row?.fields ?? []).map((f) => [
          f.key,
          { values: f.values, extra: f.extra ?? '' },
        ]),
      ),
    );
  }, [row, add]);
  const draft = (key: string): Draft =>
    drafts[key] ?? { values: [], extra: '' };
  const paired = !!add || row?.pair !== undefined;
  const blank = (k: string) => !draft(k).values.some((v) => v.trim());
  const other = (k: string) => draft(k).values.some(isOther);
  const errs = useFieldErrors(
    Object.fromEntries(
      fields.map((f) => [
        f.key,
        other(f.key) && !draft(f.key).extra.trim()
          ? '选了 other，要填写实际值'
          : paired && blank(f.key) && `请填写${f.label}`,
      ]),
    ),
    row ?? add,
  );
  const close = useDirtyClose({ open, onClose, dirty, what: '内容' });
  /** 逐项保存；cleared 时整组清空（删除这一行） */
  const save = (get: (key: string) => [string[] | null, string?]) =>
    run(async () => {
      try {
        for (const f of fields) await onSave(f.key, ...get(f.key));
        onClose();
      } catch (e) {
        message.error(readBizError(e).message);
      }
    })();
  const manual = row?.fields.some((f) => f.manual);
  return (
    <Modal
      open={open}
      width={fields.some((f) => f.control === 'textarea') ? 720 : 520}
      mask={{ closable: false }}
      title={
        add?.label ??
        (row?.pair === undefined
          ? `${row?.fields[0].values.length ? '修改' : '填写'}：${row?.fields[0].label ?? ''}`
          : row.key.startsWith('faq')
            ? '修改问答'
            : '修改属性')
      }
      onCancel={close}
      footer={
        <div style={{ display: 'flex', gap: 8 }}>
          {manual && (
            <Button disabled={busy} onClick={() => save(() => [null])}>
              恢复自动填写
            </Button>
          )}
          {row?.pair !== undefined && (
            <Button danger disabled={busy} onClick={() => save(() => [[]])}>
              删除这一行
            </Button>
          )}
          <span style={{ flex: 1 }} />
          <Button onClick={close}>取消</Button>
          <Button
            type="primary"
            loading={busy}
            onClick={() =>
              errs.validate() &&
              save((k) => [
                draft(k).values,
                other(k) ? draft(k).extra.trim() : undefined,
              ])
            }
          >
            保存
          </Button>
        </div>
      }
    >
      <div style={{ display: 'grid', gap: 16 }}>
        {row?.fields[0].source && row.pair === undefined && (
          <div style={{ fontSize: 13, color: palette.mute }}>
            {row.fields[0].source}
          </div>
        )}
        {fields.map((f, i) => (
          <div key={f.key}>
            {paired && <FieldLabel required>{f.label}</FieldLabel>}
            <ValueInput
              field={f}
              value={draft(f.key)}
              onChange={(d) => {
                setDrafts((old) => ({ ...old, [f.key]: d }));
                setDirty(true);
              }}
            />
            {other(f.key) && (
              <div style={{ marginTop: 12 }}>
                <FieldLabel required>实际值</FieldLabel>
                <Input
                  value={draft(f.key).extra}
                  maxLength={200}
                  placeholder="平台出现补充框时填这个，用英文"
                  onChange={(e) => {
                    const extra = e.target.value;
                    setDrafts((old) => ({
                      ...old,
                      [f.key]: { ...draft(f.key), extra },
                    }));
                    setDirty(true);
                  }}
                  aria-label="实际值"
                />
              </div>
            )}
            {errs.error(f.key)}
            {row?.fields[i].hint && (
              <div style={{ marginTop: 8, fontSize: 13, color: palette.mute }}>
                {row.fields[i].hint}
              </div>
            )}
          </div>
        ))}
      </div>
    </Modal>
  );
};

/** 改基准价：阶梯价按店铺模板的优惠重新算 */
export const PriceModal: React.FC<{
  open: boolean;
  sheet: Sheet;
  onClose: () => void;
  onSave: SaveField;
}> = ({ open, sheet, onClose, onSave }) => {
  const { message } = App.useApp();
  const [v, setV] = useState<string | null>(null);
  const [busy, run] = useBusy();
  useEffect(() => {
    if (open) setV(sheet.price?.amount ?? null);
  }, [open, sheet.price?.amount]);
  const errs = useFieldErrors(
    { amount: !(Number(v) > 0) && '请填写大于 0 的价格' },
    open,
  );
  const save = (values: string[] | null) =>
    run(async () => {
      try {
        await onSave('price.base', values);
        onClose();
      } catch (e) {
        message.error(readBizError(e).message);
      }
    })();
  return (
    <Modal
      open={open}
      width={420}
      title="改基准价"
      onCancel={onClose}
      footer={
        <div style={{ display: 'flex', gap: 8 }}>
          {sheet.price?.source === 'manual' && (
            <Button disabled={busy} onClick={() => save(null)}>
              恢复自动取价
            </Button>
          )}
          <span style={{ flex: 1 }} />
          <Button onClick={onClose}>取消</Button>
          <Button
            type="primary"
            loading={busy}
            onClick={() => errs.validate() && save([String(v)])}
          >
            保存
          </Button>
        </div>
      }
    >
      <FieldLabel required hint="各档单价按店铺模板的优惠重新计算">
        基准价 USD
      </FieldLabel>
      <InputNumber<string>
        stringMode
        precision={2}
        min="0"
        max="99999999.99"
        value={v ?? undefined}
        onChange={setV}
        status={errs.status('amount')}
        style={{ width: '100%' }}
        aria-label="基准价 USD"
      />
      {errs.error('amount')}
    </Modal>
  );
};

const PACK_FIELDS = [
  ['weightKg', '毛重 kg'],
  ['lengthCm', '长 cm'],
  ['widthCm', '宽 cm'],
  ['heightCm', '高 cm'],
] as const;

export const PackModal: React.FC<{
  open: boolean;
  title: string;
  value?: SheetPack | null;
  hint?: string;
  /** 恢复自动取值；没有时不显示 */
  onReset?: () => Promise<unknown>;
  onClose: () => void;
  onSave: (pack: SheetPack) => Promise<unknown>;
}> = ({ open, title, value, hint, onReset, onClose, onSave }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [d, setD] = useState<Partial<SheetPack>>({});
  const [busy, run] = useBusy();
  useEffect(() => {
    if (open) setD(value ?? {});
  }, [open, value]);
  const errs = useFieldErrors(
    {
      pack:
        PACK_FIELDS.some(([k]) => !(Number(d[k]) > 0)) &&
        '毛重和长宽高都要填，且大于 0',
    },
    open,
  );
  const submit = (fn: () => Promise<unknown>) =>
    run(async () => {
      try {
        await fn();
        onClose();
      } catch (e) {
        message.error(readBizError(e).message);
      }
    })();
  return (
    <Modal
      open={open}
      width={520}
      title={title}
      onCancel={onClose}
      footer={
        <div style={{ display: 'flex', gap: 8 }}>
          {onReset && (
            <Button disabled={busy} onClick={() => submit(onReset)}>
              恢复自动填写
            </Button>
          )}
          <span style={{ flex: 1 }} />
          <Button onClick={onClose}>取消</Button>
          <Button
            type="primary"
            loading={busy}
            onClick={() =>
              errs.validate() && submit(() => onSave(d as SheetPack))
            }
          >
            保存
          </Button>
        </div>
      }
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gap: 12,
        }}
      >
        {PACK_FIELDS.map(([k, label]) => (
          <div key={k}>
            <FieldLabel required>{label}</FieldLabel>
            <InputNumber<string>
              stringMode
              min="0"
              max="99999"
              precision={k === 'weightKg' ? 3 : 2}
              value={d[k]}
              onChange={(v) => setD((old) => ({ ...old, [k]: v ?? undefined }))}
              style={{ width: '100%' }}
              aria-label={label}
            />
          </div>
        ))}
      </div>
      {errs.error('pack')}
      {hint && (
        <div style={{ marginTop: 12, fontSize: 13, color: palette.mute }}>
          {hint}
        </div>
      )}
    </Modal>
  );
};

/** 审核前最后看一眼：列出这次确认过的内容 */
export const ReviewModal: React.FC<{
  open: boolean;
  sheet: Sheet;
  subtitle: string;
  busy: boolean;
  onClose: () => void;
  onOk: () => void;
}> = ({ open, sheet, subtitle, busy, onClose, onOk }) => {
  const { palette } = useAppTheme();
  const list = sheet.fields.filter((f) => f.state === 'confirm');
  const value = (f: SheetField) =>
    f.key === 'price'
      ? tierText(sheet)
      : f.key === 'package'
        ? `${sheet.pack?.weightKg} kg`
        : f.key === 'images'
          ? `${f.values.length} 张`
          : f.values.join('、') || '不填';
  return (
    <Modal
      open={open}
      width={560}
      title="审核通过？"
      okText="审核通过"
      confirmLoading={busy}
      onOk={onOk}
      onCancel={onClose}
    >
      <div style={{ fontSize: 13, color: palette.mute, marginBottom: 12 }}>
        {subtitle}
        {list.length > 0 && '，以下内容你已确认'}
      </div>
      {list.map((f) => (
        <div
          key={f.key}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '12px 0',
            borderBottom: `1px solid ${palette.hairline}`,
          }}
        >
          <CircleCheck
            size={18}
            color={palette.greenInk}
            style={{ flex: 'none' }}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, color: palette.ink }}>{f.label}</div>
            <div style={{ fontSize: 12, color: palette.mute }}>{f.message}</div>
          </div>
          <div
            style={{
              maxWidth: '50%',
              color: palette.ink,
              textAlign: 'end',
              overflowWrap: 'anywhere',
            }}
          >
            {value(f)}
          </div>
        </div>
      ))}
      <Callout icon={null} style={{ marginTop: 16 }}>
        通过后内容固定，执行人即可领取。资料变化时会退回待审核。
      </Callout>
    </Modal>
  );
};

export const PLATFORM_STATUS = ['平台审核中', '已上架', '审核未通过', '草稿'];

/** 平台链接的格式，与后端一致 */
export const urlError = (url?: string) =>
  !!url?.trim() &&
  !/^https?:\/\//i.test(url.trim()) &&
  '平台链接要以 http:// 或 https:// 开头';

/** 提交发布结果；店铺已有同款时也用它登记原商品 */
export const SubmitModal: React.FC<{
  open: boolean;
  existing: boolean;
  subtitle: string;
  initial?: SubmitBody;
  onClose: () => void;
  onSubmit: (body: SubmitBody) => Promise<unknown>;
}> = ({ open, existing, subtitle, initial, onClose, onSubmit }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [d, setD] = useState<SubmitBody>({});
  const [files, setFiles] = useState<Attachment[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, run] = useBusy();
  useEffect(() => {
    if (!open) return;
    setD({
      platformStatus: existing ? '已上架' : '平台审核中',
      ...initial,
    });
    setFiles([]);
    setDirty(false);
    // 打开那一刻的内容为准，填写中刷新任务不冲掉
  }, [open]);
  const set = (patch: SubmitBody) => {
    setD((old) => ({ ...old, ...patch }));
    setDirty(true);
  };
  const errs = useFieldErrors(
    {
      id:
        !existing &&
        !d.platformItemId?.trim() &&
        !d.listingUrl?.trim() &&
        '编号和链接至少填一项',
      url:
        existing && !d.listingUrl?.trim()
          ? '请填写店铺里原有商品的链接'
          : urlError(d.listingUrl),
    },
    open,
  );
  const close = useDirtyClose({ open, onClose, dirty, what: '结果' });
  const ok = async () => {
    if (!errs.validate()) return;
    await run(async () => {
      try {
        await onSubmit({ ...d, attachmentIds: files.map((f) => f.id) });
      } catch (e) {
        message.error(readBizError(e).message);
      }
    })();
  };
  return (
    <Modal
      open={open}
      width={520}
      mask={{ closable: false }}
      title={existing ? '店铺已有这个商品' : '提交发布结果'}
      okText="提交"
      confirmLoading={busy}
      onOk={ok}
      onCancel={close}
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <div style={{ fontSize: 13, color: palette.mute }}>{subtitle}</div>
        <div>
          <FieldLabel>平台商品编号</FieldLabel>
          <Input
            value={d.platformItemId}
            maxLength={64}
            status={errs.status('id')}
            onChange={(e) => set({ platformItemId: e.target.value })}
            aria-label="平台商品编号"
          />
          {errs.error('id')}
        </div>
        <div>
          <FieldLabel
            required={existing}
            hint={existing ? undefined : '编号和链接至少填一项'}
          >
            平台链接
          </FieldLabel>
          <Input
            value={d.listingUrl}
            maxLength={500}
            status={errs.status('url')}
            placeholder={
              existing ? 'https://' : '审核中还没有链接的，可以先不填'
            }
            onChange={(e) => set({ listingUrl: e.target.value })}
            aria-label="平台链接"
          />
          {errs.error('url')}
        </div>
        <div>
          <FieldLabel>平台状态</FieldLabel>
          <Select
            value={d.platformStatus}
            onChange={(platformStatus) => set({ platformStatus })}
            options={PLATFORM_STATUS.map((s) => ({ value: s, label: s }))}
            style={{ width: '100%' }}
            aria-label="平台状态"
          />
        </div>
        <div>
          <FieldLabel>备注（选填）</FieldLabel>
          <Input
            value={d.note}
            maxLength={300}
            onChange={(e) => set({ note: e.target.value })}
            aria-label="备注"
          />
        </div>
        <div>
          <FieldLabel>截图（选填）</FieldLabel>
          <PictureUpload
            ownerType="LISTING"
            value={files}
            max={10}
            onChange={(list) => {
              setFiles(list);
              setDirty(true);
            }}
          />
        </div>
        <div style={{ fontSize: 13, color: palette.mute }}>
          {existing
            ? '不要重复发布。提交后由运营核实。'
            : '提交后由运营核实，核实通过才算已发布。'}
        </div>
      </div>
    </Modal>
  );
};

/** 只填一段原因：退回、低于红线的原因 */
export const ReasonModal: React.FC<{
  open: boolean;
  title: string;
  okText: string;
  hint?: string;
  initial?: string;
  max?: number;
  onClose: () => void;
  onOk: (reason: string) => Promise<unknown>;
}> = ({
  open,
  title,
  okText,
  hint,
  initial = '',
  max = 300,
  onClose,
  onOk,
}) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [v, setV] = useState('');
  const [busy, run] = useBusy();
  useEffect(() => {
    if (open) setV(initial);
  }, [open, initial]);
  const errs = useFieldErrors({ reason: !v.trim() && '请填写原因' }, open);
  return (
    <Modal
      open={open}
      width={480}
      title={title}
      okText={okText}
      confirmLoading={busy}
      onCancel={onClose}
      onOk={async () => {
        if (!errs.validate()) return;
        await run(async () => {
          try {
            await onOk(v.trim());
            onClose();
          } catch (e) {
            message.error(readBizError(e).message);
          }
        })();
      }}
    >
      <FieldLabel required>原因</FieldLabel>
      <Input.TextArea
        autoSize={{ minRows: 3, maxRows: 6 }}
        maxLength={max}
        value={v}
        status={errs.status('reason')}
        onChange={(e) => setV(e.target.value)}
        aria-label="原因"
      />
      {errs.error('reason')}
      {hint && (
        <div style={{ marginTop: 8, fontSize: 13, color: palette.mute }}>
          {hint}
        </div>
      )}
    </Modal>
  );
};
