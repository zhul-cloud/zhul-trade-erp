package com.zhul.erp.modules.listing.service;

import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.framework.security.SecurityUtils;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.listing.constants.ListingConstants;
import com.zhul.erp.modules.listing.dto.ListingExecuteVO;
import com.zhul.erp.modules.listing.dto.ListingFieldVO;
import com.zhul.erp.modules.listing.dto.ListingMediaVO;
import com.zhul.erp.modules.listing.dto.ListingRequests;
import com.zhul.erp.modules.listing.dto.ListingSheetVO;
import com.zhul.erp.modules.listing.entity.ListingSheetDO;
import com.zhul.erp.modules.listing.entity.ListingTaskDO;
import com.zhul.erp.modules.listing.repository.ListingSheetMapper;
import com.zhul.erp.modules.listing.repository.ListingTaskMapper;
import com.zhul.erp.modules.listing.support.ListingJson;
import com.zhul.erp.modules.listing.support.ListingSheetBuilder;
import com.zhul.erp.modules.listing.support.ListingSnapshot;
import com.zhul.erp.modules.product.content.support.MarketingPlatform;
import com.zhul.erp.modules.product.entity.ProductBrandDO;
import com.zhul.erp.modules.product.entity.ProductDO;
import com.zhul.erp.modules.product.repository.ProductBrandMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * 照单发品（spec product/listing-sheet「照单发品」「兼职可见范围」）：只读审核时固定的版本，返回单独的 VO，
 * 不经过运营端的 VO，避免带出成本和价格来源。
 */
@Service
@RequiredArgsConstructor
public class ListingExecuteService {

    /** 第一步查重、最后一步检查并发布，两个平台相同 */
    static final String STEP_CHECK = "check";
    static final String STEP_PUBLISH = "publish";
    private static final Set<String> TABS = Set.of("open", "mine", "submitted");
    private static final String CHANGED = "内容有变化，请停止发布，等运营重新审核";

    private final ListingTaskMapper taskMapper;
    private final ListingSheetMapper sheetMapper;
    private final ListingSheetStore store;
    private final ListingSheetService sheetService;
    private final ListingSheetAssembler assembler;
    private final ListingImages images;
    private final ListingJson json;
    private final ProductBrandMapper brandMapper;
    private final AttachmentService attachments;
    private final CurrentUserResolver currentUser;

    // ================================================================ 查看

    public PageResult<ListingExecuteVO.Row> page(String tab, String platform, String keyword, Integer page, Integer pageSize) {
        if (!TABS.contains(tab)) {
            throw new BizException("页签无效");
        }
        int size = pageSize == null ? 20 : Math.max(1, Math.min(100, pageSize));
        int p = page == null ? 1 : Math.max(1, page);
        String plat = StringUtils.hasText(platform) ? platform : null;
        String word = StringUtils.hasText(keyword) ? keyword.trim() : null;
        Integer tenant = TenantContext.getTenantId();
        long total = sheetMapper.executeCount(tenant, me(), tab, plat, word);
        List<Long> ids = total == 0 ? List.of() : sheetMapper.executePage(tenant, me(), tab, plat, word, (long) (p - 1) * size, size);
        return PageResult.of(total, ids.stream().map(this::row).toList());
    }

    public Map<String, Long> counts() {
        Map<String, Long> out = new LinkedHashMap<>();
        for (String t : List.of("mine", "open", "submitted")) {
            out.put(t, sheetMapper.executeCount(TenantContext.getTenantId(), me(), t, null, null));
        }
        return out;
    }

    private ListingExecuteVO.Row row(Long id) {
        ListingTaskDO t = taskMapper.selectById(id);
        ListingSheetDO s = store.find(id);
        ListingSnapshot snap = store.snapshot(s);
        ProductDO p = assembler.product(t.getProductId());
        ListingExecuteVO.Row r = new ListingExecuteVO.Row();
        r.setId(id);
        r.setBrand(brand(p));
        r.setModel(p.getMpnRaw());
        r.setProductName(p.getProductName());
        r.setCategory(snap.getCategoryPath());
        r.setPlatform(t.getPlatform());
        r.setPlatformLabel(label(t.getPlatform()));
        r.setStatus(t.getStatus());
        r.setStepTotal(steps(t.getPlatform(), snap).size());
        r.setStepDone(json.read(s.getProgress(), ListingSheetService.PROGRESS, ArrayList::new).size());
        r.setReturnReason(StringUtils.hasText(s.getReturnReason()) ? s.getReturnReason() : null);
        r.setReviewedAt(s.getReviewedAt());
        r.setClaimedAt(s.getClaimedAt());
        r.setClaimDeadline(s.getClaimedAt() == null ? null : s.getClaimedAt().plusHours(ListingConstants.CLAIM_HOURS));
        r.setSubmittedAt(t.getSubmittedAt());
        r.setUpdateTime(t.getUpdateTime());
        return r;
    }

