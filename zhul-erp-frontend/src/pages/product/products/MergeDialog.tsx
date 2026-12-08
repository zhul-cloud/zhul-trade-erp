import { Alert, App, Button, Form, Input, Modal, Spin, Table } from 'antd';
import { ArrowRight } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Pill, type PillTone } from '@/components/Pill';
import { choiceCard } from '@/theme/selection';
import { useBusy } from '@/utils/useBusy';
import { ProductSelect } from '../components/ProductSelect';
import { type MergeCheck, productApi } from '../service';
import { useProductTheme } from '../theme';

/** 合并后怎么处理 → 颜色：会搬过去的绿色，以保留的为准灰色，关闭的橙色 */
const actionTone = (action: string): PillTone => {
  if (action === '—') return 'mute';
  if (action.includes('关闭')) return 'orange';
  if (action.startsWith('以保留的为准')) return 'gray';
  return 'green';
};

const num = (n: number, unit = '') => (n ? `${n}${unit}` : '—');

/**
 * 已建档商品合并到另一个已建档商品（openspec product-merge-archived，原型 M2/M3）：
 * 选保留的商品 → 后端检查两边单据、资料与不能合并的原因 → 填原因确认。
 */
export const MergeDialog: React.FC<{
  open: boolean;
  productId: number;
  model: string;
  onClose: () => void;
  onMerged: () => void;
}> = ({ open, productId, model, onClose, onMerged }) => {
  const { message } = App.useApp();
  const { palette } = useProductTheme();
  const [target, setTarget] = useState<number>();
  const [check, setCheck] = useState<MergeCheck>();
  const [checking, setChecking] = useState(false);
  const [reason, setReason] = useState('');
  const [merging, runMerge] = useBusy();

  useEffect(() => {
    if (!open) {
      setTarget(undefined);
      setCheck(undefined);
      setReason('');
    }
  }, [open]);

  useEffect(() => {
    setCheck(undefined);
    if (!target) return;
    let alive = true;
    setChecking(true);
    productApi
      .mergeCheck(productId, target)
      .then((c) => alive && setCheck(c))
      .finally(() => alive && setChecking(false));
    return () => {
      alive = false;
    };
  }, [productId, target]);

  const blocked = !!check?.blocks.length;
  const docRows = check
    ? [
        ...check.docs,
        ...(Number(check.fromStock) || Number(check.toStock)
          ? [
              {
                label: '本公司库存',
                fromOwn: Number(check.fromStock),
                fromOther: 0,
                toOwn: Number(check.toStock),
                toOther: 0,
              },
            ]
          : []),
      ]
    : [];
  const ready = !!check && !blocked && !!reason.trim();
  const masterCount = (side: 'fromCount' | 'toCount', label: string) =>
    check?.master.find((m) => m.label === label)?.[side] ?? 0;
  const summary = (side: 'fromCount' | 'toCount', brand?: string) =>
    [
      brand,
      masterCount(side, '图片与视频') &&
        `${masterCount(side, '图片与视频')} 张图片与视频`,
      masterCount(side, '规格') && `规格 ${masterCount(side, '规格')} 项`,
    ]
      .filter(Boolean)
      .join(' · ');

  const card = (title: string, m: string, sub: string, keep: boolean) => (
    <div
      style={{
        flex: 1,
        minWidth: 0,
        padding: '10px 14px',
        borderRadius: 10,
        // 保留的一边按选中卡片显示（白底 + 主题色边框），并入的一边中性浅底
        ...(keep ? choiceCard(palette, true) : { background: palette.inset }),
      }}
    >
      <div
        style={{ fontSize: 12, color: keep ? palette.primary : palette.mute }}
      >
        {title}
      </div>
      <div
        style={{
          fontWeight: 600,
          color: palette.ink,
          overflowWrap: 'anywhere',
        }}
      >
        {m}
      </div>
      <div style={{ fontSize: 12, color: palette.mute }}>{sub}</div>
    </div>
  );

  const sectionTitle = (t: string) => (
    <div style={{ margin: '16px 0 8px', color: palette.sub, fontSize: 13 }}>
      {t}
    </div>
  );

  return (
    <Modal
      open={open}
      title="合并到其他商品"
      width={760}
      destroyOnHidden
      onCancel={onClose}
      footer={[
        <Button key="cancel" onClick={onClose}>
          取消
        </Button>,
        <Button
          key="ok"
          type="primary"
          disabled={!ready}
          loading={merging}
          onClick={runMerge(async () => {
            if (!target) return;
            await productApi.merge(productId, target, reason.trim());
            message.success(`已并入 ${check?.to.model}`);
            onMerged();
          })}
        >
          合并
        </Button>,
      ]}
    >
      <Form layout="vertical" requiredMark>
        <Form.Item label="保留的商品" required style={{ marginBottom: 12 }}>
          <ProductSelect
            value={target}
            placeholder="搜索型号，选择要保留的已建档商品"
            aria-label="保留的商品"
            excludeId={productId}
            onChange={(id) => setTarget(id)}
          />
        </Form.Item>
      </Form>
      {checking && (
        <div style={{ textAlign: 'center', padding: 24 }}>
          <Spin />
        </div>
      )}
      {check && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {card(
              '并入（之后显示「已并入」）',
              model,
              summary('fromCount', check.from.brandName),
              false,
            )}
            <ArrowRight
              size={16}
              color={palette.mute}
              style={{ flex: 'none' }}
            />
            {card(
              '保留',
              check.to.model,
              summary('toCount', check.to.brandName),
              true,
            )}
          </div>
          {blocked ? (
            <Alert
              style={{ marginTop: 16 }}
              type="error"
              showIcon
              title="不能合并"
              description={
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {check.blocks.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              }
            />
          ) : (
            <>
              {sectionTitle(
                docRows.length
                  ? '单据引用：都改为保留的商品'
                  : '单据引用：两个商品都没有被单据引用',
              )}
              {docRows.length > 0 && (
                <Table
                  size="small"
                  rowKey="label"
                  pagination={false}
                  dataSource={docRows}
                  columns={[
                    { title: '单据', dataIndex: 'label' },
                    {
                      title: '并入的商品',
                      align: 'right',
                      render: (_, r) =>
                        r.fromOther
                          ? `本公司 ${r.fromOwn} · 其他公司 ${r.fromOther}`
                          : num(r.fromOwn),
                    },
                    {
                      title: '保留的商品',
                      align: 'right',
                      render: (_, r) =>
                        r.toOther
                          ? `本公司 ${r.toOwn} · 其他公司 ${r.toOther}`
                          : num(r.toOwn),
                    },
                  ]}
                />
              )}
              {sectionTitle(
                check.master.length ? '资料' : '资料：两个商品都没有资料',
              )}
              {check.master.length > 0 && (
                <Table
                  size="small"
                  rowKey="label"
                  pagination={false}
                  dataSource={check.master}
                  columns={[
                    { title: '资料', dataIndex: 'label' },
                    {
                      title: '并入的商品',
                      align: 'right',
                      render: (_, r) => num(r.fromCount),
                    },
                    {
                      title: '保留的商品',
                      align: 'right',
                      render: (_, r) => num(r.toCount),
                    },
                    {
                      title: '合并后',
                      render: (_, r) => (
                        <span
                          style={{
                            display: 'inline-flex',
                            gap: 8,
                            alignItems: 'center',
                            flexWrap: 'wrap',
                          }}
                        >
                          <Pill tone={actionTone(r.action)}>{r.action}</Pill>
                          {r.label === '规格' && check.specDiffs.length > 0 && (
                            <span style={{ fontSize: 12, color: palette.mute }}>
                              {check.specDiffs
                                .slice(0, 3)
                                .map((d) => `「${d.label}」`)
                                .join('')}
                              {check.specDiffs.length > 3
                                ? ` 等 ${check.specDiffs.length} 项`
                                : ''}
                              不同，以保留的为准
                            </span>
                          )}
                        </span>
                      ),
                    },
                  ]}
                />
              )}
              <Form layout="vertical" style={{ marginTop: 16 }}>
                <Form.Item
                  label="合并原因"
                  required
                  style={{ marginBottom: 12 }}
                >
                  <Input
                    value={reason}
                    maxLength={200}
                    placeholder="如：同型号重复建档，写法不同"
                    onChange={(e) => setReason(e.target.value)}
                  />
                </Form.Item>
              </Form>
              <Alert
                type="warning"
                showIcon
                title={`合并后不能撤销，${model} 的单据和资料都会并到 ${check.to.model}`}
              />
            </>
          )}
        </>
      )}
    </Modal>
  );
};
