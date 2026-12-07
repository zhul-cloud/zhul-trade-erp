import type { ButtonProps } from 'antd';
import { Button, Tooltip } from 'antd';
import React from 'react';

/**
 * 能写原因的按钮（UI-139 C8，规范「单据页统一规范 · 页头」「可访问性与规范补充 · 禁用与只读」）：
 * 当前这一步做不了时，按钮置灰并把原因写在 disabledReason 里，悬停或键盘聚焦都能看到；不让用户点进去填完才被拒。
 * 置灰的按钮收不到悬停和焦点，所以外包一层可聚焦的 span 挂提示，读屏把原因念在按钮名称后面。
 * disabledReason 为空时就是普通 antd Button（disabled 照常生效，用于提交中等不需要解释的情况）。
 */
export const ReasonButton: React.FC<
  ButtonProps & {
    /** 做不了的原因，如「还没有可出库的货」「先补齐 4–8 张图片」；有值时按钮置灰 */
    disabledReason?: React.ReactNode;
  }
> = ({ disabledReason, ...rest }) => {
  if (!disabledReason) return <Button {...rest} />;
  return (
    // 悬停和键盘聚焦都弹出原因（UI-139 第 6 批 N2：antd Tooltip 默认只响应悬停，键盘用户看不到）
    // lint-ui-ignore disabled-reason: 本组件就是这条规则要求的正确写法（外层 span 可聚焦、读屏念原因）
    <Tooltip title={disabledReason} trigger={['hover', 'focus']}>
      {/* 置灰按钮收不到焦点，外层要能聚焦，键盘用户才能读到原因（写法同销售订单「客户已收货」） */}
      {/* zhul-reason-btn：弹窗页脚等靠「.ant-btn + .ant-btn」排间距的容器，在全局样式里补上同样的间距 */}
      <span
        className="zhul-reason-btn"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: 置灰按钮收不到焦点，外层 span 要能聚焦，键盘用户才能读到原因
        tabIndex={0}
        style={{ display: 'inline-flex', position: 'relative' }}
      >
        <Button
          {...rest}
          disabled
          // 置灰按钮会吞掉鼠标事件，让外层 span 收到悬停
          style={{ ...rest.style, pointerEvents: 'none' }}
        />
        <span className="zhul-sr-only">{disabledReason}</span>
      </span>
    </Tooltip>
  );
};

export default ReasonButton;
