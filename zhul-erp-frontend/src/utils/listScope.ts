/** 给列表类接口地址带上「我的」：后端 DataScopeResolver 按它把数据范围收窄到自己名下（组件见 components/ListScope） */
export const scopedUrl = (url: string, mine?: boolean) =>
  mine ? `${url}?dataScope=mine` : url;
