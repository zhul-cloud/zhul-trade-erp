import { Input, Modal, Select } from 'antd';
import React, { useState } from 'react';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { SHOP_CHANNELS, SupplierPicker } from '@/pages/purchase/components';
import {
  type BusinessUnitInfo,
  PUBLIC_UNIT,
  UnitSelect,
  unitOrPublic,
} from '@/utils/businessUnit';
import { PAYEE } from '../../payables/service';
import type { Row } from './logic';
import type { MonthlyExpense } from './service';

type Info = Pick<
  Row,
  | 'category'
  | 'name'
  | 'businessUnitId'
  | 'payeeType'
  | 'supplierId'
  | 'shopChannel'
  | 'shopName'
  | 'payeeName'
>;

/** 改一行的名称、类别、事业部、收款方；加一行时先填这些 */
export const RowModal: React.FC<{
  /** 正在改的行；只有 category 时为加一行 */
  row: Partial<Row>;
  categories: MonthlyExpense['categories'];
  units: BusinessUnitInfo;
  onClose: () => void;
  onDone: (info: Info) => void;
}> = ({ row, categories, units, onClose, onDone }) => {
  const [name, setName] = useState(row.name ?? '');
  const [category, setCategory] = useState(row.category);
  const [unit, setUnit] = useState(row.businessUnitId ?? PUBLIC_UNIT);
  const [type, setType] = useState<number>(row.payeeType ?? PAYEE.OTHER);
  const [supplierId, setSupplierId] = useState(row.supplierId);
  const [shopChannel, setShopChannel] = useState(row.shopChannel ?? 1);
  const [shopName, setShopName] = useState(row.shopName ?? '');
  const [payee, setPayee] = useState(row.payeeName ?? '');
  const company = type === PAYEE.SUPPLIER || type === PAYEE.FORWARDER;
  const shop = type === PAYEE.SHOP;
  const errs = useFieldErrors({
    category: !category && '请选择费用类别',
    name: !name.trim() && '请填写名称',
    payee: company
      ? !supplierId && '请选择收款方'
      : !(shop ? shopName : payee).trim() && '请填写收款方名称',
  });
  const save = () => {
    if (!errs.validate() || !category) return;
    const channel = SHOP_CHANNELS.find((c) => c.value === shopChannel)?.label;
    onDone({
      category,
      name: name.trim(),
      businessUnitId: unitOrPublic(unit),
      payeeType: type,
      supplierId: company ? supplierId : undefined,
      shopChannel: shop ? shopChannel : undefined,
      shopName: shop ? shopName.trim() : undefined,
      payeeName: shop ? `${channel} · ${shopName.trim()}` : payee.trim(),
    });
  };
  const changeType = (v: number) => {
    setType(v);
    setSupplierId(undefined);
    setPayee('');
  };
  const forwarder = type === PAYEE.FORWARDER;
  return (
    <Modal
      open
      width={520}
      title={row.key ? '修改这一行' : '添加一行'}
      okText="确定"
      onOk={save}
      onCancel={onClose}
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <div>
          <FieldLabel required>名称</FieldLabel>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            status={errs.status('name')}
            maxLength={64}
            placeholder="如 12月份房租"
            aria-label="名称"
          />
          {errs.error('name')}
        </div>
        <div>
          <FieldLabel required>费用类别</FieldLabel>
          <Select
            style={{ width: '100%' }}
            value={category}
            onChange={setCategory}
            status={errs.status('category')}
            placeholder="选择类别"
            aria-label="费用类别"
            options={categories.map((c) => ({ value: c.code, label: c.name }))}
          />
          {errs.error('category')}
        </div>
        {units.enabled && (
          <div>
            <FieldLabel required>所属事业部</FieldLabel>
            <UnitSelect
              info={units}
              allowPublic
              value={unit}
              onChange={setUnit}
              style={{ width: '100%' }}
              aria-label="所属事业部"
            />
          </div>
        )}
        <div>
          <FieldLabel required>收款方</FieldLabel>
          <div style={{ display: 'flex', gap: 8 }}>
            <Select
              style={{ width: 112, flex: 'none' }}
              value={type}
              onChange={changeType}
              aria-label="收款方类型"
              options={[
                { value: PAYEE.OTHER, label: '其他' },
                { value: PAYEE.SUPPLIER, label: '供应商' },
                { value: PAYEE.FORWARDER, label: '货代' },
                { value: PAYEE.SHOP, label: '线上店铺' },
              ]}
            />
            {company ? (
              <SupplierPicker
                key={type}
                forwarder={forwarder}
                placeholder={forwarder ? '搜索货代' : '搜索供应商'}
                aria-label={forwarder ? '货代' : '供应商'}
                value={supplierId}
                label={payee}
                style={{ flex: 1, minWidth: 0 }}
                onChange={(id, n) => {
                  setSupplierId(id);
                  setPayee(n);
                }}
              />
            ) : shop ? (
              <>
                <Select
                  style={{ width: 96, flex: 'none' }}
                  value={shopChannel}
                  onChange={setShopChannel}
                  options={SHOP_CHANNELS}
                  aria-label="店铺平台"
                />
                <Input
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  status={errs.status('payee')}
                  maxLength={100}
                  placeholder="店铺名称"
                  aria-label="店铺名称"
                />
              </>
            ) : (
              <Input
                value={payee}
                onChange={(e) => setPayee(e.target.value)}
                status={errs.status('payee')}
                maxLength={128}
                placeholder="如 房东"
                aria-label="收款方名称"
              />
            )}
          </div>
          {errs.error('payee')}
        </div>
      </div>
    </Modal>
  );
};
