import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { ExportHistory } from './parts';

jest.mock('@umijs/max', () => ({
  request: jest
    .fn()
    .mockResolvedValue({ data: { url: 'https://oss/a.pdf?s=1' } }),
}));

it('导出记录的 PDF 在新标签页按 200% 打开', async () => {
  const open = jest.spyOn(window, 'open').mockReturnValue(null);
  const record = {
    id: 1,
    docKind: 1,
    summary: '',
    createTime: '2026-12-15T20:00:00',
    hasPdf: true,
    pdfAttachmentId: 9,
    xlsxAttachmentId: 8,
    status: 2,
  };
  render(
    React.createElement(
      App,
      null,
      React.createElement(ExportHistory, { records: [record] }),
    ),
  );
  fireEvent.click(screen.getByText('导出记录 1'));
  fireEvent.click(await screen.findByLabelText('打开 PDF'));
  await waitFor(() =>
    expect(open).toHaveBeenCalledWith(
      'https://oss/a.pdf?s=1#zoom=200',
      '_blank',
      'noopener',
    ),
  );
});
