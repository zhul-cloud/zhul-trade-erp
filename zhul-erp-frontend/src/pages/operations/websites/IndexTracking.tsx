import { Link } from '@umijs/max';
import { App, Button, Input, Select, Switch } from 'antd';
import {
  ArrowRight,
  CircleAlert,
  FileUp,
  ListRestart,
  Lock,
} from 'lucide-react';
import React, { useState } from 'react';
import { HelpTip } from '@/components/ListLayout';
import { Pill } from '@/pages/inquiry/shared/components';
import { ImportModal } from '@/pages/operations/index-tasks/ImportModal';
import {
  type EngineSetting,
  engineLabel,
  INDEX_PATH,
  type IndexSetting,
  indexApi,
} from '@/pages/operations/index-tasks/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatDateTime } from '@/utils/format';
import { MONO } from './components';
import { languageLabel, readBizError, siteApi } from './service';

/** 收录设置的可编辑部分；服务账号密钥只写不读 */
export interface IndexForm {
  engines: EngineSetting[];
  gscKey: string;
  removeGscKey: boolean;
}

export const toIndexForm = (s: IndexSetting): IndexForm => ({
  engines: s.engines.map((e) => ({ ...e, langs: [...e.langs] })),
  gscKey: '',
  removeGscKey: false,
});

export const INDEX_HELP =
  '站点每次发布，新上线的页面按这里的设置生成收录记录，在「运营管理 → 收录任务」里跟进。改设置只影响以后发布的链接，已有记录不变。';

