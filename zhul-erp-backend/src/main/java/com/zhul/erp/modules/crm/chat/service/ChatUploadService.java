package com.zhul.erp.modules.crm.chat.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.framework.storage.FileStorageService;
import com.zhul.erp.framework.storage.UploadRules;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.aitask.exception.AiNotConfiguredException;
import com.zhul.erp.modules.aitask.exception.AiUnavailableException;
import com.zhul.erp.modules.aitask.service.AiTaskService;
import com.zhul.erp.modules.attachment.entity.BizAttachmentDO;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.crm.chat.constants.ChatConstants;
import com.zhul.erp.modules.crm.chat.dto.ChatFileVO;
import com.zhul.erp.modules.crm.chat.dto.CreateChatUploadRequest;
import com.zhul.erp.modules.crm.chat.dto.ImportChatFileRequest;
import com.zhul.erp.modules.crm.chat.entity.ChatUploadDO;
import com.zhul.erp.modules.crm.chat.repository.ChatUploadMapper;
import com.zhul.erp.modules.crm.chat.support.ChatAssembler;
import com.zhul.erp.modules.crm.chat.support.ChatContactMatcher;
import com.zhul.erp.modules.crm.chat.support.ChatFileParser;
import com.zhul.erp.modules.crm.chat.support.ChatLine;
import com.zhul.erp.modules.crm.chat.support.ChatResult;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import com.zhul.erp.modules.masterdata.service.CustomerService;
import com.zhul.erp.modules.system.notification.constants.NotificationNode;
import com.zhul.erp.modules.system.notification.support.Notice;
import com.zhul.erp.modules.system.notification.support.Notifier;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.stream.Collectors;

