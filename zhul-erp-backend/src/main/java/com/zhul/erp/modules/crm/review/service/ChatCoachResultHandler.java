package com.zhul.erp.modules.crm.review.service;

import com.zhul.erp.modules.aitask.constants.AiTaskStatus;
import com.zhul.erp.modules.aitask.entity.AiTaskDO;
import com.zhul.erp.modules.aitask.service.AiTaskResultHandler;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** skill_id=chat-coach 的结果处理：成功写点评和英文回复；失败、超时标为没有完成 */
@Component
@RequiredArgsConstructor
public class ChatCoachResultHandler implements AiTaskResultHandler {

    private final ChatCoachService coach;

    @Override
    public boolean supports(String skillId) {
        return ReviewConstants.SKILL_COACH.equals(skillId);
    }

    @Override
    public void handle(AiTaskDO task) {
        boolean ok = Integer.valueOf(AiTaskStatus.COMPLETED).equals(task.getStatus());
        coach.onResult(task.getId(), ok ? task.getOutput() : null);
    }
}
