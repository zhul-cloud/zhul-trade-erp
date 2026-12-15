// biome-ignore-all lint/suspicious/noTemplateCurlyInString: 占位符说明里的 ${…} 是给管理员看的模板占位符，不是模板字符串

import { useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  Alert,
  App,
  Button,
  Drawer,
  Input,
  Modal,
  Skeleton,
  Table,
} from 'antd';
import {
  Ban,
  Book,
  CircleCheck,
  CircleX,
  Download,
  Eye,
  FileOutput,
  FileSpreadsheet,
  Star,
  Upload,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useConfirmDanger, useDirtyClose } from '@/components/ConfirmDanger';
import { CopyText } from '@/components/CopyText';
import EllipsisText from '@/components/EllipsisText';
import FieldLabel from '@/components/FieldLabel';
import { PageHeader } from '@/components/ListLayout';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { readBizError } from '@/pages/crm/opportunity/service';
import { Card, Pill, useWide } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { MONO_FONT } from '@/theme/fonts';
import { choiceCard } from '@/theme/selection';
import { formatDateTime } from '@/utils/format';
import { tableScrollX } from '@/utils/tableScroll';
import {
  ARRIVAL_LIST,
  SHIPPING_LIST,
  TEXT_QUOTE,
  type TemplateType,
  type TemplateVersion,
  templateApi,
} from './service';

const PLACEHOLDERS: { group: string; rows: [string, string][] }[] = [
  {
    group: '表头',
    rows: [
      ['${quotation.no}', '报价单编号'],
      ['${quotation.date}', '报价日期'],
      ['${quotation.validUntil}', '有效期至'],
      ['${quotation.currency}', '币种代码，如 USD'],
      ['${quotation.currencySymbol}', '币种符号，如 $'],
      ['${quotation.incoterm}', '贸易术语与地点，如 FOB Shanghai'],
      ['${quotation.remark}', '备注'],
      [
        '${quotation.itemTotal} / ${quotation.feeTotal} / ${quotation.total}',
        '型号小计 / 费用 / 合计（数字）',
      ],
      [
        '${customer.name} / ${customer.contact} / ${customer.country}',
        '客户名称 / 联系人 / 国家',
      ],
      [
        '${customer.address} / ${customer.email} / ${customer.phone}',
        '客户地址 / 邮箱 / 电话',
      ],
      [
        '${seller.name} / ${seller.email} / ${seller.phone}',
        '业务员姓名 / 邮箱 / 电话',
      ],
    ],
  },
  {
    group: '明细行（整行写在一行里，导出时按型号数展开）',
    rows: [
      ['${item.no}', '序号'],
      [
        '${item.model} / ${item.brand} / ${item.category}',
        '型号 / 品牌 / 品类',
      ],
      [
        '${item.customerModel}',
        '客户型号（和型号不同时才有，例如客户询价写错或写得不全）',
      ],
      ['${item.description}', '描述（英文）'],
      ['${item.condition} / ${item.conditionEn}', '货况（中文 / 英文）'],
      ['${item.leadTime} / ${item.leadTimeEn}', '货期（中文 / 英文）'],
      ['${item.warranty}', '质保'],
      ['${item.remark}', '行备注（给客户看，报价单、PI、CI 都有）'],
      ['${item.qty}', '数量（数字）'],
      [
        '${item.unitPrice} / ${item.unitPriceShort}',
        '单价（数字 / 去掉末尾 0 的文字）',
      ],
      ['${item.amount}', '小计（数字）'],
    ],
  },
  {
    group: '费用行（可选，整行写在一行里）',
    rows: [
      ['${fee.no}', '序号（接着型号行编号，数字）'],
      ['${fee.name}', '费用名称'],
      ['${fee.amount}', '金额（数字）'],
    ],
  },
  {
    group: '文字报价',
    rows: [
      ['{{#items}} … {{/items}}', '中间的内容按型号逐行重复'],
      ['{{#fees}} … {{/fees}}', '中间的内容按费用逐行重复'],
    ],
  },
];

