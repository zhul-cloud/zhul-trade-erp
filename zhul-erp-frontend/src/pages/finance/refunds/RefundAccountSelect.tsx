import { Button, Select } from 'antd';
import React, { useCallback, useEffect, useState } from 'react';
import {
  BankAccountLabel,
  bankAccountText,
} from '@/components/BankAccountLabel';
import FieldLabel from '@/components/FieldLabel';
import { type BankOption, bankOptionsApi } from '@/pages/sales/service';

/**
 * 退款账户：钱从哪个公司账户退出，用于生成客户退款凭证（openspec finance-vouchers-cash，原型 V10）。
 * 登记退款、余额转给客户、退回多收共用；列出全部启用的公司账户（对公、对私、钱包、平台）。
 */
const RefundAccountSelect: React.FC<{
  value?: number;
  onChange: (id?: number) => void;
  status?: 'error';
  error?: React.ReactNode;
}> = ({ value, onChange, status, error }) => {
  const [banks, setBanks] = useState<BankOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    let stale = false;
    setLoading(true);
    setFailed(false);
    bankOptionsApi
      .options(true)
      .then((list) => {
        if (!stale) setBanks(list.filter((b) => b.enabled));
      })
      .catch(() => {
        if (!stale) setFailed(true);
      })
      .finally(() => {
        if (!stale) setLoading(false);
      });
    return () => {
      stale = true;
    };
  }, []);
  useEffect(load, [load]);
  return (
    <div>
      <FieldLabel required>退款账户</FieldLabel>
      <Select
        showSearch={{ optionFilterProp: 'title' }}
        status={status}
        loading={loading}
        style={{ width: '100%' }}
        value={value}
        onChange={onChange}
        aria-label="退款账户"
        placeholder="钱从哪个公司账户退出"
        options={banks.map((b) => ({
          value: b.id,
          title: bankAccountText(b, { currency: true, name: true }),
          label: <BankAccountLabel account={b} currency name />,
        }))}
        notFoundContent={
          loading ? (
            '加载中…'
          ) : failed ? (
            <span>
              公司账户加载失败
              <Button type="link" size="small" onClick={load}>
                重试
              </Button>
            </span>
          ) : (
            '没有启用的公司账户，请先在「收款账户」里添加'
          )
        }
      />
      {error}
    </div>
  );
};

export default RefundAccountSelect;
