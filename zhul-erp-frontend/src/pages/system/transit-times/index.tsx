import { useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  App,
  AutoComplete,
  Button,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
} from 'antd';
import { Clock, Pencil, Plus, Trash2 } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { tableEmpty } from '@/components/EmptyState';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { DEFAULT_PROVINCE, ProvinceSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
} from '@/components/ListLayout';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { Card } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { auditColumns } from '@/pages/purchase/components';
import { CARRIERS } from '@/pages/purchase/shipments/ShipmentDrawer';
import {
  readBizError,
  type TransitTime,
  transitApi,
} from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { usePagination } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';

type Editing = Partial<TransitTime> & { open: true };

const TransitTimes: React.FC = () => {
  const pager = usePagination(20);
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const access = useAccess();
  const canEdit = !!access['system:transit-time:edit'];
  const [carrier, setCarrier] = useState<string>();
  /** 省份筛选：DEFAULT_PROVINCE 表示只看「默认（不分省份）」的规则 */
  const [province, setProvince] = useState<string>();
  const [query, setQuery] = useState<{ carrier?: string; province?: string }>(
    {},
  );
  /** 用过的快递公司：常用清单加上出现过的，不随当前查询结果变少（选了中通后还能换 EMS） */
  const [seenCarriers, setSeenCarriers] = useState<string[]>([]);
  const [rows, setRows] = useState<TransitTime[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [defaultDays, setDefaultDays] = useState<number | null>(null);
  const [savedDays, setSavedDays] = useState<number>();
  const [editing, setEditing] = useState<Editing>();

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const onlyDefault = query.province === DEFAULT_PROVINCE;
      // 接口按省份模糊匹配、不能筛空省份：只看默认规则时取全部再在本页过滤（规则只有几十条，不分页）
      const list = await transitApi.list(
        onlyDefault ? { carrier: query.carrier } : query,
      );
      setRows(onlyDefault ? list.filter((r) => !r.originProvince) : list);
      setSeenCarriers((old) => [
        ...new Set([...old, ...list.map((r) => r.carrier)]),
      ]);
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [query]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    transitApi
      .defaultDays()
      .then((d) => {
        setDefaultDays(d);
        setSavedDays(d);
      })
      .catch(() => setSavedDays(undefined));
  }, []);

  const carriers = [
    ...new Set([...CARRIERS.map((c) => c.value), ...seenCarriers]),
  ];

  const confirmDanger = useConfirmDanger();
  const columns: TableColumnsType<TransitTime> = [
    {
      fixed: 'left',
      title: '快递公司',
      dataIndex: 'carrier',
      width: 140,
      render: (v: string) => <b style={{ color: palette.ink }}>{v}</b>,
    },
    {
      title: '发货省份',
      dataIndex: 'originProvince',
      width: 140,
      render: (v: string) =>
        v || <span style={{ color: palette.mute }}>默认</span>,
    },
    {
      title: '运输天数',
      dataIndex: 'days',
      width: 110,
      render: (v: number) => <b style={{ color: palette.ink }}>{v} 天</b>,
    },
    {
      title: '备注',
      dataIndex: 'remark',
      width: 240,
      render: (v?: string) =>
        v || <span style={{ color: palette.mute }}>—</span>,
    },
    ...auditColumns<TransitTime>(),
    {
      title: '操作',
      key: 'actions',
      fixed: 'right',
      // 编辑放行内，删除收进「更多」（ui-redesign S6）
      width: rowActionsWidth(2),
      render: (_, r) => (
        <RowActions
          inline={[
            canEdit && {
              key: 'edit',
              label: '编辑',
              icon: <Pencil size={18} />,
              onClick: () => setEditing({ ...r, open: true }),
            },
          ]}
          more={[
            canEdit && {
              key: 'delete',
              label: '删除',
              icon: <Trash2 size={16} />,
              danger: true,
            },
          ]}
          onMore={() =>
            confirmDanger({
              title: `删除「${r.carrier} · ${r.originProvince || '默认'}」？`,
              content: '删除后按快递公司默认或默认运输天数估算。',
              onOk: async () => {
                try {
                  await transitApi.remove(r.id);
                  message.success('已删除');
                  load();
                } catch (e) {
                  message.error(readBizError(e).message);
                }
              },
            })
          }
        />
      ),
    },
  ];
  const columnsSet = useColumnSettings('system-transit-times', columns);

  return (
    <div>
      <PageHeader
        help={
          <>
            货从供应商所在省份发到福州仓库要几天；登记发货时按这里估算预计到货日期。
            <div style={{ marginTop: 4 }}>
              估算顺序：① 快递公司 + 发货省份 → ② 快递公司默认 → ③
              默认运输天数。发货省份取供应商资料的「地区」；线上店铺没有地址，按快递公司默认。
            </div>
          </>
        }
        extra={
          canEdit && (
            <Button
              type="primary"
              icon={<Plus size="1em" />}
              onClick={() => setEditing({ open: true, days: 3 })}
            >
              新增规则
            </Button>
          )
        }
      />
      {/* 列表页骨架（UI-117）：设置卡 → 搜索区 → 主卡；估算顺序的长说明收进页头帮助 */}
      <div style={{ maxWidth: 560, marginBottom: 16 }}>
        <Card style={{ padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Clock size="1em" style={{ color: palette.link }} />
            <b style={{ color: palette.ink }}>默认运输天数</b>
            <span style={{ flex: 1 }} />
            {/* 单个值 + 保存：拼成一组，和编号规则的「前缀 + 保存」写法一致，按钮跟输入框同高 */}
            <Space.Compact>
              <InputNumber
                min={1}
                max={30}
                precision={0}
                value={defaultDays}
                disabled={!canEdit}
                onChange={setDefaultDays}
                suffix="天"
                style={{ width: 110 }}
                aria-label="默认运输天数"
              />
              {canEdit && (
                <Button
                  disabled={!defaultDays || defaultDays === savedDays}
                  onClick={async () => {
                    if (!defaultDays) return;
                    try {
                      setSavedDays(
                        await transitApi.setDefaultDays(defaultDays),
                      );
                      message.success('已保存');
                    } catch (e) {
                      message.error(readBizError(e).message);
                    }
                  }}
                >
                  保存
                </Button>
              )}
            </Space.Compact>
          </div>
          <div style={{ fontSize: 12, color: palette.mute, marginTop: 8 }}>
            快递公司没有任何规则、或发货单没填快递公司时使用
          </div>
        </Card>
      </div>
      <FilterCard
        onSearch={() => setQuery({ carrier, province })}
        onReset={() => {
          setCarrier(undefined);
          setProvince(undefined);
          setQuery({});
        }}
      >
        <FilterField label="快递公司">
          <Select
            allowClear
            placeholder="全部"
            value={carrier}
            onChange={setCarrier}
            options={carriers.map((c) => ({ value: c, label: c }))}
            aria-label="快递公司"
          />
        </FilterField>
        <FilterField label="发货省份">
          <ProvinceSelect
            withDefault
            value={province}
            onChange={setProvince}
            aria-label="发货省份"
          />
        </FilterField>
      </FilterCard>
      <MainCard
        count={error ? undefined : rows.length}
        loading={loading}
        settings={columnsSet.settings}
      >
        {error ? (
          <ErrorHint message={error} onRetry={load} />
        ) : (
          <Table<TransitTime>
            rowKey="id"
            columns={columnsSet.columns}
            dataSource={rows}
            loading={loading}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            pagination={pager}
            locale={{
              emptyText: tableEmpty('没有规则；估算时按默认运输天数', loading),
            }}
          />
        )}
      </MainCard>
      <RuleModal
        value={editing}
        onClose={() => setEditing(undefined)}
        onSaved={() => {
          setEditing(undefined);
          load();
        }}
      />
    </div>
  );
};

const RuleModal: React.FC<{
  value?: Editing;
  onClose: () => void;
  onSaved: () => void;
}> = ({ value, onClose, onSaved }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [carrier, setCarrier] = useState('');
  const [province, setProvince] = useState('');
  const [days, setDays] = useState<number | null>(3);
  const [remark, setRemark] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!value) return;
    setCarrier(value.carrier ?? '');
    setProvince(value.originProvince ?? '');
    setDays(value.days ?? 3);
    setRemark(value.remark ?? '');
  }, [value]);
  const errs = useFieldErrors(
    {
      carrier: !carrier.trim() && '请填写快递公司',
      days: !days && '请填写运输天数',
    },
    value,
  );
  if (!value) return null;
  const label = (text: string, required?: boolean) => (
    <FieldLabel required={required}>{text}</FieldLabel>
  );
  return (
    <Modal
      open
      title={value.id ? '编辑快递时效' : '新增快递时效'}
      okText="保存"
      confirmLoading={busy}
      onCancel={onClose}
      onOk={async () => {
        if (!errs.validate() || !days) return;
        setBusy(true);
        const body = {
          carrier: carrier.trim(),
          originProvince: province.trim(),
          days,
          remark: remark.trim(),
        };
        try {
          if (value.id) await transitApi.update(value.id, body);
          else await transitApi.create(body);
          message.success('已保存');
          onSaved();
        } catch (e) {
          message.error(readBizError(e).message);
        } finally {
          setBusy(false);
        }
      }}
      destroyOnHidden
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 12,
        }}
      >
        <div>
          {label('快递公司', true)}
          <AutoComplete
            status={errs.status('carrier')}
            value={carrier}
            options={CARRIERS}
            onChange={setCarrier}
            style={{ width: '100%' }}
            placeholder="如 顺丰"
            aria-label="快递公司"
          />
          {errs.error('carrier')}
        </div>
        <div>
          {label('发货省份')}
          {/* 从 34 个省级行政区里选，不再手打（「新彊」这类错字会生成一条匹配不到的规则）；不选就是默认天数 */}
          <ProvinceSelect
            value={province}
            onChange={(v) => setProvince(v ?? '')}
            placeholder="默认（不分省份）"
            aria-label="发货省份"
          />
        </div>
        <div>
          {label('运输天数', true)}
          <InputNumber
            status={errs.status('days')}
            min={1}
            max={30}
            precision={0}
            value={days}
            onChange={setDays}
            suffix="天"
            style={{ width: '100%' }}
            aria-label="运输天数"
          />
          {errs.error('days')}
        </div>
        <div>
          {label('备注')}
          <Input
            value={remark}
            maxLength={100}
            onChange={(e) => setRemark(e.target.value)}
            placeholder="如 偏远、省内次日达"
            aria-label="备注"
          />
        </div>
      </div>
      <div style={{ fontSize: 12, color: palette.mute, marginTop: 12 }}>
        不选省份就是这家快递的默认天数；同一快递公司同一省份只能有一条。
      </div>
    </Modal>
  );
};

export default TransitTimes;