    public ListingExecuteVO detail(Long id) {
        ListingTaskDO t = sheetService.task(id);
        ListingSheetDO s = store.find(id);
        Long me = me();
        requireVisible(t, s, me);
        ListingSnapshot snap = store.snapshot(s);
        ProductDO p = assembler.product(t.getProductId());
        ListingExecuteVO vo = new ListingExecuteVO();
        vo.setId(id);
        vo.setBrand(brand(p));
        vo.setModel(p.getMpnRaw());
        vo.setProductName(p.getProductName());
        vo.setCategory(snap.getCategoryPath());
        vo.setPlatform(t.getPlatform());
        vo.setPlatformLabel(label(t.getPlatform()));
        vo.setStoreName(snap.getStoreName());
        vo.setStatus(t.getStatus());
        vo.setMine(t.getStatus() == ListingConstants.STATUS_PENDING && Objects.equals(s.getClaimedBy(), me));
        vo.setClaimedAt(s.getClaimedAt());
        vo.setClaimDeadline(vo.isMine() ? s.getClaimedAt().plusHours(ListingConstants.CLAIM_HOURS) : null);
        vo.setSteps(steps(t.getPlatform(), snap));
        vo.setDone(json.read(s.getProgress(), ListingSheetService.PROGRESS, ArrayList::new));
        List<ListingMediaVO> media = snap.getMedia();
        images.preview(media);
        for (ListingMediaVO m : media) {
            if (m.getName() != null) {
                vo.getImages().add(image(m, m.getName(), null));
            }
        }
        media.stream().filter(m -> m.getGalleryName() != null).sorted(Comparator.comparing(ListingMediaVO::getGalleryName))
                .forEach(m -> vo.getImages().add(image(m, m.getGalleryName(), m.getAlbum())));
        vo.setReturnReason(StringUtils.hasText(s.getReturnReason()) ? s.getReturnReason() : null);
        vo.setListingUrl(t.getListingUrl());
        vo.setPlatformItemId(t.getPlatformItemId());
        vo.setNote(t.getNote());
        vo.setPlatformStatus(t.getPlatformStatus());
        vo.setStoreExisting(Objects.equals(t.getStoreExisting(), 1));
        vo.setSubmittedAt(t.getSubmittedAt());
        return vo;
    }

    private static ListingExecuteVO.Image image(ListingMediaVO m, String name, String album) {
        ListingExecuteVO.Image i = new ListingExecuteVO.Image();
        i.setName(name);
        i.setVideo(m.isVideo());
        i.setAlbum(album);
        i.setUrl(m.getUrl());
        return i;
    }

    /** 图片包：能看到这个任务就能下载 */
    public ListingImages.Plan zip(Long id) {
        ListingTaskDO t = sheetService.task(id);
        ListingSheetDO s = store.find(id);
        requireVisible(t, s, me());
        ListingSnapshot snap = store.snapshot(s);
        return images.plan(snap.getMedia(), snap.getCompanyImages());
    }

    /** 已审核且没被别人领取的，或自己领取、提交过的 */
    private static void requireVisible(ListingTaskDO t, ListingSheetDO s, Long me) {
        boolean submitted = me != null && me.equals(t.getSubmittedUserId())
                && (t.getStatus() == ListingConstants.STATUS_VERIFY || t.getStatus() == ListingConstants.STATUS_PUBLISHED);
        if (submitted && s != null) {
            return;
        }
        if (s == null || t.getStatus() != ListingConstants.STATUS_PENDING) {
            throw new BizException("这个任务不能查看");
        }
        if (s.getStatus() != ListingConstants.SHEET_APPROVED) {
            throw new BizException(CHANGED);
        }
        if (s.getClaimedBy() != null && !s.getClaimedBy().equals(me)) {
            throw new BizException("已被领取");
        }
    }

