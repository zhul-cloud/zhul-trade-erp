import type { SelectProps } from 'antd';
import { type Forwarder, HANDOVER } from './service';

/**
 * 货代下拉的选项（spec logistics/forwarder「选择货代的范围与顺序」）：有客户指定货代时分「客户指定」「公司货代」两组，
 * 上门取件的标出；传 currentId 时当前货代置灰并标「当前」（改货代用，openspec feedback-1211）
 */
export const forwarderSelectOptions = (
  forwarders: Forwarder[],
  currentId?: number,
): SelectProps['options'] => {
  const option = (f: Forwarder) => {
    const notes = [
      f.customerOwned && f.handoverMode === HANDOVER.PICKUP ? '上门取件' : '',
      f.id === currentId ? '当前' : '',
    ].filter(Boolean);
    return {
      value: f.id,
      label: notes.length ? `${f.name}（${notes.join(' · ')}）` : f.name,
      disabled: f.id === currentId,
    };
  };
  if (!forwarders.some((f) => f.customerOwned)) return forwarders.map(option);
  return [
    {
      label: '客户指定',
      options: forwarders.filter((f) => f.customerOwned).map(option),
    },
    {
      label: '公司货代',
      options: forwarders.filter((f) => !f.customerOwned).map(option),
    },
  ];
};
