import { Link, useParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Alert, Button, Skeleton, Table } from 'antd';
import React, { useCallback, useEffect, useState } from 'react';
import { Callout } from '@/components/Callout';
import DocModelCell, {
  docModelColumn,
} from '@/components/DocFields/DocModelCell';
import {
  DocColumns,
  DocLogCard,
  InfoGrid,
  RelatedDocsCard,
  SectionTitle,
} from '@/components/DocFields/DocPage';
import SourceNos from '@/components/DocFields/SourceNos';
import { DocFilesCard } from '@/components/DocFiles';
import Formula from '@/components/Formula';
import { PageHeader } from '@/components/ListLayout';
import { useOnReactivate, usePageTitle } from '@/components/PageTabs/hooks';
import { fillWidth } from '@/components/TableColumns';
import { Card, Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { relatedRows } from '@/pages/warehouse/components';
import { BatchLink } from '@/pages/warehouse/inventoryParts';
import { docHref } from '@/pages/warehouse/inventoryService';
import { readBizError } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { useDeltaColor } from '@/theme/delta';
import { formatDateTime } from '@/utils/format';
import { tableScrollX } from '@/utils/tableScroll';
import {
  AdjustStatusPill,
  ConfirmAdjustModal,
  SignedMoney,
  useAdjustFormula,
} from '../costingParts';
import {
  CA_CANCELLED,
  CA_EFFECTIVE,
  CA_PENDING,
  type CostAdjust,
  type CostAdjustBatch,
  type CostAdjustPart,
  costAdjustApi,
} from '../costingService';

const PART_TONE: Record<number, 'accent' | 'green' | 'orange'> = {
  1: 'accent',
  2: 'green',
  3: 'orange',
};

/** 单位成本按 6 位核对：调整差额常不到 0.01，两位会显示成 0.00 */
const unitFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 6,
  maximumFractionDigits: 6,
});
const unit = (v?: number) => (v == null ? '—' : unitFormat.format(v));

/** 单位成本的变化量：+3.000000 / -1.500000；没变化「—」 */
const UnitDiff: React.FC<{ value?: number }> = ({ value }) => {
  const { palette } = useAppTheme();
  // 按个人涨跌色设置着色，与 SignedMoney 一致（D65）
  const { of: deltaOf } = useDeltaColor();
  const v = Number(value ?? 0);
  if (v === 0) return <span style={{ color: palette.mute }}>—</span>;
  return (
    <span style={{ color: deltaOf(v) }}>
      {v > 0 ? '+' : '-'}
      {unit(Math.abs(v))}
    </span>
  );
};

