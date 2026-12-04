import { render, screen } from '@testing-library/react';
import React from 'react';
import { Dropzone } from './index';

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
});
