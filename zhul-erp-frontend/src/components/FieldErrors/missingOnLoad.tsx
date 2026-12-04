import type { FormInstance } from 'antd';
import React, { useCallback, useState } from 'react';
import { Callout } from '@/components/Callout';

/**
 * 编辑页一加载就检查必填缺项（UI-139，规范「表单弹窗结构 · 字段」）：
 * 询盘快速创建的客户缺「客户角色」，用户只想改一个字段，点保存才被卡住。
 * 加载完 `check()`：缺的字段直接标红，顶部用 Callout 列出，点名称跳过去；补上一项就从列表里去掉。
 * 提交时的错误汇总（Alert）出现后，页面应隐藏这条（`callout` 在 `hidden` 为真时不渲染）。
 *
 * 用法：
 * ```tsx
 * const missing = useMissingOnLoad(form, FIELD_LABELS);
 * // 加载完：form.setFieldsValue(...); missing.check();
 * <Form onFieldsChange={missing.onFieldsChange}>{missing.callout(errorSummary.length > 0)}…</Form>
 * ```
 */
export const useMissingOnLoad = (
  form: FormInstance,
  labels: Record<string, string>,
) => {
  const [list, setList] = useState<{ name: string; label: string }[]>([]);

  const check = useCallback(() => {
    // 按条件显示的字段（定金比例、账期、事业部）要等 setFieldsValue 这次渲染完才注册，下一轮再校验
    window.setTimeout(() => {
      form
        .validateFields()
        .then(() => setList([]))
        .catch((e: { errorFields?: { name: (string | number)[] }[] }) =>
          setList(
            (e.errorFields ?? []).map((f) => {
              const name = String(f.name[0]);
              return { name, label: labels[name] ?? name };
            }),
          ),
        );
    }, 0);
  }, [form, labels]);

  const onFieldsChange = useCallback(
    () =>
      setList((prev) =>
        prev.length
          ? prev.filter((x) => form.getFieldError(x.name).length > 0)
          : prev,
      ),
    [form],
  );

  const callout = (hidden?: boolean) =>
    !hidden && list.length > 0 ? (
      <Callout tone="action" role="status" style={{ marginBottom: 20 }}>
        保存前要先补全或改正：
        {list.map((x, i) => (
          <React.Fragment key={x.name}>
            {i > 0 && '、'}
            <button
              type="button"
              className="zhul-link"
              onClick={() => form.scrollToField(x.name, { focus: true })}
            >
              {x.label}
            </button>
          </React.Fragment>
        ))}
      </Callout>
    ) : null;

  return { check, onFieldsChange, callout, count: list.length };
};

export default useMissingOnLoad;
