package com.zhul.erp.modules.crm.chat.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.crm.review.service.ChatCoachService;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.crm.chat.constants.ChatConstants;
import com.zhul.erp.modules.crm.chat.dto.ChatRecordsVO;
import com.zhul.erp.modules.crm.chat.dto.ChatSaveResultVO;
import com.zhul.erp.modules.crm.chat.dto.ChatUploadVO;
import com.zhul.erp.modules.crm.chat.dto.SaveChatRequest;
import com.zhul.erp.modules.crm.chat.entity.ChatMessageDO;
import com.zhul.erp.modules.crm.chat.entity.ChatUploadDO;
import com.zhul.erp.modules.crm.chat.repository.ChatMessageMapper;
import com.zhul.erp.modules.crm.chat.repository.ChatUploadMapper;
import com.zhul.erp.modules.crm.chat.support.ChatContactMatcher;
import com.zhul.erp.modules.crm.chat.support.ChatKeys;
import com.zhul.erp.modules.crm.chat.support.ChatLine;
import com.zhul.erp.modules.crm.chat.support.ChatResult;
import com.zhul.erp.modules.crm.followup.constants.FollowupConstants;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import com.zhul.erp.modules.masterdata.service.CustomerService;
import com.zhul.erp.modules.system.entity.UserBasicDO;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.BeanUtils;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/** 核对、保存、撤销与查看聊天（spec crm/chat-record）。日志不记录聊天内容 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ChatRecordService {

    private static final Pattern TIME = Pattern.compile("([01]\\d|2[0-3]):[0-5]\\d");
    private static final int PAGE = 30;
    private static final int KEY_BATCH = 500;
    private static final Map<Integer, String> TYPE_NAMES = Map.of(ChatConstants.IMAGE, "图片", ChatConstants.FILE, "文件",
            ChatConstants.VOICE, "语音");

    private final ChatUploadMapper uploadMapper;
    private final ChatMessageMapper messageMapper;
    private final ChatUploadService uploads;
    private final ChatContactMatcher contactMatcher;
    private final AttachmentService attachments;
    private final CustomerService customerService;
    private final CustomerMapper customerMapper;
    private final UserBasicMapper userBasicMapper;
    private final CurrentUserResolver currentUser;
    private final ObjectMapper objectMapper;
    private final ChatCoachService coach;

    // ---------------------------------------------------------------- 核对

    /** 自己的一次上传；待核对时带识别结果，以前上传过的消息不列出、只给条数 */
    public ChatUploadVO detail(Long id) {
        ChatUploadDO u = uploads.requireOwn(id);
        ChatUploadVO vo = toVos(List.of(u)).get(0);
        CustomerDO customer = customerService.requireInScope(u.getCustomerId());
        vo.setCustomerName(customer.getName());
        if (u.getStatus() != ChatConstants.STATUS_REVIEW) {
            return vo;
        }
        ChatResult result = read(u);
        ChatUploadVO.Review review = new ChatUploadVO.Review();
        review.setContactName(u.getContactName());
        review.setContactPhone(u.getContactPhone());
        review.setMineName(u.getMineName());
        review.setContactMatched(contactMatcher.matches(customer, u.getContactName(), u.getContactPhone()));
        review.setGroups(result.getGroups());
        List<ChatMessageDO> rows = result.getMessages().stream().map(l -> draft(u, l)).toList();
        Set<String> existing = existingKeys(u.getCustomerId(), assignKeys(rows));
        Map<String, List<ChatMessageDO>> sameContent = sameContent(u, rows);
        for (int i = 0; i < rows.size(); i++) {
            ChatMessageDO row = rows.get(i);
            if (existing.contains(row.getDedupKey())) {
                review.setSkippedCount(review.getSkippedCount() + 1);
                continue;
            }
            ChatUploadVO.Line line = new ChatUploadVO.Line();
            BeanUtils.copyProperties(result.getMessages().get(i), line);
            line.setMaybeDuplicate(sameContent.getOrDefault(row.getContentKey(), List.of()).stream().anyMatch(x -> maybeSame(row, x)));
            review.getMessages().add(line);
        }
        vo.setReview(review);
        return vo;
    }

    /** 有一边没有时间、其余对得上：可能是同一条，由业务员决定 */
    private static boolean maybeSame(ChatMessageDO a, ChatMessageDO b) {
        return Objects.equals(a.getDirection(), b.getDirection())
                && (a.getChatTime().isEmpty() || b.getChatTime().isEmpty())
                && (a.getChatDate() == null || a.getChatDate().equals(b.getChatDate()));
    }

    private Map<String, List<ChatMessageDO>> sameContent(ChatUploadDO u, List<ChatMessageDO> rows) {
        List<ChatMessageDO> found = new ArrayList<>();
        forEachBatch(rows.stream().map(ChatMessageDO::getContentKey).distinct().toList(), keys -> found.addAll(
                messageMapper.selectList(new LambdaQueryWrapper<ChatMessageDO>()
                        .select(ChatMessageDO::getContentKey, ChatMessageDO::getDirection, ChatMessageDO::getChatDate, ChatMessageDO::getChatTime)
                        .eq(ChatMessageDO::getCustomerId, u.getCustomerId()).eq(ChatMessageDO::getChannel, u.getChannel())
                        .in(ChatMessageDO::getContentKey, keys).isNull(ChatMessageDO::getDeletedAt))));
        return found.stream().collect(Collectors.groupingBy(ChatMessageDO::getContentKey));
    }

    // ---------------------------------------------------------------- 保存

    /** 重复点击返回第一次的结果；全部以前上传过时不生成聊天，这次上传记为放弃 */
    @Transactional(rollbackFor = Exception.class)
    public ChatSaveResultVO save(Long id, SaveChatRequest req) {
        uploadMapper.lockById(id);
        ChatUploadDO u = uploads.requireOwn(id);
        if (u.getStatus() == ChatConstants.STATUS_SAVED) {
            return result(u, messagesOf(id));
        }
        if (u.getStatus() != ChatConstants.STATUS_REVIEW) {
            throw new BizException("这次上传不能保存，请刷新后再看");
        }
        CustomerDO customer = customerService.requireInScope(u.getCustomerId());
        if (!Boolean.TRUE.equals(req.getContactConfirmed()) && !contactMatcher.matches(customer, u.getContactName(), u.getContactPhone())) {
            throw BizException.of(ChatConstants.ERROR_CONTACT, "聊天对象可能不是这位客户，请确认");
        }
        List<ChatMessageDO> rows = reviewed(u, req);
        // 同一客户的保存串行，去重时能看到先保存的
        customerMapper.lockById(customer.getId());
        Set<String> existing = existingKeys(u.getCustomerId(), assignKeys(rows));
        List<ChatMessageDO> fresh = rows.stream().filter(r -> !existing.contains(r.getDedupKey())).toList();
        u.setSkippedCount(rows.size() - fresh.size());
        if (fresh.isEmpty()) {
            u.setStatus(ChatConstants.STATUS_ABANDONED);
            uploadMapper.updateById(u);
            ChatSaveResultVO vo = result(u, fresh);
            vo.setAllDuplicate(true);
            return vo;
        }
        fillSortTime(fresh);
        fresh.forEach(messageMapper::insert);
        u.setStatus(ChatConstants.STATUS_SAVED);
        // 去掉毫秒：入库会四舍五入到下一秒，马上生成的复盘就读不到这次聊天
        u.setSavedAt(LocalDateTime.now().withNano(0));
        u.setMessageCount(fresh.size());
        u.setEditedCount((int) fresh.stream().filter(r -> r.getEdited() == 1).count());
        u.setDeletedCount(new HashSet<>(req.getDeleted()).size());
        u.setDateFrom(fresh.stream().map(ChatMessageDO::getChatDate).min(LocalDate::compareTo).orElse(null));
        u.setDateTo(fresh.stream().map(ChatMessageDO::getChatDate).max(LocalDate::compareTo).orElse(null));
        uploadMapper.updateById(u);
        log.info("保存聊天，uploadId={}, customerId={}, saved={}, skipped={}", id, customer.getId(), fresh.size(), u.getSkippedCount());
        return result(u, fresh);
    }

    /** 识别结果加上业务员的修改，检查每条都能保存 */
    private List<ChatMessageDO> reviewed(ChatUploadDO u, SaveChatRequest req) {
        List<ChatLine> lines = read(u).getMessages();
        Set<Integer> known = lines.stream().map(ChatLine::getSeq).collect(Collectors.toSet());
        Map<Integer, SaveChatRequest.Edit> edits = req.getEdits().stream()
                .collect(Collectors.toMap(SaveChatRequest.Edit::getSeq, Function.identity(), (a, b) -> b));
        Set<Integer> deleted = new HashSet<>(req.getDeleted());
        if (!known.containsAll(edits.keySet()) || !known.containsAll(deleted)) {
            throw new BizException("核对的内容和识别结果对不上，请刷新后重试");
        }
        List<ChatMessageDO> rows = new ArrayList<>();
        int noDate = 0;
        int noDirection = 0;
        for (ChatLine line : lines) {
            if (deleted.contains(line.getSeq())) {
                continue;
            }
            ChatMessageDO row = draft(u, line);
            SaveChatRequest.Edit e = edits.get(line.getSeq());
            if (e != null) {
                apply(row, line, e);
            }
            noDate += row.getChatDate() == null ? 1 : 0;
            noDirection += row.getDirection() == ChatConstants.UNKNOWN ? 1 : 0;
            rows.add(row);
        }
        if (noDate > 0) {
            throw BizException.of(ChatConstants.ERROR_INCOMPLETE, "还有 " + noDate + " 条没有日期，选好才能保存");
        }
        if (noDirection > 0) {
            throw BizException.of(ChatConstants.ERROR_INCOMPLETE, "还有 " + noDirection + " 条没选是谁说的，选好才能保存");
        }
        if (rows.isEmpty()) {
            throw new BizException("消息都删掉了，没有可保存的；不需要的话可以放弃这次上传");
        }
        return rows;
    }

    /** 补上识别不出的日期、时间、谁说的不算「改过」，改掉识别出的值才算 */
    private void apply(ChatMessageDO row, ChatLine line, SaveChatRequest.Edit e) {
        String time = e.getTime() == null ? "" : e.getTime().strip();
        String content = e.getContent() == null ? "" : e.getContent().strip();
        if (e.getDirection() == null || e.getDirection() != ChatConstants.CUSTOMER && e.getDirection() != ChatConstants.MINE) {
            throw BizException.of(ChatConstants.ERROR_INCOMPLETE, "请选择是谁说的");
        }
        if (e.getDate() != null && e.getDate().isAfter(LocalDate.now())) {
            throw new BizException("聊天日期不能晚于今天");
        }
        if (!time.isEmpty() && !TIME.matcher(time).matches()) {
            throw new BizException("时间请按 09:30 的格式填写");
        }
        if (content.isEmpty() && line.getType() == ChatConstants.TEXT) {
            throw new BizException("内容不能为空，不需要的消息请删除");
        }
        boolean edited = line.getDirection() != ChatConstants.UNKNOWN && line.getDirection() != e.getDirection()
                || line.getDate() != null && !line.getDate().equals(e.getDate())
                || !row.getChatTime().isEmpty() && !row.getChatTime().equals(time)
                || !row.getContent().strip().equals(content);
        if (edited) {
            ChatRecordsVO.Original o = new ChatRecordsVO.Original();
            o.setDirection(line.getDirection());
            o.setDate(line.getDate());
            o.setTime(row.getChatTime());
            o.setContent(row.getContent());
            row.setEdited(1);
            row.setOriginal(write(o));
        }
        row.setDirection(e.getDirection());
        row.setChatDate(e.getDate());
        row.setChatTime(time);
        row.setContent(content);
        row.setContentKey(ChatKeys.contentKey(line.getType(), content));
    }

    private ChatMessageDO draft(ChatUploadDO u, ChatLine line) {
        List<Long> fileIds = uploads.fileIds(u);
        int index = line.getImage() == null ? 0 : line.getImage() - 1;
        ChatMessageDO m = new ChatMessageDO();
        m.setTenantId(TenantContext.getTenantId());
        m.setCustomerId(u.getCustomerId());
        m.setUploadId(u.getId());
        m.setChannel(u.getChannel());
        m.setSource(ChatConstants.SOURCE_UPLOAD);
        m.setDirection(line.getDirection());
        m.setChatDate(line.getDate());
        m.setChatTime(line.getTime() == null ? "" : line.getTime());
        m.setSeq(line.getSeq());
        m.setContent(line.getContent() == null ? "" : line.getContent());
        m.setQuote(line.getQuote());
        m.setContentType(line.getType());
        m.setTruncated(line.isTruncated() ? 1 : 0);
        m.setEdited(0);
        m.setAttachmentId(index >= 0 && index < fileIds.size() ? fileIds.get(index) : 0L);
        m.setContentKey(ChatKeys.contentKey(line.getType(), m.getContent()));
        return m;
    }

    private static List<String> assignKeys(List<ChatMessageDO> rows) {
        Map<String, Integer> seen = new HashMap<>();
        rows.forEach(r -> r.setDedupKey(ChatKeys.dedupKey(r.getChannel(), r.getDirection(), r.getChatDate(), r.getChatTime(),
                r.getContentKey(), seen)));
        return rows.stream().map(ChatMessageDO::getDedupKey).filter(Objects::nonNull).toList();
    }

    private Set<String> existingKeys(Long customerId, List<String> keys) {
        Set<String> out = new HashSet<>();
        forEachBatch(keys, batch -> messageMapper.selectList(new LambdaQueryWrapper<ChatMessageDO>()
                        .select(ChatMessageDO::getDedupKey).eq(ChatMessageDO::getCustomerId, customerId).in(ChatMessageDO::getDedupKey, batch))
                .forEach(m -> out.add(m.getDedupKey())));
        return out;
    }

    private static void forEachBatch(List<String> keys, java.util.function.Consumer<List<String>> action) {
        for (int i = 0; i < keys.size(); i += KEY_BATCH) {
            action.accept(keys.subList(i, Math.min(i + KEY_BATCH, keys.size())));
        }
    }

    /** 没有时间的消息排在同一天前一条之后，只用于排序 */
    private static void fillSortTime(List<ChatMessageDO> rows) {
        Map<LocalDate, String> last = new HashMap<>();
        for (ChatMessageDO r : rows) {
            r.setSortTime(r.getChatTime().isEmpty() ? last.getOrDefault(r.getChatDate(), "00:00") : r.getChatTime());
            last.put(r.getChatDate(), r.getSortTime());
        }
    }

    private static ChatSaveResultVO result(ChatUploadDO u, List<ChatMessageDO> rows) {
        ChatSaveResultVO vo = new ChatSaveResultVO();
        vo.setUploadId(u.getId());
        vo.setCustomerId(u.getCustomerId());
        vo.setChannel(u.getChannel());
        vo.setSavedCount(rows.size());
        vo.setSkippedCount(u.getSkippedCount() == null ? 0 : u.getSkippedCount());
        vo.setDateFrom(u.getDateFrom());
        vo.setDateTo(u.getDateTo());
        vo.setTranscript(transcript(rows));
        return vo;
    }

    /** 带去记跟进的原文；超过上限取最近的，从整条开始 */
    public static String transcript(List<ChatMessageDO> rows) {
        StringBuilder sb = new StringBuilder();
        for (int i = rows.size() - 1; i >= 0; i--) {
            ChatMessageDO r = rows.get(i);
            String type = TYPE_NAMES.get(r.getContentType());
            String line = (r.getChatDate() + " " + r.getChatTime()).strip() + " " + (r.getDirection() == ChatConstants.MINE ? "我方" : "客户")
                    + "：" + (type == null ? "" : "[" + type + "]") + r.getContent();
            if (sb.length() + line.length() + 1 > FollowupConstants.RAW_MAX) {
                break;
            }
            sb.insert(0, sb.isEmpty() ? line : line + "\n");
        }
        return sb.toString();
    }

    private List<ChatMessageDO> messagesOf(Long uploadId) {
        return messageMapper.selectList(new LambdaQueryWrapper<ChatMessageDO>().eq(ChatMessageDO::getUploadId, uploadId)
                .isNull(ChatMessageDO::getDeletedAt).orderByAsc(ChatMessageDO::getSeq));
    }

    // ---------------------------------------------------------------- 撤销

    /** 只有上传人能撤销：消息软删除并让出去重键，上传记录保留；已写的跟进不受影响 */
    @Transactional(rollbackFor = Exception.class)
    public void revoke(Long id) {
        ChatUploadDO u = uploads.lockOwn(id, List.of(ChatConstants.STATUS_SAVED), "这次上传不能撤销，请刷新后再看");
        LocalDateTime now = LocalDateTime.now();
        messageMapper.update(null, new LambdaUpdateWrapper<ChatMessageDO>().eq(ChatMessageDO::getUploadId, id)
                .isNull(ChatMessageDO::getDeletedAt)
                .set(ChatMessageDO::getDeletedAt, now).set(ChatMessageDO::getDedupKey, null).set(ChatMessageDO::getUpdateTime, now));
        u.setStatus(ChatConstants.STATUS_REVOKED);
        u.setRevokedAt(now);
        u.setRevokedBy(u.getUploaderId());
        uploadMapper.updateById(u);
        coach.drop(id);
        log.info("撤销聊天上传，uploadId={}", id);
    }

    // ---------------------------------------------------------------- 查看

    /**
     * 能看客户的人都能看。从最新的往前取：offset 为已加载的条数。
     *
     * @param uploadId 传入时一直取到这次上传的第一条，用于从跟进记录跳到对应聊天
     */
    public ChatRecordsVO records(Long customerId, Integer channel, Integer offset, Long uploadId) {
        customerService.requireInScope(customerId);
        ChatRecordsVO vo = new ChatRecordsVO();
        for (int c : ChatConstants.CHANNEL_NAMES.keySet().stream().sorted().toList()) {
            long n = messageMapper.selectCount(visible(customerId, c));
            if (n > 0) {
                vo.getChannelCounts().put(c, n);
            }
        }
        vo.setTotal(channel == null ? vo.getChannelCounts().values().stream().mapToLong(Long::longValue).sum()
                : vo.getChannelCounts().getOrDefault(channel, 0L));
        int skip = offset == null ? 0 : Math.max(0, offset);
        int size = uploadId == null ? PAGE : Math.max(PAGE, reach(customerId, channel, uploadId));
        List<ChatMessageDO> rows = messageMapper.selectList(visible(customerId, channel)
                .orderByDesc(ChatMessageDO::getChatDate).orderByDesc(ChatMessageDO::getSortTime)
                .orderByDesc(ChatMessageDO::getUploadId).orderByDesc(ChatMessageDO::getSeq)
                .last("LIMIT " + skip + ", " + size));
        Collections.reverse(rows);
        rows.forEach(r -> vo.getMessages().add(toMessage(r)));
        Set<Long> ids = rows.stream().map(ChatMessageDO::getUploadId).collect(Collectors.toCollection(LinkedHashSet::new));
        if (!ids.isEmpty()) {
            vo.setUploads(toVos(uploadMapper.selectBatchIds(ids)));
        }
        Long me = currentUser.resolve();
        vo.setOthers(toVos(uploadMapper.selectList(new LambdaQueryWrapper<ChatUploadDO>()
                .eq(ChatUploadDO::getCustomerId, customerId).isNull(ChatUploadDO::getDeletedAt)
                .and(w -> w.eq(ChatUploadDO::getStatus, ChatConstants.STATUS_REVOKED)
                        .or(o -> o.eq(ChatUploadDO::getUploaderId, me == null ? -1L : me).in(ChatUploadDO::getStatus,
                                ChatConstants.STATUS_RECOGNIZING, ChatConstants.STATUS_REVIEW, ChatConstants.STATUS_FAILED)))
                .orderByDesc(ChatUploadDO::getId))));
        return vo;
    }

    private static LambdaQueryWrapper<ChatMessageDO> visible(Long customerId, Integer channel) {
        return new LambdaQueryWrapper<ChatMessageDO>().eq(ChatMessageDO::getCustomerId, customerId)
                .eq(channel != null, ChatMessageDO::getChannel, channel).isNull(ChatMessageDO::getDeletedAt);
    }

    /** 从最新一条到这次上传的第一条共有多少条 */
    private int reach(Long customerId, Integer channel, Long uploadId) {
        ChatMessageDO first = messageMapper.selectOne(visible(customerId, channel).eq(ChatMessageDO::getUploadId, uploadId)
                .orderByAsc(ChatMessageDO::getChatDate).orderByAsc(ChatMessageDO::getSortTime).last("LIMIT 1"));
        if (first == null) {
            return 0;
        }
        return Math.toIntExact(messageMapper.selectCount(visible(customerId, channel)
                .and(w -> w.gt(ChatMessageDO::getChatDate, first.getChatDate())
                        .or(o -> o.eq(ChatMessageDO::getChatDate, first.getChatDate()).ge(ChatMessageDO::getSortTime, first.getSortTime())))));
    }

    private ChatRecordsVO.Message toMessage(ChatMessageDO r) {
        ChatRecordsVO.Message m = new ChatRecordsVO.Message();
        BeanUtils.copyProperties(r, m, "original", "truncated", "edited");
        m.setDate(r.getChatDate());
        m.setTime(r.getChatTime());
        m.setType(r.getContentType());
        m.setTruncated(r.getTruncated() == 1);
        m.setEdited(r.getEdited() == 1);
        if (r.getOriginal() != null) {
            m.setOriginal(readJson(r.getOriginal(), ChatRecordsVO.Original.class));
        }
        return m;
    }

    private List<ChatUploadVO> toVos(Collection<ChatUploadDO> rows) {
        Set<Integer> users = rows.stream().map(r -> r.getUploaderId().intValue()).collect(Collectors.toSet());
        Map<Long, String> names = users.isEmpty() ? Map.of() : userBasicMapper.selectBatchIds(users).stream()
                .collect(Collectors.toMap(x -> x.getId().longValue(), UserBasicDO::getName));
        Long me = currentUser.resolve();
        List<ChatUploadVO> out = new ArrayList<>(rows.size());
        for (ChatUploadDO u : rows) {
            ChatUploadVO vo = new ChatUploadVO();
            BeanUtils.copyProperties(u, vo, "fileIds", "failImages");
            vo.setFileIds(uploads.fileIds(u));
            if (!u.getFailImages().isEmpty()) {
                for (String n : u.getFailImages().split(",")) {
                    vo.getFailImages().add(Integer.valueOf(n));
                }
            }
            if (u.getMethod() == ChatConstants.METHOD_FILE) {
                vo.setFileName(attachments.listOf(AttachmentService.CHAT_UPLOAD, u.getId()).stream().findFirst()
                        .map(a -> a.getFileName()).orElse(""));
            }
            vo.setUploaderName(names.getOrDefault(u.getUploaderId(), ""));
            vo.setMine(Objects.equals(u.getUploaderId(), me));
            out.add(vo);
        }
        return out;
    }

    // ---------------------------------------------------------------- 工具

    private ChatResult read(ChatUploadDO u) {
        return readJson(u.getRawResult(), ChatResult.class);
    }

    private <T> T readJson(String json, Class<T> type) {
        try {
            return objectMapper.readValue(json, type);
        } catch (JsonProcessingException e) {
            throw new BizException("聊天内容无法读取", e);
        }
    }

    private String write(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new BizException("聊天整理失败", e);
        }
    }
}
