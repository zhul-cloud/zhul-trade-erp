import { Link } from '@umijs/max';
import dayjs from 'dayjs';
import { ArrowRight, Merge } from 'lucide-react';
import React from 'react';
import { PageHeader } from '@/components/ListLayout';
import { Pill } from '@/components/Pill';
import type { Product } from '../service';
import { useProductTheme } from '../theme';
import { Field, FieldGrid } from './cards/CardShell';

const join = (m?: Record<string, number>) =>
  m && Object.keys(m).length
    ? Object.entries(m)
        .map(([k, n]) => `${k} ${n}`)
        .join(' · ')
    : '—';

/** 已并入的商品：只显示并入去向和合并记录，资料都已在保留的商品上（openspec product-merge-archived，原型 M4） */
export const MergedView: React.FC<{ product: Product; model: string }> = ({
  product,
  model,
}) => {
  const { palette } = useProductTheme();
  const m = product.merge;
  const into = m ? `/product/products/${m.intoId}` : undefined;
  return (
    <>
      <PageHeader
        title={
          <span id="product-main" tabIndex={-1} style={{ outline: 'none' }}>
            {model}
          </span>
        }
        tags={<Pill tone="gray">已并入</Pill>}
      />
      <div
        className="zhul-card"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '14px 20px',
          marginBottom: 16,
          flexWrap: 'wrap',
        }}
      >
        <Merge size={16} color={palette.primary} />
        <span style={{ fontWeight: 600 }}>已并入</span>
        {into && <Link to={into}>{m?.intoModel ?? `商品 ${m?.intoId}`}</Link>}
        <span
          style={{ color: palette.mute, fontSize: 13, flex: 1, minWidth: 0 }}
        >
          {[
            m?.operatorName,
            m?.mergedAt && dayjs(m.mergedAt).format('YYYY-MM-DD HH:mm'),
            m?.reason,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {into && (
          <Link
            to={into}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <ArrowRight size={14} />
            打开保留的商品
          </Link>
        )}
      </div>
      {m?.mergedAt && (
        <section className="zhul-card" style={{ padding: '18px 24px' }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>合并记录</h3>
          <FieldGrid columns={2}>
            <Field label="单据引用">{join(m.docs)}</Field>
            <Field label="资料">{join(m.master)}</Field>
            {!!m.specDiffs?.length && (
              <Field label="规格差异（以保留的为准）">
                {m.specDiffs
                  .map(
                    (d) =>
                      `${d.label}：${d.fromValue ?? '—'}（本商品） / ${d.toValue ?? '—'}（保留）`,
                  )
                  .join('；')}
              </Field>
            )}
          </FieldGrid>
        </section>
      )}
    </>
  );
};
