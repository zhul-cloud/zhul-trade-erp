import { Select } from 'antd';
import React, { useEffect, useState } from 'react';
import {
  BankAccountLabel,
  bankAccountText,
} from '@/components/BankAccountLabel';
import FieldLabel from '@/components/FieldLabel';
import { type BankOption, bankOptionsApi } from '@/pages/sales/service';

/**
 * 退款账户：钱从哪个公司账户退出，用于生成客户退款凭证（openspec finance-vouchers-cash，原型 V10）。
 * 登记退款、余额转给客户、退回多收共用；列出全部启用的公司账户（对公、对私、钱包）。
 */
const RefundAccountSelect: React.FC<{
  value?: number;
  onChange: (id?: number) => void;
  status?: 'error';
  error?: React.ReactNode;
}> = ({ value, onChange, status, error }) => {
  const [banks, setBanks] = useState<BankOption[]>([]);
  useEffect(() => {
    let stale = false;
    bankOptionsApi
      .options()
      .then((list) => {
        if (!stale) setBanks(list.filter((b) => b.enabled));
      })
      .catch(() => {
        if (!stale) setBanks([]);
      });
    return () => {
      stale = true;
    };
  }, []);
  return (
    <div>
      <FieldLabel required>退款账户</FieldLabel>
      <Select
        showSearch={{ optionFilterProp: 'title' }}
        status={status}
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
        notFoundContent="没有启用的公司账户，请先在「收款账户」里添加"
      />
      {error}
    </div>
  );
};

export default RefundAccountSelect;
