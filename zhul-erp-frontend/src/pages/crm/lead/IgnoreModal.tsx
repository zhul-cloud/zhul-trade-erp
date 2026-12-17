import { App, Input, Modal } from 'antd';
import React, { useEffect, useState } from 'react';
import FieldLabel from '@/components/FieldLabel';
import { ChoiceChips } from '@/components/ListLayout';
import { readBizError } from '@/pages/crm/opportunity/service';
import { useAppTheme } from '@/theme/AppTheme';
import { IGNORE_REASONS } from './constants';
import { leadApi } from './service';

/** 忽略一条线索：原因必选，不预选 */
const IgnoreModal: React.FC<{
  lead: { id: number; name: string } | null;
  onClose: () => void;
  onDone: () => void;
}> = ({ lead, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [reason, setReason] = useState<string>();
  const [note, setNote] = useState('');
  const [missing, setMissing] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!lead) return;
    setReason(undefined);
    setNote('');
    setMissing(false);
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
      message.success('已忽略');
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
      <div style={{ marginTop: 12, fontSize: 12, color: palette.mute }}>
        忽略后可以恢复
      </div>
    </Modal>
  );
};

export default IgnoreModal;