    /** 执行步骤：查重 → 按平台页面顺序填写 → 检查并发布；只取填写要用的内容 */
    static List<ListingExecuteVO.Step> steps(String platform, ListingSnapshot snap) {
        List<ListingExecuteVO.Step> out = new ArrayList<>();
        out.add(step(STEP_CHECK, "查重"));
        Map<String, String> titles = new LinkedHashMap<>();
        ListingSheetBuilder.steps(platform).forEach(x -> titles.put(x.key(), x.title()));
        ListingSheetBuilder.executeSteps(platform, snap.getFields()).forEach((key, fields) -> {
            ListingExecuteVO.Step s = step(key, titles.get(key));
            for (ListingFieldVO f : fields) {
                ListingExecuteVO.Field x = new ListingExecuteVO.Field();
                x.setKey(f.getKey());
                x.setLabel(f.getLabel());
                x.setAction(f.getAction());
                x.setRequired(f.isRequired());
                x.setValues(f.getValues());
                x.setExtra(f.getExtra());
                // 属性的填写说明是给审核的人看的（怎么判断该选哪项），内容审核过了就不再给执行人；补充框说明照样给
                boolean reviewNote = f.getKey().startsWith(ListingSheetBuilder.ATTR) && !StringUtils.hasText(f.getExtra());
                x.setHint(f.getValues().isEmpty() ? "留空，不填" : reviewNote ? null : f.getHint());
                x.setGuide(guide(platform, f, snap));
                s.getFields().add(x);
            }
            out.add(s);
        });
        out.add(step(STEP_PUBLISH, "检查并发布"));
        return out;
    }

    /** 在平台上套详情模板的步骤：国际站跟在公司描述后面，中国制造网跟在详情正文后面 */
    private static ListingExecuteVO.Guide guide(String platform, ListingFieldVO f, ListingSnapshot snap) {
        if (ListingSheetBuilder.ALIBABA.equals(platform)) {
            String intro = StringUtils.hasText(snap.getIntroName()) ? "选「" + snap.getIntroName() + "」"
                    : f.getValues().isEmpty() ? "选和商品品类对应的那份" : "选和公司描述对应的那份";
            return !ListingSheetBuilder.COMPANY.equals(f.getKey()) ? null : new ListingExecuteVO.Guide("再套上详情模板", List.of(
                    "点页面右上角「保存商品」", "点左侧导航「待发布」，选中刚保存的商品", "点商品链接上方的「结构化详情」",
                    "商品介绍：商品图片点「原商品主图」", "公司介绍：模板" + intro + "，点「确认」"));
        }
        return !ListingSheetBuilder.DETAIL.equals(f.getKey()) ? null : new ListingExecuteVO.Guide("详情正文这样排版", List.of(
                "编辑器选「编辑器 Pro」，点「立即编辑」", "点左侧导航「模板」，选「模板 1」", "点「编辑完成」"));
    }

    private static ListingExecuteVO.Step step(String key, String title) {
        ListingExecuteVO.Step s = new ListingExecuteVO.Step();
        s.setKey(key);
        s.setTitle(title);
        return s;
    }

    // ================================================================ 操作

