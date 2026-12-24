import { App, Button, Dropdown, type MenuProps } from 'antd';
import { Ellipsis } from 'lucide-react';
import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';
import { FileTile, type useFilePreview } from '../shared/FilePreview';
import type { PreviewFile } from '../shared/files';
import {
  type InquiryAttachment,
  inquiryApi,
  readBizError,
} from '../shared/service';

/** 每张询盘最多 20 个铭牌图片、单个不超过 10MB，与后端一致 */
const MAX_PLATES = 20;
const MAX_SIZE = 10 * 1024 * 1024;

/** 只有 JPG、PNG 能转为铭牌图片，其他附件不给入口 */
export const isPlateImage = (f: InquiryAttachment) =>
  /\.(jpe?g|png)$/i.test(f.fileName);

/** 不能转为铭牌图片的原因 */
export const plateBlocked = (f: InquiryAttachment, plateCount: number) =>
  f.fileSize > MAX_SIZE
    ? '超过 10MB，不能作为铭牌图片'
    : plateCount >= MAX_PLATES
      ? `铭牌图片已满 ${MAX_PLATES} 个`
      : undefined;

/**
 * 询盘附件与铭牌图片互转（spec inquiry/inquiry-intake「铭牌图片与询盘附件互转」）。
 * 转为铭牌图片前请业务员看着图确认没有客户信息；转为询盘附件不会泄露信息，直接转。
 */
export const useAttachmentKind = (
  inquiryId: number,
  onChanged: (file: InquiryAttachment, nameplate: boolean) => void,
  /** 页面的附件预览，确认框里点图片看大图 */
  openPreview: ReturnType<typeof useFilePreview>['open'],
) => {
  const { message, modal } = App.useApp();
  const { palette } = useAppTheme();
  const endpointOf = (f: PreviewFile) =>
    inquiryApi.attachmentEndpoint(inquiryId, f.id);

  const change = async (f: InquiryAttachment, nameplate: boolean) => {
    try {
      await inquiryApi.changeKind(inquiryId, f.id, nameplate);
      message.success(
        nameplate
          ? '已转为铭牌图片，请选择对应的型号'
          : '已转为询盘附件，采购看不到了',
      );
      onChanged(f, nameplate);
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  const toPlate = (f: InquiryAttachment) =>
    modal.confirm({
      title: '转为铭牌图片？',
      width: 560,
      // 与普通弹窗同层：确认框默认更高，点开的大图会被它挡住
      zIndex: 1000,
      content: (
        <div style={{ display: 'grid', gap: 12 }}>
          <span>采购能看到铭牌图片，请确认没有客户信息</span>
          <FileTile
            file={f}
            endpoint={endpointOf(f)}
            width={470}
            height={320}
            whole
            onOpen={() => openPreview([f], 0, endpointOf)}
          />
        </div>
      ),
      okText: '转为铭牌图片',
      cancelText: '取消',
      onOk: () => change(f, true),
    });

  /** 询盘附件缩略图上的菜单；不是 JPG、PNG 时没有 */
  const plateMenu = (
    f: InquiryAttachment,
    plateCount: number,
  ): MenuProps | undefined => {
    if (!isPlateImage(f)) return undefined;
    const blocked = plateBlocked(f, plateCount);
    return {
      items: [
        {
          key: 'plate',
          disabled: !!blocked,
          label: (
            <>
              转为铭牌图片
              {blocked && (
                <div style={{ fontSize: 12, color: palette.sub }}>
                  {blocked}
                </div>
              )}
            </>
          ),
        },
      ],
      onClick: () => toPlate(f),
    };
  };

  return {
    plateMenu,
    toAttachment: (f: InquiryAttachment) => change(f, false),
  };
};

/** 缩略图右下角的更多操作菜单；没有菜单时只显示缩略图 */
export const TileMenu: React.FC<{
  menu?: MenuProps;
  /** 缩略图高度，按钮贴着图片的右下角 */
  height: number;
  label: string;
  children?: React.ReactNode;
}> = ({ menu, height, label, children }) => (
  <div style={{ position: 'relative' }}>
    {children}
    {menu && (
      <Dropdown menu={menu} trigger={['click']}>
        <Button
          size="small"
          shape="circle"
          icon={<Ellipsis size="1em" />}
          aria-label={label}
          style={{ position: 'absolute', right: 4, top: height - 26 }}
        />
      </Dropdown>
    )}
  </div>
);
