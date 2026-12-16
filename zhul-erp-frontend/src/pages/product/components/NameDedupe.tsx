import { Button, Checkbox, Input } from 'antd';
import { CircleX, TriangleAlert } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import FieldLabel from '@/components/FieldLabel';
import { useAppTheme } from '@/theme/AppTheme';
import type { NameCheck, NameCheckItem } from '../service';

/** 写法是否相同：只留字母、数字和汉字，忽略大小写（与后端 NameDedupe 同一规则） */
export const sameName = (a?: string | null, b?: string | null) => {
  const key = (s?: string | null) => {
    const lower = (s ?? '').trim().toLowerCase();
    return lower.replace(/[^\p{L}\p{N}]/gu, '') || lower;
  };
  return key(a) === key(b);
};

/**
 * 新建品牌、品类时边填边查重：停止输入 300ms 后查一次。params 为空时不查（弹窗没打开、名称没填或没改）。
 * api 须是模块级函数。blocked 为真时不能保存；保存时把 distinctReason 一起提交，后端按同样规则再查一次。
 */
export function useNameCheck<P extends object>(
  params: P | undefined,
  api: (p: P) => Promise<NameCheck>,
) {
  const key = params ? JSON.stringify(params) : '';
  const [check, setCheck] = useState<NameCheck>();
  /** 当前结果是按哪组名称查的；名称刚改、还没重查时，之前写的说明不能跟着提交 */
  const [checkedKey, setCheckedKey] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (!key) {
      setCheck(undefined);
      return;
    }
    let alive = true;
    const timer = setTimeout(() => {
      api(JSON.parse(key))
        .then((r) => {
          if (!alive) return;
          setCheck(r);
          setCheckedKey(key);
        })
        .catch(() => alive && setCheck(undefined));
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [key, api]);
  const same = check?.same;
  const similar = check?.similar ?? [];
  const ids = similar.map((s) => s.id).join();
  // 相似的对象变了，之前的确认不再算数
  useEffect(() => {
    setConfirmed(false);
    setReason('');
  }, [ids]);
  return {
    same,
    similar,
    confirmed,
    setConfirmed,
    reason,
    setReason,
    blocked: !!same || (similar.length > 0 && !(confirmed && reason.trim())),
    distinctReason:
      similar.length > 0 && confirmed && checkedKey === key
        ? reason.trim() || undefined
        : undefined,
  };
}

/** 有查重提示时，名称输入框的表单项属性：相同标红，下边距收窄让提示贴着输入框 */
export const nameItemProps = (check: ReturnType<typeof useNameCheck>) => ({
  validateStatus: check.same ? ('error' as const) : undefined,
  style: check.same || check.similar.length ? { marginBottom: 8 } : undefined,
});

/** 查重提示：相同的标红并给去处；相似的逐个列出，确认不是同一个并写说明后才能保存 */
export const NameCheckNotice: React.FC<{
  check: ReturnType<typeof useNameCheck>;
  what: '品牌' | '品类';
  /** 已有同一个时的说明，如「品牌库已有」「同一上级下已有」 */
  sameText: string;
  similarText: string;
  /** 相同时的操作；不传不显示 */
  sameAction?: { label: string; onClick: (item: NameCheckItem) => void };
  /** 相似的每一项右侧的操作；不传不显示 */
  similarAction?: { label: string; onClick: (item: NameCheckItem) => void };
  /** 正在改名（不是新建），提示文字相应变化 */
  renaming?: boolean;
  style?: React.CSSProperties;
}> = ({
  check,
  what,
  sameText,
  similarText,
  sameAction,
  similarAction,
  renaming,
  style,
}) => {
  const { palette } = useAppTheme();
  const { same, similar } = check;
  if (same)
    return (
      <div
        role="alert"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          fontSize: 13,
          color: palette.redInk,
          ...style,
        }}
      >
        <CircleX size={14} style={{ flex: 'none' }} />
        <span style={{ flex: 1, minWidth: 0 }}>
          {sameText}「{same.name}」，{renaming ? '不能重名' : '不能重复新建'}
          {same.status === 0 && '；它已停用，可以启用'}
        </span>
        {sameAction && (
          <Button size="small" onClick={() => sameAction.onClick(same)}>
            {sameAction.label}
          </Button>
        )}
      </div>
    );
  if (!similar.length) return null;
  return (
    <div style={{ display: 'grid', gap: 12, ...style }}>
      <div
        role="status"
        style={{
          border: `1px solid ${palette.hairline}`,
          borderRadius: 8,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '10px 12px',
            background: palette.orangeSoft,
            color: palette.ink,
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <TriangleAlert
            size={14}
            color={palette.orange}
            style={{ flex: 'none' }}
          />
          {similarText}，先确认是不是同一个
        </div>
        {similar.map((s, i) => (
          <div
            key={s.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 12px',
              borderTop: i ? `1px solid ${palette.hairline}` : undefined,
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
                {s.name}
              </div>
              <div style={{ fontSize: 12, color: palette.mute }}>
                {[
                  s.reason,
                  `已有 ${s.productCount} 个商品`,
                  s.status === 0 && '已停用',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </div>
            {similarAction && (
              <Button size="small" onClick={() => similarAction.onClick(s)}>
                {similarAction.label}
              </Button>
            )}
          </div>
        ))}
      </div>
      <Checkbox
        checked={check.confirmed}
        onChange={(e) => check.setConfirmed(e.target.checked)}
      >
        不是同一{what}，仍要{renaming ? '保存' : '新建'}
      </Checkbox>
      {check.confirmed && (
        <div>
          <FieldLabel required>区别说明</FieldLabel>
          <Input
            value={check.reason}
            maxLength={200}
            onChange={(e) => check.setReason(e.target.value)}
            placeholder="写一句两者的区别，会记入操作日志"
            aria-label="区别说明"
          />
        </div>
      )}
    </div>
  );
};
