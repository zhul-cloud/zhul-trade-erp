package com.zhul.erp.modules.lead.support;

import com.zhul.erp.common.exception.BizException;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.regex.Pattern;

/** 收信服务器只能是公网域名：租户自己填写地址，不能借它访问内网（design「租户填写内网地址」） */
public final class MailHosts {

    public static final String MESSAGE = "服务器地址不正确，请填写邮箱服务商的收信服务器，如 imap.feishu.cn";
    private static final Pattern DOMAIN = Pattern.compile("^(?=.{4,128}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,24}$");

    private MailHosts() {
    }

    /** 域名格式正确，且解析出的每个地址都是公网地址，否则抛出 {@link #MESSAGE} */
    public static void requirePublic(String host) {
        if (host == null || !DOMAIN.matcher(host).matches()) {
            throw new BizException(MESSAGE);
        }
        try {
            for (InetAddress a : InetAddress.getAllByName(host)) {
                if (!isPublic(a)) {
                    throw new BizException(MESSAGE);
                }
            }
        } catch (UnknownHostException e) {
            throw new BizException("找不到这个收信服务器，请检查地址", e);
        }
    }

    static boolean isPublic(InetAddress a) {
        if (a.isAnyLocalAddress() || a.isLoopbackAddress() || a.isLinkLocalAddress() || a.isSiteLocalAddress()
                || a.isMulticastAddress()) {
            return false;
        }
        byte[] b = a.getAddress();
        int first = b[0] & 0xFF;
        if (b.length == 4) {
            int second = b[1] & 0xFF;
            // 0.0.0.0/8、运营商内网 100.64.0.0/10、基准测试 198.18.0.0/15、保留 240.0.0.0/4
            return first != 0 && first < 240 && !(first == 100 && second >= 64 && second < 128)
                    && !(first == 198 && (second == 18 || second == 19));
        }
        // IPv6 内网 fc00::/7
        return (first & 0xFE) != 0xFC;
    }
}