/**
 * 上传聊天：截图交给 AI 识别，导出文件按规则解析，都得到待核对的聊天（spec crm/chat-record）。
 * 保存、撤销与查询见 {@link ChatRecordService}。日志不记录聊天内容。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ChatUploadService {

    private static final Duration AI_LINK_TTL = Duration.ofMinutes(60);
    private static final List<Integer> UNFINISHED = List.of(ChatConstants.STATUS_RECOGNIZING, ChatConstants.STATUS_REVIEW,
            ChatConstants.STATUS_FAILED);

    private final ChatUploadMapper uploadMapper;
    private final AttachmentService attachments;
    private final FileStorageService files;
    private final CustomerService customerService;
    private final CustomerMapper customerMapper;
    private final AiTaskService aiTaskService;
    private final CurrentUserResolver currentUser;
    private final Notifier notifier;
    private final ObjectMapper objectMapper;
    @Value("${zhul.ai-task.callback-base-url:http://localhost:8080}")
    private String backendBaseUrl;

    // ---------------------------------------------------------------- 截图

    /** AI 暂时用不了时也保留上传记录与截图，状态为识别失败，可以稍后重试 */
    @Transactional(rollbackFor = Exception.class)
    public Long createFromImages(CreateChatUploadRequest req) {
        ChatUploadDO dup = byKey(req.getIdempotencyKey());
        if (dup != null) {
            return dup.getId();
        }
        CustomerDO customer = customerService.requireInScope(req.getCustomerId());
        if (!ChatConstants.CHANNEL_NAMES.containsKey(req.getChannel())) {
            throw new BizException("请选择在哪里聊的");
        }
        if (req.getShotDate().isAfter(LocalDate.now())) {
            throw new BizException("截图日期不能晚于今天");
        }
        List<Long> ids = req.getImageIds().stream().filter(Objects::nonNull).distinct().toList();
        if (ids.isEmpty() || ids.size() > ChatConstants.IMAGES_MAX) {
            throw new BizException(ids.isEmpty() ? "请先放入截图" : "一次最多 " + ChatConstants.IMAGES_MAX + " 张截图");
        }
        ChatUploadDO u = newUpload(customer, req.getChannel(), ChatConstants.METHOD_IMAGE, ids, req.getIdempotencyKey());
        u.setShotDate(req.getShotDate());
        u.setStatus(ChatConstants.STATUS_RECOGNIZING);
        uploadMapper.insert(u);
        attachments.attach(AttachmentService.CHAT_UPLOAD, u.getId(), ids);
        submit(u);
        log.info("上传聊天截图，uploadId={}, customerId={}, images={}", u.getId(), customer.getId(), ids.size());
        return u.getId();
    }

    /** 重新识别；dropImages 为要去掉的截图序号（从 1 开始） */
    @Transactional(rollbackFor = Exception.class)
    public void retry(Long id, List<Integer> dropImages) {
        ChatUploadDO u = lockOwn(id, List.of(ChatConstants.STATUS_FAILED), "这次上传不能重新识别，请刷新后再看");
        List<Long> ids = fileIds(u);
        List<Long> keep = new ArrayList<>();
        for (int i = 0; i < ids.size(); i++) {
            if (dropImages != null && dropImages.contains(i + 1)) {
                attachments.remove(AttachmentService.CHAT_UPLOAD, id, ids.get(i));
            } else {
                keep.add(ids.get(i));
            }
        }
        if (keep.isEmpty()) {
            throw new BizException("至少要留一张截图");
        }
        u.setFileIds(write(keep));
        u.setStatus(ChatConstants.STATUS_RECOGNIZING);
        u.setFailCode("");
        u.setFailReason("");
        u.setFailImages("");
        submit(u);
    }

    /** 提交识别并写回任务 ID；AI 没配置或暂不可用时转识别失败 */
    private void submit(ChatUploadDO u) {
        List<Map<String, Object>> images = new ArrayList<>();
        for (Long fileId : fileIds(u)) {
            BizAttachmentDO a = attachments.require(fileId);
            if (a.getKind() != AttachmentService.IMAGE) {
                throw new BizException("请上传聊天截图");
            }
            String url = files.link(a.getStorage(), a.getFileKey(), a.getFileName(), false, AI_LINK_TTL).url();
            images.add(Map.of("image", images.size() + 1, "ext", UploadRules.extOf(a.getFileKey()),
                    "url", url.startsWith("/") ? backendBaseUrl.replaceAll("/+$", "") + url : url));
        }
        try {
            u.setAiTaskId(aiTaskService.createAndSubmit(ChatConstants.SKILL_EXTRACT, write(Map.of("images", images)), u.getUploaderId()).getId());
        } catch (AiNotConfiguredException | AiUnavailableException e) {
            log.warn("聊天截图暂时不能识别，uploadId={}，原因：{}", u.getId(), e.getMessage());
            fail(u, ChatConstants.FAIL_AI, "现在识别不了，截图已保留，可以稍后重试");
        }
        uploadMapper.updateById(u);
    }

    /** AI 回调（按任务所属租户执行）：output 为空表示失败；已放弃或重试过的旧任务忽略 */
    @Transactional(rollbackFor = Exception.class)
    public void onResult(Long aiTaskId, String output, String error) {
        ChatUploadDO found = uploadMapper.selectOne(new LambdaQueryWrapper<ChatUploadDO>().eq(ChatUploadDO::getAiTaskId, aiTaskId));
        if (found == null) {
            return;
        }
        uploadMapper.lockById(found.getId());
        ChatUploadDO u = uploadMapper.selectById(found.getId());
        if (u.getStatus() != ChatConstants.STATUS_RECOGNIZING || !Objects.equals(u.getAiTaskId(), aiTaskId)) {
            return;
        }
        ChatResult result = null;
        if (output == null) {
            boolean timeout = error != null && (error.contains("未完成") || error.contains("超时"));
            log.warn("聊天截图识别失败，uploadId={}，原因：{}", u.getId(), error);
            fail(u, ChatConstants.FAIL_OTHER, timeout ? "识别超时了，截图已保留，可以重试" : "截图已保留，可以重试");
        } else {
            result = accept(u, output);
        }
        uploadMapper.updateById(u);
        CustomerDO c = customerMapper.selectById(u.getCustomerId());
        String customer = c == null ? "" : c.getName();
        String link = "/sales/followup?chatUpload=" + u.getId();
        Notice notice = result == null
                ? Notice.of(NotificationNode.CHAT_FAILED, customer, link).content(u.getFailReason())
                : Notice.of(NotificationNode.CHAT_READY, customer, link).content(summary(result));
        notifier.send(notice.merge(u.getId()).to(u.getUploaderId()));
    }

    private ChatResult accept(ChatUploadDO u, String output) {
        JsonNode parts;
        try {
            parts = objectMapper.readTree(output).path("parts");
        } catch (JsonProcessingException e) {
            log.warn("聊天截图识别结果不是 JSON，uploadId={}", u.getId());
            fail(u, ChatConstants.FAIL_OTHER, "截图已保留，可以重试");
            return null;
        }
        // 一张长图会切成几段，每一段都不像聊天才算这张不是
        Map<Integer, Boolean> chat = new TreeMap<>();
        for (JsonNode p : parts) {
            chat.merge(p.path("image").asInt(), p.path("isChat").asBoolean(true), Boolean::logicalOr);
        }
        String notChat = chat.entrySet().stream().filter(e -> !e.getValue()).map(e -> String.valueOf(e.getKey())).collect(Collectors.joining(","));
        ChatResult result = ChatAssembler.assemble(parts, u.getShotDate());
        if (!notChat.isEmpty()) {
            fail(u, ChatConstants.FAIL_NOT_CHAT, "第 " + notChat.replace(",", "、") + " 张不像聊天截图。截图已保留，去掉后可以重试");
            u.setFailImages(notChat);
            return null;
        }
        if (result.getMessages().isEmpty()) {
            fail(u, ChatConstants.FAIL_OTHER, "截图里没有识别出聊天内容。截图已保留，可以重试");
            return null;
        }
        review(u, result);
        return result;
    }

    private static void fail(ChatUploadDO u, String code, String reason) {
        u.setStatus(ChatConstants.STATUS_FAILED);
        u.setFailCode(code);
        u.setFailReason(reason.length() > 200 ? reason.substring(0, 200) : reason);
    }

    static int unsure(ChatResult r) {
        return r.getGroups().size() + (int) r.getMessages().stream().filter(l -> l.isUnclear() || l.getDirection() == ChatConstants.UNKNOWN).count();
    }

    private static String summary(ChatResult r) {
        int n = unsure(r);
        return r.getMessages().size() + " 条" + (n > 0 ? "，" + n + " 处要确认" : "");
    }

    // ---------------------------------------------------------------- 导出文件

    /** 先解析，认得出才存文件；此时不生成上传记录，没有继续的文件由附件清理任务清掉 */
    public ChatFileVO readFile(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BizException("请选择聊天导出文件");
        }
        if (file.getSize() > ChatConstants.FILE_MAX) {
            throw new BizException("文件不能超过 50MB");
        }
        String mine = lastMineName();
        ChatFileParser.Parsed p;
        String ext;
        Path tmp = null;
        try {
            tmp = Files.createTempFile("chat-", ".tmp");
            file.transferTo(tmp);
            p = ChatFileParser.parse(tmp, mine, null);
            byte[] head = UploadRules.head(file);
            ext = head.length > 1 && head[0] == 'P' && head[1] == 'K' ? "zip"
                    : file.getOriginalFilename() != null && file.getOriginalFilename().toLowerCase(Locale.ROOT).endsWith(".md") ? "md" : "txt";
        } catch (IOException e) {
            throw new UncheckedIOException("读取聊天文件失败", e);
        } finally {
            delete(tmp);
        }
        if (p.getLines().isEmpty()) {
            throw BizException.of(ChatConstants.ERROR_FORMAT, "没有认出聊天格式，请改用截图");
        }
        BizAttachmentDO a = attachments.storeChatFile(file, ext);
        return fileVo(a, p, mine);
    }

    private static ChatFileVO fileVo(BizAttachmentDO a, ChatFileParser.Parsed p, String mine) {
        ChatFileVO vo = new ChatFileVO();
        vo.setFileId(a.getId());
        vo.setFileName(a.getFileName());
        vo.setChannel(p.getChannel());
        vo.setCount(p.getLines().size());
        // 我方名字是上次记住的也要让业务员看到并能改；只有我方写作「你」和阿里 md 不用选
        boolean choose = p.isNeedMine() || p.getNames().containsKey(mine);
        vo.setNeedMine(choose);
        vo.setMineName(p.getNames().containsKey(mine) ? mine : null);
        p.getNames().forEach((name, n) -> {
            ChatFileVO.Name x = new ChatFileVO.Name();
            x.setName(name);
            x.setCount(n);
            vo.getNames().add(x);
        });
        if (!choose) {
            vo.setMineCount((int) p.getLines().stream().filter(l -> l.getDirection() == ChatConstants.MINE).count());
            vo.setUnknownCount((int) p.getLines().stream().filter(l -> l.getDirection() == ChatConstants.UNKNOWN).count());
        }
        vo.setOrderExample(p.getOrderExample());
        List<LocalDate> dates = p.getLines().stream().map(ChatLine::getDate).filter(Objects::nonNull).sorted().toList();
        if (!p.isNeedOrder() && !dates.isEmpty()) {
            vo.setDateFrom(dates.get(0));
            vo.setDateTo(dates.get(dates.size() - 1));
        }
        return vo;
    }

    @Transactional(rollbackFor = Exception.class)
    public Long createFromFile(ImportChatFileRequest req) {
        ChatUploadDO dup = byKey(req.getIdempotencyKey());
        if (dup != null) {
            return dup.getId();
        }
        CustomerDO customer = customerService.requireInScope(req.getCustomerId());
        BizAttachmentDO a = attachments.require(req.getFileId());
        if (!AttachmentService.CHAT_UPLOAD.equals(a.getOwnerType()) || a.getKind() != AttachmentService.FILE
                || !Objects.equals(a.getUploadedBy(), currentUser.resolve())) {
            throw new BizException("附件不存在，请重新上传");
        }
        String mine = req.getMineName() == null ? "" : req.getMineName().strip();
        Path tmp = files.download(a.getStorage(), a.getFileKey());
        ChatFileParser.Parsed p;
        try {
            p = ChatFileParser.parse(tmp, mine, req.getDateOrder());
        } finally {
            delete(tmp);
        }
        if (p.isNeedMine()) {
            // 文件里只有一个人在说话时可以选「都是客户说的」：我方还没回复，没有名字可选
            if (!"".equals(req.getMineName()) || p.getNames().size() != 1) {
                throw new BizException("请选择哪个是我们");
            }
            p.getLines().forEach(l -> l.setDirection(ChatConstants.CUSTOMER));
            p.setContactName(p.getNames().keySet().iterator().next());
        }
        if (p.isNeedOrder()) {
            throw new BizException("请选择文件里的日期是哪一天");
        }
        ChatUploadDO u = newUpload(customer, p.getChannel(), ChatConstants.METHOD_FILE, List.of(a.getId()), req.getIdempotencyKey());
        u.setMineName(p.getNames().containsKey(mine) ? mine : "");
        ChatResult result = new ChatResult();
        result.setContactName(p.getContactName());
        result.setMessages(p.getLines());
        review(u, result);
        uploadMapper.insert(u);
        attachments.attach(AttachmentService.CHAT_UPLOAD, u.getId(), List.of(a.getId()));
        log.info("上传聊天导出文件，uploadId={}, customerId={}, messages={}", u.getId(), customer.getId(), p.getLines().size());
        return u.getId();
    }

    /** 本人上次选的我方名字 */
    private String lastMineName() {
        Long me = currentUser.resolve();
        ChatUploadDO last = me == null ? null : uploadMapper.selectOne(new LambdaQueryWrapper<ChatUploadDO>()
                .select(ChatUploadDO::getId, ChatUploadDO::getMineName)
                .eq(ChatUploadDO::getUploaderId, me).ne(ChatUploadDO::getMineName, "").isNull(ChatUploadDO::getDeletedAt)
                .orderByDesc(ChatUploadDO::getId).last("LIMIT 1"));
        return last == null ? "" : last.getMineName();
    }

    // ---------------------------------------------------------------- 放弃、换客户

    @Transactional(rollbackFor = Exception.class)
    public void abandon(Long id) {
        ChatUploadDO u = lockOwn(id, UNFINISHED, "这次上传已经处理过了，请刷新后再看");
        u.setStatus(ChatConstants.STATUS_ABANDONED);
        uploadMapper.updateById(u);
    }

    @Transactional(rollbackFor = Exception.class)
    public void changeCustomer(Long id, Long customerId) {
        ChatUploadDO u = lockOwn(id, UNFINISHED, "这次上传已经处理过了，请刷新后再看");
        u.setCustomerId(customerService.requireInScope(customerId).getId());
        uploadMapper.updateById(u);
    }

    // ---------------------------------------------------------------- 工具

    /** 加行锁后取自己的上传，状态不在 allowed 里时提示 */
    ChatUploadDO lockOwn(Long id, List<Integer> allowed, String message) {
        uploadMapper.lockById(id);
        ChatUploadDO u = requireOwn(id);
        if (!allowed.contains(u.getStatus())) {
            throw new BizException(message);
        }
        return u;
    }

    ChatUploadDO requireOwn(Long id) {
        ChatUploadDO u = id == null ? null : uploadMapper.selectById(id);
        if (u == null || u.getDeletedAt() != null || !Objects.equals(u.getUploaderId(), currentUser.resolve())) {
            throw new BizException("这次上传不存在，或不是你上传的");
        }
        return u;
    }

    private ChatUploadDO newUpload(CustomerDO customer, int channel, int method, List<Long> fileIds, String key) {
        ChatUploadDO u = new ChatUploadDO();
        u.setTenantId(TenantContext.getTenantId());
        u.setCustomerId(customer.getId());
        u.setChannel(channel);
        u.setMethod(method);
        u.setFileIds(write(fileIds));
        Long me = currentUser.resolve();
        u.setUploaderId(me == null ? 0L : me);
        u.setIdempotencyKey(key.trim());
        return u;
    }

    private void review(ChatUploadDO u, ChatResult result) {
        String[] who = ChatContactMatcher.split(result.getContactName(), result.getContactPhone());
        result.setContactName(who[0]);
        result.setContactPhone(who[1]);
        u.setContactName(who[0]);
        u.setContactPhone(who[1]);
        u.setRawResult(write(result));
        u.setStatus(ChatConstants.STATUS_REVIEW);
    }

    private ChatUploadDO byKey(String key) {
        return uploadMapper.selectOne(new LambdaQueryWrapper<ChatUploadDO>().eq(ChatUploadDO::getIdempotencyKey, key.trim()));
    }

    List<Long> fileIds(ChatUploadDO u) {
        List<Long> out = new ArrayList<>();
        try {
            objectMapper.readTree(u.getFileIds() == null ? "[]" : u.getFileIds()).forEach(n -> out.add(n.asLong()));
        } catch (JsonProcessingException e) {
            throw new BizException("上传记录损坏，请重新上传", e);
        }
        return out;
    }

    private String write(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new BizException("聊天整理失败", e);
        }
    }

    private static void delete(Path p) {
        try {
            if (p != null) {
                Files.deleteIfExists(p);
            }
        } catch (IOException e) {
            log.warn("删除临时文件失败：{}", e.toString());
        }
    }
}
