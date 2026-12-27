import dayjs from 'dayjs';
import { useEffect, useState } from 'react';
import { iso } from './components';
import {
  ACCOUNT_ANSWER,
  ANSWER_STAGES,
  type ExtractResult,
  type FollowupItem,
  followupApi,
  type RecordRequest,
  TOUCH,
} from './service';
import {
  applyAiAnswers,
  emptyAnswers,
  needsAfterSales,
  stageKind,
  stagePayload,
  validateStage,
} from './stageForm';

/**
 * 一次确认、电话沟通共用：不展开「记一次跟进」的整张表，直接保存。
 * 阶段问题答不全，或保存后还要接着建售后单、询盘、停止开发的，返回 blocked，改用整张表填。
 */
export const quickPlan = (
  docs: FollowupItem[],
  ai?: ExtractResult['result'],
): { blocked?: string; payload: Partial<RecordRequest> } => {
  const lead = docs[0];
  const itemIds = docs.length > 1 ? docs.map((d) => d.id) : undefined;
  const payload = { itemId: lead?.id, itemIds };
  if (new Set(docs.map((d) => d.stageCode)).size > 1)
    return docs.some((d) => ANSWER_STAGES.includes(d.stageCode))
      ? { blocked: '几张单据阶段不同，要先选这次说的是哪张', payload }
      : { payload };
  const kind = stageKind(lead);
  const answers = ai
    ? applyAiAnswers(kind, emptyAnswers(), ai, lead?.stageCode)
    : emptyAnswers();
  const next =
    needsAfterSales(kind, answers) ||
    (kind === 'account' && answers.accountAnswer === ACCOUNT_ANSWER.NEW_NEED) ||
    (kind === 'develop' && answers.touchResult === TOUCH.REFUSED);
  const missing = validateStage(kind, answers, iso(dayjs()));
  return {
    blocked:
      next || missing
        ? `客户在「${lead?.stageName ?? ''}」，还要多填一项`
        : undefined,
    payload: { ...payload, ...stagePayload(kind, answers, lead?.stageCode) },
  };
};

/** 客户当前跟进的单据；没取到时为空，保存时由后端按客户取 */
export const useCurrentDocs = (customerId?: number) => {
  const [state, setState] = useState<{ docs: FollowupItem[]; ready: boolean }>({
    docs: [],
    ready: false,
  });
  useEffect(() => {
    setState({ docs: [], ready: false });
    if (!customerId) return;
    let alive = true;
    followupApi
      .customerSummary(customerId)
      .then(
        (s) =>
          alive &&
          setState({
            docs: s.currentItems ?? (s.current ? [s.current] : []),
            ready: true,
          }),
      )
      .catch(() => alive && setState({ docs: [], ready: true }));
    return () => {
      alive = false;
    };
  }, [customerId]);
  return state;
};

export const newKey = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
