import { history, useAccess } from '@umijs/max';
import { App, Button } from 'antd';
import {
  ArrowUpRight,
  CircleCheck,
  CircleDashed,
  FileCheck,
  ListChecks,
  Sparkles,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { elapsed } from '@/pages/product/fact-tasks/AiGenerate';
import { UploadDrawer } from '@/pages/product/fact-tasks/UploadDrawer';
import { AI_STATUS, contentApi } from '@/pages/product/service';
import { useAppTheme } from '@/theme/AppTheme';
import { type ListingDetail, readBizError } from './service';

/** 生成中时多久刷新一次详情 */
const POLL_MS = 10000;
const MARKETING_EDIT = 'operations:marketing:edit';

/**
 * 资料待补的任务（spec product/listing-task「资料待补的任务」）：列出还缺的项，
 * 在这里发起 AI 生成资料与营销内容、查看并确认写入，或去核对资料；补齐后任务自动转为待发布。
 * AI 不自动发起（额度要可控），发起要有营销任务的维护权限。
 */
const NeedContent: React.FC<{
  detail: ListingDetail;
  /** 重新取详情（AI 状态、缺少的项） */
  reload: () => void;
}> = ({ detail, reload }) => {
  const { palette } = useAppTheme();
  const { message, modal } = App.useApp();
  const access = useAccess() as Record<string, boolean>;
  const canAi = !!access[MARKETING_EDIT];
  const [reviewing, setReviewing] = useState(false);
  const t = detail.task;
  const ai = detail.ai ?? undefined;
  const missing = detail.missing ?? [];
  const facts = missing.includes('资料待核');
  const content = missing.filter((m) => m !== '资料待核');
  const working =
    ai?.status === AI_STATUS.QUEUED || ai?.status === AI_STATUS.RUNNING;
  const pendingResult = ai?.status === AI_STATUS.PENDING;

  // 排队中、生成中：定时刷新，生成完就能看到「查看并确认写入」
  useEffect(() => {
    if (!working) return undefined;
    const timer = window.setInterval(reload, POLL_MS);
    return () => window.clearInterval(timer);
  }, [working, reload]);

  const start = () =>
    modal.confirm({
      title: 'AI 生成资料与营销内容？',
      content:
        '生成一份中文资料包，以及本公司启用平台的营销包；生成后要确认才写入，资料仍需人工核对。',
      okText: '开始生成',
      onOk: async () => {
        try {
          await contentApi.aiStart([t.productId]);
          message.success('已开始 AI 生成');
          reload();
        } catch (e) {
          message.error(readBizError(e).message);
        }
      },
    });

  const contentLine = () => {
    if (!content.length) return null;
    if (ai?.status === AI_STATUS.QUEUED)
      return ai.queueAhead
        ? `AI 排队中，前面还有 ${ai.queueAhead} 个`
        : 'AI 马上开始生成';
    if (ai?.status === AI_STATUS.RUNNING)
      return `AI 生成中，已用 ${elapsed(ai.startedAt)}，可以先离开页面`;
    if (pendingResult) return 'AI 已生成，确认后写入';
    // 「英文营销内容未写入」「俄文营销内容未写入」→「英文、俄文都未写入」
    const langs = content
      .map((m) => m.replace('营销内容未写入', ''))
      .filter(Boolean);
    return langs.length
      ? `${langs.join('、')}${langs.length > 1 ? '都' : ''}未写入`
      : '还没写入';
  };

  const item = (
    done: boolean,
    title: string,
    sub: React.ReactNode,
    action?: React.ReactNode,
  ) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      {done ? (
        <CircleCheck size={18} style={{ color: palette.green, flex: 'none' }} />
      ) : (
        <CircleDashed size={18} style={{ color: palette.mute, flex: 'none' }} />
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{ fontWeight: 600, color: done ? palette.sub : palette.ink }}
        >
          {title}
        </div>
        <div style={{ fontSize: 12, color: palette.sub }}>{sub}</div>
      </div>
      {action}
    </div>
  );

  return (
    <div
      style={{
        display: 'grid',
        gap: 14,
        padding: '16px 20px',
        borderRadius: 12,
        background: palette.inset,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          fontSize: 16,
          fontWeight: 600,
          color: palette.ink,
        }}
      >
        <ListChecks size={18} />
        还缺 {(facts ? 1 : 0) + (content.length ? 1 : 0)}{' '}
        项，补齐后自动转为「待发布」
      </div>
      {item(
        !content.length,
        `${t.platform === 'site' ? '独立站' : t.platformLabel}营销内容`,
        content.length ? contentLine() : '已写入',
        content.length > 0 &&
          canAi &&
          (pendingResult ? (
            <Button
              type="primary"
              icon={<FileCheck size="1em" />}
              onClick={() => setReviewing(true)}
            >
              查看并确认写入
            </Button>
          ) : working ? (
            <Button disabled>生成中…</Button>
          ) : (
            <Button
              type="primary"
              icon={<Sparkles size="1em" />}
              onClick={start}
            >
              AI 生成资料与营销内容
            </Button>
          )),
      )}
      {item(
        !facts,
        '商品资料核对',
        facts ? '资料待核' : '已核对',
        facts && (
          <Button
            icon={<ArrowUpRight size="1em" />}
            onClick={() => history.push(`/product/products/${t.productId}`)}
          >
            去核对资料
          </Button>
        ),
      )}
      {content.length > 0 && !canAi && (
        <div style={{ fontSize: 12, color: palette.sub }}>
          发起 AI 生成需要营销任务的维护权限，可请有权限的同事处理。
        </div>
      )}
      <UploadDrawer
        entry="combined"
        open={reviewing && !!ai}
        product={{
          id: t.productId,
          label: [t.brand, t.model].filter(Boolean).join(' · '),
        }}
        aiJobId={ai?.id}
        onClose={() => setReviewing(false)}
        onDone={reload}
      />
    </div>
  );
};

export default NeedContent;
