import { Alert, Button, Radio, Select } from 'antd';
import { UserCheck, UserPlus, Users } from 'lucide-react';
import React, { useState } from 'react';
import { useCountries } from '@/pages/product/components/useCountries';
import { searchCustomers } from '@/services/zhul/masterdata';
import { useAppTheme } from '@/theme/AppTheme';
import { choiceCard } from '@/theme/selection';
import { useLatestRequest } from '@/utils/liveRequests';
import { MATCH_NEW, MATCH_SUSPECT } from './constants';
import type { Candidate, LeadMatch } from './service';

/** 线索归到哪个客户：new 新客户；Candidate 已有客户；undefined 疑似重复还没选 */
export type Choice = 'new' | Candidate | undefined;

type SearchedCustomer = Awaited<ReturnType<typeof searchCustomers>>[number] & {
  ownerId?: number;
  ownerName?: string;
  inPool?: boolean;
};

const NEW = 0;
/** 查过其中一项，查重结果才可靠 */
const CONTACTS = ['邮箱', 'WhatsApp', '电话'];

const CustomerChoice: React.FC<{
  match: LeadMatch;
  choice: Choice;
  onChange: (choice: Choice) => void;
}> = ({ match, choice, onChange }) => {
  const { palette } = useAppTheme();
  const { zhOf } = useCountries();
  const [picking, setPicking] = useState(false);
  const [found, setFound] = useState<SearchedCustomer[]>([]);
  const [searchError, setSearchError] = useState(false);
  const latest = useLatestRequest();

  const search = async (keyword = '') => {
    const current = latest();
    try {
      const list = await searchCustomers(keyword);
      if (!current()) return;
      setFound(list);
      setSearchError(false);
    } catch {
      if (current()) setSearchError(true);
    }
  };
  const open = () => {
    setPicking(true);
    search();
  };
  const pick = (id: number) => {
    const c = found.find((x) => x.id === id);
    if (!c) return;
    setPicking(false);
    onChange({
      customerId: c.id,
      name: c.displayName || c.name,
      contactName: c.contactName,
      country: c.country,
      email: c.contactEmail,
      phone: c.contactPhone,
      inPool: !!c.inPool,
      ownerId: c.ownerId || undefined,
      ownerName: c.ownerName,
      basis: ['手工选择'],
    });
  };

  if (picking)
    return (
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <Select<number>
          autoFocus
          defaultOpen
          showSearch={{ filterOption: false, onSearch: search }}
          style={{ flex: 1, minWidth: 0 }}
          placeholder="客户名称、联系人"
          aria-label="选择已有客户"
          notFoundContent={
            searchError ? '没有取到客户，请重新输入' : '没有找到客户'
          }
          options={found.map((c) => ({
            value: c.id,
            label: [c.displayName || c.name, zhOf(c.country), c.ownerName]
              .filter(Boolean)
              .join(' · '),
          }))}
          onChange={pick}
        />
        <Button onClick={() => setPicking(false)}>取消</Button>
      </div>
    );

  const small: React.CSSProperties = { fontSize: 12, color: palette.sub };
  const lastInquiry = (c: Candidate) =>
    c.lastInquiryDate ? `上次询盘 ${c.lastInquiryDate}` : '';
  const join = (...parts: (string | undefined)[]) =>
    parts.filter(Boolean).join(' · ');

  if (match.type === MATCH_SUSPECT) {
    const listed = match.candidates;
    const value =
      choice === 'new' ? NEW : choice ? choice.customerId : undefined;
    // 手工选了候选以外的客户，也列出来
    const cards =
      choice && choice !== 'new' && !listed.some((c) => c.customerId === value)
        ? [choice, ...listed]
        : listed;
    const card = (on: boolean): React.CSSProperties => ({
      margin: 0,
      padding: '12px 14px',
      borderRadius: 10,
      width: '100%',
      ...choiceCard(palette, on, { bg: palette.inset }),
    });
    return (
      <div style={{ marginBottom: 16 }}>
        <div
          id="lead-same-customer"
          style={{ marginBottom: 12, fontSize: 13, color: palette.sub }}
        >
          是不是同一个客户？
        </div>
        <Radio.Group
          aria-labelledby="lead-same-customer"
          value={value}
          onChange={(e) =>
            onChange(
              e.target.value === NEW
                ? 'new'
                : cards.find((c) => c.customerId === e.target.value),
            )
          }
          style={{ display: 'grid', gap: 12, width: '100%' }}
        >
          {cards.map((c) => (
            <div key={c.customerId} style={{ position: 'relative' }}>
              <Radio value={c.customerId} style={card(value === c.customerId)}>
                <span
                  style={{
                    display: 'block',
                    paddingInlineEnd: 48,
                    overflowWrap: 'anywhere',
                  }}
                >
                  <b style={{ color: palette.ink }}>{c.name}</b>
                  <span style={{ ...small, display: 'block' }}>
                    {join(c.contactName, zhOf(c.country), c.email, c.phone)}
                  </span>
                  <span style={{ ...small, display: 'block' }}>
                    {join(
                      ...c.basis,
                      c.inPool ? '公海客户' : `负责人 ${c.ownerName ?? '无'}`,
                      lastInquiry(c) || '没有询盘',
                    )}
                  </span>
                </span>
              </Radio>
              <a
                className="zhul-link"
                href={`/customer/list/${c.customerId}`}
                target="_blank"
                rel="noreferrer"
                aria-label={`打开 ${c.name}`}
                // Radio.Group 把字号设为 0，这里要写明
                style={{
                  position: 'absolute',
                  insetInlineEnd: 14,
                  top: 12,
                  fontSize: 13,
                }}
              >
                打开
              </a>
            </div>
          ))}
          <Radio value={NEW} style={card(value === NEW)}>
            <b style={{ color: palette.ink }}>都不是，按新客户处理</b>
          </Radio>
        </Radio.Group>
      </div>
    );
  }

  const existing = choice && choice !== 'new' ? choice : undefined;
  const hasContact = match.checked.some((c) => CONTACTS.includes(c));
  const reason = existing
    ? join(
        existing.inPool ? '公海客户' : '已有客户',
        ...existing.basis,
        lastInquiry(existing),
      )
    : match.checked.length === 0
      ? '还没有可以查重的客户信息'
      : hasContact
        ? `按${match.checked.join('、')}查过，没有相同的`
        : `只按${match.checked.join('、')}查过，没有相同的；没有联系方式，可能查不出重复`;
  const Icon = !existing ? UserPlus : existing.inPool ? Users : UserCheck;
  return (
    <div style={{ marginBottom: 16 }}>
      <div
        role="status"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '12px 14px',
          borderRadius: 10,
          background: palette.inset,
        }}
      >
        <Icon size={20} style={{ flex: 'none', color: palette.mute }} />
        <div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
          <b style={{ color: palette.ink }}>{existing?.name ?? '新客户'}</b>
          <div style={small}>{reason}</div>
        </div>
        {/* 系统按联系方式认出的客户不能当新客户建（查重会拦），只有手工选的可以撤回 */}
        {existing && match.type === MATCH_NEW && (
          <button
            type="button"
            className="zhul-link"
            onClick={() => onChange('new')}
          >
            按新客户处理
          </button>
        )}
        <button type="button" className="zhul-link" onClick={open}>
          {existing ? '更换客户' : '选择已有客户'}
        </button>
      </div>
    </div>
  );
};

/** 确认时发现客户已存在：没有建任何单据，可以改用这个客户 */
export const DuplicateAlert: React.FC<{
  message: string;
  onUse?: () => void;
}> = ({ message, onUse }) => (
  <Alert
    type="warning"
    showIcon
    style={{ marginBottom: 16 }}
    title={`${message}，没有建单`}
    action={
      onUse && (
        <Button size="small" onClick={onUse}>
          改用这个客户
        </Button>
      )
    }
  />
);

export default CustomerChoice;
