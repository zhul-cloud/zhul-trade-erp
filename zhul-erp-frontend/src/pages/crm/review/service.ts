import { request } from '@umijs/max';

/** 每日复盘（spec crm/daily-review）；取值见 constants.ts */
export interface ReviewPerson {
  reviewId: number;
  ownerId: number;
  name: string;
  /** 1-参加复盘、2-单独看 */
  mode: number;
  status: number;
  need: number;
}

export interface ReviewSummaryRow {
  ownerId: number;
  name: string;
  commitmentDone: number;
  commitmentTotal: number;
  newOrders: number;
  newOpportunities: number;
  plans: number;
}

export interface ReviewDay {
  date: string;
  previousDate?: string;
  nextDate?: string;
  host: boolean;
  hasMembers: boolean;
  cutoffTime: string;
  quoteThreshold: number;
  quoteIdleDays: number;
  observeDays: number;
  /** 下一次整理的日期 */
  nextReviewDate: string;
  people: ReviewPerson[];
  summary?: ReviewSummaryRow[];
}

export interface EvidenceDoc {
  type: 'PI' | 'QUOTATION' | 'INQUIRY';
  id: number;
  no: string;
  currencyCode?: string;
  amount?: number;
  idleDays?: number;
  overdueDays?: number;
  waitHours?: number;
}

export interface ChatCheck {
  key: string;
  name: string;
  result: 'YES' | 'NO';
  quotes: { mine: boolean; at: string; text: string }[];
}

export interface Commitment {
  type: number;
  content: string;
  customerIds: number[];
  planDate: string;
  dayNo: number;
  result: 'DONE' | 'UNDONE' | 'PENDING';
  basis: string;
  judgedByUser: boolean;
  /** 以下只有打开「今天重点」的人才有：谁定的（1-负责人、2-系统、3-本人） */
  source?: number;
  /** 当天的重点，不是明日计划顺延来的 */
  daily?: boolean;
  /** 凭据：1-有聊天、2-有单据、3-电话，0 或空为没有 */
  evidenceType?: number;
  evidenceId?: number;
  /** 只有口头记录 */
  oral?: boolean;
  /** 今天不联系的原因 */
  skipText?: string;
}

/** 点评里的原话 */
export type ChatQuote = ChatCheck['quotes'][number];

/** 最该谈的一件 */
export interface ReviewTalk {
  kind: 'PLAN' | 'CHECK' | 'ORAL' | 'PI';
  text: string;
  customerIds: number[];
  quotes?: { customerId: number; quotes: ChatQuote[] }[];
}

export interface ReviewItem {
  id: number;
  step: number;
  reason: string;
  /** 0 为没有 */
  customerId: number;
  opportunityId: number;
  currencyCode: string;
  amount?: number;
  evidence: {
    text?: string;
    docs?: EvidenceDoc[];
    lastFollowup?: {
      at: string;
      channel?: string;
      quick: boolean;
      text?: string;
    };
    blocker?: string;
    stageCode?: string;
    stageName?: string;
    day?: number;
    lateDays?: number;
    customerIds?: number[];
    chat?: {
      checks: ChatCheck[];
      advice?: string;
      reply?: string;
      uploadId?: number;
      /** 业务员说点评不对的说明 */
      objection?: string;
    };
    commitment?: Commitment;
  };
  need: boolean;
  resolved: boolean;
  planned: boolean;
  suggestType: number;
  suggestText: string;
  decision: string;
  decisionNote?: string;
  decidedByName?: string;
  canInvalidate: boolean;
  canTransfer: boolean;
}

export interface ReviewPlan {
  id: number;
  type: number;
  typeName: string;
  content: string;
  customerIds: number[];
  planDate: string;
  dayNo: number;
  itemId: number;
  draft: boolean;
}

export interface MoneyGroup {
  count: number;
  amounts: { currencyCode: string; amount: number }[];
  amountCny: number;
  docs: {
    type: 'ORDER' | 'RECEIPT' | 'PI';
    id: number;
    no: string;
    customerId: number;
    currencyCode: string;
    amount: number;
  }[];
}

export interface DailyReview {
  id: number;
  ownerId: number;
  ownerName: string;
  reviewDate: string;
  mode: number;
  periodStart: string;
  periodEnd: string;
  status: number;
  completedByName?: string;
  completedAt?: string;
  conclusion: string;
  aiStatus: number;
  stats: {
    results: { orders: MoneyGroup; receipts: MoneyGroup; pis: MoneyGroup };
    deals: { pis: number; quotes: number };
    newcomers: {
      registered: number;
      handled: number;
      inquired: number;
      quoted: number;
      valid: number;
      invalid: number;
      undecided: number;
      inquiries: number;
      inquiriesQuoted: number;
      waitingPurchase: number;
      waitingSales: number;
    };
    chats: { customerIds: number[] };
  };
  items: ReviewItem[];
  plans: ReviewPlan[];
  plansHidden: boolean;
  /** 按「今天重点」的规则生成 */
  focus?: boolean;
  /** 最该谈，最多 2 件 */
  talks?: ReviewTalk[];
  /** 点评只给负责人，这里不带点评 */
  chatsToHost?: boolean;
  /** 业务员提的明天想跟 */
  wishes?: ReviewPlan[];
  canWish?: boolean;
  editable: boolean;
  canReopen: boolean;
  defaultPlanDate: string;
  customers: Record<string, { id: number; name: string; country: string }>;
}