/** 左侧「收录跟踪」：每个搜索引擎是否跟踪、链接语言、提交方式 */
export const IndexSettingBody: React.FC<{
  setting: IndexSetting;
  value: IndexForm;
  onChange: (v: IndexForm) => void;
  readOnly: boolean;
}> = ({ setting, value, onChange, readOnly }) => {
  const { palette } = useAppTheme();
  const setEngine = (i: number, patch: Partial<EngineSetting>) =>
    onChange({
      ...value,
      engines: value.engines.map((e, k) => (k === i ? { ...e, ...patch } : e)),
    });
  const langOptions = setting.siteLangs.map((c) => ({
    value: c,
    label: languageLabel(c),
  }));
  const keyTag = value.removeGscKey ? (
    <Pill tone="orange">保存后删除</Pill>
  ) : setting.gscConfigured ? (
    <Pill tone="green" title={setting.gscAccount}>
      <Lock size="1em" /> 已配置
      {setting.gscAccount ? ` · ${setting.gscAccount}` : ''}
    </Pill>
  ) : (
    <Pill tone="mute">未配置</Pill>
  );
  const cell: React.CSSProperties = {
    padding: '14px 12px',
    borderTop: `1px solid ${palette.hairline}`,
    minWidth: 0,
  };
  const head: React.CSSProperties = {
    padding: '8px 12px',
    fontSize: 13,
    color: palette.sub,
    background: palette.head,
  };
  return (
    <div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '84px 56px minmax(120px, 160px) minmax(0, 1fr)',
          alignItems: 'start',
        }}
      >
        <div style={{ ...head, borderRadius: '8px 0 0 8px' }}>搜索引擎</div>
        <div style={head}>跟踪</div>
        <div style={head}>链接语言</div>
        <div style={{ ...head, borderRadius: '0 8px 8px 0' }}>提交方式</div>
        {value.engines.map((e, i) => (
          <React.Fragment key={e.engine}>
            <div style={{ ...cell, fontWeight: 600, paddingTop: 18 }}>
              {engineLabel(e.engine)}
            </div>
            <div style={{ ...cell, paddingTop: 18 }}>
              <Switch
                size="small"
                checked={e.enabled}
                disabled={readOnly}
                onChange={(v) => setEngine(i, { enabled: v })}
                aria-label={`跟踪 ${engineLabel(e.engine)}`}
              />
            </div>
            <div style={cell}>
              <Select
                mode="multiple"
                value={e.langs}
                disabled={readOnly || !e.enabled}
                onChange={(v) => setEngine(i, { langs: v })}
                options={langOptions}
                placeholder="选择语言"
                style={{ width: '100%' }}
                aria-label={`${engineLabel(e.engine)} 链接语言`}
              />
            </div>
            <div
              style={{ ...cell, paddingTop: e.engine === 'google' ? 14 : 18 }}
            >
              {e.engine === 'google' ? (
                <div style={{ display: 'grid', gap: 10 }}>
                  <div>人工在 Search Console 提交</div>
                  <div style={{ display: 'grid', gap: 6 }}>
                    <span style={{ fontSize: 13, color: palette.sub }}>
                      Search Console 资源
                    </span>
                    <Input
                      value={e.gscProperty ?? ''}
                      disabled={readOnly || !e.enabled}
                      onChange={(ev) =>
                        setEngine(i, { gscProperty: ev.target.value })
                      }
                      placeholder="sc-domain:example.com"
                      aria-label="Search Console 资源"
                      spellCheck={false}
                      style={{ fontFamily: MONO }}
                    />
                  </div>
                  <div style={{ display: 'grid', gap: 6 }}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 13,
                        color: palette.sub,
                      }}
                    >
                      服务账号密钥（选填，用于每天自动查收录）
                      <HelpTip
                        heading="服务账号密钥"
                        title={
                          '在 Google Cloud 建服务账号并下载 JSON 密钥，\n再把服务账号邮箱加为 Search Console 资源的用户（受限权限即可）。\n密钥加密保存，不会再显示。'
                        }
                      />
                    </span>
                    <div style={{ position: 'relative' }}>
                      <Input.TextArea
                        value={value.gscKey}
                        onChange={(ev) =>
                          onChange({
                            ...value,
                            gscKey: ev.target.value,
                            removeGscKey: false,
                          })
                        }
                        disabled={readOnly || !e.enabled}
                        placeholder={
                          setting.gscConfigured
                            ? '留空表示不改'
                            : '粘贴 JSON 密钥，加密保存'
                        }
                        autoSize={{ minRows: 1, maxRows: 4 }}
                        spellCheck={false}
                        autoComplete="off"
                        style={{ fontFamily: MONO, paddingRight: 8 }}
                        aria-label="服务账号密钥"
                      />
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        minWidth: 0,
                        overflow: 'hidden',
                      }}
                    >
                      {keyTag}
                      {!readOnly &&
                        setting.gscConfigured &&
                        !value.removeGscKey && (
                          <Button
                            type="link"
                            size="small"
                            onClick={() =>
                              onChange({
                                ...value,
                                gscKey: '',
                                removeGscKey: true,
                              })
                            }
                          >
                            删除密钥
                          </Button>
                        )}
                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  发布时用 IndexNow 自动推送
                  {!setting.indexNowConfigured && e.engine === 'bing' && (
                    <div
                      style={{
                        display: 'flex',
                        gap: 4,
                        fontSize: 12,
                        color: palette.orange,
                        marginTop: 4,
                      }}
                    >
                      <CircleAlert
                        size={12}
                        style={{ flex: 'none', marginTop: 3 }}
                      />
                      还没有填 IndexNow 密钥（在发布方式里），Bing、Yandex
                      推送不了
                    </div>
                  )}
                </div>
              )}
            </div>
          </React.Fragment>
        ))}
      </div>
      <div
        style={{
          fontSize: 12,
          color: palette.mute,
          paddingTop: 12,
          borderTop: `1px solid ${palette.hairline}`,
        }}
      >
        改设置只影响以后发布的链接，已有记录不变
      </div>
    </div>
  );
};

