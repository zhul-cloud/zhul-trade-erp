package com.zhul.erp.modules.crm.chat.constants;

import java.util.Map;

/** 聊天上传常量，码值与 V1.5.100__customer_chat_upload.sql 的字段注释一致 */
public final class ChatConstants {

    private ChatConstants() {
    }

    public static final String SKILL_EXTRACT = "chat-extract";

    public static final int CHANNEL_WHATSAPP = 1;
    public static final int CHANNEL_ALIBABA = 2;
    public static final Map<Integer, String> CHANNEL_NAMES = Map.of(1, "WhatsApp", 2, "阿里巴巴国际站", 3, "中国制造网", 4, "其他");

    public static final int METHOD_IMAGE = 1;
    public static final int METHOD_FILE = 2;

    public static final int STATUS_RECOGNIZING = 1;
    public static final int STATUS_REVIEW = 2;
    public static final int STATUS_SAVED = 3;
    public static final int STATUS_FAILED = 4;
    public static final int STATUS_ABANDONED = 5;
    public static final int STATUS_REVOKED = 6;

    public static final int SOURCE_UPLOAD = 1;

    /** 谁说的；0 只出现在识别结果里，表示分不清，业务员选好才能保存 */
    public static final int UNKNOWN = 0;
    public static final int CUSTOMER = 1;
    public static final int MINE = 2;

    public static final int TEXT = 1;
    public static final int IMAGE = 2;
    public static final int FILE = 3;
    public static final int VOICE = 4;
    public static final int OTHER = 5;

    public static final int IMAGES_MAX = 20;
    public static final long FILE_MAX = 50L * 1024 * 1024;
    /** 一次最多导入的消息条数，防止页面和保存过慢 */
    public static final int MESSAGES_MAX = 10000;
    public static final int CONTENT_MAX = 20000;
    public static final int QUOTE_MAX = 2000;

    public static final String FAIL_AI = "AI_UNAVAILABLE";
    public static final String FAIL_NOT_CHAT = "NOT_CHAT";
    public static final String FAIL_OTHER = "FAILED";

    /** 错误编码：前端据此显示对应的提示 */
    public static final String ERROR_FORMAT = "CHAT_FORMAT_UNKNOWN";
    public static final String ERROR_INCOMPLETE = "CHAT_INCOMPLETE";
    public static final String ERROR_CONTACT = "CHAT_CONTACT_MISMATCH";

    /** 待补聊天往前看的天数 */
    public static final int GAP_DAYS = 30;
}
