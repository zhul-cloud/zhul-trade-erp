package com.zhul.erp.modules.lead.service;

import com.zhul.erp.modules.lead.constants.LeadAutoClass;
import com.zhul.erp.modules.lead.entity.LeadDO;
import com.zhul.erp.modules.lead.entity.LeadMailboxDO;
import com.zhul.erp.modules.lead.entity.LeadMessageDO;
import com.zhul.erp.modules.system.notification.constants.NotificationNode;
import com.zhul.erp.modules.system.notification.constants.NotificationPost;
import com.zhul.erp.modules.system.notification.service.NotificationReceiverService;
import com.zhul.erp.modules.system.notification.support.Notice;
import com.zhul.erp.modules.system.notification.support.Notifier;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/** 线索的站内通知（spec system/notification「线索通知」）；只发给公司内部，不联系客户 */
@Component
@RequiredArgsConstructor
public class LeadNotices {

    private static final String LIST = "/crm/leads";
    private static final int NAME_MAX = 60;

    private final Notifier notifier;
    private final NotificationReceiverService receivers;

    /** 待处理：有负责人的发给负责人，没有的发给线索分配人 */
    public void pending(LeadDO lead, LeadMessageDO message) {
        if (lead.getOwnerId() != null && lead.getOwnerId() > 0) {
            notifier.send(Notice.of(NotificationNode.LEAD_PENDING, name(lead, message), LIST + "/" + lead.getId())
                    .merge(lead.getId()).ids(List.of(lead.getId())).to(lead.getOwnerId()));
        } else {
            notifier.send(Notice.of(NotificationNode.LEAD_UNASSIGNED, "", LIST).ids(List.of(lead.getId())));
        }
    }

    /** 只提醒：告诉客户负责人客户发来了新消息 */
    public void customerMessage(LeadDO lead, String customerName, Long ownerId) {
        notifier.send(Notice.of(NotificationNode.LEAD_CUSTOMER_MESSAGE, customerName, LIST + "/" + lead.getId())
                .merge(lead.getId()).to(ownerId));
    }

    public void mailboxError(LeadMailboxDO mailbox, String reason) {
        notifier.send(Notice.of(NotificationNode.LEAD_MAILBOX_ERROR, mailbox.getAddress(), LIST)
                .merge(mailbox.getId()).ids(List.of(mailbox.getId())).content(reason));
    }

    /** 自动建单后告诉负责人；点开线索能看到建好的单据 */
    public void autoCreated(LeadDO lead, LeadMessageDO message, LeadAutoClass type, String docs) {
        NotificationNode node = type == LeadAutoClass.INQUIRY ? NotificationNode.LEAD_AUTO_INQUIRY : NotificationNode.LEAD_AUTO_OPPORTUNITY;
        notifier.send(Notice.of(node, name(lead, message), LIST + "/" + lead.getId()).merge(lead.getId()).content(docs).to(lead.getOwnerId()));
    }

    /** 某一类撤销太多被自动关闭：告诉开启人和线索分配人 */
    public void autoStopped(LeadAutoClass type, String reason, Long enabledBy) {
        List<Long> to = new ArrayList<>(receivers.resolve(NotificationPost.LEAD_ASSIGNER, List.of()));
        to.add(enabledBy);
        notifier.send(Notice.of(NotificationNode.LEAD_AUTO_STOPPED, type.label(), LIST).content(reason).to(to));
    }

    static String name(LeadDO lead, LeadMessageDO message) {
        for (String s : new String[]{lead.getCompanyName(), lead.getContactName(), message.getSubject(), message.getSenderName()}) {
            if (s != null && !s.isBlank()) {
                return s.length() > NAME_MAX ? s.substring(0, NAME_MAX) : s;
            }
        }
        return message.getSenderAddress();
    }
}
