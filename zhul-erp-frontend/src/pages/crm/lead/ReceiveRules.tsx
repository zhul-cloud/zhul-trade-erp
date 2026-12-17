import { App, Button, Form, Select, Skeleton } from 'antd';
import dayjs from 'dayjs';
import React, { useCallback, useEffect, useState } from 'react';
import { readBizError } from '@/pages/crm/opportunity/service';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { DICT_SOURCE_CHANNEL, useDictOptions } from '@/utils/dict';
import { PartTitle } from './components';
import { shortTime } from './constants';
import {
  mailboxApi,
  type PlatformSender,
  type ReceiveRules as Rules,
} from './service';

const EMAIL = /^[a-z0-9._%+-]+@[a-z0-9.-]+$/;

/** 地址不对时说明原因；平台换域名的情况由后端同样把关 */
const problem = (address: string, platform: string, domain: string) => {
  if (!EMAIL.test(address)) return `${address} 不是正确的邮箱地址`;
  if (!address.endsWith(`@${domain}`) && !address.endsWith(`.${domain}`))
    return `${address} 不是${platform}的邮箱，地址须以 ${domain} 结尾`;
  return undefined;
};

/** 收件规则：平台通知地址，和近 7 天没收的平台邮件（spec crm/lead-intake「收件规则」） */
const ReceiveRules: React.FC<{
  /** 有没保存的改动时通知外层，关闭前先确认 */
  onDirty: (dirty: boolean) => void;
}> = ({ onDirty }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const { labelOf } = useDictOptions(DICT_SOURCE_CHANNEL);
  const [form] = Form.useForm<Record<string, string[]>>();
  const [rules, setRules] = useState<Rules>();
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  /** 正在提交：save 保存表单，其他为正在加入的地址 */
  const [busy, setBusy] = useState('');
  const [saveError, setSaveError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setRules(await mailboxApi.rules());
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const stop = () => {
    setEditing(false);
    onDirty(false);
  };
  const edit = (platforms: PlatformSender[]) => {
    setSaveError('');
    form.setFieldsValue(
      Object.fromEntries(platforms.map((p) => [p.channel, p.addresses])),
    );
    setEditing(true);
  };
  const save = async (values: Record<string, string[]>) => {
    setBusy('save');
    setSaveError('');
    try {
      await mailboxApi.savePlatformSenders(
        Object.entries(values).map(([channel, addresses]) => ({
          channel: Number(channel),
          addresses,
        })),
      );
      message.success('已保存，之后到达的邮件按新规则收');
      stop();
      await load();
    } catch (e) {
      setSaveError(readBizError(e).message);
    } finally {
      setBusy('');
    }
  };
  const add = async (address: string) => {
    setBusy(address);
    try {
      await mailboxApi.addPlatformSender(address);
      message.success('已加入，以后会收这个地址发来的邮件');
      await load();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy('');
    }
  };

  if (error) return <ErrorHint message={error} onRetry={load} />;
  if (!rules) return <Skeleton active />;

  const list: React.CSSProperties = {
    padding: '4px 16px',
    borderRadius: 10,
    background: palette.inset,
  };
  const row = (first: boolean): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'baseline',
    gap: 12,
    padding: '11px 0',
    borderTop: first ? undefined : `1px solid ${palette.hairline}`,
  });
  const platform = (channel: number) => (
    <span
      style={{ flex: 'none', width: 112, fontSize: 13, color: palette.mute }}
    >
      {labelOf(channel)}
    </span>
  );
  const address: React.CSSProperties = {
    flex: 1,
    minWidth: 0,
    color: palette.ink,
    overflowWrap: 'anywhere',
  };

  return (
    <>
      {editing ? (
        <div
          style={{
            padding: 16,
            borderRadius: 10,
            border: `1px solid ${palette.hairline}`,
          }}
        >
          <div
            style={{ marginBottom: 12, fontWeight: 600, color: palette.ink }}
          >
            平台通知地址
          </div>
          <Form
            form={form}
            layout="vertical"
            onValuesChange={() => {
              setSaveError('');
              onDirty(true);
            }}
            onFinish={save}
          >
            {rules.platforms.map((p) => (
              <Form.Item
                key={p.channel}
                name={String(p.channel)}
                label={labelOf(p.channel)}
                normalize={(v: string[]) => [
                  ...new Set(
                    v.map((a) => a.trim().toLowerCase()).filter(Boolean),
                  ),
                ]}
                rules={[
                  { required: true, message: '至少填一个通知地址' },
                  {
                    validator: async (_, v?: string[]) => {
                      const bad = v
                        ?.map((a) => problem(a, labelOf(p.channel), p.domain))
                        .find(Boolean);
                      if (bad) throw new Error(bad);
                    },
                  },
                ]}
              >
                <Select
                  mode="tags"
                  open={false}
                  suffixIcon={null}
                  tokenSeparators={[',', '，', ';', '；', ' ']}
                  placeholder={`name@${p.domain}`}
                />
              </Form.Item>
            ))}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                role="status"
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: 13,
                  color: saveError ? palette.redInk : palette.mute,
                  overflowWrap: 'anywhere',
                }}
              >
                {saveError || '输入地址后按回车，可以填多个'}
              </span>
              <Button onClick={stop}>取消</Button>
              <Button
                type="primary"
                htmlType="submit"
                loading={busy === 'save'}
              >
                保存
              </Button>
            </div>
          </Form>
        </div>
      ) : (
        <section>
          <PartTitle
            title="平台通知地址"
            note="平台邮件只收这些地址发来的"
            action={
              <button
                type="button"
                className="zhul-link"
                onClick={() => edit(rules.platforms)}
              >
                修改
              </button>
            }
          />
          <div style={list}>
            {rules.platforms.map((p, i) => (
              <div key={p.channel} style={row(i === 0)}>
                {platform(p.channel)}
                <span style={address}>
                  {p.addresses.map((a) => (
                    <div key={a} style={{ lineHeight: 1.6 }}>
                      {a}
                    </div>
                  ))}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
      {!editing && rules.skipped.length > 0 && (
        <section>
          <PartTitle
            title="没收的平台邮件"
            note="近 7 天 · 如有询盘通知，点「加入」以后就会收"
          />
          <div style={list}>
            {rules.skipped.map((s, i) => (
              <div key={s.address} style={row(i === 0)}>
                {platform(s.channel)}
                <span style={address}>{s.address}</span>
                <span
                  className="num"
                  style={{ flex: 'none', fontSize: 13, color: palette.sub }}
                >
                  {s.count} 封
                </span>
                <span
                  className="num"
                  style={{
                    flex: 'none',
                    minWidth: 76,
                    fontSize: 12,
                    textAlign: 'right',
                    color: palette.mute,
                  }}
                >
                  {dayjs(s.lastAt).isSame(dayjs(), 'day') && '今天 '}
                  {shortTime(s.lastAt)}
                </span>
                <button
                  type="button"
                  className="zhul-link"
                  aria-label={`加入 ${s.address}`}
                  disabled={!!busy}
                  onClick={() => add(s.address)}
                >
                  加入
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
};

export default ReceiveRules;
