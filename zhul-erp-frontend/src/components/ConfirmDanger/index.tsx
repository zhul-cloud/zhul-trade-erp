import { App, Form, type FormInstance } from 'antd';
import { Trash2, TriangleAlert } from 'lucide-react';
import React, { useCallback } from 'react';
import { useTabDirty } from '@/components/PageTabs/hooks';
import { useAppTheme } from '@/theme/AppTheme';

export interface DangerConfirm {
  /** 问句，写明对象：「删除客户「ABC」？」 */
  title: React.ReactNode;
  /** 后果：删除后会怎样、哪些情况不能删 */
  content?: React.ReactNode;
  /** 按钮写动作本身（「删除」「作废」「禁用」），默认「删除」 */
  okText?: string;
  /** 取消按钮，默认「取消」；需要劝阻时写「再想想」 */
  cancelText?: string;
  /** 内容较长（列表、多段说明）时加宽 */
  width?: number;
  onOk: () => unknown;
}

/**
 * 危险操作确认（公共组件，规范「组件标准 · 危险操作」，ui-redesign C6）：
 * 左侧 40 圆错误浅底图标（按钮文字含「删除」用垃圾桶，作废、禁用等用警告三角，同原型 G2），错误色按钮写动作，
 * 默认焦点在「取消」，防止回车误删。确认框的文字原样保留。
 */
export const useConfirmDanger = () => {
  const { modal } = App.useApp();
  const { palette } = useAppTheme();
  return useCallback(
    ({
      title,
      content,
      okText = '删除',
      cancelText = '取消',
      width,
      onOk,
    }: DangerConfirm) =>
      modal.confirm({
        title,
        content,
        icon: (
          <span
            aria-hidden
            // lint-ui-ignore status-ink: 图标底块，里面只有图标、没有文字
            style={{
              width: 40,
              height: 40,
              flex: 'none',
              marginInlineEnd: 12,
              borderRadius: '50%',
              display: 'grid',
              placeItems: 'center',
              background: palette.redSoft,
              color: palette.red,
            }}
          >
            {okText.includes('删除') ? (
              <Trash2 size={20} />
            ) : (
              <TriangleAlert size={20} />
            )}
          </span>
        ),
        okText,
        cancelText,
        width,
        okButtonProps: { danger: true }, // lint-ui-ignore danger-confirm: 公共组件本身
        autoFocusButton: 'cancel',
        onOk,
      }),
    [modal, palette.red, palette.redSoft],
  );
};

/**
 * 抽屉、弹窗关闭前保护已填内容（UI-139 第 6 批 N3，规范「表单弹窗结构 · 关闭」）：
 * 按 Esc、点 × 或「取消」时，表单动过（isFieldsTouched）或 dirty 为真（已上传附件、已录的箱子等）就先确认，
 * 统一文案「放弃填写的{what}？」，按钮「放弃」/「继续填写」，默认焦点在「继续填写」；没动过直接关。
 * 打开且有改动时同时登记 useTabDirty：关所在标签、刷新、点返回也会先确认。
 *
 * 用法：`const close = useDirtyClose({ open, onClose, form, dirty: files.length > 0, what: '商机' })`，
 * 把 close 交给 Drawer 的 onClose / Modal 的 onCancel 和页脚「取消」。保存成功后直接调原来的 onClose，不经过它。
 * ModalForm 不要为此传页面级 form：表单实例跨次打开保留，上一条的值会盖过新的 initialValues（复审发现岗位页带出上一条）；
 * 改用 onValuesChange 记改动（打开时清零）传 dirty，见岗位管理。
 */
export const useDirtyClose = ({
  open,
  onClose,
  form,
  dirty = false,
  what = '内容',
  picked,
}: {
  open: boolean;
  onClose: () => void;
  /** 弹窗里的表单；不传时只看 dirty */
  form?: FormInstance;
  /** 表单以外的改动：已上传附件、已录的箱子等 */
  dirty?: boolean;
  /** 放弃的对象，用在确认标题「放弃填写的{what}？」 */
  what?: string;
  /** 弹窗里是勾选不是填写时传，如「2 个型号」：标题改为「放弃已选的{picked}？」 */
  picked?: string;
}) => {
  const confirm = useConfirmDanger();
  // 没传表单时用一个空表单占位，useWatch 必须无条件调用；useWatch 渲染时就取了内部钩子，空表单不会报「not connected」
  const [own] = Form.useForm();
  const target = form ?? own;
  // 订阅表单变化：字段一改就重算，useTabDirty 能及时登记
  const select = useCallback(() => target.isFieldsTouched(), [target]);
  const touched = Form.useWatch(select, target);
  useTabDirty(open && (dirty || !!touched));
  return useCallback(() => {
    if (!dirty && !target.isFieldsTouched()) {
      onClose();
      return;
    }
    confirm({
      title: picked ? `放弃已选的 ${picked}？` : `放弃填写的${what}？`,
      content: picked
        ? '关闭后，已选的内容不会保留。'
        : '关闭后，已填写的内容不会保存。',
      okText: '放弃',
      cancelText: picked ? '继续选择' : '继续填写',
      onOk: onClose,
    });
  }, [confirm, dirty, onClose, target, what, picked]);
};