/** PI 模板（单据类型 2）的占位符：明细与费用的通用字段同报价单 */
const PI_PLACEHOLDERS: { group: string; rows: [string, string][] }[] = [
  {
    group: 'PI 表头',
    rows: [
      ['${pi.no} / ${pi.date}', 'PI 编号 / 日期（单据上不显示版本号）'],
      ['${pi.currency} / ${pi.currencySymbol}', '币种代码 / 符号'],
      ['${pi.deliveryTime} / ${pi.paymentTerm}', '交期 / 付款条件'],
      ['${pi.incoterm} / ${pi.portOfShipment}', '贸易术语与地点 / 起运港'],
      ['${pi.remark}', '备注'],
      [
        '${pi.itemTotal} / ${pi.feeTotal} / ${pi.discount} / ${pi.total}',
        '型号小计 / 费用 / 折扣（负数）/ 合计（数字）',
      ],
      [
        '${buyer.name} / ${buyer.address} / ${buyer.country} / ${buyer.taxId}',
        '买方（发票抬头）名称 / 地址 / 国家 / 税号',
      ],
      [
        '${buyer.contact} / ${buyer.phone} / ${buyer.email}',
        '买方联系人 / 电话 / 邮箱',
      ],
      [
        '${consignee.name} / ${consignee.address} / ${consignee.country}',
        '收货人名称 / 地址 / 国家',
      ],
      ['${consignee.contact} / ${consignee.phone}', '收货人联系人 / 电话'],
      [
        '${seller.name} / ${seller.email} / ${seller.phone}',
        '业务员姓名 / 邮箱 / 电话',
      ],
      [
        '${bank.name} / ${bank.accountName} / ${bank.accountNo}',
        '收款银行 / 账户名称 / 账号（取 PI 上选的收款账户）',
      ],
      [
        '${bank.swift} / ${bank.country} / ${bank.address}',
        'SWIFT Code / 国家地区 / 银行地址',
      ],
      ['${bank.bankCode} / ${bank.branchCode}', 'Bank Code / Branch Code'],
    ],
  },
  {
    group: 'PI 明细行（另有报价单明细的全部字段）',
    rows: [['${item.hsCode} / ${item.origin}', 'HS 编码 / 原产国']],
  },
  {
    group: 'PI 费用行（运费、手续费；整单折扣作为一行负数「Discount」输出）',
    rows: [
      [
        '${fee.no} / ${fee.name} / ${fee.amount} / ${fee.remark}',
        '序号（接着型号行编号）/ 费用名称 / 金额（数字）/ 备注',
      ],
    ],
  },
];

/** 到货清单、发货清单（单据类型 6、7）的占位符：只有页头，发货清单另有出运信息 */
const listPlaceholders = (
  shipping: boolean,
): { group: string; rows: [string, string][] }[] => [
  {
    group: '正文位置（必填，放在 A 列，只能有一个）',
    rows: [['${list.body}', '清单正文从这一行开始']],
  },
  {
    group: '页头',
    rows: [
      ['${doc.ref}', shipping ? '出库单号（合并打包时写全部）' : '订单号'],
      ['${doc.date}', '导出日期'],
      ['${customer.name}', '客户名称'],
      ['${pi.no}', 'PI 号'],
      ['${seller.name}', '业务员姓名'],
      ['${seller.email}', '业务员邮箱'],
      ['${seller.phone}', '业务员电话'],
      ...(shipping
        ? ([
            ['${ship.via}', '货代 / 快递，还没出运时为 To be advised'],
            ['${ship.trackingNo}', '运单号，同上'],
            ['${ship.date}', '出运日期，同上'],
          ] as [string, string][])
        : []),
    ],
  },
];

