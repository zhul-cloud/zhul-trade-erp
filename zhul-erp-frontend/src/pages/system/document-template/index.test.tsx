// biome-ignore-all lint/suspicious/noTemplateCurlyInString: 断言里的 ${…} 是单据模板占位符，不是模板字符串
import { fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import DocumentTemplatePage from './index';
import { templateApi } from './service';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: () => null,
  request: jest.fn(),
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/system/document-template', search: '' }),
  useModel: () => ({ initialState: {} }),
}));

jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  templateApi: { types: jest.fn(), versions: jest.fn() },
}));

/** UI-006：首次加载失败，网络恢复后点重试能回到正常页面 */
it('加载失败后点重试能恢复', async () => {
  (templateApi.types as jest.Mock)
    .mockRejectedValueOnce(new Error('network'))
    .mockResolvedValue([
      { docType: 1, name: '报价单模板-RT', generatable: true, versionCount: 0 },
    ]);
  (templateApi.versions as jest.Mock).mockResolvedValue([]);
  render(
    React.createElement(App, null, React.createElement(DocumentTemplatePage)),
  );
  expect(await screen.findByText('加载失败')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }));
  expect(await screen.findByText(/报价单模板-RT/)).toBeTruthy();
  expect(screen.queryByText('加载失败')).toBeNull();
});

/** 到货清单只排页头：占位符说明讲 ${list.body}，不列报价单字段 */
it('到货清单的占位符说明只列页头与正文位置', async () => {
  (templateApi.types as jest.Mock).mockResolvedValue([
    {
      docType: 1,
      name: '报价单 Quotation',
      generatable: true,
      versionCount: 1,
    },
    {
      docType: 6,
      name: '到货清单 Order Status',
      generatable: true,
      versionCount: 1,
    },
  ]);
  (templateApi.versions as jest.Mock).mockResolvedValue([]);
  render(
    React.createElement(App, null, React.createElement(DocumentTemplatePage)),
  );
  fireEvent.click(await screen.findByText('到货清单 Order Status'));
  fireEvent.click(screen.getByRole('button', { name: /占位符说明/ }));
  expect(await screen.findByText('${list.body}')).toBeTruthy();
  expect(screen.getByText('订单号')).toBeTruthy();
  expect(screen.queryByText('${quotation.no}')).toBeNull();
  expect(screen.queryByText('${ship.trackingNo}')).toBeNull();
});