/** 成本调整单详情（spec finance/inventory-cost「成本调整页」，原型 C2）：按批次展开在库、已出运、其他出库各调了多少 */
const CostAdjustDetail: React.FC = () => {
  const id = Number(useParams<{ id: string }>().id);
  const { palette } = useAppTheme();
  const formula = useAdjustFormula();
  const [confirming, setConfirming] = useState(false);
  const [r, setR] = useState<CostAdjust>();
  const [error, setError] = useState<string>();
  usePageTitle(r ? `成本调整单 ${r.adjustNo}` : undefined, r?.adjustNo);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      setR(await costAdjustApi.detail(id));
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  // 从其他页面返回时重新取数（audit UI-055）
  useOnReactivate(load);

  if (error) return <ErrorHint page message={error} onRetry={load} />;
  if (!r) return <Skeleton active paragraph={{ rows: 12 }} />;

  const sourceHref = docHref(r.sourceDocType, r.sourceDocId);

  // 明细在左栏（1366 下宽约 664），不横向滚动（D77，UI-139 C10）：批次并到型号下面，原、新单位成本合成一列，
  // 四项单位差额只列有变化的，数量并到调整金额下面；原来 10 列合计 1170 宽，「新单位成本」被截断
  const DIFF_PARTS = [
    ['货款', 'diffGoods'],
    ['开票', 'diffInvoice'],
    ['采购费用', 'diffFee'],
    ['质量索赔', 'diffClaim'],
  ] as const;
  const batchColumns: TableColumnsType<CostAdjustBatch> = [
    docModelColumn<CostAdjustBatch>((x) => x, {
      title: '型号 · 批次',
      dataIndex: 'model',
      width: 240,
      render: (_, x) => (
        <DocModelCell model={x.model} brand={x.brand}>
          <span style={{ fontSize: 12 }}>
            <BatchLink batchNo={x.batchNo} />
          </span>
        </DocModelCell>
      ),
    }),
    {
      title: '单位成本（新 · 原）',
      align: 'right' as const,
      dataIndex: 'newUnitCost',
      width: 140,
      render: (v: number, x) => (
        <div>
          <b>{unit(v)}</b>
          <div style={{ fontSize: 12, color: palette.mute }}>
            原 {unit(x.oldUnitCost)}
          </div>
        </div>
      ),
    },
    {
      title: '单位差额',
      key: 'diffs',
      align: 'right' as const,
      ...fillWidth(120),
      render: (_, x) => {
        const parts = DIFF_PARTS.filter(([, k]) => Number(x[k] ?? 0) !== 0);
        if (!parts.length)
          return <span style={{ color: palette.mute }}>—</span>;
        return (
          <div style={{ display: 'grid', gap: 2, fontSize: 13 }}>
            {parts.map(([label, k]) => (
              <span key={k} style={{ whiteSpace: 'nowrap' }}>
                <span style={{ color: palette.mute }}>{label} </span>
                <UnitDiff value={x[k]} />
              </span>
            ))}
          </div>
        );
      },
    },
    {
      title: '调整金额 · 数量',
      align: 'right' as const,
      dataIndex: 'amountCny',
      width: 110,
      render: (v: number, x) => (
        <div>
          <SignedMoney value={v} />
          <div style={{ fontSize: 12, color: palette.mute }}>
            {x.quantity} 件
          </div>
        </div>
      ),
    },
  ];

  const partColumns: TableColumnsType<CostAdjustPart> = [
    {
      title: '部分',
      dataIndex: 'partName',
      width: 90,
      render: (v: string, p) => (
        <Pill tone={PART_TONE[p.part] ?? 'gray'}>{v}</Pill>
      ),
    },
    {
      title: '仓库 / 单据',
      key: 'where',
      render: (_, p) =>
        p.part === 1 ? (
          p.warehouseName
        ) : (
          <div>
            {/* 表格单元格只显示单号，不带页头说明行的「来源单号」前缀 */}
            <SourceNos
              refs={
                p.docNo
                  ? [{ no: p.docNo, href: docHref(p.docType, p.docId) }]
                  : []
              }
            />
            {p.soNo && (
              <div style={{ fontSize: 12, color: palette.mute }}>
                {p.soId ? (
                  <Link
                    to={`/sales/orders/${p.soId}`}
                    className="zhul-link zhul-link-doc"
                  >
                    {p.soNo}
                  </Link>
                ) : (
                  p.soNo
                )}
              </div>
            )}
          </div>
        ),
    },
    {
      title: '数量',
      align: 'right' as const,
      dataIndex: 'quantity',
      width: 80,
    },
    {
      title: '调整金额',
      align: 'right' as const,
      dataIndex: 'amountCny',
      width: 120,
      render: (v: number) => <SignedMoney value={v} />,
    },
  ];

  const main = (
    <>
      {r.confirmedAt && (
        <InfoGrid
          items={[
            {
              label: '确认人',
              value: `${r.confirmedByName ?? ''} ${formatDateTime(r.confirmedAt).slice(0, 16)}`,
            },
            { label: '确认原因', value: r.confirmReason },
            { label: '说明', value: r.confirmNote, hidden: !r.confirmNote },
          ]}
        />
      )}
      {/* 所属月份、调整日期、来源单号已在页头说明行，基本信息只放调整金额（UI-139 C14：原来来源单号字段里又带「来源单号」前缀）。
          三部分按算式排、合计放最后（公共算式组件，UI-139 第 7 批 C1）；合计 = 三部分之和，后端同样相加，不另舍入 */}
      <Card style={{ padding: 20, marginBottom: 16 }}>
        <SectionTitle>调整金额</SectionTitle>
        <Formula variant="tiles" items={formula(r)} />
      </Card>
      <Card style={{ padding: 20, marginBottom: 16 }}>
        <SectionTitle>
          明细
          <span style={{ fontSize: 12, color: palette.mute, marginLeft: 8 }}>
            {r.batches?.length ?? 0} 个批次 · 单位成本为人民币 6 位小数
          </span>
        </SectionTitle>
        <Table<CostAdjustBatch>
          rowKey="batchId"
          size="middle"
          pagination={false}
          columns={batchColumns}
          dataSource={r.batches}
          scroll={{ x: tableScrollX(batchColumns) }}
          // 各批次的分部一直展开，不要展开列：展开列占 48，加上 4 列 610 会超出主栏表格可用的 624（UI-139 第 4 批）
          expandable={{
            defaultExpandAllRows: true,
            showExpandColumn: false,
            rowExpandable: (b) => b.parts.length > 0,
            expandedRowRender: (b) => (
              <Table<CostAdjustPart>
                rowKey="id"
                size="small"
                pagination={false}
                columns={partColumns}
                dataSource={b.parts}
              />
            ),
          }}
        />
      </Card>
      <DocFilesCard
        ownerType="COST_ADJUST"
        files={r.attachments ?? []}
        remark={r.remark}
        editable
        onAttach={(ids) => costAdjustApi.attach(r.id, ids)}
        onRemove={(fid) => costAdjustApi.removeAttachment(r.id, fid)}
        onRemark={(text) => costAdjustApi.remark(r.id, text)}
        onChanged={load}
      />
    </>
  );

  const side = (
    <>
      <RelatedDocsCard
        docs={relatedRows(
          r.sourceDocNo && r.sourceDocType && r.sourceDocId
            ? [
                {
                  type: r.sourceDocType,
                  id: r.sourceDocId,
                  no: r.sourceDocNo,
                },
              ]
            : [],
        )}
      />
      <DocLogCard logs={r.logs} />
    </>
  );

  return (
    <div>
      <PageHeader
        title={r.adjustNo}
        tags={<AdjustStatusPill status={r.status} />}
        extra={
          r.confirmable && (
            <Button type="primary" onClick={() => setConfirming(true)}>
              确认
            </Button>
          )
        }
        sub={
          <>
            {/* 触发原因是类别不是状态，写进说明行（原来页头放橙色标签，像待处理） */}
            {r.reasonName}
            {r.status === CA_EFFECTIVE && ` · 所属 ${r.periodMonth}`} ·{' '}
            {(r.createTime ?? r.adjustDate).slice(0, 10)} 系统生成
            {r.sourceDocNo && (
              <>
                {' · '}
                <SourceNos
                  mode="inline"
                  refs={[{ no: r.sourceDocNo, href: sourceHref }]}
                />
              </>
            )}
          </>
        }
      />
      {r.status === CA_PENDING && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title={r.confirmReason || '这张调整单要确认后才生效'}
          description="确认前，库存金额和销售成本仍按原单位成本计算。数字不对时请改正来源单据，这张单会自动更新或取消。"
        />
      )}
      {r.status === CA_CANCELLED && (
        <Callout onPage style={{ marginBottom: 16 }}>
          来源单据后来没有差异了，这张单已自动取消，没有改过任何成本。
        </Callout>
      )}
      <DocColumns side={side}>{main}</DocColumns>
      <ConfirmAdjustModal
        data={confirming ? r : undefined}
        onClose={() => setConfirming(false)}
        onDone={load}
      />
    </div>
  );
};

export default CostAdjustDetail;
