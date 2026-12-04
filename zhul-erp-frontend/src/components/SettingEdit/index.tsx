import { Button, Popover } from 'antd';
import { Pencil } from 'lucide-react';
import React, { useState } from 'react';
import { useAppTheme } from '@/theme/AppTheme';

/**
 * 低频单值设置的「修改」入口（2026-12-04 用户指出：默认运输天数、单据前缀常驻一张输入卡，很占地方）。
 * 平时只读显示在页头指标里（PageHeader summary：名称 + 当前值），后面跟这个「修改」；
 * 点开是小浮层：编辑控件、一行说明、「取消」「保存」。保存成功后关闭，失败留在浮层里。
 * 没有修改权限时页面不渲染它，只读显示当前值。
 */
export const SettingEdit: React.FC<{
  /** 浮层标题，如「修改默认运输天数」 */
  title: string;
  /** 编辑控件（受控，草稿值由页面自己管） */
  children: React.ReactNode;
  /** 控件下面的一行说明或校验提示 */
  hint?: React.ReactNode;
  /** 打开时调用：把草稿重置为当前已保存的值 */
  onOpen?: () => void;
  /** 保存：成功返回 true 关闭浮层；失败（已自行提示）返回 false 留在浮层 */
  onSave: () => Promise<boolean>;
  /** 没改或值不合法时禁用「保存」 */
  saveDisabled?: boolean;
}> = ({ title, children, hint, onOpen, onSave, saveDisabled }) => {
  const { palette } = useAppTheme();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      if (await onSave()) setOpen(false);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Popover
      trigger="click"
      placement="bottomLeft"
      // 浮层挂在所在页面里：标签页切走（含浏览器后退）时随页面一起隐藏，不会留在别的页面上
      getPopupContainer={(node) => node.parentElement ?? document.body}
      open={open}
      onOpenChange={(v) => {
        if (busy) return;
        if (v) onOpen?.();
        setOpen(v);
      }}
      title={title}
      content={
        <div style={{ width: 300 }}>
          {children}
          {hint && (
            <div
              style={{
                fontSize: 12,
                lineHeight: '18px',
                color: palette.mute,
                marginTop: 8,
              }}
            >
              {hint}
            </div>
          )}
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 8,
              marginTop: 16,
            }}
          >
            <Button disabled={busy} onClick={() => setOpen(false)}>
              取消
            </Button>
            <Button
              type="primary"
              loading={busy}
              disabled={saveDisabled}
              onClick={save}
            >
              保存
            </Button>
          </div>
        </div>
      }
    >
      <Button
        type="link"
        size="small"
        icon={<Pencil size={14} />}
        style={{ paddingInline: 4 }}
        aria-label={title}
      >
        修改
      </Button>
    </Popover>
  );
};

export default SettingEdit;
