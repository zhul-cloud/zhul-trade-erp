package com.zhul.erp.modules.lead.service;

import com.zhul.erp.modules.aitask.constants.AiTaskStatus;
import com.zhul.erp.modules.aitask.entity.AiTaskDO;
import com.zhul.erp.modules.aitask.service.AiTaskResultHandler;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** skill_id=lead-translate 的结果处理：成功写译文；失败、超时不写，页面按任务的失败原因提示重试 */
@Component
@RequiredArgsConstructor
public class LeadTranslateResultHandler implements AiTaskResultHandler {

    private final LeadTranslateService translations;

    @Override
    public boolean supports(String skillId) {
        return LeadConstants.SKILL_TRANSLATE.equals(skillId);
    }

    @Override
    public void handle(AiTaskDO task) {
        boolean ok = Integer.valueOf(AiTaskStatus.COMPLETED).equals(task.getStatus());
        translations.onResult(task.getId(), ok ? task.getOutput() : null);
    }
}
