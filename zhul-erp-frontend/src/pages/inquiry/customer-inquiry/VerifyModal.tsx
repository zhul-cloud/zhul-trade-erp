import { App, Button, Input, Modal } from 'antd';
import React, { useEffect, useState } from 'react';
import { useAppTheme } from '@/theme/AppTheme';
import NameplateUploader, {
  type PickedPlate,
  toRefs,
} from '../shared/NameplateUploader';
import { inquiryApi, type ReturnedTask, readBizError } from '../shared/service';

/**
 * 核实型号（12-04 反馈第 3 条）：采购以「型号存疑」退回的任务，逐个型号确认或改正真实型号，
 * 每个型号至少一张铭牌照片；提交后任务自动回到待分配，并记进任务的流转记录。
 */
const VerifyModal: React.FC<{
  inquiryId: number;
  task?: ReturnedTask;
  onClose: () => void;
  onDone: () => void;
}> = ({ inquiryId, task, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [models, setModels] = useState<Record<number, string>>({});
  const [plates, setPlates] = useState<Record<number, PickedPlate[]>>({});
  const [uploading, setUploading] = useState<Record<number, number>>({});
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!task) return;
    setModels(
      Object.fromEntries(
        task.items.map((i) => [i.itemId, i.actualModel || i.model]),
      ),
    );
    setPlates({});
    setUploading({});
    setNote('');
  }, [task]);

  if (!task) return null;
  const busy = Object.values(uploading).some((n) => n > 0);
  const missing = task.items.filter(
    (i) => i.nameplates.length + (plates[i.itemId]?.length ?? 0) === 0,
  );

  const submit = async () => {
    if (missing.length > 0) {
      message.error(
        `请给 ${missing.map((i) => i.model).join('、')} 上传铭牌照片`,
      );
      return;
    }
    setSaving(true);
    try {
      await inquiryApi.verifyReturned(inquiryId, {
        taskId: task.taskId,
        note: note.trim() || undefined,
        items: task.items.map((i) => {
          const v = (models[i.itemId] ?? '').trim();
          return {
            itemId: i.itemId,
            // 与确认型号相同视为型号没问题，不写真实型号
            actualModel: v && v !== i.model ? v : '',
            nameplates: toRefs(plates[i.itemId] ?? []),
          };
        }),
      });
      message.success('已核实，任务回到待分配');
      onDone();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      width={800}
      onCancel={onClose}
      mask={{ closable: false }}
      title={
        <div style={{ display: 'grid', gap: 2 }}>
          <span>核实型号</span>
          <span style={{ fontSize: 13, fontWeight: 400, color: palette.sub }}>
            {task.taskCode} · {task.returnedByName ?? ''}退回
            {task.returnNote ? `：${task.returnNote}` : ''}
          </span>
        </div>
      }
      footer={[
        <Button key="c" onClick={onClose}>
          取消
        </Button>,
        <Button
          key="ok"
          type="primary"
          loading={saving}
          disabled={busy}
          onClick={submit}
        >
          提交核实
        </Button>,
      ]}
    >
      <div style={{ display: 'grid', gap: 20 }}>
        {task.items.map((i) => (
          <section key={i.itemId} style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'grid', gap: 6 }}>
              <label htmlFor={`verify-model-${i.itemId}`}>
                核实后的型号
                <span
                  style={{ color: palette.mute, marginLeft: 8, fontSize: 12 }}
                >
                  原型号 {i.model}
                  {i.quantity ? ` · ${i.quantity} 个` : ''}
                </span>
              </label>
              <Input
                id={`verify-model-${i.itemId}`}
                value={models[i.itemId]}
                maxLength={128}
                onChange={(e) =>
                  setModels((m) => ({ ...m, [i.itemId]: e.target.value }))
                }
              />
            </div>
            <NameplateUploader
              value={plates[i.itemId] ?? []}
              onChange={(next) =>
                setPlates((p) => ({ ...p, [i.itemId]: next }))
              }
              existing={i.nameplates}
              existingEndpoint={(f) =>
                inquiryApi.attachmentEndpoint(inquiryId, f.id)
              }
              onUploadingChange={(n) =>
                setUploading((u) => ({ ...u, [i.itemId]: n }))
              }
              hint="必填：这个型号的铭牌照片，采购按它重新询价。"
            />
          </section>
        ))}
        <div style={{ display: 'grid', gap: 6 }}>
          <label htmlFor="verify-note">说明（选填）</label>
          <Input.TextArea
            id="verify-note"
            value={note}
            maxLength={300}
            autoSize={{ minRows: 2, maxRows: 4 }}
            placeholder="如：客户重新拍了铭牌，后缀是 -0XB0"
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      </div>
    </Modal>
  );
};

export default VerifyModal;
