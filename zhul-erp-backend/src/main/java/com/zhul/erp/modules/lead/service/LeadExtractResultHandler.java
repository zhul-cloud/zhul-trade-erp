package com.zhul.erp.modules.lead.service;

import com.zhul.erp.modules.aitask.constants.AiTaskStatus;
import com.zhul.erp.modules.aitask.entity.AiTaskDO;
import com.zhul.erp.modules.aitask.service.AiTaskResultHandler;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** skill_id=lead-extract 的结果处理：失败、超时都转「未识别」，由人工处理 */
@Component
@RequiredArgsConstructor
public class LeadExtractResultHandler implements AiTaskResultHandler {

    private final LeadRecognitionService recognition;

    @Override
    public boolean supports(String skillId) {
        return LeadConstants.SKILL_EXTRACT.equals(skillId);
    }

    @Override
    public void handle(AiTaskDO task) {
        boolean ok = Integer.valueOf(AiTaskStatus.COMPLETED).equals(task.getStatus());
        recognition.onResult(task.getId(), ok ? task.getOutput() : null);
    }
}
