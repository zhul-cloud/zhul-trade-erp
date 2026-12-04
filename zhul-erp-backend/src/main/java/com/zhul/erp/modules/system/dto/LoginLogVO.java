package com.zhul.erp.modules.system.dto;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class LoginLogVO {
    private Long id;
    private String operatorName;
    private String ip;
    private String location;
    private String browser;
    private String os;
    private Integer result;
    /** 登录失败原因（密码错误、账号已锁定、账号已禁用等）；成功或早期记录没有时为 null */
    private String failReason;
    /** 当前是否在线（实时查询 Redis 会话得出，result=0 时恒为 false） */
    private Boolean online;
    /** 强制下线可勾选：result=1 且 online=true */
    private Boolean checkable;
    /** 用于强制下线的会话记录 ID（不是 Token）；result=0 或已下线时为 null */
    private Integer sessionId;
    private LocalDateTime operateTime;
}
