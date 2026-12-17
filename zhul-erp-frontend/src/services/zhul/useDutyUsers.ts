import { useEffect, useState } from 'react';
import { getUserOptions, type UserDuty } from './users';

export interface DutyOption {
  value: number;
  label: string;
}

/**
 * 业务员、采购员下拉的选项（openspec feedback-1217）：
 * 列表筛选传 `history`，指派、新建只列启用的人。
 */
export const useDutyUsers = (duty: UserDuty, history = false) => {
  const [users, setUsers] = useState<DutyOption[]>([]);
  useEffect(() => {
    getUserOptions(history ? { duty, history } : { duty, status: 1 })
      .then((res) =>
        setUsers(res.map((u) => ({ value: u.id, label: u.name }))),
      )
      .catch(() => setUsers([]));
  }, [duty, history]);
  return users;
};

/** 已指派的人不在名单里时（换了角色、停用），把他补进选项，避免下拉显示成数字 */
export const withCurrent = (
  options: DutyOption[],
  id?: number | null,
  name?: string | null,
): DutyOption[] =>
  id == null || !name || options.some((o) => o.value === id)
    ? options
    : [...options, { value: id, label: name }];
