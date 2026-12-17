package com.zhul.erp.modules.lead.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.entity.LeadMailboxDO;
import com.zhul.erp.modules.lead.repository.LeadMailboxMapper;
import com.zhul.erp.modules.lead.support.ChannelRules;
import com.zhul.erp.modules.lead.support.MatchResult;
import com.zhul.erp.modules.lead.support.SenderCheck;
import com.zhul.erp.modules.masterdata.customerprofile.entity.CustomerContactDO;
import com.zhul.erp.modules.masterdata.customerprofile.repository.CustomerContactMapper;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import com.zhul.erp.modules.masterdata.support.ContactKeys;
import com.zhul.erp.modules.masterdata.support.CustomerNameNormalizer;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * 客户匹配（spec crm/lead-intake「客户匹配」，design 决策 5）：全部是规则，每个命中都带依据。
 * 在本公司全部未删除的客户里找，不受当前人的数据范围限制。
 */
@Service
@RequiredArgsConstructor
public class LeadMatcher {

    private static final int LIMIT = 10;

    private final CustomerMapper customerMapper;
    private final CustomerContactMapper contactMapper;
    private final LeadMailboxMapper mailboxMapper;

    /**
     * @param channel       来源渠道，同名只在同一渠道里比
     * @param senderAddress 发件地址；平台代发地址、本公司地址不参与
     */
    public record Input(int channel, String senderAddress, String contactName, String company, String country,
                        String email, String phone, String whatsapp) {
    }

    public MatchResult match(Input in) {
        Set<String> checked = new LinkedHashSet<>();
        Map<Long, Set<String>> sure = new LinkedHashMap<>();
        Map<Long, Set<String>> maybe = new LinkedHashMap<>();

        String sender = customerAddress(in.senderAddress());
        String email = customerAddress(in.email());
        byContact(sender, "email", "发件邮箱一致", "邮箱", sure, checked);
        byContact(email.equals(sender) ? "" : email, "email", "邮件里的邮箱一致", "邮箱", sure, checked);
        String whatsapp = ContactKeys.phone(in.whatsapp());
        String phone = ContactKeys.phone(in.phone());
        byContact(whatsapp, "whatsapp", "WhatsApp 一致", "WhatsApp", sure, checked);
        byContact(phone, "phone", "电话一致", "电话", sure, checked);

        String nameKey = CustomerNameNormalizer.normalize(in.company());
        if (!nameKey.isEmpty()) {
            checked.add("公司");
            for (CustomerDO c : customers(q -> q.eq(CustomerDO::getNameKey, nameKey))) {
                boolean sameCountry = !text(in.country()).isEmpty() && in.country().equalsIgnoreCase(c.getCountry());
                add(sameCountry ? sure : maybe, c.getId(), sameCountry ? "公司名和国家一致" : "公司名一致");
            }
        }
        for (String address : new LinkedHashSet<>(List.of(sender, email))) {
            String domain = SenderCheck.domainOf(address);
            if (!domain.isEmpty() && !ChannelRules.isPublicDomain(domain)) {
                customers(q -> q.likeLeft(CustomerDO::getEmailKey, "@" + domain))
                        .forEach(c -> add(maybe, c.getId(), "公司邮箱域名一致"));
            }
        }
        String contact = text(in.contactName());
        if (!contact.isEmpty()) {
            checked.add("姓名");
            if (in.channel() != LeadConstants.CHANNEL_UNKNOWN) {
                customers(q -> q.eq(CustomerDO::getSourceChannel, in.channel()).eq(CustomerDO::getContactName, contact))
                        .forEach(c -> add(maybe, c.getId(), "同渠道有同名联系人"));
            }
        }
        return result(sure, maybe, List.copyOf(checked));
    }

