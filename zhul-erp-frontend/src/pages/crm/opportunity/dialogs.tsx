import { history } from '@umijs/max';
import {
  App,
  Button,
  Checkbox,
  DatePicker,
  Form,
  Input,
  Modal,
  Radio,
  Select,
  Upload,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { LoaderCircle, Undo2, UploadIcon, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { useLevels } from '@/pages/inquiry/shared/components';
import { LEVEL_DEFAULT } from '@/pages/inquiry/shared/constants';
import { inquiryApi } from '@/pages/inquiry/shared/service';
import { followupApi } from '@/pages/sales/followup/service';
import { useAppTheme } from '@/theme/AppTheme';
import { DICT_SOURCE_CHANNEL, useDictOptions } from '@/utils/dict';
import { FileChip, fileMeta, iconButton } from './components';
import {
  ALI_LEVEL_OPTIONS,
  ATTACHMENT_ACCEPT,
  ATTACHMENT_MAX_BYTES,
  AUTO_CLOSE_DAYS,
  CHANNEL_ALIBABA,
  INVALID_REASONS,
  LOST_REASONS,
  MAX_ATTACHMENTS,
  NURTURE_DEFAULT_DAYS,
} from './constants';
import {
  type OpportunityDetail,
  type OpportunityItem,
  type OpportunityStage,
  opportunityApi,
  readBizError,
} from './service';

/**
 * 标记无效 / 输单：必须选原因；写明对统计的影响。
 * fill 为补填模式（12-04 反馈第 6 条）：系统超期自动结束的商机补上真实原因，结果不变；客户还在谈可以直接重新打开。
 */
export const CloseModal: React.FC<{
  detail: OpportunityItem &
    Partial<Pick<OpportunityDetail, 'nurtureDefaultDays'>>;
  kind: 'INVALID' | 'LOST' | null;
  fill?: boolean;
  onClose: () => void;
  onDone: () => void;
}> = ({ detail, kind, fill, onClose, onDone }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [reason, setReason] = useState<number>();
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [nurture, setNurture] = useState(true);
  const [recommend, setRecommend] = useState<{
    reasons: number[];
    names: string[];
    date?: string;
  }>();
  const invalid = kind === 'INVALID';
  const reasons = invalid ? INVALID_REASONS : LOST_REASONS;

  // 输单：按最近一次跟进的卡点推荐原因
  useEffect(() => {
    if (kind !== 'LOST') return;
    let alive = true;
    Promise.all([
      followupApi.blockers(),
      followupApi.customerRecords(detail.customerId, {
        blockerOnly: true,
        page: 1,
        pageSize: 1,
      }),
    ])
      .then(([blockers, recs]) => {
        if (!alive) return;
        const latest = recs.records[0];
        const codes = [latest?.blockerCode, recs.current?.blockerCode].filter(
          (c, i, a): c is string => !!c && a.indexOf(c) === i,
        );
        const hits = codes
          .map((c) => blockers.find((b) => b.code === c))
          .filter((b) => b?.lostReason);
        if (hits.length === 0) return;
        setRecommend({
          reasons: hits.map((b) => b?.lostReason as number),
          names: hits.map((b) => b?.name as string),
          date: latest?.createTime,
        });
      })
      .catch(() => alive && setRecommend(undefined));
    return () => {
      alive = false;
    };
  }, [kind, detail.customerId]);

  return (
    <Modal
      open={!!kind}
      title={
        fill ? (
          <div style={{ display: 'grid', gap: 2 }}>
            <span>{invalid ? '补填无效原因' : '补填输单原因'}</span>
            <span style={{ fontSize: 13, fontWeight: 400, color: palette.sub }}>
              {detail.opportunityCode} · {detail.customerName}
            </span>
          </div>
        ) : invalid ? (
          '标记为无效'
        ) : (
          '标记为输单'
        )
      }
      okText={fill ? '保存原因' : invalid ? '标记无效' : '标记输单'}
      okButtonProps={{ danger: !fill, disabled: !reason, loading: saving }}
      footer={(origin) =>
        fill ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <Button
              type="text"
              icon={<Undo2 size="1em" />}
              loading={reopening}
              onClick={async () => {
                setReopening(true);
                try {
                  await opportunityApi.reopen(detail.id);
                  message.success('已重新打开');
                  onDone();
                } catch (e) {
                  message.error(readBizError(e).message);
                } finally {
                  setReopening(false);
                }
              }}
            >
              客户还在谈，重新打开
            </Button>
            <div style={{ display: 'flex', gap: 8 }}>{origin}</div>
          </div>
        ) : (
          origin
        )
      }
      cancelText="取消"
      width={520}
      destroyOnHidden
      afterClose={() => {
        setReason(undefined);
        setNote('');
        setNurture(true);
        setRecommend(undefined);
      }}
      onCancel={onClose}
      onOk={async () => {
        setSaving(true);
        try {
          if (fill) {
            await opportunityApi.fillReason(
              detail.id,
              kind as string,
              reason as number,
              note.trim(),
              invalid ? undefined : nurture,
            );
            message.success('原因已保存');
          } else {
            await opportunityApi.close(
              detail.id,
              kind as string,
              reason,
              note.trim(),
              invalid ? undefined : nurture,
            );
            message.success(invalid ? '已标记为无效' : '已标记为输单');
          }
          onDone();
        } catch (e) {
          message.error(readBizError(e).message);
        } finally {
          setSaving(false);
        }
      }}
    >
      <p style={{ color: palette.mute, lineHeight: 1.6 }}>
        {fill
          ? `首次接触 ${detail.firstContactDate} 满 ${AUTO_CLOSE_DAYS} 天还没有赢单或输单，系统自动记为${invalid ? '无效' : '输单'}。补上真实原因，统计才准。`
          : invalid
            ? '无效商机不再出现在进行中，但会计入当天该渠道的「无效」统计。之后可以重新打开。'
            : `输单后商机结束，仍计入「有效」统计。之后可以重新打开，回到 ${detail.stageCode} ${detail.stageName}。`}
      </p>
      <FieldLabel required>原因</FieldLabel>
      <Radio.Group
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        optionType="button"
        options={reasons}
        style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}
      />
      {!invalid && recommend && (
        <Callout tone="action" style={{ marginBottom: 16 }}>
          按最近跟进推荐：
          {recommend.reasons.map((r, i) => (
            <React.Fragment key={r}>
              {i > 0 && '、'}
              <button
                type="button"
                className="zhul-link"
                onClick={() => setReason(r)}
              >
                {recommend.names[i]}
              </button>
            </React.Fragment>
          ))}
          {recommend.date &&
            `（${dayjs(recommend.date).format('MM-DD')} 卡点）`}
        </Callout>
      )}
      <div style={{ marginBottom: 8 }}>
        说明 <span style={{ fontSize: 12, color: palette.mute }}>选填</span>
      </div>
      <Input.TextArea
        rows={3}
        maxLength={500}
        showCount
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {!invalid && (
        <Checkbox
          style={{ marginTop: 12 }}
          checked={nurture}
          onChange={(e) => setNurture(e.target.checked)}
        >
          {`转入培育，${detail.nurtureDefaultDays ?? NURTURE_DEFAULT_DAYS} 天后提醒重新激活`}
        </Checkbox>
      )}
    </Modal>
  );
};

