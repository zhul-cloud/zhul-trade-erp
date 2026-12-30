import { history } from '@umijs/max';
import { App, Input } from 'antd';
import { Search } from 'lucide-react';
import React, { useState } from 'react';
import { Pill } from '@/pages/inquiry/shared/components';
import { readBizError } from '@/pages/sales/service';
import { orderProfitPath, profitApi } from './service';

/** 最终：成本已确定、外币收款都已结汇、差异单都已确认；否则暂估（spec finance/order-profit） */
export const ProfitStatusPill: React.FC<{ finished: boolean }> = ({
  finished,
}) =>
  finished ? <Pill tone="green">最终</Pill> : <Pill tone="orange">暂估</Pill>;

/** 输入完整销售单号，打开这一单的利润 */
export const OrderProfitSearch: React.FC = () => {
  const { message } = App.useApp();
  const [value, setValue] = useState('');
  const [searching, setSearching] = useState(false);
  const open = async () => {
    const soNo = value.trim();
    if (!soNo || searching) return;
    setSearching(true);
    try {
      const p = await profitApi.orderByNo(soNo);
      setValue('');
      history.push(orderProfitPath(p.soId));
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSearching(false);
    }
  };
  return (
    <Input
      allowClear
      prefix={<Search size="1em" />}
      placeholder="输入销售单号，查一单利润"
      aria-label="销售单号"
      style={{ width: 260 }}
      value={value}
      disabled={searching}
      onChange={(e) => setValue(e.target.value)}
      onPressEnter={open}
    />
  );
};
