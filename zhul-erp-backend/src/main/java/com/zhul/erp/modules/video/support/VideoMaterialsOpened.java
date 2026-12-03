package com.zhul.erp.modules.video.support;

/**
 * 视频任务又可以改素材了（移出队列、生成结束）：补上排队、生成期间没能加入的营销实拍（openspec shoot-to-video）。
 * 在发布方的事务和租户上下文里同步处理
 */
public record VideoMaterialsOpened(Long taskId) {
}