interface EditState {
  sourceChannel: number;
  aliLevel?: string;
  firstContactDate: Dayjs;
  demandSummary?: string;
}

type EditFile = {
  id?: number;
  fileKey?: string;
  fileName: string;
  fileSize: number;
  contentType: string;
  localUrl?: string;
};

/** 编辑商机：渠道、首次接触日期、需求摘要与附件；客户信息在「销售管理 → 客户」维护 */
export const EditModal: React.FC<{
  detail: OpportunityDetail | null;
  onClose: () => void;
  onDone: () => void;
}> = ({ detail, onClose, onDone }) => {
  const { options: sourceOptions } = useDictOptions(DICT_SOURCE_CHANNEL);
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [form] = Form.useForm<EditState>();
  const [files, setFiles] = useState<EditFile[]>([]);
  const [uploading, setUploading] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [saving, setSaving] = useState(false);
  const latest = useRef(files);
  latest.current = files;

  const upload = async (file: File) => {
    setUploadError('');
    if (!/\.(jpe?g|png|xlsx|xls|csv)$/i.test(file.name)) {
      setUploadError(`「${file.name}」：只支持图片（JPG、PNG）和 Excel`);
      return;
    }
    if (file.size > ATTACHMENT_MAX_BYTES) {
      setUploadError(`「${file.name}」：单个文件不能超过 10MB`);
      return;
    }
    if (latest.current.length >= MAX_ATTACHMENTS) {
      setUploadError(`每条商机最多 ${MAX_ATTACHMENTS} 个附件`);
      return;
    }
    setUploading((n) => n + 1);
    try {
      const res = await opportunityApi.upload(file);
      setFiles([
        ...latest.current,
        { ...res, localUrl: window.URL.createObjectURL(file) },
      ]);
    } catch (e) {
      setUploadError(`「${file.name}」：${readBizError(e).message}`);
    } finally {
      setUploading((n) => n - 1);
    }
  };

  return (
    <Modal
      open={!!detail}
      title="编辑商机"
      okText="保存"
      cancelText="取消"
      width={600}
      destroyOnHidden
      confirmLoading={saving}
      afterOpenChange={(open) => {
        if (open && detail) {
          form.setFieldsValue({
            sourceChannel: detail.sourceChannel,
            aliLevel: detail.aliLevel || undefined,
            firstContactDate: dayjs(detail.firstContactDate),
            demandSummary: detail.demandSummary,
          });
          setFiles(detail.attachments.map((a) => ({ ...a })));
          setUploadError('');
        }
      }}
      afterClose={() => {
        for (const f of latest.current)
          if (f.localUrl) window.URL.revokeObjectURL(f.localUrl);
        setFiles([]);
      }}
      onCancel={onClose}
      onOk={async () => {
        if (!detail) return;
        const v = await form.validateFields();
        setSaving(true);
        try {
          await opportunityApi.update(detail.id, {
            sourceChannel: v.sourceChannel,
            aliLevel: v.aliLevel,
            firstContactDate: v.firstContactDate.format('YYYY-MM-DD'),
            demandSummary: v.demandSummary?.trim(),
            attachments: files.map((f) =>
              f.id
                ? { id: f.id }
                : { fileKey: f.fileKey, fileName: f.fileName },
            ),
          });
          message.success('已保存');
          onDone();
        } catch (e) {
          message.error(readBizError(e).message);
        } finally {
          setSaving(false);
        }
      }}
    >
      <Form<EditState> form={form} layout="vertical" style={{ marginTop: 16 }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            columnGap: 16,
          }}
        >
          <Form.Item
            name="sourceChannel"
            label="来源渠道"
            rules={[{ required: true, message: '请选择来源渠道' }]}
          >
            <Select options={sourceOptions} />
          </Form.Item>
          <Form.Item noStyle dependencies={['sourceChannel']}>
            {({ getFieldValue }) =>
              getFieldValue('sourceChannel') === CHANNEL_ALIBABA ? (
                <Form.Item name="aliLevel" label="阿里等级">
                  <Select
                    allowClear
                    placeholder="选填"
                    options={ALI_LEVEL_OPTIONS}
                  />
                </Form.Item>
              ) : null
            }
          </Form.Item>
          <Form.Item
            name="firstContactDate"
            label="首次接触日期"
            rules={[{ required: true, message: '请选择首次接触日期' }]}
            extra="改日期会改变它计入哪一天的统计"
          >
            <DatePicker
              style={{ width: '100%' }}
              allowClear={false}
              disabledDate={(d) => d.isAfter(dayjs(), 'day')}
            />
          </Form.Item>
        </div>
        <Form.Item
          name="demandSummary"
          label="需求摘要"
          rules={[{ max: 2000, message: '不能超过2000个字符' }]}
        >
          <Input.TextArea rows={4} maxLength={2000} showCount />
        </Form.Item>
      </Form>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        {files.map((f) => (
          <FileChip
            key={f.id ?? f.fileKey}
            fileName={f.fileName}
            contentType={f.contentType}
            meta={fileMeta(
              f.contentType,
              f.fileSize,
              f.id ? '已保存' : undefined,
            )}
            actions={
              <button
                type="button"
                aria-label={`移除 ${f.fileName}`}
                style={iconButton}
                onClick={() => setFiles(files.filter((x) => x !== f))}
              >
                <X size="1em" />
              </button>
            }
          />
        ))}
        <Upload
          accept={ATTACHMENT_ACCEPT}
          multiple
          showUploadList={false}
          beforeUpload={(file) => {
            upload(file);
            return false;
          }}
        >
          <button
            type="button"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              height: 52,
              padding: '0 16px',
              borderRadius: 10,
              border: `1px dashed ${palette.control}`,
              background: 'none',
              color: palette.link,
              cursor: 'pointer',
            }}
          >
            {uploading > 0 ? (
              <LoaderCircle size="1em" className="zhul-spin" />
            ) : (
              <UploadIcon size="1em" />
            )}
            {uploading > 0 ? '上传中' : '上传'}
          </button>
        </Upload>
      </div>
      {uploadError && (
        <div
          role="alert"
          style={{ marginTop: 8, fontSize: 12, color: palette.red }}
        >
          {uploadError}
        </div>
      )}
    </Modal>
  );
};

