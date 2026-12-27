import { createContext } from 'react';

/** 今天的重点客户：对他们点「已跟进」时提醒只算口头记录 */
export const FocusCustomers = createContext<{
  ids: number[];
  onUploadChat?: (customerId: number, customerName?: string) => void;
}>({ ids: [] });
