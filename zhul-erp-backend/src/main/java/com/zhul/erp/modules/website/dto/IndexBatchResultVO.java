package com.zhul.erp.modules.website.dto;

/** 批量操作的结果：处理了几条、跳过几条（状态不允许的），以及失败原因（重新推送） */
public record IndexBatchResultVO(int done, int skipped, String error) {
}
