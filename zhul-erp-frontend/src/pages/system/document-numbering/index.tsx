import { useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Input, Table } from 'antd';
import dayjs from 'dayjs';
import { ListOrdered } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { PageHeader } from '@/components/ListLayout';
import { SettingEdit } from '@/components/SettingEdit';
import { Card, Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { attrTone } from '@/theme/palette';
import { prefixApi, readBizError } from './service';

const PREFIX_RULE = /^[A-Z]{2,4}$/;

interface RuleRow {
  name: string;
  code: string;
  external: boolean;
  example?: string;
}

/** 编号规则：前缀 + 类型代码 + 年月日 + 当日流水；只有对外单据带前缀 */
const RULES = (prefix: string, today: string): RuleRow[] => [
  {
    name: '报价单',
    code: 'QT',
    external: true,
    example: `${prefix}QT${today}001`,
  },
  { name: 'PI', code: 'PI', external: true, example: `${prefix}PI${today}001` },
  { name: '销售订单', code: 'SO', external: false, example: `SO${today}001` },
  { name: '询盘单', code: 'IQ', external: false, example: `IQ${today}001` },
  {
    name: '采购订单、CI / PL、借贷项通知单、运费账单',
    code: 'PO · CI · PL · DN · CN · ST',
    external: true,
  },
];

/** 业务设置 → 编号规则：对外单据的编号前缀与编号规则；修改需要「编辑编号规则」 */
const DocumentNumberingPage: React.FC = () => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const access = useAccess() as Record<string, boolean>;
  const editable = !!access['system:document-numbering:edit'];
  const [saved, setSaved] = useState<string>();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string>();

  const load = useCallback(() => {
    setError(undefined);
    prefixApi
      .get()
      .then((r) => {
        setSaved(r.prefix);
        setValue(r.prefix);
      })
      .catch((e) => setError(readBizError(e).message));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const v = value.trim();
  const invalid = v !== '' && !PREFIX_RULE.test(v);
  const shown = invalid ? (saved ?? '') : v;
  const today = dayjs().format('YYYYMMDD');

  const save = async () => {
    try {
      const r = await prefixApi.save(v);
      setSaved(r.prefix);
      setValue(r.prefix);
      message.success(
        r.prefix ? `单据前缀已改为 ${r.prefix}` : '已去掉单据前缀',
      );
      return true;
    } catch (e) {
      message.error(readBizError(e).message);
      return false;
    }
  };

  const columns: TableColumnsType<RuleRow> = [
    { title: '单据', dataIndex: 'name' },
    { title: '类型代码', dataIndex: 'code', width: 200 },
    {
      title: '带前缀',
      dataIndex: 'external',
      width: 100,
      render: (x: boolean) => (
        <Pill tone={x ? attrTone(0) : 'gray'}>{x ? '是' : '否'}</Pill>
      ),
    },
    {
      title: '示例',
      dataIndex: 'example',
      width: 220,
      render: (x?: string) =>
        x ? (
          <span style={{ fontVariantNumeric: 'tabular-nums' }}>{x}</span>
        ) : (
          <span style={{ color: palette.mute }}>随各模块上线</span>
        ),
    },
  ];

  const sectionTitle = (icon: React.ReactNode, text: string) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ color: palette.link }}>{icon}</span>
      <b style={{ color: palette.ink }}>{text}</b>
    </div>
  );

  return (
    <div>
      <PageHeader
        help="对外单据的编号前缀与编号规则。前缀只加在对外单据：报价单、PI、CI、PL、采购订单、借项 / 贷项通知单、运费账单；询盘、销售订单、发货批次等内部单据不加。修改前缀只影响之后新建的单据。"
        // 单据前缀是低频单值设置：页头只读显示，点「修改」在浮层里改（不常驻一张输入卡，2026-12-04 用户指出）
        summary={
          error
            ? undefined
            : [
                {
                  key: 'prefix',
                  label: '单据前缀',
                  value: saved === undefined ? undefined : saved || '未设置',
                  sub: editable && saved !== undefined && (
                    <SettingEdit
                      title="修改单据前缀"
                      onOpen={() => setValue(saved)}
                      saveDisabled={invalid || v === saved}
                      onSave={save}
                      hint={
                        invalid ? (
                          <span style={{ color: palette.redInk }}>
                            单据前缀只能是 2–4 位大写字母
                          </span>
                        ) : (
                          <>
                            2–4
                            位大写字母，可以留空，不含连字符等符号（有些客户系统不支持）。
                            <div style={{ marginTop: 4 }}>
                              报价单将编号为{' '}
                              <span
                                style={{
                                  color: palette.ink,
                                  fontVariantNumeric: 'tabular-nums',
                                }}
                              >
                                {shown}QT{today}001
                              </span>
                            </div>
                          </>
                        )
                      }
                    >
                      <Input
                        value={value}
                        maxLength={4}
                        placeholder="如 FW，可留空"
                        status={invalid ? 'error' : undefined}
                        onChange={(e) => setValue(e.target.value.toUpperCase())}
                        aria-label="单据前缀"
                        autoFocus
                      />
                    </SettingEdit>
                  ),
                },
              ]
        }
      />
      {error ? (
        // 加载失败：原因加重试，同汇率设置、单据模板（UI-139 C6）
        <ErrorHint page message={error} onRetry={load} />
      ) : (
        <Card style={{ padding: 20 }}>
          <div style={{ marginBottom: 14 }}>
            {sectionTitle(<ListOrdered size="1em" />, '编号规则')}
          </div>
          <Table<RuleRow>
            rowKey="name"
            size="middle"
            columns={columns}
            dataSource={RULES(saved ?? '', today)}
            pagination={false}
          />
          <div style={{ fontSize: 12, color: palette.mute, marginTop: 12 }}>
            前缀 + 类型代码 + 年月日 + 当日 3 位流水（超过 999 自动变 4
            位）；同一发货批次的 CI 与 PL 共用编号主体。
          </div>
        </Card>
      )}
    </div>
  );
};

export default DocumentNumberingPage;
