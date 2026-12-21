package com.zhul.erp.modules.crm.chat.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.masterdata.customerprofile.entity.CustomerContactDO;
import com.zhul.erp.modules.masterdata.customerprofile.repository.CustomerContactMapper;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.masterdata.support.ContactKeys;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 聊天对象是不是这位客户：有电话先比电话，再比名称（spec「保存前核对」） */
@Component
@RequiredArgsConstructor
public class ChatContactMatcher {

    private static final Pattern PHONE = Pattern.compile("\\+?\\d[\\d\\s()\\-]{6,}\\d");
    /** 没写国家码的号码按末尾比较，至少这么多位 */
    private static final int PHONE_TAIL_MIN = 8;
    private static final int NAME_MIN = 3;

    private final CustomerContactMapper contactMapper;

    /** 客户名里带电话时（如「名字 +968 9000 0000」）拆开 */
    public static String[] split(String name, String phone) {
        String n = name == null ? "" : name.strip();
        String p = phone == null ? "" : phone.strip();
        Matcher m = PHONE.matcher(n);
        if (m.find()) {
            p = p.isEmpty() ? m.group().strip() : p;
            String rest = (n.substring(0, m.start()) + " " + n.substring(m.end())).strip();
            n = rest.isEmpty() ? n : rest;
        }
        return new String[]{n.length() > 200 ? n.substring(0, 200) : n, p.length() > 64 ? p.substring(0, 64) : p};
    }

    public boolean matches(CustomerDO c, String name, String phone) {
        String key = ContactKeys.phone(phone);
        String text = ChatKeys.normalize(name);
        if (key.isEmpty() && text.isEmpty()) {
            return true;
        }
        List<CustomerContactDO> contacts = contactMapper.selectList(new LambdaQueryWrapper<CustomerContactDO>()
                .eq(CustomerContactDO::getCustomerId, c.getId()).isNull(CustomerContactDO::getDeletedAt));
        List<String> phones = new ArrayList<>(List.of(ContactKeys.phone(c.getContactPhone()), ContactKeys.phone(c.getWhatsapp())));
        List<String> names = new ArrayList<>();
        names.add(c.getName());
        names.add(c.getNameCn());
        names.add(c.getShortName());
        names.add(c.getContactName());
        names.add(c.getContactNameCn());
        for (CustomerContactDO x : contacts) {
            phones.add(ContactKeys.phone(x.getPhone()));
            phones.add(ContactKeys.phone(x.getWhatsapp()));
            names.add(x.getName());
            names.add(x.getNameCn());
        }
        return phones.stream().anyMatch(p -> samePhone(p, key)) || names.stream().anyMatch(n -> sameName(ChatKeys.normalize(n), text));
    }

    private static boolean samePhone(String a, String b) {
        if (a.isEmpty() || b.isEmpty()) {
            return false;
        }
        return a.equals(b) || Math.min(a.length(), b.length()) >= PHONE_TAIL_MIN && (a.endsWith(b) || b.endsWith(a));
    }

    private static boolean sameName(String a, String b) {
        if (a.isEmpty() || b.isEmpty()) {
            return false;
        }
        return a.equals(b) || Math.min(a.length(), b.length()) >= NAME_MIN && (a.contains(b) || b.contains(a));
    }
}
