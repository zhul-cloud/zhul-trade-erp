import { App, Button, Modal, Select, Upload } from 'antd';
import { FileText, FileUp } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Pill } from '@/components/Pill';
import { useAppTheme } from '@/theme/AppTheme';
import {
  ENGINES,
  type Engine,
  type ImportPreview,
  indexApi,
  readBizError,
} from './service';

/** 追踪表文件名猜搜索引擎：GSC → Google */
const guessEngine = (name: string): Engine | undefined => {
  const n = name.toLowerCase();
  if (n.includes('gsc') || n.includes('google')) return 'google';
  if (n.includes('bing')) return 'bing';
  if (n.includes('yandex')) return 'yandex';
  return undefined;
};

const STATUS_NAMES: Record<string, string> = {
  '2': '已提交',
  '3': '已推送',
  '5': '已收录',
  '1': '待提交',
  '4': '推送失败',
};

/**
 * 导入 Google、Bing、Yandex 的索引追踪表（Markdown，原为 llm-wiki 维护的 GSC 追踪表）：先预览更新、新建、不变、跳过，确认后导入。
 * 只往前更新：已收录的不会改回未收录。站点管理和收录任务页共用。
 */
export const ImportModal: React.FC<{
  open: boolean;
  sites: { id: number; name: string }[];
  defaultSiteId?: number;
  onClose: (changed?: boolean) => void;
}> = ({ open, sites, defaultSiteId, onClose }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [engine, setEngine] = useState<Engine>('google');
  const [siteId, setSiteId] = useState<number>();
  const [file, setFile] = useState<{
    name: string;
    content: string;
  }>();
  const [preview, setPreview] = useState<ImportPreview>();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFile(undefined);
    setPreview(undefined);
    setSiteId(defaultSiteId ?? (sites.length === 1 ? sites[0].id : undefined));
  }, [open, defaultSiteId, sites]);

  const runPreview = async (
    s: number | undefined,
    e: Engine,
    f: typeof file,
  ) => {
    setPreview(undefined);
    if (!s || !f) return;
    setLoading(true);
    try {
      setPreview(await indexApi.importPreview(s, e, f.content));
    } catch (err) {
      message.error(readBizError(err).message);
    } finally {
      setLoading(false);
    }
  };

  const pick = async (f: File) => {
    const content = await f.text();
    const next = {
      name: f.name,
      content,
    };
    const e = guessEngine(f.name) ?? engine;
    setEngine(e);
    setFile(next);
    runPreview(siteId, e, next);
    return false;
  };

  const changes = preview ? preview.update + preview.create : 0;
  const breakdown = (m?: Record<string, number>) =>
    Object.entries(m ?? {})
      .filter(([, n]) => n > 0)
      .map(([k, n]) => `${STATUS_NAMES[k] ?? k} ${n}`)
      .join(' · ');

  return (
    <Modal
      title="导入追踪表"
      open={open}
      width={640}
      onCancel={() => onClose()}
      footer={
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <span style={{ fontSize: 12, color: palette.mute }}>
            已收录的不会改回未收录
          </span>
          <span style={{ display: 'inline-flex', gap: 8 }}>
            <Button onClick={() => onClose()}>取消</Button>
            <Button
              type="primary"
              loading={saving}
              disabled={!preview || changes === 0}
              onClick={async () => {
                if (!preview) return;
                setSaving(true);
                try {
                  const r = await indexApi.importConfirm(preview.token);
                  message.success(
                    `已导入：更新 ${r.update} 条，新建 ${r.create} 条`,
                  );
                  onClose(true);
                } catch (err) {
                  message.error(readBizError(err).message);
                } finally {
                  setSaving(false);
                }
              }}
            >
              {preview && changes > 0 ? `导入 ${changes} 条` : '导入'}
            </Button>
          </span>
        </div>
      }
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <div
          style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: 12 }}
        >
          <div style={{ display: 'grid', gap: 6 }}>
            <span>搜索引擎</span>
            <Select<Engine>
              value={engine}
              onChange={(v) => {
                setEngine(v);
                runPreview(siteId, v, file);
              }}
              options={ENGINES}
              aria-label="搜索引擎"
            />
          </div>
          <div style={{ display: 'grid', gap: 6 }}>
            <span>站点</span>
            <Select
              value={siteId}
              onChange={(v) => {
                setSiteId(v);
                runPreview(v, engine, file);
              }}
              placeholder="选择站点"
              options={sites.map((s) => ({ value: s.id, label: s.name }))}
              aria-label="站点"
            />
          </div>
        </div>

        {file ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 12px',
              borderRadius: 8,
              background: palette.inset,
            }}
          >
            <FileText size={16} color={palette.mute} aria-hidden />
            <span style={{ flex: 1, minWidth: 0 }}>
              {file.name}
              {preview && (
                <span
                  style={{ marginLeft: 8, fontSize: 12, color: palette.mute }}
                >
                  {preview.total} 行
                </span>
              )}
            </span>
            <Upload
              accept=".md,.markdown,.txt"
              showUploadList={false}
              beforeUpload={pick}
            >
              <Button type="link" size="small">
                重新选择
              </Button>
            </Upload>
          </div>
        ) : (
          <Upload.Dragger
            accept=".md,.markdown,.txt"
            showUploadList={false}
            beforeUpload={pick}
          >
            <div
              style={{
                display: 'grid',
                justifyItems: 'center',
                gap: 6,
                padding: 8,
              }}
            >
              <FileUp size={24} color={palette.mute} aria-hidden />
              <div>选择或拖入追踪表</div>
              <div style={{ fontSize: 12, color: palette.mute }}>
                索引追踪表（Markdown，含 Google、Bing、Yandex 的收录状态）
              </div>
            </div>
          </Upload.Dragger>
        )}

        {file && !siteId && (
          <div style={{ color: palette.mute }}>选择站点后显示预览</div>
        )}
        {loading && <div style={{ color: palette.mute }}>正在读取…</div>}

        {preview && (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                border: `1px solid ${palette.hairline}`,
                borderRadius: 8,
              }}
            >
              {[
                {
                  label: '更新',
                  value: preview.update,
                  sub: breakdown(preview.updateByStatus) || '—',
                },
                {
                  label: '新建',
                  value: preview.create,
                  sub: breakdown(preview.createByStatus) || '没有记录的链接',
                },
                {
                  label: '不变',
                  value: preview.unchanged,
                  sub: '已经一样或更靠后',
                },
                {
                  label: '跳过',
                  value: preview.skip,
                  sub: preview.skip ? '见下方' : '—',
                  warn: preview.skip > 0,
                },
              ].map((c, i) => (
                <div
                  key={c.label}
                  style={{
                    padding: '12px 14px',
                    borderLeft: i ? `1px solid ${palette.hairline}` : undefined,
                    minWidth: 0,
                  }}
                >
                  <div style={{ fontSize: 12, color: palette.mute }}>
                    {c.label}
                  </div>
                  <div
                    className="num"
                    style={{
                      fontSize: 20,
                      fontWeight: 600,
                      color: c.warn ? palette.orange : palette.ink,
                    }}
                  >
                    {c.value}
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: palette.mute,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={c.sub}
                  >
                    {c.sub}
                  </div>
                </div>
              ))}
            </div>

            {preview.skipped.length > 0 && (
              <div style={{ display: 'grid', gap: 8 }}>
                <b>跳过的行</b>
                <div
                  style={{
                    border: `1px solid ${palette.hairline}`,
                    borderRadius: 8,
                    maxHeight: 200,
                    overflow: 'auto',
                  }}
                >
                  {preview.skipped.map((s, i) => (
                    <div
                      key={`${s.line}-${s.url}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: '8px 12px',
                        borderTop: i
                          ? `1px solid ${palette.hairline}`
                          : undefined,
                      }}
                    >
                      <span
                        className="num"
                        style={{
                          fontSize: 12,
                          color: palette.mute,
                          flex: 'none',
                        }}
                      >
                        第 {s.line} 行
                      </span>
                      <span
                        style={{
                          flex: 1,
                          minWidth: 0,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                        title={s.url}
                      >
                        {s.url || '—'}
                      </span>
                      <Pill tone="orange">{s.reason}</Pill>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
};
