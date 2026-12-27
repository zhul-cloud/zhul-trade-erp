package com.zhul.erp.modules.crm.chat.service;

import com.zhul.erp.modules.crm.review.support.SalesDay;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.crm.chat.constants.ChatConstants;
import com.zhul.erp.modules.crm.chat.dto.ChatGapVO;
import com.zhul.erp.modules.crm.chat.repository.ChatUploadMapper;
import com.zhul.erp.modules.crm.followup.constants.FollowupConstants;
import com.zhul.erp.modules.crm.followup.entity.CustomerFollowupDO;
import com.zhul.erp.modules.crm.followup.repository.CustomerFollowupMapper;
import com.zhul.erp.modules.crm.followup.service.FollowupTeamService;
import com.zhul.erp.modules.system.entity.UserBasicDO;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/** 待补聊天（design D7）：近 30 天记了 WhatsApp 跟进、同期没有上传 WhatsApp 聊天的客户 */
@Service
@RequiredArgsConstructor
public class ChatGapService {

    private final ChatUploadMapper uploadMapper;
    private final CustomerFollowupMapper followupMapper;
    private final UserBasicMapper userBasicMapper;
    private final FollowupTeamService teamService;
    private final CurrentUserResolver currentUser;
    private final SalesDay salesDay;

    /** 自己名下的 */
    public List<ChatGapVO> mine() {
        Long me = currentUser.resolve();
        return me == null ? List.of() : list(List.of(me));
    }

    /** 数据权限内的，可按部门收窄 */
    public List<ChatGapVO> team(Integer deptId) {
        return list(teamService.owners(deptId));
    }

    private List<ChatGapVO> list(Collection<Long> owners) {
        if (owners != null && owners.isEmpty()) {
            return List.of();
        }
        // 打开「今天重点」的人要补的客户只通过今天重点安排，不再另外催
        Set<Long> focus = salesDay.users().keySet();
        List<Map<String, Object>> rows = uploadMapper.gaps(owners, LocalDate.now().minusDays(ChatConstants.GAP_DAYS).atStartOfDay())
                .stream().filter(r -> !focus.contains(num(r, "ownerId"))).toList();
        if (rows.isEmpty()) {
            return List.of();
        }
        Map<Long, CustomerFollowupDO> last = followupMapper.selectBatchIds(rows.stream().map(r -> num(r, "lastId")).toList()).stream()
                .collect(Collectors.toMap(CustomerFollowupDO::getId, Function.identity()));
        Map<Integer, String> names = userBasicMapper.selectBatchIds(rows.stream().map(r -> (int) num(r, "ownerId")).distinct().toList())
                .stream().collect(Collectors.toMap(UserBasicDO::getId, UserBasicDO::getName));
        List<ChatGapVO> out = new ArrayList<>(rows.size());
        for (Map<String, Object> r : rows) {
            CustomerFollowupDO f = last.get(num(r, "lastId"));
            ChatGapVO vo = new ChatGapVO();
            vo.setCustomerId(num(r, "customerId"));
            vo.setCustomerName((String) r.get("customerName"));
            vo.setOwnerId(num(r, "ownerId"));
            vo.setOwnerName(names.getOrDefault((int) num(r, "ownerId"), ""));
            vo.setCount((int) num(r, "cnt"));
            vo.setLastAt(f.getCreateTime());
            vo.setLastText(text(f));
            out.add(vo);
        }
        return out;
    }

    /** 跟进里写的：有摘要用摘要，否则用客户情况，再没有用下一步 */
    private static String text(CustomerFollowupDO f) {
        if (f.getAiSummary() != null && !f.getAiSummary().isBlank()) {
            return f.getAiSummary();
        }
        int s = f.getSituation() == null ? 0 : f.getSituation();
        if ((s & FollowupConstants.SITUATION_NEGOTIATING) != 0) {
            return "客户在谈条件";
        }
        if ((s & FollowupConstants.SITUATION_FEEDBACK) != 0) {
            return "客户给了反馈";
        }
        return (s & FollowupConstants.SITUATION_NO_REPLY) != 0 ? "没回复" : "下一步：" + f.getNextAction();
    }

    private static long num(Map<String, Object> r, String key) {
        return ((Number) r.get(key)).longValue();
    }
}
