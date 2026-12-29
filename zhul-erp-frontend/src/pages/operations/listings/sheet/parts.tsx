import { App, Button, Upload } from 'antd';
import { CircleCheck, Trash2, Upload as UploadIcon } from 'lucide-react';
import React, { useState } from 'react';
import { useDocPreview } from '@/components/DocFiles';
import FileName from '@/components/FileName';
import { IconButton } from '@/components/Shell/IconButton';
import {
  type Attachment,
  attachmentApi,
  type OwnerType,
} from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { readBizError } from './service';

export interface StepItem {
  key: string;
  title: string;
  /** 右侧：缺几项、要确认几项的数字，或完成勾 */
  mark?: React.ReactNode;
}

/** 发品单的步骤导航：左侧竖排，当前步主题色竖线；运营页、照单发品页共用 */
export const StepNav: React.FC<{
  items: StepItem[];
  active?: string;
  onChange: (key: string) => void;
}> = ({ items, active, onChange }) => {
  const { palette } = useAppTheme();
  return (
    <nav
      aria-label="步骤"
      style={{ display: 'grid', alignContent: 'start', minWidth: 0 }}
    >
      {items.map((s, i) => {
        const on = s.key === active;
        return (
          <button
            key={s.key}
            type="button"
            aria-current={on ? 'step' : undefined}
            onClick={() => onChange(s.key)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              height: 40,
              padding: '0 12px',
              border: 0,
              borderInlineStart: `2px solid ${on ? palette.link : palette.hairline}`,
              background: 'transparent',
              color: on ? palette.ink : palette.mute,
              fontWeight: on ? 600 : 400,
              fontSize: 14,
              textAlign: 'start',
              cursor: 'pointer',
            }}
          >
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="num">{i + 1}</span> {s.title}
            </span>
            {s.mark}
          </button>
        );
      })}
    </nav>
  );
};

/** 步骤已完成 */
export const DoneMark: React.FC = () => {
  const { palette } = useAppTheme();
  return <CircleCheck size={16} color={palette.greenInk} aria-label="已完成" />;
};

/** 左侧步骤、右侧内容 */
export const StepLayout: React.FC<{
  nav: React.ReactNode;
  children: React.ReactNode;
}> = ({ nav, children }) => (
  <div
    style={{
      display: 'grid',
      gridTemplateColumns: '180px minmax(0, 1fr)',
      gap: 20,
      alignItems: 'start',
    }}
  >
    <div style={{ position: 'sticky', top: 96 }}>{nav}</div>
    <div style={{ display: 'grid', gap: 16, minWidth: 0 }}>{children}</div>
  </div>
);

/** 截图、公司图片：选择或直接粘贴图片（全局粘贴上传会放进这里） */
export const PictureUpload: React.FC<{
  ownerType: OwnerType;
  value: Attachment[];
  onChange: (list: Attachment[]) => void;
  max: number;
  hint?: string;
}> = ({ ownerType, value, onChange, max, hint = '可以直接粘贴截图' }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const preview = useDocPreview();
  const [busy, setBusy] = useState(false);
  // 一次选多张时逐张上传，按最新的列表追加
  const latest = React.useRef(value);
  latest.current = value;
  const upload = async (files: File[]) => {
    setBusy(true);
    let list = latest.current;
    try {
      for (const f of files.slice(0, max - list.length)) {
        list = [...list, await attachmentApi.upload(ownerType, f)];
        onChange(list);
      }
      if (files.length > max - latest.current.length && list.length >= max)
        message.warning(`最多 ${max} 张`);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {value.map((a) => (
        <div
          key={a.id}
          style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}
        >
          <button
            type="button"
            className="zhul-link"
            style={{ flex: 1, minWidth: 0, textAlign: 'start' }}
            onClick={() => preview.open(value, a.id)}
          >
            <FileName name={a.fileName} />
          </button>
          <IconButton
            size={32}
            label={`删除 ${a.fileName}`}
            icon={<Trash2 size={16} />}
            onClick={() => onChange(value.filter((x) => x.id !== a.id))}
          />
        </div>
      ))}
      {value.length < max && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Upload
            accept="image/*"
            multiple
            showUploadList={false}
            beforeUpload={(f, all) => {
              // antd 对每个文件各调一次，只在第一个时处理整批
              if (f === all[0]) upload(all);
              return false;
            }}
          >
            <Button icon={<UploadIcon size="1em" />} loading={busy}>
              上传图片
            </Button>
          </Upload>
          <span style={{ fontSize: 12, color: palette.mute }}>{hint}</span>
        </div>
      )}
      {preview.node}
    </div>
  );
};