export interface PlanPayload {
  type: number;
  content: string;
  customerIds: number[];
  planDate: string;
  itemId?: number;
}

export interface ReviewSetting {
  cutoffTime: string;
  reviewDays: number[];
  quoteThreshold: number;
  quoteIdleDays: number;
  piIdleDays: number;
  observeDays: number;
  /** 点评给谁看：1-只给负责人、2-也给业务员 */
  chatReviewTo: number;
  /** mode：0-不参加、1-参加复盘、2-单独看；focusOn 为「今天重点」 */
  users: {
    id: number;
    name: string;
    deptName?: string;
    mode: number;
    focusOn: boolean;
  }[];
}

export interface MyPlan {
  id: number;
  type: number;
  typeName: string;
  content: string;
  customers: { id: number; name: string }[];
  planDate: string;
  dayNo: number;
  assignedByName?: string;
  joined: boolean;
  done: boolean;
  basis: string;
  hint: string;
  doneAt?: string;
  canFinish: boolean;
  /** 今天重点的说明；没有打开的人为空 */
  focus?: PlanFocus;
}

export interface PlanFocus {
  /** 谁定的：1-负责人、2-系统、3-本人 */
  source: number;
  /** 为什么是今天 */
  reason?: string;
  overdue: boolean;
  doc?: EvidenceDoc;
  blockerName?: string;
  /** 怎么聊 */
  how?: string;
  /** 上次跟进定的下一步 */
  lastNext?: string;
  /** 1-有聊天、2-有单据、3-电话 */
  evidenceType?: number;
  oral: boolean;
  /** 上传的是以前的聊天：最近一条我方消息的日期 */
  oldChatDay?: string;
  skipReason?: number;
  skipText?: string;
  skipUntil?: string;
  skipNote?: string;
  /** 最近一次上传的结果页；status 见 COACH */
  coach?: { uploadId: number; status: number; confirmed: boolean };
}

export interface MyDay {
  /** 打开了「今天重点」 */
  on: boolean;
  plans: MyPlan[];
}

const BASE = '/api/v1/daily-reviews';
const quiet = { skipErrorHandler: true };

const get = <T>(url: string, params?: Record<string, unknown>) =>
  request<{ data: T }>(`${BASE}${url}`, {
    method: 'GET',
    params,
    ...quiet,
  }).then((r) => r.data);

const send = <T = void>(method: string, url: string, data?: unknown) =>
  request<{ data: T }>(`${BASE}${url}`, { method, data, ...quiet }).then(
    (r) => r.data,
  );

export const reviewApi = {
  day: (date?: string) => get<ReviewDay>('', { date }),
  detail: (id: number) => get<DailyReview>(`/${id}`),
  refresh: (id: number) => send<DailyReview>('POST', `/${id}/refresh`),
  retryAi: (id: number) => send<DailyReview>('POST', `/${id}/ai-retry`),
  complete: (id: number) => send('POST', `/${id}/complete`),
  reopen: (id: number) => send('POST', `/${id}/reopen`),
  decide: (
    itemId: number,
    decision: string,
    extra: { note?: string; invalidReason?: number; ownerId?: number } = {},
  ) => send('POST', `/items/${itemId}/decision`, { decision, ...extra }),
  undo: (itemId: number) => send('DELETE', `/items/${itemId}/decision`),
  judge: (itemId: number, done: boolean) =>
    send('PUT', `/items/${itemId}/judge`, { done }),
  addPlan: (id: number, plan: PlanPayload) =>
    send('POST', `/${id}/plans`, plan),
  updatePlan: (planId: number, plan: PlanPayload) =>
    send('PUT', `/plans/${planId}`, plan),
  removePlan: (planId: number) => send('DELETE', `/plans/${planId}`),
  setting: () => get<ReviewSetting>('/setting'),
  saveSetting: (
    s: Omit<ReviewSetting, 'users'> & {
      members: { userId: number; mode: number; focusOn: boolean }[];
    },
  ) => send('PUT', '/setting', s),
  myDay: () => get<MyDay>('/my-day'),
  skip: (
    planId: number,
    body: { reason: number; until?: string; note?: string },
  ) => send('PUT', `/my-plans/${planId}/skip`, body),
  unskip: (planId: number) => send('DELETE', `/my-plans/${planId}/skip`),
  /** 整组保存明天想跟，最多 3 位 */
  saveWishes: (id: number, items: { customerId: number; content: string }[]) =>
    send('PUT', `/${id}/wishes`, { items }),
  finish: (planId: number) => send('POST', `/my-plans/${planId}/finish`),
};
