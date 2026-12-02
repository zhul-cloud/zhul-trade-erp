import { Button, Input } from 'antd';
import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';

/** 行备注上限，与后端 quotation_item.customer_note 一致 */
export const CUSTOMER_NOTE_MAX = 200;

/** 带入：备注为空时直接填入，已有内容时接在后面；超出上限截断 */
export const bringIn = (current: string, ref: string) =>
  (current.trim() ? `${current.trim()}；${ref}` : ref).slice(
    0,
    CUSTOMER_NOTE_MAX,
  );

/**
 * 报价单行备注（openspec feedback-1202-insights，原型 Q1）：给客户看，导出报价单、PI 时显示在这一行。
 * 采购回价备注、询盘型号备注是内部备注，只作参考：默认不填，点「带入」才填进来，改好再保存。
 */
const CustomerNote: React.FC<{
  value: string;
  onChange: (v: string) => void;
  purchaseNote?: string;
  itemRemark?: string;
}> = ({ value, onChange, purchaseNote, itemRemark }) => {
  const { palette } = useAppTheme();
  const refs = [
    { label: '采购回价备注', text: purchaseNote },
    { label: '询盘型号备注', text: itemRemark },
  ].filter((r): r is { label: string; text: string } => !!r.text?.trim());
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div>
        <div style={{ fontSize: 12, color: palette.mute, marginBottom: 4 }}>
          备注（客户可见）
        </div>
        <Input
          value={value}
          maxLength={CUSTOMER_NOTE_MAX}
          showCount
          placeholder="如年份、包装，导出时显示在这一行"
          onChange={(e) => onChange(e.target.value)}
          aria-label="行备注（客户可见）"
        />
      </div>
      {refs.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'auto minmax(0, 1fr) auto',
            alignItems: 'center',
            columnGap: 16,
            rowGap: 4,
            padding: '8px 12px',
            borderRadius: 8,
            // 放在表格展开行里，展开行已是卡内浅灰（head）；再用 inset 两层几乎同色（深色 #232323 对 #222），
            // 这里回到卡面色，和同一行输入框的底色一致
            background: palette.card,
            fontSize: 13,
          }}
        >
          {refs.map((r) => (
            <React.Fragment key={r.label}>
              <span style={{ fontSize: 12, color: palette.mute }}>
                {r.label}
              </span>
              <span style={{ color: palette.ink, wordBreak: 'break-word' }}>
                {r.text}
              </span>
              <Button
                type="link"
                size="small"
                onClick={() => onChange(bringIn(value, r.text.trim()))}
                aria-label={`带入${r.label}`}
              >
                带入
              </Button>
            </React.Fragment>
          ))}
          <span
            style={{ gridColumn: '1 / -1', fontSize: 12, color: palette.mute }}
          >
            以上是内部备注，客户看不到；点「带入」后可以修改，再保存
          </span>
        </div>
      )}
    </div>
  );
};

export default CustomerNote;
