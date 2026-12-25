package com.zhul.erp.modules.crm.review.service;

import com.zhul.erp.modules.aitask.constants.AiTaskStatus;
import com.zhul.erp.modules.aitask.entity.AiTaskDO;
import com.zhul.erp.modules.aitask.service.AiTaskResultHandler;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** skill_id=daily-review 的结果处理：成功写结论、点评和草稿文字；失败、超时标为没有完成 */
@Component
@RequiredArgsConstructor
public class ReviewAiResultHandler implements AiTaskResultHandler {

    private final ReviewAiService ai;

    @Override
    public boolean supports(String skillId) {
        return ReviewConstants.SKILL.equals(skillId);
    }

    @Override
    public void handle(AiTaskDO task) {
        boolean ok = Integer.valueOf(AiTaskStatus.COMPLETED).equals(task.getStatus());
        ai.onResult(task.getId(), ok ? task.getOutput() : null);
    }
}
