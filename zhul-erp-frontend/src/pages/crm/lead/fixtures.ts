import type {
  AutoClass,
  Candidate,
  LeadDetail,
  LeadItem,
  Mailbox,
  ReceiveRule,
} from './service';

/** 测试用的虚构数据 */
export const lead = (over: Partial<LeadItem> = {}): LeadItem => ({
  id: 1,
  status: 2,
  suggestIgnore: false,
  channel: 1,
  leadType: 1,
  recognizeFailed: false,
  senderUnverified: false,
  contactName: 'Marco Ruiz',
  companyName: '',
  country: '',
  subject: 'Marco Ruiz sent you an inquiry',
  senderName: 'Alibaba',
  senderAddress: 'notice@service.alibaba.com',
  demandSummary: '6ES7 972-0BA12-0XA0 × 1',
  matchType: 4,
  candidateCount: 0,
  suggestAction: 1,
  finalAction: 0,
  ownerId: 7,
  ownerName: '李娜',
  ignoreReason: 0,
  ignoreNote: '',
  receivedAt: '2026-12-16T10:24:00',
  createTime: '2026-12-16T10:25:00',
  createBy: 'sys',
  updateTime: '2026-12-16T10:25:00',
  updateBy: 'sys',
  ...over,
});

export const detail = (over: Partial<LeadDetail> = {}): LeadDetail => ({
  ...lead(),
  bodyText:
    'Hi Lina Li,\nBuyer: Marco Ruiz\n6ES7 972-0BA12-0XA0, 1 piece\n<img src="https://track.example/p.gif">',
  recipients: ['李娜'],
  attachments: [],
  facts: {
    contactName: { value: 'Marco Ruiz', evidence: 'Buyer: Marco Ruiz' },
    demand: {
      value: '6ES7 972-0BA12-0XA0 × 1',
      evidence: '6ES7 972-0BA12-0XA0, 1 piece',
    },
  },
  match: { type: 4, checked: ['姓名'], candidates: [] },
  canAssign: false,
  mine: true,
  countryPending: false,
  translation: { status: 0 },
  canEditRule: false,
  ...over,
});

export const candidate = (over: Partial<Candidate> = {}): Candidate => ({
  customerId: 50,
  name: 'Gulf Star Trading LLC',
  contactName: 'Omar Nasser',
  country: 'Oman',
  email: 'o***@gulfstar.example',
  phone: '****1234',
  inPool: false,
  ownerId: 8,
  ownerName: '张伟',
  lastInquiryDate: '2026-11-20',
  basis: ['发件邮箱一致'],
  ...over,
});

export const mailbox = (over: Partial<Mailbox> = {}): Mailbox => ({
  id: 3,
  address: 'info@example.com',
  host: 'imap.example.com',
  passwordSet: true,
  receiveScope: 1,
  status: 1,
  lastSuccessAt: '2026-12-16T10:24:00',
  abnormal: false,
  lastError: '',
  todayCount: 31,
  ...over,
});

export const rule = (over: Partial<ReceiveRule>): ReceiveRule => ({
  id: 1,
  matchType: 1,
  matchValue: '',
  action: 1,
  platformChannel: 0,
  customerInvalid: false,
  ownerInvalid: false,
  channel: 0,
  remark: '',
  status: 1,
  recentCount: 0,
  updateTime: '2026-12-16T10:00:00',
  ...over,
});

export const autoClass = (over: Partial<AutoClass> = {}): AutoClass => ({
  code: 3,
  label: '已有客户：建询盘',
  enabled: false,
  unlimited: false,
  total: 18,
  rate: 94.4,
  needTotal: 30,
  needRate: 95,
  reached: false,
  autoTotal: 0,
  autoUndone: 0,
  ...over,
});