    /** 领取：锁任务行，两人同时领取只有一人成功 */
    @Transactional(rollbackFor = Exception.class)
    public ListingExecuteVO claim(Long id) {
        ListingTaskDO t = sheetService.lock(id);
        ListingSheetDO s = store.find(id);
        Long me = requireMe();
        requireVisible(t, s, me);
        if (t.getStatus() != ListingConstants.STATUS_PENDING) {
            throw new BizException("任务已提交");
        }
        requireFresh(t, s);
        if (s.getClaimedBy() == null) {
            ListingSheetService.changed(store.update(s, w -> w.isNull(ListingSheetDO::getClaimedBy).set(ListingSheetDO::getClaimedBy, me)
                    .set(ListingSheetDO::getClaimedAt, LocalDateTime.now())));
        }
        return detail(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public void abandon(Long id) {
        Mine m = mine(id);
        ListingSheetService.changed(store.update(m.sheet, ListingSheetStore::release));
    }

    /** 记住每一步的完成情况，换设备后仍在 */
    @Transactional(rollbackFor = Exception.class)
    public List<String> progress(Long id, String step, boolean done) {
        Mine m = mine(id);
        List<String> keys = steps(m.task.getPlatform(), store.snapshot(m.sheet)).stream().map(ListingExecuteVO.Step::getKey).toList();
        if (!keys.contains(step)) {
            throw new BizException("步骤无效");
        }
        Set<String> now = new LinkedHashSet<>(json.read(m.sheet.getProgress(), ListingSheetService.PROGRESS, ArrayList::new));
        if (done) {
            now.add(step);
        } else {
            now.remove(step);
        }
        List<String> out = keys.stream().filter(now::contains).toList();
        ListingSheetService.changed(store.update(m.sheet, w -> w.set(ListingSheetDO::getProgress, json.write(out))));
        return out;
    }

    /** 提交发布结果，等运营核实；existing 为店铺里已经有同款，填原链接，不新发 */
    @Transactional(rollbackFor = Exception.class)
    public void submit(Long id, ListingRequests.Submit req, boolean existing) {
        Mine m = mine(id);
        requireFresh(m.task, m.sheet);
        String url = ListingSheetService.text(req.listingUrl());
        String itemId = ListingSheetService.text(req.platformItemId());
        if (existing && url.isEmpty()) {
            throw new BizException("请填写店铺里原有商品的链接");
        }
        if (url.isEmpty() && itemId.isEmpty()) {
            throw new BizException("平台链接和商品编号至少填一项");
        }
        if (!url.isEmpty()) {
            ListingTaskService.checkUrl(url);
        }
        if (!existing) {
            List<String> done = json.read(m.sheet.getProgress(), ListingSheetService.PROGRESS, ArrayList::new);
            List<String> left = steps(m.task.getPlatform(), store.snapshot(m.sheet)).stream().filter(x -> !done.contains(x.getKey()))
                    .map(ListingExecuteVO.Step::getTitle).toList();
            if (!left.isEmpty()) {
                throw new BizException("还有步骤没有完成：" + String.join("、", left));
            }
        }
        LocalDateTime now = LocalDateTime.now();
        String user = SecurityUtils.getCurrentUsername();
        ListingSheetService.changed(taskMapper.update(null, new LambdaUpdateWrapper<ListingTaskDO>().eq(ListingTaskDO::getId, id)
                .eq(ListingTaskDO::getStatus, ListingConstants.STATUS_PENDING)
                .set(ListingTaskDO::getStatus, ListingConstants.STATUS_VERIFY)
                .set(ListingTaskDO::getListingUrl, url).set(ListingTaskDO::getPlatformItemId, itemId)
                .set(ListingTaskDO::getNote, ListingSheetService.text(req.note()))
                .set(ListingTaskDO::getPlatformStatus, ListingSheetService.text(req.platformStatus()))
                .set(ListingTaskDO::getStoreExisting, existing ? 1 : 0)
                .set(ListingTaskDO::getSubmittedBy, user).set(ListingTaskDO::getSubmittedUserId, m.sheet.getClaimedBy())
                .set(ListingTaskDO::getSubmittedAt, now)
                .set(ListingTaskDO::getUpdateTime, now).set(ListingTaskDO::getUpdateBy, user)));
        ListingSheetService.changed(store.update(m.sheet, w -> w.set(ListingSheetDO::getReturnReason, "")));
        attachments.attach(AttachmentService.LISTING, id, req.attachmentIds());
    }

    /** 报问题：发品单回到待审核，取消领取 */
    @Transactional(rollbackFor = Exception.class)
    public void problem(Long id, ListingRequests.Problem req) {
        Mine m = mine(id);
        ListingSheetVO.Problem p = new ListingSheetVO.Problem();
        p.setField(req.field().trim());
        p.setMessage(req.message().trim());
        p.setBy(SecurityUtils.getCurrentUsername());
        p.setAt(LocalDateTime.now());
        attachments.attach(AttachmentService.LISTING, id, req.attachmentIds());
        ListingSheetService.changed(store.update(m.sheet, w -> ListingSheetStore.release(w).set(ListingSheetDO::getStatus, ListingConstants.SHEET_REVIEW)
                .set(ListingSheetDO::getProblem, json.write(p)).set(ListingSheetDO::getBackReason, "")));
    }

    // ================================================================ 工具

    private record Mine(ListingTaskDO task, ListingSheetDO sheet) {
    }

    private Mine mine(Long id) {
        ListingTaskDO t = sheetService.lock(id);
        ListingSheetDO s = store.find(id);
        Long me = requireMe();
        requireVisible(t, s, me);
        if (t.getStatus() != ListingConstants.STATUS_PENDING) {
            throw new BizException("任务已提交");
        }
        if (!me.equals(s.getClaimedBy())) {
            throw new BizException("请先领取任务");
        }
        return new Mine(t, s);
    }

    /** 审核后资料变了就不能再发；发品单由定时复查退回，这里先拦住 */
    private void requireFresh(ListingTaskDO t, ListingSheetDO s) {
        if (sheetService.stale(t, s, assembler.product(t.getProductId())) != null) {
            throw new BizException(CHANGED);
        }
    }

    private Long me() {
        return currentUser.resolve();
    }

    private Long requireMe() {
        Long me = me();
        if (me == null) {
            throw new BizException("请重新登录");
        }
        return me;
    }

    private String brand(ProductDO p) {
        ProductBrandDO b = p.getBrandId() == null ? null : brandMapper.selectById(p.getBrandId());
        return b == null ? "" : b.getBrandName();
    }

    private static String label(String platform) {
        MarketingPlatform p = MarketingPlatform.of(platform);
        return p == null ? platform : p.label();
    }
}