const DocumentTemplatePage: React.FC = () => {
  const { message, modal } = App.useApp();
  const confirmDanger = useConfirmDanger();
  const { palette } = useAppTheme();
  const wide = useWide();
  const access = useAccess() as Record<string, boolean>;
  const canEdit = !!access['system:document-template:edit'];
  const [types, setTypes] = useState<TemplateType[]>();
  const [docType, setDocType] = useState(1);
  const [versions, setVersions] = useState<TemplateVersion[]>();
  const [error, setError] = useState<string>();
  const [helpOpen, setHelpOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [file, setFile] = useState<File>();
  const [note, setNote] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [textPreview, setTextPreview] = useState<string>();
  const fileInput = useRef<HTMLInputElement>(null);

  const current = types?.find((t) => t.docType === docType);
  const isText = docType === TEXT_QUOTE;
  const isList = docType === ARRIVAL_LIST || docType === SHIPPING_LIST;

  const loadTypes = useCallback(() => {
    templateApi
      .types()
      .then(setTypes)
      .catch((e) => setError(readBizError(e).message));
  }, []);

  const loadVersions = useCallback(() => {
    setVersions(undefined);
    templateApi
      .versions(docType)
      .then(setVersions)
      .catch((e) => setError(readBizError(e).message));
  }, [docType]);

  useEffect(loadTypes, [loadTypes]);
  useEffect(loadVersions, [loadVersions]);

  const refresh = () => {
    // 先清掉错误，否则重试成功后仍停在错误页（UI-006）
    setError(undefined);
    loadTypes();
    loadVersions();
  };

  const openUpload = () => {
    setFile(undefined);
    setNote('');
    setProblems([]);
    const def = versions?.find((v) => v.isDefault);
    setContent(isText ? (def?.content ?? '') : '');
    setUploadOpen(true);
  };

  // 选过文件、写过版本说明或改过文字模板后关闭先确认（UI-139 第 6 批 N3）
  const requestCloseUpload = useDirtyClose({
    open: uploadOpen,
    onClose: () => setUploadOpen(false),
    dirty:
      !!file ||
      !!note.trim() ||
      (isText &&
        content !== (versions?.find((v) => v.isDefault)?.content ?? '')),
    what: '模板版本',
  });

  const nextNo =
    (versions ?? []).reduce((m, v) => Math.max(m, v.versionNo), 0) + 1;

  const submit = async () => {
    if (!note.trim()) {
      setProblems(['请填写版本说明']);
      return;
    }
    setBusy(true);
    setProblems([]);
    try {
      const v = isText
        ? await templateApi.saveText(content, note.trim())
        : await templateApi.upload(docType, file as File, note.trim());
      message.success(
        `已保存为 V${v.versionNo}，设为默认后业务员导出才会使用它`,
      );
      if (v.warnings?.length) {
        modal.info({
          title: '已保存，有一点提醒',
          content: v.warnings.join('\n'),
        });
      }
      setUploadOpen(false);
      refresh();
    } catch (e) {
      const err = readBizError(e);
      const detail = err.detail as unknown;
      setProblems(
        Array.isArray(detail)
          ? [err.message, ...(detail as string[])]
          : [err.message],
      );
    } finally {
      setBusy(false);
    }
  };

  const setDefault = (v: TemplateVersion) => {
    const old = versions?.find((x) => x.isDefault);
    modal.confirm({
      title: `把 V${v.versionNo} 设为默认版本？`,
      icon: (
        <span className="anticon" style={{ color: palette.orange }}>
          <Star size="1em" />
        </span>
      ),
      content: `设为默认后，所有业务员导出的${current?.name.split(' ')[0] ?? '单据'}都使用 V${v.versionNo}${old ? `（原默认 V${old.versionNo}）` : ''}。本次切换会记入操作日志。建议先「预览导出」确认效果。`,
      okText: '设为默认',
      onOk: async () => {
        try {
          await templateApi.setDefault(v.id);
          message.success(`已把 V${v.versionNo} 设为默认`);
          refresh();
        } catch (e) {
          message.error(readBizError(e).message);
        }
      },
    });
  };

  const toggle = async (v: TemplateVersion) => {
    try {
      await templateApi.setEnabled(v.id, !v.enabled);
      message.success(
        v.enabled ? `已停用 V${v.versionNo}` : `已启用 V${v.versionNo}`,
      );
      refresh();
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  const preview = async (v: TemplateVersion) => {
    try {
      if (isText) {
        setTextPreview((await templateApi.preview(v.id, 'text')) as string);
      } else {
        await templateApi.preview(v.id, 'pdf');
      }
    } catch (e) {
      message.error((e as Error).message || readBizError(e).message);
    }
  };

  const versionColumns: TableColumnsType<TemplateVersion> = [
    {
      title: '版本',
      key: 'v',
      width: 64,
      render: (_, v) => <b>V{v.versionNo}</b>,
    },
    {
      title: '状态',
      key: 's',
      width: 84,
      render: (_, v) =>
        v.isDefault ? (
          <Pill tone="gray" dot>
            默认
          </Pill>
        ) : !v.enabled ? (
          <Pill tone="mute">已停用</Pill>
        ) : null,
    },
    {
      title: '版本说明',
      width: 196,
      key: 'n',
      render: (_, v) => (
        <span
          title={[v.note, v.builtin ? '' : v.fileName]
            .filter(Boolean)
            .join(' · ')}
          style={{
            display: 'block',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            color: v.enabled ? palette.ink : palette.sub,
          }}
        >
          {v.note}
          {v.fileName && !v.builtin && (
            <span style={{ color: palette.mute, fontSize: 12 }}>
              {' '}
              · {v.fileName}
            </span>
          )}
        </span>
      ),
    },
    {
      title: '上传',
      key: 'u',
      width: 190,
      render: (_, v) => (
        <>
          <EllipsisText
            text={v.uploadedByName ?? '—'}
            style={{ color: palette.sub }}
          />
          <div
            style={{ fontSize: 12, color: palette.mute, whiteSpace: 'nowrap' }}
          >
            {formatDateTime(v.createTime).slice(0, 16)}
          </div>
        </>
      ),
    },
    {
      title: '操作',
      fixed: 'right',
      key: 'a',
      // 预览导出、下载（文本模板为查看）放行内；设为默认、停用收进「更多」（ui-redesign S6）
      width: rowActionsWidth(canEdit ? 3 : 2),
      render: (_, v) => (
        <RowActions
          inline={[
            {
              key: 'preview',
              label: '预览导出',
              icon: <FileOutput size={18} />,
              onClick: () => preview(v),
              disabledReason: current?.generatable
                ? undefined
                : '生成功能随发货模块上线，暂时只能下载模板查看',
            },
            {
              key: 'download',
              label: isText ? '查看' : '下载',
              icon: isText ? <Eye size={18} /> : <Download size={18} />,
              onClick: () =>
                isText
                  ? setTextPreview(v.content ?? '')
                  : templateApi
                      .download(v.id)
                      .catch((e) => message.error(e.message)),
            },
          ]}
          more={[
            canEdit &&
              !v.isDefault &&
              v.enabled && {
                key: 'default',
                label: '设为默认',
                icon: <Star size={16} />,
              },
            canEdit &&
              !v.isDefault && {
                key: 'toggle',
                label: v.enabled ? '停用' : '启用',
                icon: v.enabled ? <Ban size={16} /> : <CircleCheck size={16} />,
              },
          ]}
          onMore={(key) => {
            if (key === 'default') setDefault(v);
            if (key !== 'toggle') return;
            if (!v.enabled) toggle(v);
            else
              confirmDanger({
                title: `停用「V${v.versionNo}」？`,
                content: '停用后不能设为默认版本，需要时可以再启用。',
                okText: '停用',
                onOk: () => toggle(v),
              });
          }}
        />
      ),
    },
  ];

  if (error) return <ErrorHint page message={error} onRetry={refresh} />;

  const builtin = versions?.find((v) => v.builtin);

  return (
    <div>
      <PageHeader
        help="报价单、PI、CI、PL、文字报价与交付跟进的两份清单统一管理；每类单据只有一个默认版本，所有业务员导出都用它"
        extra={
          <>
            <Button
              type="text"
              icon={<Book size="1em" />}
              style={{ color: palette.link }}
              onClick={() => setHelpOpen(true)}
            >
              占位符说明
            </Button>
            {!isText && builtin && (
              <Button
                type="text"
                icon={<Download size="1em" />}
                style={{ color: palette.link }}
                onClick={() =>
                  templateApi
                    .download(builtin.id)
                    .catch((e) => message.error(e.message))
                }
              >
                下载示例模板
              </Button>
            )}
            {canEdit && (
              <Button
                type="primary"
                icon={<Upload size="1em" />}
                onClick={openUpload}
              >
                {isText ? '编辑新版本' : '上传新版本'}
              </Button>
            )}
          </>
        }
      />
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: wide ? '260px minmax(0, 1fr)' : 'minmax(0, 1fr)',
          gap: 16,
          alignItems: 'start',
        }}
      >
        <div style={{ display: 'grid', gap: 10 }}>
          {!types && <Skeleton active />}
          {types?.map((t) => {
            const active = t.docType === docType;
            return (
              <button
                key={t.docType}
                type="button"
                onClick={() => setDocType(t.docType)}
                style={{
                  all: 'unset',
                  cursor: 'pointer',
                  padding: '14px 16px',
                  borderRadius: 14,
                  ...choiceCard(palette, active),
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span style={{ flex: 1 }}>
                  <span
                    style={{
                      display: 'block',
                      fontWeight: 600,
                      color: active ? palette.link : palette.ink,
                    }}
                  >
                    {t.name}
                  </span>
                  <span style={{ fontSize: 12, color: palette.mute }}>
                    默认 V{t.defaultVersionNo ?? '—'} · {t.versionCount} 个版本
                  </span>
                </span>
                {!t.generatable && (
                  <span style={{ fontSize: 12, color: palette.sub }}>
                    生成随发货模块上线
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div>
          <Card style={{ padding: 0, overflow: 'hidden' }}>
            {!versions ? (
              <Skeleton active style={{ padding: 24 }} />
            ) : (
              <Table<TemplateVersion>
                scroll={{ x: tableScrollX(versionColumns) }}
                rowKey="id"
                pagination={false}
                dataSource={versions}
                columns={versionColumns}
              />
            )}
          </Card>
          <Callout onPage style={{ marginTop: 12 }}>
            版本保存后不能修改，要调整就上传新版本；设为默认前可以先「预览导出」用示例数据看效果。默认版本不能停用。
          </Callout>
        </div>
      </div>

      <Modal
        open={uploadOpen}
        title={
          isText
            ? '文字报价模板新版本'
            : `上传${current?.name.split(' ')[0] ?? ''}模板新版本`
        }
        onCancel={requestCloseUpload}
        onOk={submit}
        okText={`保存为 V${nextNo}`}
        okButtonProps={{ disabled: isText ? !content.trim() : !file }}
        confirmLoading={busy}
        width={600}
      >
        {isText ? (
          <>
            <div style={{ marginBottom: 6, color: palette.sub }}>模板内容</div>
            <Input.TextArea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              autoSize={{ minRows: 4, maxRows: 12 }}
              maxLength={2000}
              style={{
                fontFamily: MONO_FONT,
                fontSize: 13,
              }}
              aria-label="文字报价模板内容"
            />
          </>
        ) : (
          <>
            <input
              ref={fileInput}
              type="file"
              accept=".xlsx"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f && f.size > 5 * 1024 * 1024) {
                  setProblems(['模板文件不能超过 5MB']);
                } else {
                  setFile(f);
                  setProblems([]);
                }
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              style={{
                all: 'unset',
                boxSizing: 'border-box',
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '14px 16px',
                borderRadius: 12,
                cursor: 'pointer',
                background: palette.inset,
                border: `1px dashed ${palette.control}`,
              }}
            >
              <FileSpreadsheet
                size="1em"
                style={{ fontSize: 20, color: palette.green }}
              />
              <span style={{ flex: 1 }}>
                <span
                  style={{
                    display: 'block',
                    fontWeight: 600,
                    color: palette.ink,
                  }}
                >
                  {file ? file.name : '选择 Excel 模板（.xlsx，不超过 5MB）'}
                </span>
                {file && (
                  <span style={{ fontSize: 12, color: palette.mute }}>
                    {Math.ceil(file.size / 1024)} KB
                  </span>
                )}
              </span>
              <span style={{ color: palette.link }}>
                {file ? '重新选择' : '选择文件'}
              </span>
            </button>
          </>
        )}
        {problems.length > 0 && (
          <Alert
            style={{ marginTop: 12 }}
            type="error"
            showIcon
            icon={<CircleX size="1em" />}
            title={problems[0]}
            description={
              problems.length > 1
                ? problems.slice(1).map((p) => <div key={p}>· {p}</div>)
                : undefined
            }
          />
        )}
        <FieldLabel required style={{ marginTop: 16 }}>
          版本说明
        </FieldLabel>
        <Input
          value={note}
          maxLength={200}
          onChange={(e) => setNote(e.target.value)}
          placeholder="说明这一版改了什么，如「更换公司新地址」"
          aria-label="版本说明"
        />
        <div style={{ fontSize: 12, color: palette.mute, marginTop: 8 }}>
          {isList
            ? '在示例模板的标题上方加公司抬头和 Logo，保留 A 列的 ${list.body}。'
            : '看不懂占位符？'}
          打开「
          <button
            type="button"
            className="zhul-link"
            onClick={() => setHelpOpen(true)}
          >
            占位符说明
          </button>
          」，或下载示例模板照着改。
        </div>
      </Modal>

      <Modal
        mask={{ closable: true }}
        open={textPreview != null}
        title="文字报价（示例数据）"
        footer={null}
        onCancel={() => setTextPreview(undefined)}
        width={640}
      >
        <pre
          style={{
            whiteSpace: 'pre-wrap',
            fontSize: 13,
            background: palette.inset,
            padding: 12,
            borderRadius: 10,
            margin: 0,
          }}
        >
          {textPreview}
        </pre>
      </Modal>

      <Drawer
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        title={`占位符说明 · ${current?.name ?? ''}`}
        size={560}
      >
        {isList ? (
          <p style={{ color: palette.sub }}>
            模板只管页头：在 ${'{list.body}'} 上方放公司抬头、Logo
            和标题，系统从这一行起写表格和照片，这一行下面的内容导出时会清掉。正文用
            A–H 八列，这几列的列宽、纸张和页码由系统设定。
          </p>
        ) : (
          <p style={{ color: palette.sub }}>
            在 Excel
            单元格里写上占位符，导出时替换成报价单内容。整格只有一个数字类占位符时会写成数字，公式可以正常计算；明细行和费用行各只能有一行，合计公式写成只引用这一行（如
            =SUM(K11:K11)），导出时会自动扩展到全部行。
          </p>
        )}
        {(isList
          ? listPlaceholders(docType === SHIPPING_LIST)
          : docType === 2
            ? [...PI_PLACEHOLDERS, ...PLACEHOLDERS.slice(1, 3)]
            : PLACEHOLDERS
        ).map((g) => (
          <div key={g.group} style={{ marginBottom: 16 }}>
            <b style={{ color: palette.ink }}>{g.group}</b>
            {g.rows.map(([k, v]) => (
              <div
                key={k}
                style={{
                  display: 'flex',
                  gap: 12,
                  padding: '6px 0',
                  borderBottom: `1px solid ${palette.hairline}`,
                }}
              >
                {/* 占位符悬停一键复制（CopyText），不用手打；不能点的文字不用主题色（UI-139） */}
                <span style={{ flex: 1, minWidth: 0 }}>
                  <CopyText text={k}>
                    <code
                      style={{
                        color: palette.ink,
                        fontSize: 12,
                        fontFamily: MONO_FONT,
                      }}
                    >
                      {k}
                    </code>
                  </CopyText>
                </span>
                <span style={{ width: 200, color: palette.sub, fontSize: 13 }}>
                  {v}
                </span>
              </div>
            ))}
          </div>
        ))}
      </Drawer>
    </div>
  );
};

export default DocumentTemplatePage;
