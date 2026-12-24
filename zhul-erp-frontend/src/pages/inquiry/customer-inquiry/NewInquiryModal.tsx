import {
  App,
  Button,
  DatePicker,
  Form,
  Input,
  Modal,
  Radio,
  Select,
  Switch,
  Upload,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import {
  CopyPlus,
  FileImage,
  FileSpreadsheet,
  FileText,
  Plus,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { Callout } from '@/components/Callout';
import ChunkUploadList, { useChunkUploads } from '@/components/ChunkUploadList';
import {
  PoolOptionLabel,
  poolOf,
  useClaimCustomer,
} from '@/components/ClaimCustomer';
import CustomerQuickCreateModal from '@/components/CustomerQuickCreateModal';
import { Dropzone } from '@/components/Dropzone';
import { formatSize, Pill } from '@/pages/crm/opportunity/components';
import { useCountries } from '@/pages/product/components/useCountries';
import {
  type CustomerItem,
  getCustomer,
  searchCustomers,
} from '@/services/zhul/masterdata';
import { useAppTheme } from '@/theme/AppTheme';
import { DICT_SOURCE_CHANNEL, useDictOptions } from '@/utils/dict';
import { useLevels } from '../shared/components';
import {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_TOTAL_BYTES,
  ATTACHMENT_UPLOAD,
  CUSTOMER_RETURNING,
  LEVEL_DEFAULT,
} from '../shared/constants';
import NameplateUploader, {
  type PickedPlate,
  toRefs,
} from '../shared/NameplateUploader';
import {
  type CustomerInquiry,
  inquiryApi,
  type OpportunityOption,
  readBizError,
  type UploadedFile,
} from '../shared/service';

/** 从关联商机带入的附件，换商机或不关联时一并换掉；自己上传的附件由分片直传列表管理 */
type PickedFile = UploadedFile & { fromOpp?: boolean };

/** 不关联商机 */
const NO_OPP = 0;

interface Values {
  customerId?: number;
  source?: number;
  inquiryDate: Dayjs;
  quoteDeadline: Dayjs;
  urgent: boolean;
  level: number;
  rawContent?: string;
  remark?: string;
}

export const fileIcon = (name: string) =>
  /\.(xlsx?|csv)$/i.test(name) ? (
    <FileSpreadsheet size="1em" />
  ) : /\.pdf$/i.test(name) ? (
    <FileText size="1em" />
  ) : (
    <FileImage size="1em" />
  );

/**
 * 再下一单的默认商机（spec inquiry/inquiry-intake「再下一单的商机与来源单号」）：
 * 来源询盘的商机还在进行中就选它，否则选这个客户最近一条进行中的，没有就不关联
 */
export const reorderDefaultOpp = (
  opps: OpportunityOption[],
  sourceOppId?: number,
) => opps.find((o) => o.id === sourceOppId)?.id ?? opps[0]?.id ?? NO_OPP;

/** 新建询盘单：粘贴原文或拖入附件，提交后可以马上开始 AI 解析或手动录入；传 reorderFrom 时为「再下一单」 */
const NewInquiryModal: React.FC<{
  open: boolean;
  /** 预选的客户（如从商机跳转来） */
  presetCustomerId?: number;
  /** 预填的询盘内容（如询价记录搜不到的品牌、型号） */
  presetContent?: string;
  /** 再下一单的来源询盘：客户固定，来源、等级照抄，型号在确认页预填（openspec feedback-1211） */
  reorderFrom?: CustomerInquiry;
  onClose: () => void;
  onCreated: (inquiry: CustomerInquiry, startParse: boolean) => void;
}> = ({
  open,
  presetCustomerId,
  presetContent,
  reorderFrom,
  onClose,
  onCreated,
}) => {
  // 国家按中文名显示（同 CountryText）；下拉选项是纯文字，用不了国旗组件
  const { find: findCountry } = useCountries();
  const { levelOptions } = useLevels();
  const { options: sourceOptions } = useDictOptions(DICT_SOURCE_CHANNEL);
  const { palette } = useAppTheme();
  const { message, modal } = App.useApp();
  const [form] = Form.useForm<Values>();
  const claim = useClaimCustomer();
  const [customers, setCustomers] = useState<
    { value: number; label: string; pool?: CustomerItem }[]
  >([]);
  /** 当前选中的客户：选公海客户没认领成时恢复成它 */
  const picked = useRef<number | undefined>(undefined);
  const [typeHint, setTypeHint] = useState<{
    type: number;
    wonCount: number;
    lastWonDate?: string;
  } | null>(null);
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [uploading, setUploading] = useState(0);
  const [plates, setPlates] = useState<PickedPlate[]>([]);
  const [plateUploading, setPlateUploading] = useState(0);
  const [saving, setSaving] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  // 点「新建客户」时先收起客户下拉，否则下拉浮层会盖在新建客户弹窗上
  const [pickerOpen, setPickerOpen] = useState(false);
  /** 客户进行中的商机；undefined 为还没选客户 */
  const [opps, setOpps] = useState<OpportunityOption[]>();
  const [oppId, setOppId] = useState<number>(NO_OPP);
  /** 从商机带入询盘内容的文字：内容没被改过时换商机跟着换 */
  const [brought, setBrought] = useState<string>();
  /** 询盘内容里已有自己写的文字时，商机的原始内容不覆盖，提示追加 */
  const [appendable, setAppendable] = useState<string>();
  const broughtRef = useRef<string | undefined>(undefined);
  /** 换商机时作废还在复制的附件 */
  const linkSeq = useRef(0);
  const uploads = useChunkUploads(
    ATTACHMENT_UPLOAD,
    files.reduce((sum, f) => sum + f.fileSize, 0),
  );
  const ownBytes = useRef(0);
  ownBytes.current = uploads.items
    .filter((i) => i.status !== 'blocked' && i.errorKind !== 'rejected')
    .reduce((sum, i) => sum + i.size, 0);
  const bring = (text: string | undefined) => {
    broughtRef.current = text;
    setBrought(text);
  };
  const rawContent = Form.useWatch('rawContent', form);

  const linkOpportunity = (opp: OpportunityOption | undefined) => {
    const seq = ++linkSeq.current;
    setOppId(opp?.id ?? NO_OPP);
    const summary = opp?.demandSummary?.trim() ?? '';
    const current =
      (form.getFieldValue('rawContent') as string | undefined)?.trim() ?? '';
    if (!current || current === broughtRef.current) {
      form.setFieldValue('rawContent', summary || undefined);
      bring(summary || undefined);
      setAppendable(undefined);
    } else {
      bring(undefined);
      setAppendable(
        summary && !current.includes(summary) ? summary : undefined,
      );
    }
    setFiles([]);
    if (!opp) return;
    // 商机附件按合计上限带入：放不下的不带，提示个数
    let room = ATTACHMENT_TOTAL_BYTES - ownBytes.current;
    const take = opp.attachments.filter((a) => {
      if (a.fileSize > room) return false;
      room -= a.fileSize;
      return true;
    });
    if (take.length < opp.attachments.length) {
      message.warning(
        `附件合计不能超过 2GB，商机里的 ${opp.attachments.length - take.length} 个附件没有带入`,
      );
    }
    for (const a of take) {
      setUploading((n) => n + 1);
      inquiryApi
        .copyFromOpportunity(opp.id, a.id)
        .then((f) => {
          if (seq === linkSeq.current)
            setFiles((prev) => [...prev, { ...f, fromOpp: true }]);
        })
        .catch((e) =>
          message.warning(
            `「${a.fileName}」没能带入：${readBizError(e).message}`,
          ),
        )
        .finally(() => setUploading((n) => n - 1));
    }
  };

  const search = async (keyword?: string) => {
    const list = await searchCustomers(keyword, true);
    setCustomers(
      list.map((c) => ({
        label: `${c.displayName || c.name}${c.country ? ` · ${findCountry(c.country)?.nameZh ?? c.country}` : ''}`,
        value: c.id,
        pool: c.inPool ? c : undefined,
      })),
    );
  };

  /** 选了公海客户：先认领，没认领成就恢复原来选的客户 */
  const chooseCustomer = async (id?: number) => {
    const pool = poolOf(customers.find((c) => c.value === id)?.pool);
    if (pool) {
      form.setFieldValue('customerId', picked.current);
      setPickerOpen(false);
      if (!(await claim(pool))) return;
      setCustomers((prev) =>
        prev.map((c) => (c.value === id ? { ...c, pool: undefined } : c)),
      );
      form.setFieldValue('customerId', id);
      form.validateFields(['customerId']).catch(() => undefined);
    }
    pickCustomer(id);
  };

  const pickCustomer = async (id?: number) => {
    picked.current = id;
    setTypeHint(null);
    setOpps(undefined);
    linkOpportunity(undefined);
    if (!id) return;
    // 默认关联这个客户最近更新的进行中商机，带入原始内容和全部附件；可以换或不关联
    inquiryApi
      .opportunityOptions(id)
      .then((list) => {
        if (form.getFieldValue('customerId') !== id) return;
        setOpps(list);
        if (list.length > 0) linkOpportunity(list[0]);
      })
      .catch(() => setOpps([]));
    const t = await inquiryApi.customerType(id).catch(() => null);
    // 来源默认取客户档案的来源渠道，可以再改
    if (t?.sourceChannel) form.setFieldValue('source', t.sourceChannel);
    if (t)
      setTypeHint({
        type: t.customerType,
        wonCount: t.wonCount,
        lastWonDate: t.lastWonDate,
      });
  };

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    picked.current = undefined;
    setFiles([]);
    uploads.reset();
    setPlates([]);
    setTypeHint(null);
    setOpps(undefined);
    setOppId(NO_OPP);
    bring(undefined);
    setAppendable(undefined);
    linkSeq.current++;
    if (reorderFrom) {
      const from = reorderFrom;
      setCustomers([{ label: from.customerName, value: from.customerId }]);
      form.setFieldsValue({
        customerId: from.customerId,
        source: from.source,
        level: from.level,
      });
      // 再下一单只选商机，不带入商机的需求摘要和附件
      inquiryApi
        .opportunityOptions(from.customerId)
        .then((list) => {
          setOpps(list);
          setOppId(reorderDefaultOpp(list, from.opportunityId));
        })
        .catch(() => setOpps([]));
      return;
    }
    search().catch(() => undefined);
    if (presetContent) form.setFieldValue('rawContent', presetContent);
    if (presetCustomerId) {
      getCustomer(presetCustomerId)
        .then((c) => {
          setCustomers((prev) => [
            { label: c.displayName || c.name, value: c.id },
            ...prev.filter((p) => p.value !== c.id),
          ]);
          form.setFieldValue('customerId', c.id);
          pickCustomer(c.id);
        })
        .catch(() => undefined);
    }
  }, [open]);

  // 弹窗已开着时又从询价记录带着型号跳过来（第 7 批复审）：上面只在打开时跑，这里补上新内容。
  // 已经写了内容就接在后面另起一行，不覆盖正在写的询盘
  useEffect(() => {
    if (!open || !presetContent) return;
    const current: string = form.getFieldValue('rawContent') ?? '';
    if (current.includes(presetContent)) return;
    form.setFieldValue(
      'rawContent',
      current.trim() ? `${current.trimEnd()}\n${presetContent}` : presetContent,
    );
  }, [open, presetContent]);

  // 一次选多个文件时整批加入，合计上限按整批计算
  const beforeUpload = (file: File, list: File[]) => {
    if (file === list[0]) uploads.add(list);
    return Upload.LIST_IGNORE;
  };

  /** 附件还在上传时关闭弹窗先确认，确认后中断上传 */
  const close = () => {
    if (uploads.busy === 0) {
      onClose();
      return;
    }
    modal.confirm({
      title: '附件还没传完',
      content: '关闭后正在上传的附件会中断，已填的内容不保存。',
      okText: '仍然关闭',
      cancelText: '继续上传',
      onOk: () => {
        uploads.reset();
        onClose();
      },
    });
  };

  const submit = async (startParse: boolean) => {
    const v = await form.validateFields();
    if (uploads.busy > 0) {
      message.warning(`还有 ${uploads.busy} 个附件没传完`);
      return;
    }
    const attachments = [...files, ...uploads.done];
    if (
      !reorderFrom &&
      !v.rawContent?.trim() &&
      attachments.length === 0 &&
      plates.length === 0
    ) {
      form.setFields([
        { name: 'rawContent', errors: ['请粘贴询盘内容或上传附件'] },
      ]);
      return;
    }
    setSaving(true);
    try {
      const created = await inquiryApi.submit({
        customerId: v.customerId as number,
        source: v.source as number,
        inquiryDate: v.inquiryDate.format('YYYY-MM-DD'),
        quoteDeadline: v.quoteDeadline.format('YYYY-MM-DD'),
        urgent: v.urgent,
        level: v.level,
        rawContent: v.rawContent?.trim() || undefined,
        remark: v.remark?.trim() || undefined,
        opportunityId: oppId || undefined,
        sourceInquiryId: reorderFrom?.id,
        attachments: attachments.map((f) => ({
          fileKey: f.fileKey,
          fileName: f.fileName,
        })),
        nameplates: toRefs(plates),
      });
      onCreated(created, startParse);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        title={reorderFrom ? '再下一单' : '新建询盘单'}
        width={720}
        destroyOnHidden
        onCancel={close}
        footer={
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{ color: palette.mute, fontSize: 12, marginRight: 'auto' }}
            >
              Ctrl + 回车提交 · Esc 关闭
            </span>
            {uploads.busy > 0 && (
              <span style={{ color: palette.orange, fontSize: 13 }}>
                还有 {uploads.busy} 个附件没传完
              </span>
            )}
            <Button onClick={close}>取消</Button>
            {!reorderFrom && (
              <Button
                onClick={() => submit(false)}
                loading={saving}
                disabled={uploading + plateUploading + uploads.busy > 0}
              >
                先保存
              </Button>
            )}
            <Button
              type="primary"
              onClick={() => submit(!reorderFrom)}
              loading={saving}
              disabled={uploading + plateUploading + uploads.busy > 0}
            >
              {reorderFrom ? '提交并确认型号' : '提交并开始 AI 解析'}
            </Button>
          </div>
        }
      >
        {reorderFrom ? (
          <Callout
            tone="action"
            icon={<CopyPlus size="1em" />}
            style={{ marginBottom: 16 }}
          >
            将带入 {reorderFrom.inquiryCode} 的 {reorderFrom.totalItemCount}{' '}
            个型号，下一步可以改型号、数量，删行或加行
          </Callout>
        ) : (
          <div style={{ color: palette.mute, marginBottom: 16 }}>
            粘贴原文或拖入附件，提交后由 AI
            识别型号、品牌和数量；型号很少时也可以先保存、再手动录入。
          </div>
        )}
        <Form
          form={form}
          layout="vertical"
          requiredMark
          initialValues={{
            inquiryDate: dayjs(),
            quoteDeadline: dayjs(),
            urgent: false,
            level: LEVEL_DEFAULT,
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey))
              submit(!reorderFrom);
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) 200px',
              gap: 16,
            }}
          >
            <Form.Item
              name="customerId"
              label="客户"
              rules={[{ required: true, message: '请选择客户' }]}
              extra={
                typeHint && (
                  <span
                    style={{
                      color:
                        typeHint.type === CUSTOMER_RETURNING
                          ? palette.infoInk
                          : palette.infoInk,
                    }}
                  >
                    {typeHint.type === CUSTOMER_RETURNING
                      ? `老客户 · 以前成交过 ${typeHint.wonCount} 次询盘${typeHint.lastWonDate ? `，最近一次 ${typeHint.lastWonDate}` : ''}`
                      : '新客户 · 还没有成交过的询盘'}
                  </span>
                )
              }
            >
              <Select
                disabled={!!reorderFrom}
                showSearch={{
                  filterOption: false,
                  onSearch: (kw) => search(kw).catch(() => undefined),
                }}
                placeholder="搜索客户名称或联系人"
                options={customers}
                optionRender={(o) =>
                  o.data.pool ? <PoolOptionLabel label={o.label} /> : o.label
                }
                onChange={(id) => chooseCustomer(id)}
                open={pickerOpen}
                onOpenChange={setPickerOpen}
                popupRender={(menu) => (
                  <>
                    {menu}
                    <Button
                      type="link"
                      icon={<Plus size="1em" />}
                      onClick={() => {
                        setPickerOpen(false);
                        setQuickOpen(true);
                      }}
                      style={{ width: '100%' }}
                    >
                      新建客户
                    </Button>
                  </>
                )}
              />
            </Form.Item>
            <Form.Item
              name="source"
              label="来源"
              rules={[{ required: true, message: '请选择来源' }]}
            >
              <Select placeholder="请选择" options={sourceOptions} />
            </Form.Item>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '180px 180px 1fr',
              gap: 16,
            }}
          >
            <Form.Item
              name="inquiryDate"
              label="询盘日期"
              rules={[{ required: true, message: '请选择询盘日期' }]}
            >
              <DatePicker style={{ width: '100%' }} allowClear={false} />
            </Form.Item>
            <Form.Item
              name="quoteDeadline"
              label="报价截止"
              dependencies={['inquiryDate']}
              extra="默认当天"
              rules={[
                { required: true, message: '请选择报价截止' },
                ({ getFieldValue }) => ({
                  validator: (_, v: Dayjs) =>
                    v &&
                    getFieldValue('inquiryDate') &&
                    v.isBefore(getFieldValue('inquiryDate'), 'day')
                      ? Promise.reject(new Error('报价截止不能早于询盘日期'))
                      : Promise.resolve(),
                }),
              ]}
            >
              <DatePicker style={{ width: '100%' }} allowClear={false} />
            </Form.Item>
            <Form.Item
              name="urgent"
              label="紧急"
              valuePropName="checked"
              extra="产线停机等件时打开"
            >
              <Switch />
            </Form.Item>
          </div>
          <Form.Item
            name="level"
            label="询盘等级"
            rules={[{ required: true, message: '请选择询盘等级' }]}
            extra="S 最优先、C 最低；采购按等级决定先处理哪个询盘，之后可在详情里调整"
          >
            <Radio.Group optionType="button" options={levelOptions} />
          </Form.Item>
          {opps && (
            <Form.Item
              label="关联商机"
              extra={
                opps.length === 0
                  ? '这个客户没有进行中的商机，询盘照常创建'
                  : reorderFrom
                    ? reorderFrom.opportunityId &&
                      opps.some((o) => o.id === reorderFrom.opportunityId)
                      ? undefined
                      : `原询盘的商机${reorderFrom.opportunityId ? '已结束' : '没有关联'}，默认选了这个客户最近一条进行中的商机${oppId ? '；创建后商机推进到「有效商机」' : ''}`
                    : `已自动选中这个客户最近一条进行中的商机，可以换一条或选「不关联」${oppId ? '；创建后商机推进到「有效商机」' : ''}`
              }
            >
              <Select
                value={opps.length === 0 ? undefined : oppId}
                disabled={opps.length === 0}
                placeholder="没有进行中的商机"
                onChange={(v: number) =>
                  reorderFrom
                    ? setOppId(v)
                    : linkOpportunity(opps.find((o) => o.id === v))
                }
                options={[
                  ...opps.map((o) => ({
                    value: o.id,
                    label: (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <span style={{ color: palette.ink }}>
                          {o.opportunityCode}
                        </span>
                        <Pill tone="violet">{o.stageName}</Pill>
                        <span style={{ color: palette.sub }}>
                          {[o.firstContactDate, o.demandSummary]
                            .filter(Boolean)
                            .join(' · ')
                            .slice(0, 60)}
                        </span>
                      </span>
                    ),
                  })),
                  { value: NO_OPP, label: '不关联商机' },
                ]}
              />
            </Form.Item>
          )}
          <Form.Item
            name="rawContent"
            label={
              <span style={{ display: 'inline-flex', gap: 8 }}>
                {reorderFrom ? '询盘内容（选填）' : '询盘内容'}
                {brought && rawContent?.trim() === brought && (
                  <Pill tone="cyan">已从商机带入</Pill>
                )}
              </span>
            }
            extra={
              appendable && (
                <button
                  type="button"
                  className="zhul-link"
                  onClick={() => {
                    form.setFieldValue(
                      'rawContent',
                      `${(form.getFieldValue('rawContent') as string).trimEnd()}\n\n${appendable}`,
                    );
                    setAppendable(undefined);
                  }}
                >
                  商机里有原始内容，点此追加
                </button>
              )
            }
          >
            <Input.TextArea
              rows={6}
              maxLength={20000}
              placeholder={
                reorderFrom
                  ? '客户这次要补的货、改动的地方，可以写在这里'
                  : '把客户发来的文字粘贴到这里'
              }
            />
          </Form.Item>
          <Dropzone
            multiple
            accept={ATTACHMENT_ACCEPT}
            beforeUpload={beforeUpload}
            title={
              uploading > 0
                ? `正在带入 ${uploading} 个商机附件…`
                : '点击或拖入图片、Excel 或 PDF'
            }
            hint="JPG、PNG、XLS、XLSX、CSV、PDF · 单个不超过 500MB · 合计不超过 2GB；采购看不到询盘附件"
          />
          <ChunkUploadList
            items={uploads.items}
            onResume={uploads.resume}
            onRemove={uploads.remove}
          />
          {files.some((f) => f.fromOpp) && (
            <div style={{ marginTop: 12 }}>
              <Pill tone="cyan">
                {files.filter((f) => f.fromOpp).length} 个已从商机带入
              </Pill>
            </div>
          )}
          {files.length > 0 && (
            <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
              {files.map((f) => (
                <div
                  key={f.fileKey}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '8px 12px',
                    borderRadius: 10,
                    background: palette.hover,
                  }}
                >
                  <span style={{ color: palette.link }}>
                    {fileIcon(f.fileName)}
                  </span>
                  <span style={{ color: palette.ink }}>{f.fileName}</span>
                  <span style={{ color: palette.mute, fontSize: 12 }}>
                    {formatSize(f.fileSize)}
                  </span>
                  <Button
                    type="text"
                    size="small"
                    aria-label={`移除 ${f.fileName}`}
                    icon={<X size="1em" />}
                    style={{ marginLeft: 'auto' }}
                    onClick={() =>
                      setFiles((prev) =>
                        prev.filter((p) => p.fileKey !== f.fileKey),
                      )
                    }
                  />
                </div>
              ))}
            </div>
          )}
          <div style={{ marginTop: 16 }}>
            <NameplateUploader
              value={plates}
              onChange={setPlates}
              onUploadingChange={setPlateUploading}
            />
          </div>
          <Form.Item
            name="remark"
            style={{ marginTop: 16, marginBottom: 0 }}
            label="备注"
            rules={[{ max: 500, message: '备注不能超过 500 字' }]}
          >
            <Input.TextArea
              rows={2}
              maxLength={500}
              showCount
              placeholder="选填，如 客户要求原装进口"
            />
          </Form.Item>
        </Form>
      </Modal>
      <CustomerQuickCreateModal
        open={quickOpen}
        onOpenChange={setQuickOpen}
        onCreated={(c) => {
          setCustomers((prev) => [
            { label: c.displayName || c.name, value: c.id },
            ...prev,
          ]);
          form.setFieldValue('customerId', c.id);
          pickCustomer(c.id);
        }}
      />
    </>
  );
};

export default NewInquiryModal;
