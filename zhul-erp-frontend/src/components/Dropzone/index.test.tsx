import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { App } from 'antd';
import type { UploadFile } from 'antd/es/upload';
import React from 'react';
import { Dropzone, limitFiles } from './index';

const h = React.createElement;

describe('拖放区（UI-139 C18）', () => {
  it('显示主文字和说明，默认不显示 antd 自带的文件列表', () => {
    const { container } = render(
      h(Dropzone, {
        title: '点击或拖入追踪表',
        hint: 'Markdown，含收录状态',
        accept: '.md',
        defaultFileList: [{ uid: '1', name: 'a.md' }],
      }),
    );
    expect(screen.getByText('点击或拖入追踪表')).toBeTruthy();
    expect(screen.getByText('Markdown，含收录状态')).toBeTruthy();
    expect(container.querySelector('.ant-upload-list')).toBeNull();
    expect(
      container.querySelector('input[type="file"]')?.getAttribute('accept'),
    ).toBe('.md');
  });

  it('处理中：主文字换成处理中的说法，拖放区禁用', () => {
    const { container } = render(
      h(Dropzone, { title: '点击或拖入文件', busyText: '正在解析…' }),
    );
    expect(screen.getByText('正在解析…')).toBeTruthy();
    expect(screen.queryByText('点击或拖入文件')).toBeNull();
    expect(
      container.querySelector(
        '.ant-upload-disabled, .ant-upload-drag-disabled',
      ),
    ).toBeTruthy();
    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
  });

  it('可换图标；没有说明时不留空行', () => {
    const { container } = render(
      h(Dropzone, {
        title: '选择或拖入一个文件夹',
        icon: h('i', { 'data-testid': 'folder' }),
      }),
    );
    expect(screen.getByTestId('folder')).toBeTruthy();
    // 图标、主文字两项
    expect(container.querySelector('[style*="grid"]')?.children).toHaveLength(
      2,
    );
  });

  it('超过上限：一次选 8 个只留前 5 个，提示只出现一条', async () => {
    let kept: UploadFile[] = [];
    const Host: React.FC = () => {
      const { message } = App.useApp();
      const [files, setFiles] = React.useState<UploadFile[]>([]);
      kept = files;
      return h(Dropzone, {
        title: '点击或拖入银行回单',
        multiple: true,
        fileList: files,
        beforeUpload: () => false,
        onChange: ({ fileList }) =>
          setFiles(limitFiles(fileList, 5, '附件', message)),
      });
    };
    const { container } = render(h(App, null, h(Host)));
    const input = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    const picked = Array.from(
      { length: 8 },
      (_, i) => new File(['x'], `slip-${i}.png`, { type: 'image/png' }),
    );
    await act(async () => {
      fireEvent.change(input, { target: { files: picked } });
    });
    await waitFor(() => expect(kept).toHaveLength(5));
    expect(kept.map((f) => f.name)).toEqual(
      picked.slice(0, 5).map((f) => f.name),
    );
    await waitFor(() =>
      expect(
        screen.getAllByText('最多 5 个附件，已忽略后选的 3 个'),
      ).toHaveLength(1),
    );
  });

  it('未超上限时原样返回，不提示', () => {
    const warning = jest.fn();
    const list = [1, 2, 3];
    expect(limitFiles(list, 5, '附件', { warning } as never)).toBe(list);
    expect(warning).not.toHaveBeenCalled();
  });
});
