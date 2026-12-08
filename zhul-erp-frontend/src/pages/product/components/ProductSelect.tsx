import { Select } from 'antd';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pill } from '@/components/Pill';
import { type ProductOption, productApi } from '../service';

/**
 * 商品选择器（C01），供询盘、报价等模块复用：
 * 远程搜索，输入防抖 300ms，只返回启用且未删除的商品，展示「展示型号 · 品牌 · 品类」。
 * 匹配归一化型号前缀和产品名称，所以 `6ES7 214` 与 `6es7214` 结果一致。
 */
export const ProductSelect: React.FC<{
  value?: number;
  onChange?: (id: number | undefined, option?: ProductOption) => void;
  brandId?: number;
  placeholder?: string;
  disabled?: boolean;
  style?: React.CSSProperties;
  /** 下拉底部的固定内容（如「去商品档案新建」），参数为当前输入的关键字 */
  footer?: (keyword: string) => React.ReactNode;
  /** 选中后只显示型号（品牌、品类另有列显示时用） */
  modelOnly?: boolean;
  /** 预填的已选商品（如「再下一单」带过来的），用来显示选中项 */
  initialOption?: ProductOption;
  status?: 'warning' | 'error';
  'aria-label'?: string;
  /** 不出现在结果里的商品（如合并时的当前商品） */
  excludeId?: number;
}> = ({
  value,
  onChange,
  brandId,
  placeholder = '输入型号或产品名称搜索',
  disabled,
  style,
  footer,
  modelOnly,
  initialOption,
  excludeId,
  ...rest
}) => {
  const [options, setOptions] = useState<ProductOption[]>(
    initialOption ? [initialOption] : [],
  );
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const seq = useRef(0);

  useEffect(() => () => clearTimeout(timer.current), []);

  const search = (keyword: string) => {
    setKeyword(keyword);
    clearTimeout(timer.current);
    if (!keyword.trim()) {
      setOptions([]);
      return;
    }
    timer.current = setTimeout(async () => {
      const mine = ++seq.current;
      setLoading(true);
      try {
        const list = await productApi.search(keyword, brandId, 20);
        // 只采用最后一次请求的结果，避免慢的旧请求覆盖新结果
        if (mine === seq.current) setOptions(list);
      } catch {
        if (mine === seq.current) setOptions([]);
      } finally {
        if (mine === seq.current) setLoading(false);
      }
    }, 300);
  };

  const selectOptions = useMemo(
    () =>
      options
        .filter((o) => o.id !== excludeId)
        .map((o) => ({
          value: o.id,
          // 品牌、品类可能为空（未定品牌的商品），空的不拼，避免显示 undefined
          label: [o.mpnDisplay, o.brandName, o.categoryName]
            .filter(Boolean)
            .join(' · '),
          candidate: !!o.candidate,
        })),
    [options, excludeId],
  );

  return (
    <Select
      showSearch={{ onSearch: search, filterOption: false }}
      allowClear
      value={value}
      disabled={disabled}
      loading={loading}
      placeholder={placeholder}
      options={selectOptions}
      onChange={(id) =>
        onChange?.(
          id,
          options.find((o) => o.id === id),
        )
      }
      optionRender={(o) => (
        <span>
          {o.label}
          {o.data.candidate && (
            <span style={{ marginInlineStart: 6 }}>
              <Pill tone="orange">候选</Pill>
            </span>
          )}
        </span>
      )}
      notFoundContent="没有找到启用的商品，换个型号写法试试"
      popupMatchSelectWidth={footer ? 380 : true}
      labelRender={
        modelOnly
          ? (p) => options.find((o) => o.id === p.value)?.mpnDisplay ?? p.label
          : undefined
      }
      popupRender={
        footer
          ? (menu) => (
              <>
                {menu}
                {footer(keyword.trim())}
              </>
            )
          : undefined
      }
      style={{ minWidth: 280, ...style }}
      {...rest}
    />
  );
};
