import { App, Checkbox, Input, Modal, Radio } from 'antd';
import React, { useEffect, useState } from 'react';
import FieldLabel from '@/components/FieldLabel';
import { ChoiceChips } from '@/components/ListLayout';
import { readBizError } from '@/pages/crm/opportunity/service';
import { useAppTheme } from '@/theme/AppTheme';
import {
  IGNORE_REASONS,
  MATCH_BY_ADDRESS,
  MATCH_BY_DOMAIN,
  RULE_BLOCK,
} from './constants';
import { leadApi, mailboxApi } from './service';

/**
 * 忽略一条线索：原因必选，不预选。
 * 能加规则的人还可以勾「以后不收这个发件人」（默认不勾、默认按地址，原型 R9）。
 */
const IgnoreModal: React.FC<{
  lead: {
    id: number;
    name: string;
    /** 有值时显示「以后不收这个发件人」 */
    block?: { address: string; domain?: string };
  } | null;
  onClose: () => void;
  onDone: () => void;
}> = ({ lead, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [reason, setReason] = useState<string>();
  const [note, setNote] = useState('');
  const [missing, setMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [block, setBlock] = useState(false);
  const [byDomain, setByDomain] = useState(false);

  useEffect(() => {
    if (!lead) return;
    setReason(undefined);
    setNote('');
    setMissing(false);
    setBlock(false);
    setByDomain(false);
  }, [lead]);

  const save = async () => {
    if (!lead) return;
    if (!reason) {
      setMissing(true);
      return;
    }
    setSaving(true);
    try {
      await leadApi.ignore([lead.id], Number(reason), note.trim());
      const sender = lead.block;
      if (block && sender) {
        const value =
          byDomain && sender.domain ? sender.domain : sender.address;
        try {
          await mailboxApi.createRule({
            matchType:
              byDomain && sender.domain ? MATCH_BY_DOMAIN : MATCH_BY_ADDRESS,
            matchValue: value,
            action: RULE_BLOCK,
            remark: IGNORE_REASONS[Number(reason)] ?? '',
            sourceLeadId: lead.id,
          });
          message.success(`已忽略；以后 ${value} 发来的不进线索`);
        } catch (e) {
          message.warning(
            `已忽略，但没加上不收规则：${readBizError(e).message}`,
          );
        }
      } else message.success('已忽略');
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={!!lead}
      title={`忽略线索 · ${lead?.name ?? ''}`}
      width={480}
      okText="忽略"
      confirmLoading={saving}
      onOk={save}
      onCancel={onClose}
      destroyOnHidden
      // 说明和按钮放同一行左侧（与收件规则弹窗一致，「表单弹窗结构」）
      footer={(buttons) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              flex: 1,
              minWidth: 0,
              textAlign: 'left',
              fontSize: 13,
              color: palette.mute,
            }}
          >
            忽略后可以恢复{block && '；规则在收信设置里可以停用'}
          </span>
          {buttons}
        </div>
      )}
    >
      <FieldLabel required>原因</FieldLabel>
      <ChoiceChips
        label="原因"
        value={reason}
        onChange={(v) => {
          setReason(v);
          setMissing(false);
        }}
        options={Object.entries(IGNORE_REASONS).map(([value, label]) => ({
          value,
          label,
        }))}
      />
      {missing && (
        <div
          role="alert"
          style={{ marginTop: 6, fontSize: 13, color: palette.redInk }}
        >
          请选择忽略原因
        </div>
      )}
      <FieldLabel style={{ marginTop: 16 }}>说明</FieldLabel>
      <Input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={200}
        placeholder="选填"
        aria-label="说明"
      />
      {lead?.block && (
        <div
          style={{
            marginTop: 16,
            padding: '10px 14px',
            borderRadius: 8,
            background: palette.inset,
          }}
        >
          <Checkbox
            checked={block}
            onChange={(e) => setBlock(e.target.checked)}
          >
            以后不收这个发件人
          </Checkbox>
          {block && lead.block.domain && (
            <Radio.Group
              aria-label="不收的范围"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 4,
                marginTop: 6,
                paddingLeft: 24,
              }}
              value={byDomain}
              onChange={(e) => setByDomain(e.target.value)}
              options={[
                { value: false, label: `只是 ${lead.block.address}` },
                { value: true, label: `整个 ${lead.block.domain}` },
              ]}
            />
          )}
        </div>
      )}
    </Modal>
  );
};

export default IgnoreModal;
