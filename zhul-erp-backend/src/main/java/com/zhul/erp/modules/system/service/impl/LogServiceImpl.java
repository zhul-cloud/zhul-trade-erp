package com.zhul.erp.modules.system.service.impl;

import cn.hutool.http.useragent.UserAgent;
import cn.hutool.http.useragent.UserAgentUtil;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.constants.RedisKeyConstants;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.utils.IpUtils;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.system.dto.ForceLogoutResultVO;
import com.zhul.erp.modules.system.dto.LoginLogQuery;
import com.zhul.erp.modules.system.dto.LoginLogVO;
import com.zhul.erp.modules.system.dto.OperateLogDetailVO;
import com.zhul.erp.modules.system.dto.OperateLogQuery;
import com.zhul.erp.modules.system.dto.OperateLogVO;
import com.zhul.erp.modules.system.entity.AccountAccessTokenDO;
import com.zhul.erp.modules.system.entity.AccountDO;
import com.zhul.erp.modules.system.entity.SysLogDO;
import com.zhul.erp.modules.system.entity.UserBasicDO;
import com.zhul.erp.modules.system.repository.AccountAccessTokenMapper;
import com.zhul.erp.modules.system.repository.AccountMapper;
import com.zhul.erp.modules.system.repository.SysLogMapper;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import com.zhul.erp.modules.system.service.AccountSessionService;
import com.zhul.erp.modules.system.service.LogService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class LogServiceImpl implements LogService {

    private static final int TYPE_LOGIN = 1;
    private static final int TYPE_OPERATE = 2;
    private static final int EXPORT_MAX_ROWS = 50000;
    private static final DateTimeFormatter TIME_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    private final SysLogMapper sysLogMapper;
    private final AccountMapper accountMapper;
    private final UserBasicMapper userBasicMapper;
    private final AccountAccessTokenMapper accountAccessTokenMapper;
    private final ObjectMapper objectMapper;
    private final StringRedisTemplate redisTemplate;
    private final AccountSessionService accountSessionService;

    // ==================== 操作日志 ====================

    @Override
    public PageResult<OperateLogVO> listOperateLogs(OperateLogQuery query) {
        LambdaQueryWrapper<SysLogDO> wrapper = buildOperateWrapper(query);
        Page<SysLogDO> pageParam = new Page<>(query.getPage(), query.getPageSize());
        Page<SysLogDO> pageResult = sysLogMapper.selectPage(pageParam, wrapper);
        List<OperateLogVO> records = new ArrayList<>(pageResult.getRecords().size());
        for (SysLogDO log : pageResult.getRecords()) {
            records.add(toOperateVo(log));
        }
        return PageResult.of(pageResult.getTotal(), records);
    }

    @Override
    public List<String> listOperateModules() {
        return sysLogMapper.selectDistinctMenus(effectiveTenantId(), TYPE_OPERATE);
    }

    @Override
    public OperateLogDetailVO getOperateLogDetail(Long id) {
        SysLogDO log = sysLogMapper.selectById(id);
        if (log == null || log.getDeletedAt() != null
                || !effectiveTenantId().equals(log.getTenantId())
                || log.getType() != TYPE_OPERATE) {
            throw new BizException("操作日志不存在");
        }

        OperateLogDetailVO vo = new OperateLogDetailVO();
        vo.setId(log.getId());
        vo.setOperatorName(log.getOperatorName());
        vo.setMenu(log.getMenu());
        vo.setOperation(log.getOperation());
        vo.setResult(log.getResult());
        vo.setIp(log.getIp());
        vo.setOperateTime(log.getOperateTime());

        String content = log.getContent();
        if (!StringUtils.hasText(content)) {
            vo.setContentEmpty(true);
            vo.setContentBroken(false);
            return vo;
        }
        try {
            JsonNode node = objectMapper.readTree(content);
            vo.setContentEmpty(false);
            vo.setContentBroken(false);
            vo.setBefore(node.has("before") ? node.get("before") : null);
            vo.setAfter(node.has("after") ? node.get("after") : null);
        } catch (Exception e) {
            vo.setContentEmpty(false);
            vo.setContentBroken(true);
            vo.setRawContent(content);
        }
        return vo;
    }

    @Override
    public Workbook exportOperateLogs(OperateLogQuery query) {
        LambdaQueryWrapper<SysLogDO> wrapper = buildOperateWrapper(query);
        long count = sysLogMapper.selectCount(wrapper);
        if (count > EXPORT_MAX_ROWS) {
            throw new BizException("当前数据量超过5万条，请缩小查询时间范围后再导出");
        }

        List<SysLogDO> logs = sysLogMapper.selectList(wrapper);

        Workbook workbook = new XSSFWorkbook();
        var sheet = workbook.createSheet("操作日志");
        String[] headers = {"操作人", "操作模块", "操作名称", "操作结果", "IP地址", "操作时间"};
        Row headerRow = sheet.createRow(0);
        for (int i = 0; i < headers.length; i++) {
            headerRow.createCell(i).setCellValue(headers[i]);
        }

        int rowIdx = 1;
        for (SysLogDO log : logs) {
            Row row = sheet.createRow(rowIdx++);
            row.createCell(0).setCellValue(log.getOperatorName());
            row.createCell(1).setCellValue(log.getMenu());
            row.createCell(2).setCellValue(log.getOperation());
            row.createCell(3).setCellValue(log.getResult() != null && log.getResult() == 1 ? "成功" : "失败");
            row.createCell(4).setCellValue(log.getIp());
            row.createCell(5).setCellValue(log.getOperateTime() == null ? "" : log.getOperateTime().format(TIME_FMT));
        }
        for (int i = 0; i < headers.length; i++) {
            sheet.autoSizeColumn(i);
        }
        return workbook;
    }

    private LambdaQueryWrapper<SysLogDO> buildOperateWrapper(OperateLogQuery query) {
        LocalDateTime startTime = query.getStartTime();
        LocalDateTime endTime = query.getEndTime();
        if (startTime == null && endTime == null) {
            LocalDate today = LocalDate.now();
            startTime = today.minusDays(6).atStartOfDay();
            endTime = LocalDateTime.of(today, LocalTime.of(23, 59, 59));
        }

        LambdaQueryWrapper<SysLogDO> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(SysLogDO::getTenantId, effectiveTenantId());
        wrapper.eq(SysLogDO::getType, TYPE_OPERATE);
        wrapper.isNull(SysLogDO::getDeletedAt);
        if (StringUtils.hasText(query.getOperatorName())) {
            matchOperator(wrapper, query.getOperatorName().trim());
        }
        if (StringUtils.hasText(query.getMenu())) {
            wrapper.eq(SysLogDO::getMenu, query.getMenu());
        }
        if (StringUtils.hasText(query.getOperation())) {
            wrapper.like(SysLogDO::getOperation, query.getOperation().trim());
        }
        if (query.getResult() != null) {
            wrapper.eq(SysLogDO::getResult, query.getResult());
        }
        if (startTime != null) {
            wrapper.ge(SysLogDO::getOperateTime, startTime);
        }
        if (endTime != null) {
            wrapper.le(SysLogDO::getOperateTime, endTime);
        }
        wrapper.orderByDesc(SysLogDO::getOperateTime);
        return wrapper;
    }

    private OperateLogVO toOperateVo(SysLogDO log) {
        OperateLogVO vo = new OperateLogVO();
        vo.setId(log.getId());
        vo.setOperatorName(log.getOperatorName());
        vo.setMenu(log.getMenu());
        vo.setOperation(log.getOperation());
        vo.setResult(log.getResult());
        vo.setIp(log.getIp());
        vo.setOperateTime(log.getOperateTime());
        vo.setDocNos(docNos(log.getContent()));
        return vo;
    }

    /** 内容解析不了时不报错，列表照常显示，只是没有单据号 */
    private List<String> docNos(String content) {
        if (!StringUtils.hasText(content)) {
            return List.of();
        }
        try {
            return OperateLogDocs.of(objectMapper.readTree(content));
        } catch (JsonProcessingException e) {
            return List.of();
        }
    }

    // ==================== 登录日志 ====================

    @Override
    public PageResult<LoginLogVO> listLoginLogs(LoginLogQuery query) {
        LambdaQueryWrapper<SysLogDO> wrapper = buildLoginWrapper(query);
        Page<SysLogDO> pageParam = new Page<>(query.getPage(), query.getPageSize());
        Page<SysLogDO> pageResult = sysLogMapper.selectPage(pageParam, wrapper);
        Map<Integer, AccountAccessTokenDO> sessions = loadSessions(pageResult.getRecords());
        List<LoginLogVO> records = new ArrayList<>(pageResult.getRecords().size());
        for (SysLogDO log : pageResult.getRecords()) {
            records.add(toLoginVo(log, sessions));
        }
        return PageResult.of(pageResult.getTotal(), records);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public ForceLogoutResultVO forceLogout(List<Integer> sessionIds, HttpServletRequest request) {
        List<AccountAccessTokenDO> rows = accountAccessTokenMapper.selectList(
                new LambdaQueryWrapper<AccountAccessTokenDO>()
                        .in(AccountAccessTokenDO::getId, sessionIds)
                        .isNull(AccountAccessTokenDO::getDeletedAt));
        String currentToken = extractCurrentToken(request);
        if (currentToken != null && rows.stream().anyMatch(r -> currentToken.equals(r.getAccessToken()))) {
            throw new BizException("不能强制下线当前登录账号");
        }
        // 会话 ID 是自增数字，必须校验归属：只能下线当前租户账号的会话
        Set<Integer> accountIds = rows.stream().map(AccountAccessTokenDO::getAccountId).collect(Collectors.toSet());
        Set<Integer> ownAccounts = accountIds.isEmpty() ? Set.of() : accountMapper.selectList(
                        new LambdaQueryWrapper<AccountDO>()
                                .select(AccountDO::getId)
                                .in(AccountDO::getId, accountIds)
                                .eq(AccountDO::getTenantId, effectiveTenantId()))
                .stream().map(AccountDO::getId).collect(Collectors.toSet());

        int success = 0;
        for (AccountAccessTokenDO row : rows) {
            if (ownAccounts.contains(row.getAccountId())) {
                accountSessionService.revoke(row);
                success++;
            }
        }
        int fail = sessionIds.size() - success;

        if (success > 0) {
            recordForceLogoutOperateLog(success, request);
        }
        return new ForceLogoutResultVO(success, fail);
    }

    @Override
    public Workbook exportLoginLogs(LoginLogQuery query) {
        LambdaQueryWrapper<SysLogDO> wrapper = buildLoginWrapper(query);
        long count = sysLogMapper.selectCount(wrapper);
        if (count > EXPORT_MAX_ROWS) {
            throw new BizException("当前数据量超过5万条，请缩小查询时间范围后再导出");
        }

        List<SysLogDO> logs = sysLogMapper.selectList(wrapper);

        Workbook workbook = new XSSFWorkbook();
        var sheet = workbook.createSheet("登录日志");
        String[] headers = {"序号", "用户名", "登录IP", "登录地点", "浏览器", "操作系统", "登录结果", "登录时间"};
        Row headerRow = sheet.createRow(0);
        for (int i = 0; i < headers.length; i++) {
            headerRow.createCell(i).setCellValue(headers[i]);
        }

        int rowIdx = 1;
        int seq = 1;
        for (SysLogDO log : logs) {
            LoginLogVO vo = toLoginVo(log, Map.of());
            Row row = sheet.createRow(rowIdx++);
            Cell seqCell = row.createCell(0);
            seqCell.setCellValue(seq++);
            row.createCell(1).setCellValue(vo.getOperatorName());
            row.createCell(2).setCellValue(vo.getIp());
            row.createCell(3).setCellValue(vo.getLocation());
            row.createCell(4).setCellValue(vo.getBrowser());
            row.createCell(5).setCellValue(vo.getOs());
            // 失败带上原因，和页面一致
            row.createCell(6).setCellValue(vo.getResult() != null && vo.getResult() == 1 ? "成功"
                    : vo.getFailReason() == null ? "失败" : "失败（" + vo.getFailReason() + "）");
            row.createCell(7).setCellValue(vo.getOperateTime() == null ? "" : vo.getOperateTime().format(TIME_FMT));
        }
        for (int i = 0; i < headers.length; i++) {
            sheet.autoSizeColumn(i);
        }
        return workbook;
    }

    @Override
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordLoginLog(Integer tenantId, Integer accountId, String username, Integer result,
                                String ip, String userAgent, Integer sessionId, String failReason) {
        SysLogDO log = new SysLogDO();
        log.setTenantId(tenantId != null ? tenantId : 0);
        log.setType(TYPE_LOGIN);
        log.setOperatorCode(accountId != null ? String.valueOf(accountId) : "");
        log.setOperatorName(username != null ? username : "");
        log.setOperateTime(LocalDateTime.now());
        log.setOperation("");
        log.setMenu("");
        log.setResult(result);
        log.setIp(ip == null ? "" : ip);

        String browser = "未知";
        String os = "未知";
        try {
            UserAgent ua = UserAgentUtil.parse(userAgent);
            if (ua != null) {
                if (ua.getBrowser() != null && !ua.getBrowser().isUnknown()) {
                    browser = ua.getBrowser().toString() + " " + ua.getVersion();
                }
                if (ua.getOs() != null && !ua.getOs().isUnknown()) {
                    os = ua.getOs().toString();
                }
            }
        } catch (Exception ignored) {
            // User-Agent 解析失败，保留默认“未知”
        }

        boolean success = result != null && result == 1;
        Map<String, Object> content = new HashMap<>();
        content.put("browser", browser);
        content.put("os", os);
        content.put("location", "未知");
        content.put("session_id", success ? sessionId : null);
        content.put("is_online", success);
        content.put("fail_reason", success ? null : failReason);
        try {
            log.setContent(objectMapper.writeValueAsString(content));
        } catch (Exception e) {
            log.setContent(null);
        }
        sysLogMapper.insert(log);
    }

    private void recordForceLogoutOperateLog(int successCount, HttpServletRequest request) {
        Map<String, Object> after = new HashMap<>();
        after.put("forceLogoutCount", successCount);
        writeOperateLog("登录日志", "强制下线", null, after, request);
    }

    @Override
    public void recordOperateLog(String menu, String operation, Object before, Object after) {
        HttpServletRequest request = null;
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs) {
            request = attrs.getRequest();
        }
        writeOperateLog(menu, operation, before, after, request);
    }

    private void writeOperateLog(String menu, String operation, Object before, Object after,
                                 HttpServletRequest request) {
        AccountDO operator = currentAccount();
        SysLogDO log = new SysLogDO();
        log.setTenantId(effectiveTenantId());
        log.setType(TYPE_OPERATE);
        log.setOperatorCode(operator != null ? String.valueOf(operator.getId()) : "");
        log.setOperatorName(operator != null ? operator.getUsername() : "");
        log.setOperateTime(LocalDateTime.now());
        log.setOperation(operation);
        log.setMenu(menu);
        log.setResult(1);
        log.setIp(request != null ? IpUtils.getClientIp(request) : "");

        Map<String, Object> content = new HashMap<>();
        content.put("before", before);
        content.put("after", after);
        try {
            log.setContent(objectMapper.writeValueAsString(content));
        } catch (Exception e) {
            log.setContent(null);
        }
        sysLogMapper.insert(log);
    }

    private LambdaQueryWrapper<SysLogDO> buildLoginWrapper(LoginLogQuery query) {
        LocalDateTime startTime = query.getStartTime();
        LocalDateTime endTime = query.getEndTime();
        if (startTime == null && endTime == null) {
            LocalDate today = LocalDate.now();
            startTime = today.minusDays(6).atStartOfDay();
            endTime = LocalDateTime.of(today, LocalTime.of(23, 59, 59));
        }

        LambdaQueryWrapper<SysLogDO> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(SysLogDO::getTenantId, effectiveTenantId());
        wrapper.eq(SysLogDO::getType, TYPE_LOGIN);
        wrapper.isNull(SysLogDO::getDeletedAt);
        if (StringUtils.hasText(query.getOperatorName())) {
            // 列表显示姓名，和操作日志一样按姓名或账号都能搜
            matchOperator(wrapper, query.getOperatorName().trim());
        }
        if (StringUtils.hasText(query.getIp())) {
            wrapper.likeRight(SysLogDO::getIp, query.getIp().trim());
        }
        if (query.getResult() != null) {
            wrapper.eq(SysLogDO::getResult, query.getResult());
        }
        if (startTime != null) {
            wrapper.ge(SysLogDO::getOperateTime, startTime);
        }
        if (endTime != null) {
            wrapper.le(SysLogDO::getOperateTime, endTime);
        }
        wrapper.orderByDesc(SysLogDO::getOperateTime);
        return wrapper;
    }

    /** 本页登录成功记录对应的有效会话，按会话 ID 一次查出 */
    private Map<Integer, AccountAccessTokenDO> loadSessions(List<SysLogDO> logs) {
        Set<Integer> ids = logs.stream().map(this::sessionIdOf).filter(Objects::nonNull).collect(Collectors.toSet());
        if (ids.isEmpty()) {
            return Map.of();
        }
        return accountAccessTokenMapper.selectList(new LambdaQueryWrapper<AccountAccessTokenDO>()
                        .in(AccountAccessTokenDO::getId, ids)
                        .isNull(AccountAccessTokenDO::getDeletedAt))
                .stream().collect(Collectors.toMap(AccountAccessTokenDO::getId, r -> r));
    }

    /** 登录日志里记的会话 ID；旧日志存的是 Token（token_id），不再读取，视为已下线 */
    private Integer sessionIdOf(SysLogDO log) {
        if (log.getResult() == null || log.getResult() != 1 || !StringUtils.hasText(log.getContent())) {
            return null;
        }
        try {
            JsonNode node = objectMapper.readTree(log.getContent()).get("session_id");
            return node != null && node.canConvertToInt() ? node.asInt() : null;
        } catch (Exception e) {
            return null;
        }
    }

    private LoginLogVO toLoginVo(SysLogDO log, Map<Integer, AccountAccessTokenDO> sessions) {
        LoginLogVO vo = new LoginLogVO();
        vo.setId(log.getId());
        vo.setOperatorName(log.getOperatorName());
        vo.setIp(log.getIp());
        vo.setResult(log.getResult());
        vo.setOperateTime(log.getOperateTime());

        String location = "未知";
        String browser = "未知";
        String os = "未知";
        String failReason = null;

        String content = log.getContent();
        if (StringUtils.hasText(content)) {
            try {
                JsonNode node = objectMapper.readTree(content);
                location = textOrDefault(node, "location", "未知");
                browser = textOrDefault(node, "browser", "未知");
                os = textOrDefault(node, "os", "未知");
                failReason = textOrDefault(node, "fail_reason", null);
            } catch (Exception ignored) {
                // content 损坏，展示字段保持“未知”
            }
        }
        vo.setLocation(location);
        vo.setBrowser(browser);
        vo.setOs(os);
        // 失败原因在登录时写入（AuthServiceImpl.recordLoginFailure：密码错误、账号已锁定、账号已禁用等）；成功的记录没有
        vo.setFailReason(log.getResult() != null && log.getResult() == 1 ? null : failReason);

        Integer sessionId = sessionIdOf(log);
        AccountAccessTokenDO session = sessionId == null ? null : sessions.get(sessionId);
        boolean online = session != null && isOnline(session);
        vo.setOnline(online);
        vo.setCheckable(online);
        vo.setSessionId(online ? sessionId : null);
        return vo;
    }

    private String textOrDefault(JsonNode node, String field, String def) {
        if (node.has(field) && !node.get(field).isNull()) {
            String v = node.get(field).asText();
            return StringUtils.hasText(v) ? v : def;
        }
        return def;
    }

    /** 会话记录里是最新的 AccessToken（刷新后会更新），Redis 里还在即在线 */
    private boolean isOnline(AccountAccessTokenDO session) {
        try {
            return Boolean.TRUE.equals(redisTemplate.hasKey(RedisKeyConstants.TOKEN_PREFIX + session.getAccessToken()));
        } catch (Exception e) {
            return false;
        }
    }

    private AccountDO currentAccount() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) {
            return null;
        }
        return accountMapper.selectOne(new LambdaQueryWrapper<AccountDO>()
                .eq(AccountDO::getUsername, auth.getName()).last("LIMIT 1"));
    }

    private String extractCurrentToken(HttpServletRequest request) {
        String header = request.getHeader("Authorization");
        if (StringUtils.hasText(header) && header.startsWith("Bearer ")) {
            return header.substring(7);
        }
        return null;
    }

    /**
     * 操作人按姓名或账号搜：日志里记的是登录账号，界面显示姓名（BUS-100）。
     * 姓名匹配到的账号最多取 200 个，再与账号本身的模糊匹配取并集。
     */
    private void matchOperator(LambdaQueryWrapper<SysLogDO> wrapper, String keyword) {
        List<String> accounts = userBasicMapper.selectList(new LambdaQueryWrapper<UserBasicDO>()
                        .select(UserBasicDO::getUsername)
                        .eq(UserBasicDO::getTenantId, effectiveTenantId())
                        .like(UserBasicDO::getName, keyword)
                        .last("LIMIT 200"))
                .stream()
                .map(UserBasicDO::getUsername)
                .filter(StringUtils::hasText)
                .toList();
        wrapper.and(w -> {
            w.like(SysLogDO::getOperatorName, keyword);
            if (!accounts.isEmpty()) {
                w.or().in(SysLogDO::getOperatorName, accounts);
            }
        });
    }

    private Integer effectiveTenantId() {
        Integer tenantId = TenantContext.getTenantId();
        return tenantId != null ? tenantId : 0;
    }
}