/** 右侧「收录」卡：各搜索引擎的收录数、自动查收录的结果、导入追踪表、补生成 */
export const IndexCardBody: React.FC<{
  siteId: number;
  siteName: string;
  setting: IndexSetting;
  canEdit: boolean;
  canBackfill: boolean;
  onChanged: () => void;
}> = ({ siteId, siteName, setting, canEdit, canBackfill, onChanged }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [importOpen, setImportOpen] = useState(false);
  const [filling, setFilling] = useState(false);

  const backfill = async () => {
    setFilling(true);
    try {
      let job = await indexApi.backfill(siteId);
      // 读站点地图通常几秒到一分钟
      for (let i = 0; i < 90 && job.status === 1; i += 1) {
        await new Promise((r) => setTimeout(r, 2000));
        job = await siteApi.job(job.id);
      }
      if (job.status === 1) {
        message.info('还在读取站点页面，稍后刷新看结果');
      } else if (job.status === 3) {
        message.error(job.error || '补生成失败');
      } else {
        const created = job.result?.created ?? 0;
        message.success(
          created ? `已补生成 ${created} 条收录记录` : '没有缺少记录的链接',
        );
        onChanged();
      }
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setFilling(false);
    }
  };

  const stats = setting.stats ?? [];
  const google = setting.engines.find((e) => e.engine === 'google');
  return (
    <div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 64px 64px 52px',
          background: palette.inset,
          borderRadius: 8,
          padding: '6px 12px',
          rowGap: 2,
        }}
      >
        {['', '已收录', '未收录', '超期'].map((h) => (
          <div
            key={h || 'engine'}
            style={{
              fontSize: 12,
              color: palette.mute,
              textAlign: h ? 'right' : 'left',
              padding: '6px 0',
            }}
          >
            {h}
          </div>
        ))}
        {stats.map((s) => (
          <React.Fragment key={s.engine}>
            <div style={{ padding: '6px 0' }}>{engineLabel(s.engine)}</div>
            <div
              className="num"
              style={{ textAlign: 'right', padding: '6px 0' }}
            >
              {s.indexed}
            </div>
            <div
              className="num"
              style={{ textAlign: 'right', padding: '6px 0' }}
            >
              {s.notIndexed}
            </div>
            <div
              className="num"
              style={{
                textAlign: 'right',
                padding: '6px 0',
                color: s.overdue ? palette.orange : undefined,
                fontWeight: s.overdue ? 600 : undefined,
              }}
            >
              {s.overdue}
            </div>
          </React.Fragment>
        ))}
      </div>

      {google?.enabled && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 13, color: palette.sub }}>
            Google 自动查收录
          </div>
          {setting.lastError ? (
            <div
              style={{
                display: 'flex',
                gap: 6,
                marginTop: 4,
                fontSize: 13,
                color: palette.redInk,
              }}
            >
              <CircleAlert size={14} style={{ flex: 'none', marginTop: 3 }} />
              <span>
                {setting.lastError}
                <span style={{ color: palette.mute, marginLeft: 6 }}>
                  {formatDateTime(setting.lastErrorTime)}
                </span>
              </span>
            </div>
          ) : (
            <div style={{ marginTop: 4, fontSize: 13, color: palette.mute }}>
              {!setting.gscConfigured
                ? '没有配置服务账号，到 Search Console 手动确认'
                : setting.lastRunTime
                  ? `${formatDateTime(setting.lastRunTime)} ${setting.lastRunNote ?? ''}`
                  : '每天 9:00 自动查，还没有运行过'}
            </div>
          )}
        </div>
      )}

      {canEdit && (
        <>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
              marginTop: 14,
              paddingTop: 14,
              borderTop: `1px solid ${palette.hairline}`,
            }}
          >
            <Button
              icon={<FileUp size="1em" />}
              onClick={() => setImportOpen(true)}
            >
              导入追踪表
            </Button>
            {canBackfill && (
              <Button
                icon={<ListRestart size="1em" />}
                loading={filling}
                onClick={backfill}
              >
                补生成收录记录
              </Button>
            )}
          </div>
          {canBackfill && (
            <div style={{ fontSize: 12, color: palette.mute, marginTop: 8 }}>
              补生成：按站点地图给还没有记录的链接生成，已有的不动
            </div>
          )}
          <ImportModal
            open={importOpen}
            sites={[{ id: siteId, name: siteName }]}
            defaultSiteId={siteId}
            onClose={(changed) => {
              setImportOpen(false);
              if (changed) onChanged();
            }}
          />
        </>
      )}
    </div>
  );
};

export const IndexCardLink: React.FC = () => (
  <Link
    to={INDEX_PATH}
    style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
  >
    去收录任务 <ArrowRight size="1em" />
  </Link>
);