    private MatchResult result(Map<Long, Set<String>> sure, Map<Long, Set<String>> maybe, List<String> checked) {
        if (sure.size() == 1) {
            Long id = sure.keySet().iterator().next();
            CustomerDO c = customerMapper.selectById(id);
            Set<String> basis = new LinkedHashSet<>(sure.get(id));
            return new MatchResult(Objects.equals(c.getInPool(), 1) ? LeadConstants.MATCH_POOL : LeadConstants.MATCH_EXISTING,
                    id, List.of(new MatchResult.Candidate(id, List.copyOf(basis))), checked);
        }
        Map<Long, Set<String>> all = new LinkedHashMap<>(sure);
        maybe.forEach((id, basis) -> basis.forEach(b -> add(all, id, b)));
        if (all.isEmpty()) {
            return new MatchResult(LeadConstants.MATCH_NEW, null, List.of(), checked);
        }
        return new MatchResult(LeadConstants.MATCH_SUSPECT, null, all.entrySet().stream().limit(LIMIT)
                .map(e -> new MatchResult.Candidate(e.getKey(), List.copyOf(e.getValue()))).toList(), checked);
    }

    private void byContact(String key, String kind, String basis, String label, Map<Long, Set<String>> out, Set<String> checked) {
        if (key.isEmpty()) {
            return;
        }
        checked.add(label);
        customers(q -> {
            switch (kind) {
                case "email" -> q.eq(CustomerDO::getEmailKey, key);
                case "whatsapp" -> q.eq(CustomerDO::getWhatsappKey, key);
                default -> q.eq(CustomerDO::getPhoneKey, key);
            }
        }).forEach(c -> add(out, c.getId(), basis));
        LambdaQueryWrapper<CustomerContactDO> w = new LambdaQueryWrapper<CustomerContactDO>()
                .select(CustomerContactDO::getCustomerId)
                .isNull(CustomerContactDO::getDeletedAt);
        switch (kind) {
            case "email" -> w.eq(CustomerContactDO::getEmailKey, key);
            case "whatsapp" -> w.eq(CustomerContactDO::getWhatsappKey, key);
            default -> w.eq(CustomerContactDO::getPhoneKey, key);
        }
        Set<Long> ids = new LinkedHashSet<>(contactMapper.selectList(w.last("LIMIT " + LIMIT))
                .stream().map(CustomerContactDO::getCustomerId).toList());
        if (!ids.isEmpty()) {
            customers(q -> q.in(CustomerDO::getId, ids)).forEach(c -> add(out, c.getId(), basis));
        }
    }

    private List<CustomerDO> customers(java.util.function.Consumer<LambdaQueryWrapper<CustomerDO>> condition) {
        LambdaQueryWrapper<CustomerDO> w = new LambdaQueryWrapper<CustomerDO>()
                .select(CustomerDO::getId, CustomerDO::getCountry)
                .isNull(CustomerDO::getDeletedAt);
        condition.accept(w);
        return customerMapper.selectList(w.orderByDesc(CustomerDO::getId).last("LIMIT " + LIMIT));
    }

    /** 平台代发地址、本公司收信邮箱所在域名的地址不是客户的联系方式（如回复里引用的我方签名） */
    private String customerAddress(String address) {
        String key = ContactKeys.email(address);
        if (key.isEmpty() || ChannelRules.isPlatformAddress(key)) {
            return "";
        }
        String domain = SenderCheck.domainOf(key);
        for (LeadMailboxDO m : mailboxMapper.selectList(new LambdaQueryWrapper<LeadMailboxDO>()
                .select(LeadMailboxDO::getAddress).isNull(LeadMailboxDO::getDeletedAt))) {
            boolean sameCompany = domain.equals(SenderCheck.domainOf(m.getAddress())) && !ChannelRules.isPublicDomain(domain);
            if (sameCompany || key.equals(m.getAddress())) {
                return "";
            }
        }
        return key;
    }

    private static void add(Map<Long, Set<String>> map, Long id, String basis) {
        map.computeIfAbsent(id, k -> new LinkedHashSet<>(4)).add(basis);
    }

    private static String text(String s) {
        return s == null ? "" : s.trim();
    }
}
