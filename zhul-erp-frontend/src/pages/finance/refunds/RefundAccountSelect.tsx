import { Button, Select } from 'antd';
import React, { useCallback, useEffect, useState } from 'react';
import {
  BankAccountLabel,
  bankAccountText,
} from '@/components/BankAccountLabel';
import FieldLabel from '@/components/FieldLabel';
import { type BankOption, bankOptionsApi } from '@/pages/sales/service';
import { canPay, currenciesOf } from '@/utils/fundAccount';

/**
 * 退款账户：钱从哪个资金账户退出，用于生成客户退款凭证与资金流水（openspec finance-vouchers-cash、fund-accounts）。
 * 登记退款、余额转给客户、退回多收共用；列出全部用于付款的启用账户（平台、个人、公司）。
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
      .options()
      .then((list) => {
        if (!stale) setBanks(list.filter(canPay));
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
        placeholder="钱从哪个账户退出"
        options={banks.map((b) => ({
          value: b.id,
          title: bankAccountText(b, { name: true }),
          label: (
            <BankAccountLabel
              account={b}
              name
              hint={currenciesOf(b).join(' · ')}
            />
          ),
        }))}
        notFoundContent={
          loading ? (
            '加载中…'
          ) : failed ? (
            <span>
              资金账户加载失败
              <Button type="link" size="small" onClick={load}>
                重试
              </Button>
            </span>
          ) : (
            '没有用于付款的资金账户，请先在「资金账户」里添加'
          )
        }
      />
      {error}
    </div>
  );
};

export default RefundAccountSelect;
