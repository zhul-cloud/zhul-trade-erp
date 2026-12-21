package com.zhul.erp.modules.crm.chat.service;

import com.zhul.erp.modules.aitask.constants.AiTaskStatus;
import com.zhul.erp.modules.aitask.entity.AiTaskDO;
import com.zhul.erp.modules.aitask.service.AiTaskResultHandler;
import com.zhul.erp.modules.crm.chat.constants.ChatConstants;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** skill_id=chat-extract 的结果处理：成功转待核对，失败、超时转识别失败，截图都保留 */
@Component
@RequiredArgsConstructor
public class ChatExtractResultHandler implements AiTaskResultHandler {

    private final ChatUploadService uploads;

    @Override
    public boolean supports(String skillId) {
        return ChatConstants.SKILL_EXTRACT.equals(skillId);
    }

    @Override
    public void handle(AiTaskDO task) {
        boolean ok = Integer.valueOf(AiTaskStatus.COMPLETED).equals(task.getStatus());
        uploads.onResult(task.getId(), ok ? task.getOutput() : null, task.getErrorMessage());
    }
}