/**
 * 从商机创建询盘单：客户固定为商机客户，原始内容带入需求摘要；
 * 可选一个商机附件作为解析来源（图片按图片解析、Excel 按表格解析），后端复制为询盘附件。
 */
export const CreateInquiryModal: React.FC<{
  detail: OpportunityDetail;
  /** 当前还没到有效阶段时，创建询盘会自动推进到的阶段 */
  advanceTo?: OpportunityStage;
  open: boolean;
  onClose: () => void;
}> = ({ detail, advanceTo, open, onClose }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [content, setContent] = useState('');
  const [attachmentId, setAttachmentId] = useState<number>(0);
  const [level, setLevel] = useState<number>(LEVEL_DEFAULT);
  const [remark, setRemark] = useState('');
  const [saving, setSaving] = useState(false);
  const { levelOptions } = useLevels();

  const errs = useFieldErrors(
    {
      content:
        !attachmentId &&
        !content.trim() &&
        '请填写询盘内容，或在下面选一个附件作为解析来源',
    },
    open,
  );
  return (
    <Modal
      open={open}
      title="创建询盘单"
      okText="创建询盘"
      cancelText="取消"
      width={600}
      destroyOnHidden
      confirmLoading={saving}
      afterOpenChange={(o) => {
        if (o) {
          setContent(detail.demandSummary ?? '');
          setAttachmentId(0);
          setLevel(LEVEL_DEFAULT);
          setRemark('');
        }
      }}
      onCancel={onClose}
      onOk={async () => {
        const att = detail.attachments.find((a) => a.id === attachmentId);
        if (!errs.validate()) return;
        setSaving(true);
        let attachments: { fileKey: string; fileName: string }[] = [];
        if (att) {
          try {
            const copied = await inquiryApi.copyFromOpportunity(
              detail.id,
              att.id,
            );
            attachments = [
              { fileKey: copied.fileKey, fileName: copied.fileName },
            ];
          } catch (e) {
            message.error(readBizError(e).message);
            setSaving(false);
            return;
          }
        }
        try {
          const created = await inquiryApi.submit({
            customerId: detail.customerId,
            opportunityId: detail.id,
            // 询盘来源与商机来源渠道同一套字典，直接沿用
            source: detail.sourceChannel,
            rawContent: content.trim() || undefined,
            attachments,
            inquiryDate: dayjs().format('YYYY-MM-DD'),
            level,
            remark: remark.trim() || undefined,
          });
          message.success('询盘单已创建，可以 AI 解析或手动录入型号');
          history.push(`/inquiry/customer-inquiries/${created.id}`);
        } catch (e) {
          message.error(readBizError(e).message);
        } finally {
          setSaving(false);
        }
      }}
    >
      <div style={{ color: palette.mute, margin: '8px 0 16px' }}>
        客户：
        <span style={{ color: palette.ink, fontWeight: 600 }}>
          {detail.customerName}
        </span>
        ，创建后询盘会关联这条商机
        {advanceTo
          ? `，商机会自动推进到「${advanceTo.code} ${advanceTo.name}」。`
          : '。'}
      </div>
      <div style={{ marginBottom: 8 }}>
        询盘等级{' '}
        <span style={{ fontSize: 12, color: palette.mute }}>
          S 最优先、C 最低，采购按等级决定先处理哪个询盘
        </span>
      </div>
      <Radio.Group
        optionType="button"
        value={level}
        onChange={(e) => setLevel(e.target.value)}
        options={levelOptions}
        style={{ marginBottom: 16 }}
      />
      <div style={{ marginBottom: 8 }}>询盘内容</div>
      <Input.TextArea
        status={errs.status('content')}
        rows={5}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder="客户的原始询盘内容，AI 会据此解析型号和数量"
      />
      {errs.error('content')}
      <div style={{ margin: '16px 0 8px' }}>备注</div>
      <Input.TextArea
        rows={2}
        maxLength={500}
        showCount
        value={remark}
        onChange={(e) => setRemark(e.target.value)}
        placeholder="选填，如 客户要求原装进口"
      />
      {detail.attachments.length > 0 && (
        <>
          <div style={{ margin: '16px 0 8px' }}>
            解析来源{' '}
            <span style={{ fontSize: 12, color: palette.mute }}>
              询盘只能带一个附件（单个不超过 5MB）
            </span>
          </div>
          <Radio.Group
            value={attachmentId}
            onChange={(e) => setAttachmentId(e.target.value)}
            style={{ display: 'grid', gap: 8 }}
            options={[
              { value: 0, label: '只用上面的文字' },
              ...detail.attachments.map((a) => ({
                value: a.id,
                label: `${a.fileName}（${a.contentType.startsWith('image/') ? '按图片解析' : '按表格解析'}）`,
              })),
            ]}
          />
        </>
      )}
    </Modal>
  );
};
