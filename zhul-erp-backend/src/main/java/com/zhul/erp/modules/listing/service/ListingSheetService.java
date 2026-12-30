package com.zhul.erp.modules.listing.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.security.SecurityUtils;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.aitask.entity.AiTaskDO;
import com.zhul.erp.modules.aitask.repository.AiTaskMapper;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import com.zhul.erp.modules.listing.constants.ListingConstants;
import com.zhul.erp.modules.listing.dto.ListingFieldVO;
import com.zhul.erp.modules.listing.dto.ListingMediaVO;
import com.zhul.erp.modules.listing.dto.ListingPackVO;
import com.zhul.erp.modules.listing.dto.ListingRequests;
import com.zhul.erp.modules.listing.dto.ListingSettingVO;
import com.zhul.erp.modules.listing.dto.ListingSheetVO;
import com.zhul.erp.modules.listing.entity.ListingPlatformCategoryDO;
import com.zhul.erp.modules.listing.entity.ListingSheetDO;
import com.zhul.erp.modules.listing.entity.ListingTaskDO;
import com.zhul.erp.modules.listing.repository.ListingPlatformCategoryMapper;
import com.zhul.erp.modules.listing.repository.ListingSheetMapper;
import com.zhul.erp.modules.listing.repository.ListingTaskMapper;
import com.zhul.erp.modules.listing.service.ListingSheetAssembler.Assembly;
import com.zhul.erp.modules.listing.support.ListingJson;
import com.zhul.erp.modules.listing.support.ListingSheetBuilder;
import com.zhul.erp.modules.listing.support.ListingSheetBuilder.Built;
import com.zhul.erp.modules.listing.support.ListingSnapshot;
import com.zhul.erp.modules.listing.support.ListingTemplate;
import com.zhul.erp.modules.product.entity.ProductDO;
import com.fasterxml.jackson.core.type.TypeReference;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 运营端的发品单：查看、修改、确认、审核、撤回，以及发布后的核实与退回（spec product/listing-sheet、product/listing-task）。
 * 每个操作一个事务：先锁任务行，再按锁后的状态判断，所以并发时后到的人看到的是最新状态。
 */
@Service
@RequiredArgsConstructor
public class ListingSheetService {

    private static final String[] STATUS_NAMES = {"", "待完善", "待审核", "已审核"};
    /** 可以由运营新加的行：关键词、亮点、自定义属性、问答 */
    private static final Pattern EXTRA_ROW = Pattern.compile("(keyword|highlight)\\.\\d{1,2}|custom\\.\\d{1,2}\\.(name|value)|faq\\.\\d{1,2}\\.[qa]");
    private static final Pattern PRICE = Pattern.compile("\\d{1,8}(\\.\\d{1,2})?");
    private static final int MAX_VALUE = 20000;
    static final TypeReference<ListingSheetVO.Problem> PROBLEM = new TypeReference<>() {
    };
    static final TypeReference<List<String>> PROGRESS = new TypeReference<>() {
    };
    private static final TypeReference<ListingPackVO> PACK = new TypeReference<>() {
    };

    private final ListingTaskMapper taskMapper;
    private final ListingSheetMapper sheetMapper;
    private final ListingSheetStore store;
    private final ListingSheetLookup lookup;
    private final ListingSheetAssembler assembler;
    private final ListingSettingService settings;
    private final ListingPlatformCategoryMapper categoryMapper;
    private final ListingImages images;
    private final ListingJson json;
    private final AttachmentService attachments;
    private final InquiryLookups users;
    private final AiTaskMapper aiTaskMapper;
    private final TransactionTemplate tx;

    // ================================================================ 查看

    public ListingSheetVO view(Long taskId) {
        ListingTaskDO task = task(taskId);
        ListingSheetDO sheet = store.find(taskId);
        ListingSheetVO vo = new ListingSheetVO();
        vo.setTaskId(taskId);
        boolean pending = task.getStatus() == ListingConstants.STATUS_PENDING;
        boolean fixed = sheet != null && StringUtils.hasText(sheet.getSnapshot())
                && (sheet.getStatus() == ListingConstants.SHEET_APPROVED || !pending);
        if (fixed) {
            vo.setMode(ListingSheetLookup.READY);
            fromSnapshot(vo, task, sheet);
            return vo;
        }
        ListingSheetLookup.Kind kind = pending ? lookup.of(task) : new ListingSheetLookup.Kind(ListingSheetLookup.NONE, null);
        vo.setMode(kind.mode());
        if (!ListingSheetLookup.READY.equals(kind.mode())) {
            ListingPlatformCategoryDO c = settings.findCategory(kind.categoryId());
            vo.setCategoryId(kind.categoryId());
            vo.setCategoryPath(c == null ? null : c.getPath());
            return vo;
        }
        sheet = store.ensure(taskId, kind.categoryId());
        Assembly a = assembler.build(task, sheet, kind.categoryId());
        remember(sheet, a, kind.categoryId());
        header(vo, task, sheet);
        vo.setStatus(status(a.built()));
        vo.setStatusName(STATUS_NAMES[vo.getStatus()]);
        vo.setCategoryId(kind.categoryId());
        vo.setCategoryPath(a.categoryPath());
        vo.setCategories(categories(task.getPlatform()));
        vo.setStoreName(a.storeName());
        vo.setFields(a.built().fields());
        vo.setPrice(a.price());
        vo.setPack(ListingSheetAssembler.packVo(a.built().pack()));
        vo.setEstimate(a.built().estimate());
        vo.setMedia(a.media());
        vo.setCompanyImageCount(a.companyImages().size());
        vo.setIntros(a.template().getIntros().stream().map(i -> new ListingSheetVO.Intro(i.getId(), i.getName())).toList());
        vo.setIntroId(a.introId());
        vo.setMissingCount(a.built().missing());
        vo.setConfirmCount(a.built().confirm());
        vo.setTemplateMissing(templateMissing(a));
        images.preview(vo.getMedia());
        return vo;
    }

    /** 已审核的按固定版本打包，没审核的按当前选择打包 */
    public ListingImages.Plan zip(Long taskId) {
        ListingTaskDO task = task(taskId);
        ListingSheetDO sheet = store.find(taskId);
        if (sheet != null && StringUtils.hasText(sheet.getSnapshot())
                && (sheet.getStatus() == ListingConstants.SHEET_APPROVED || task.getStatus() != ListingConstants.STATUS_PENDING)) {
            ListingSnapshot s = store.snapshot(sheet);
            return images.plan(s.getMedia(), s.getCompanyImages());
        }
        ListingSheetLookup.Kind kind = lookup.of(task);
        if (sheet == null || !ListingSheetLookup.READY.equals(kind.mode())) {
            throw new BizException("这个任务没有发品单");
        }
        Assembly a = assembler.build(task, sheet, kind.categoryId());
        return images.plan(a.media(), a.companyImages());
    }

    private void fromSnapshot(ListingSheetVO vo, ListingTaskDO task, ListingSheetDO sheet) {
        ListingSnapshot s = store.snapshot(sheet);
        header(vo, task, sheet);
        vo.setStatus(ListingConstants.SHEET_APPROVED);
        vo.setStatusName(STATUS_NAMES[ListingConstants.SHEET_APPROVED]);
        vo.setCategoryId(sheet.getCategoryId());
        vo.setCategoryPath(s.getCategoryPath());
        vo.setStoreName(s.getStoreName());
        vo.setFields(s.getFields());
        vo.setPrice(s.getPrice());
        vo.setPack(s.getPack());
        vo.setEstimate(s.isEstimate());
        vo.setMedia(s.getMedia());
        vo.setCompanyImageCount(s.getCompanyImages().size());
        images.preview(vo.getMedia());
        if (packageOutdated(task)) {
            vo.setPublishedPack(json.read(task.getPackageEstimate(), PACK, () -> null));
            vo.setMeasuredPack(ListingSheetAssembler.packVo(assembler.measured(task.getProductId())));
        }
    }

    private void header(ListingSheetVO vo, ListingTaskDO task, ListingSheetDO s) {
        vo.setSteps(ListingSheetBuilder.steps(task.getPlatform()));
        vo.setReviewedBy(StringUtils.hasText(s.getReviewedBy()) ? s.getReviewedBy() : null);
        vo.setReviewedAt(s.getReviewedAt());
        vo.setBackReason(StringUtils.hasText(s.getBackReason()) ? s.getBackReason() : null);
        vo.setProblem(json.read(s.getProblem(), PROBLEM, () -> null));
        vo.setReturnReason(StringUtils.hasText(s.getReturnReason()) ? s.getReturnReason() : null);
        vo.setClaimedBy(s.getClaimedBy());
        vo.setClaimedAt(s.getClaimedAt());
        if (s.getClaimedBy() != null) {
            vo.setClaimedByName(users.userNames(List.of(s.getClaimedBy())).get(s.getClaimedBy()));
            vo.setProgressTotal(ListingExecuteService.steps(task.getPlatform(), store.snapshot(s)).size());
            vo.setProgressDone(json.read(s.getProgress(), PROGRESS, ArrayList::new).size());
        }
        vo.setAttachments(attachments.listOf(AttachmentService.LISTING, task.getId()));
        AiTaskDO ai = s.getAiTaskId() == null ? null : aiTaskMapper.selectById(s.getAiTaskId());
        if (ai != null) {
            ListingSheetVO.Ai a = new ListingSheetVO.Ai();
            a.setStatus(ai.getStatus());
            a.setErrorMessage(ai.getErrorMessage());
            vo.setAi(a);
        }
    }

    /** 估算包装发布后有了实测数据、还没更新 */
    public boolean packageOutdated(ListingTaskDO t) {
        return t.getStatus() == ListingConstants.STATUS_PUBLISHED && StringUtils.hasText(t.getPackageEstimate())
                && t.getPackageUpdatedAt() == null && assembler.measured(t.getProductId()) != null;
    }

    private List<ListingSettingVO.Option> categories(String platform) {
        return categoryMapper.selectList(new LambdaQueryWrapper<ListingPlatformCategoryDO>()
                        .eq(ListingPlatformCategoryDO::getTenantId, TenantContext.getTenantId()).eq(ListingPlatformCategoryDO::getPlatform, platform)
                        .eq(ListingPlatformCategoryDO::getStatus, 1).isNull(ListingPlatformCategoryDO::getDeletedAt)
                        .orderByAsc(ListingPlatformCategoryDO::getId))
                .stream().map(c -> new ListingSettingVO.Option(c.getId(), c.getPath())).toList();
    }

    private static List<String> templateMissing(Assembly a) {
        List<String> out = new ArrayList<>();
        if (!StringUtils.hasText(a.storeName())) {
            out.add("店铺名称");
        }
        a.built().fields().stream().filter(f -> "店铺模板".equals(f.getSource()) && ListingFieldVO.MISSING.equals(f.getState()))
                .forEach(f -> out.add(f.getLabel()));
        return out;
    }

    private static int status(Built b) {
        return b.missing() > 0 ? ListingConstants.SHEET_INCOMPLETE : ListingConstants.SHEET_REVIEW;
    }

    /** 重算后的状态、计数、图片尺寸记回库里供列表筛选；不改更新时间 */
    private void remember(ListingSheetDO s, Assembly a, Long categoryId) {
        String imageState = json.write(a.images());
        Built b = a.built();
        if (Objects.equals(s.getStatus(), status(b)) && Objects.equals(s.getMissingCount(), b.missing())
                && Objects.equals(s.getConfirmCount(), b.confirm()) && Objects.equals(s.getCategoryId(), categoryId)
                && Objects.equals(s.getImages(), imageState)) {
            return;
        }
        sheetMapper.update(null, new LambdaUpdateWrapper<ListingSheetDO>().eq(ListingSheetDO::getId, s.getId())
                .ne(ListingSheetDO::getStatus, ListingConstants.SHEET_APPROVED)
                .set(ListingSheetDO::getStatus, status(b)).set(ListingSheetDO::getMissingCount, b.missing())
                .set(ListingSheetDO::getConfirmCount, b.confirm()).set(ListingSheetDO::getCategoryId, categoryId)
                .set(ListingSheetDO::getImages, imageState));
    }

    // ================================================================ 修改

    @Transactional(rollbackFor = Exception.class)
    public ListingSheetVO saveField(Long taskId, ListingRequests.Field req) {
        Open o = open(taskId);
        Map<String, List<String>> overrides = json.read(o.sheet.getOverrides(), ListingSheetLookup.VALUES, LinkedHashMap::new);
        String key = req.key();
        List<String> values = req.values() == null ? null : clean(req.values());
        if (values != null) {
            check(o, key, values);
        }
        overrides.remove(key + ListingSheetBuilder.EXTRA);
        if (ListingSheetBuilder.COMPANY_INTRO.equals(key)) {
            // 换模板就是换正文，之前手改的正文不再保留
            overrides.remove(ListingSheetBuilder.COMPANY);
        }
        if (values == null) {
            overrides.remove(key);
        } else {
            overrides.put(key, values);
            if (StringUtils.hasText(req.extra())) {
                overrides.put(key + ListingSheetBuilder.EXTRA, List.of(req.extra().trim()));
            }
        }
        store.update(o.sheet, w -> w.set(ListingSheetDO::getOverrides, json.write(overrides)));
        return view(taskId);
    }

    private static List<String> clean(List<String> values) {
        List<String> out = values.stream().filter(StringUtils::hasText).map(String::trim).toList();
        if (out.stream().anyMatch(v -> v.length() > MAX_VALUE)) {
            throw new BizException("内容最长 " + MAX_VALUE + " 个字符");
        }
        return out;
    }

    /** 只能改发品单上能改的字段；价格、包装另校验格式 */
    private void check(Open o, String key, List<String> values) {
        switch (key) {
            case ListingSheetBuilder.PRICE_BASE -> {
                if (values.size() != 1 || !PRICE.matcher(values.get(0)).matches() || new BigDecimal(values.get(0)).signum() <= 0) {
                    throw new BizException("价格要大于 0，最多 2 位小数");
                }
            }
            case ListingSheetBuilder.COMPANY_INTRO -> {
                if (values.size() != 1 || settings.template(o.task.getPlatform()).intro(values.get(0)) == null) {
                    throw new BizException("公司介绍不存在，请刷新后重新选择");
                }
            }
            case ListingSheetBuilder.PRICE_REASON -> {
                if (values.size() > 1 || values.stream().anyMatch(v -> v.length() > 200)) {
                    throw new BizException("原因最长 200 个字符");
                }
            }
            case ListingSheetBuilder.PACKAGE -> {
                if (values.size() != 4) {
                    throw new BizException("毛重和长宽高都要填");
                }
                BigDecimal[] v = new BigDecimal[4];
                for (int i = 0; i < 4; i++) {
                    if (!values.get(i).matches("\\d{1,5}(\\.\\d{1,3})?")) {
                        throw new BizException("毛重和长宽高要填数字");
                    }
                    v[i] = new BigDecimal(values.get(i)).setScale(i == 0 ? 3 : 2, RoundingMode.HALF_UP);
                }
                ListingSettingService.checkPack(v[0], v[1], v[2], v[3]);
            }
            default -> {
                boolean known = EXTRA_ROW.matcher(key).matches() || assembler.build(o.task, o.sheet, o.categoryId).built().fields().stream()
                        .anyMatch(f -> f.getKey().equals(key) && f.getControl() != null);
                if (!known) {
                    throw new BizException("这一项不能在这里修改");
                }
            }
        }
    }

    /** 主图的选择和顺序；空数组表示恢复自动选择 */
    @Transactional(rollbackFor = Exception.class)
    public ListingSheetVO saveImages(Long taskId, List<String> keys) {
        Open o = open(taskId);
        if (keys.size() > ListingConstants.MAX_IMAGES) {
            throw new BizException("主图最多 " + ListingConstants.MAX_IMAGES + " 张");
        }
        if (new LinkedHashSet<>(keys).size() != keys.size()) {
            throw new BizException("图片有重复");
        }
        Assembly a = assembler.build(o.task, o.sheet, o.categoryId);
        for (String k : keys) {
            ListingMediaVO m = a.media().stream().filter(x -> !x.isVideo() && x.getKey().equals(k)).findFirst()
                    .orElseThrow(() -> new BizException("图片不属于这个发品任务"));
            if (m.getProblem() != null) {
                throw new BizException("「" + m.getFileName() + "」不能选为主图：" + m.getProblem());
            }
        }
        a.images().setPicked(new ArrayList<>(keys));
        store.update(o.sheet, w -> w.set(ListingSheetDO::getImages, json.write(a.images())));
        return view(taskId);
    }

    /** 产品图集的选择、顺序和类型；null 表示恢复自动选择 */
    @Transactional(rollbackFor = Exception.class)
    public ListingSheetVO saveGallery(Long taskId, List<ListingRequests.GalleryItem> items) {
        Open o = open(taskId);
        if (!ListingSheetBuilder.ALIBABA.equals(o.task.getPlatform())) {
            throw new BizException("这个平台没有产品图集");
        }
        Assembly a = assembler.build(o.task, o.sheet, o.categoryId);
        List<ListingImages.Pick> picks = items == null ? null : new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        for (ListingRequests.GalleryItem i : items == null ? List.<ListingRequests.GalleryItem>of() : items) {
            ListingMediaVO m = a.media().stream().filter(x -> !x.isVideo() && x.getKey().equals(i.media())).findFirst()
                    .orElseThrow(() -> new BizException("图片不属于这个发品任务"));
            if (m.getGalleryProblem() != null) {
                throw new BizException("「" + m.getFileName() + "」不能选入图集：" + m.getGalleryProblem());
            }
            if (!ListingConstants.ALBUMS.contains(i.album())) {
                throw new BizException("图片类型无效");
            }
            if (!seen.add(i.media())) {
                throw new BizException("图片有重复");
            }
            ListingImages.Pick p = new ListingImages.Pick();
            p.setMedia(i.media());
            p.setAlbum(i.album());
            picks.add(p);
        }
        a.images().setGallery(picks);
        store.update(o.sheet, w -> w.set(ListingSheetDO::getImages, json.write(a.images())));
        return view(taskId);
    }

    /** 改选平台类目：属性重新填写，其他内容不变 */
    @Transactional(rollbackFor = Exception.class)
    public ListingSheetVO saveCategory(Long taskId, Long categoryId) {
        Open o = open(taskId);
        if (categories(o.task.getPlatform()).stream().noneMatch(c -> c.id().equals(categoryId))) {
            throw new BizException("请选择有属性表的平台类目");
        }
        Map<String, List<String>> overrides = json.read(o.sheet.getOverrides(), ListingSheetLookup.VALUES, LinkedHashMap::new);
        overrides.keySet().removeIf(k -> k.startsWith(ListingSheetBuilder.ATTR));
        ListingPlatformCategoryDO mapped = settings.mapped(o.task.getPlatform(), assembler.product(o.task.getProductId()).getCategoryId());
        if (mapped != null && mapped.getId().equals(categoryId)) {
            overrides.remove(ListingSheetLookup.CATEGORY);
        } else {
            overrides.put(ListingSheetLookup.CATEGORY, List.of(String.valueOf(categoryId)));
        }
        store.update(o.sheet, w -> w.set(ListingSheetDO::getOverrides, json.write(overrides)).set(ListingSheetDO::getAiValues, null)
                .set(ListingSheetDO::getCategoryId, categoryId));
        return view(taskId);
    }

    // ================================================================ 审核

    @Transactional(rollbackFor = Exception.class)
    public ListingSheetVO review(Long taskId, Map<String, String> confirms) {
        approve(open(taskId), confirms == null ? Map.of() : confirms);
        return view(taskId);
    }

    private void approve(Open o, Map<String, String> confirms) {
        Map<String, String> all = json.read(o.sheet.getConfirms(), ListingSheetAssembler.CONFIRMS, HashMap::new);
        all.putAll(confirms);
        o.sheet.setConfirms(json.write(all));
        Assembly a = assembler.build(o.task, o.sheet, o.categoryId);
        Built b = a.built();
        if (!StringUtils.hasText(a.storeName())) {
            throw new BizException("店铺模板没有填店铺名称，先到发品设置补上");
        }
        if (b.missing() > 0) {
            throw new BizException("还有 " + b.missing() + " 项没填好：" + labels(b, List.of(ListingFieldVO.MISSING, ListingFieldVO.ERROR)));
        }
        if (b.confirm() > 0) {
            throw new BizException("还有 " + b.confirm() + " 项要确认：" + labels(b, List.of(ListingFieldVO.CONFIRM)));
        }
        ListingSnapshot snap = new ListingSnapshot();
        snap.setIdentity(a.identity());
        snap.setCategoryPath(a.categoryPath());
        snap.setStoreName(a.storeName());
        boolean written = b.fields().stream().anyMatch(f -> ListingSheetBuilder.COMPANY.equals(f.getKey()) && f.isManual());
        ListingTemplate.Intro intro = written || a.introId() == null ? null : a.template().intro(a.introId());
        snap.setIntroName(intro == null ? null : intro.getName());
        snap.setFields(b.fields());
        snap.setPrice(a.price());
        snap.setPack(ListingSheetAssembler.packVo(b.pack()));
        snap.setEstimate(b.estimate());
        snap.setMedia(a.media().stream().filter(m -> m.getName() != null || m.getGalleryName() != null)
                .sorted(Comparator.comparing(ListingMediaVO::isVideo)
                        .thenComparing(ListingMediaVO::getName, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(ListingMediaVO::getGalleryName, Comparator.nullsLast(Comparator.naturalOrder()))).toList());
        snap.setCompanyImages(a.companyImages());
        LocalDateTime contentAt = ListingTaskService.time(taskMapper.flags(o.task.getId()).get("current_content_at"));
        int n = store.update(o.sheet, w -> w.set(ListingSheetDO::getStatus, ListingConstants.SHEET_APPROVED)
                .set(ListingSheetDO::getConfirms, o.sheet.getConfirms()).set(ListingSheetDO::getSnapshot, json.write(snap))
                .set(ListingSheetDO::getCategoryId, o.categoryId).set(ListingSheetDO::getImages, json.write(a.images()))
                .set(ListingSheetDO::getMissingCount, 0).set(ListingSheetDO::getConfirmCount, 0)
                .set(ListingSheetDO::getContentAt, contentAt).set(ListingSheetDO::getReviewedBy, SecurityUtils.getCurrentUsername())
                .set(ListingSheetDO::getReviewedAt, LocalDateTime.now()).set(ListingSheetDO::getBackReason, "").set(ListingSheetDO::getProblem, null));
        changed(n);
    }

    private static String labels(Built b, List<String> states) {
        List<String> names = b.fields().stream().filter(f -> states.contains(f.getState()) && !f.isConfirmed()).map(ListingFieldVO::getLabel).toList();
        return String.join("、", names.subList(0, Math.min(5, names.size()))) + (names.size() > 5 ? " 等" : "");
    }

    public record BatchResult(Long taskId, boolean ok, String message) {
    }

    /** 批量审核：只通过没有缺项、也没有待确认内容的，其余跳过并说明原因 */
    public List<BatchResult> batchReview(List<Long> ids) {
        List<BatchResult> out = new ArrayList<>();
        for (Long id : batch(ids)) {
            try {
                tx.executeWithoutResult(s -> {
                    Open o = open(id);
                    if (assembler.build(o.task, o.sheet, o.categoryId).built().fields().stream()
                            .anyMatch(f -> ListingFieldVO.CONFIRM.equals(f.getState()))) {
                        throw new BizException("有内容要逐项确认，请打开发品单审核");
                    }
                    approve(o, Map.of());
                });
                out.add(new BatchResult(id, true, ""));
            } catch (BizException e) {
                out.add(new BatchResult(id, false, e.getMessage()));
            }
        }
        return out;
    }

    static Set<Long> batch(List<Long> ids) {
        Set<Long> out = new LinkedHashSet<>(ids.stream().filter(Objects::nonNull).toList());
        if (out.isEmpty()) {
            throw new BizException("请选择任务");
        }
        if (out.size() > ListingConstants.MAX_BATCH) {
            throw new BizException("一次最多 " + ListingConstants.MAX_BATCH + " 个，请分批");
        }
        return out;
    }

    /** 撤回审核；已被领取的同时取消领取 */
    @Transactional(rollbackFor = Exception.class)
    public ListingSheetVO withdraw(Long taskId) {
        ListingTaskDO t = lock(taskId);
        ListingSheetDO s = store.find(taskId);
        if (t.getStatus() != ListingConstants.STATUS_PENDING || s == null || s.getStatus() != ListingConstants.SHEET_APPROVED) {
            throw new BizException("只有已审核、还没提交的发品单可以撤回");
        }
        changed(store.reopen(s, "") ? 1 : 0);
        return view(taskId);
    }

    // ================================================================ 核实

    /** 核实通过：发布人、发布时间取提交时的记录 */
    @Transactional(rollbackFor = Exception.class)
    public void verify(Long taskId, ListingRequests.Submit req) {
        ListingTaskDO t = toVerify(taskId);
        ListingSheetDO s = store.find(taskId);
        String url = req.listingUrl() == null ? "" : req.listingUrl().trim();
        if (url.isEmpty()) {
            throw new BizException("请补上平台链接");
        }
        ListingTaskService.checkUrl(url);
        boolean existing = Objects.equals(t.getStoreExisting(), 1);
        ListingSnapshot snap = store.snapshot(s);
        LocalDateTime now = LocalDateTime.now();
        String user = SecurityUtils.getCurrentUsername();
        // 店铺原有的商品不是按这版内容发的，从核实时的内容算起，避免马上提示「内容有更新」
        LocalDateTime contentAt = existing ? ListingTaskService.time(taskMapper.flags(taskId).get("current_content_at")) : s.getContentAt();
        changed(taskMapper.update(null, new LambdaUpdateWrapper<ListingTaskDO>().eq(ListingTaskDO::getId, taskId)
                .eq(ListingTaskDO::getStatus, ListingConstants.STATUS_VERIFY)
                .set(ListingTaskDO::getStatus, ListingConstants.STATUS_PUBLISHED)
                .set(ListingTaskDO::getListingUrl, url)
                .set(ListingTaskDO::getPlatformItemId, text(req.platformItemId()))
                .set(ListingTaskDO::getNote, text(req.note()))
                .set(ListingTaskDO::getPublishedBy, t.getSubmittedBy()).set(ListingTaskDO::getPublishedAt, t.getSubmittedAt())
                .set(ListingTaskDO::getContentAt, contentAt)
                .set(ListingTaskDO::getVerifiedBy, user).set(ListingTaskDO::getVerifiedAt, now)
                .set(ListingTaskDO::getPackageEstimate, snap.isEstimate() && !existing ? json.write(snap.getPack()) : "")
                .set(ListingTaskDO::getPackageUpdatedAt, null)
                .set(ListingTaskDO::getUpdateTime, now).set(ListingTaskDO::getUpdateBy, user)));
    }

    /** 退回：仍由原执行人领取，链接和编号保留，在原商品上改 */
    @Transactional(rollbackFor = Exception.class)
    public void giveBack(Long taskId, String reason) {
        ListingTaskDO t = toVerify(taskId);
        ListingSheetDO s = store.find(taskId);
        LocalDateTime now = LocalDateTime.now();
        changed(taskMapper.update(null, new LambdaUpdateWrapper<ListingTaskDO>().eq(ListingTaskDO::getId, taskId)
                .eq(ListingTaskDO::getStatus, ListingConstants.STATUS_VERIFY)
                .set(ListingTaskDO::getStatus, ListingConstants.STATUS_PENDING).set(ListingTaskDO::getStoreExisting, 0)
                .set(ListingTaskDO::getUpdateTime, now).set(ListingTaskDO::getUpdateBy, SecurityUtils.getCurrentUsername())));
        changed(store.update(s, w -> w.set(ListingSheetDO::getReturnReason, reason.trim())
                .set(ListingSheetDO::getClaimedBy, t.getSubmittedUserId()).set(ListingSheetDO::getClaimedAt, now)));
    }

    /** 已在平台上把估算包装改成实测 */
    @Transactional(rollbackFor = Exception.class)
    public void packageUpdated(Long taskId) {
        ListingTaskDO t = lock(taskId);
        if (!packageOutdated(t)) {
            throw new BizException("没有需要更新的包装");
        }
        LocalDateTime now = LocalDateTime.now();
        taskMapper.update(null, new LambdaUpdateWrapper<ListingTaskDO>().eq(ListingTaskDO::getId, taskId)
                .set(ListingTaskDO::getPackageUpdatedAt, now).set(ListingTaskDO::getUpdateTime, now)
                .set(ListingTaskDO::getUpdateBy, SecurityUtils.getCurrentUsername()));
    }

    private ListingTaskDO toVerify(Long taskId) {
        ListingTaskDO t = lock(taskId);
        if (t.getStatus() != ListingConstants.STATUS_VERIFY) {
            throw new BizException("任务不在待核实状态");
        }
        return t;
    }

    // ================================================================ 工具

    /** 审核后营销内容或商品资料有没有变；没变返回 null */
    public String stale(ListingTaskDO task, ListingSheetDO sheet, ProductDO product) {
        if (!ListingSheetAssembler.identity(product).equals(store.snapshot(sheet).getIdentity())) {
            return "商品型号、品牌或品类有变化";
        }
        LocalDateTime now = ListingTaskService.time(taskMapper.flags(task.getId()).get("current_content_at"));
        return Objects.equals(now, sheet.getContentAt()) ? null : "营销内容有更新";
    }

    /** 可以修改的发品单：任务待发布、单子没审核 */
    record Open(ListingTaskDO task, ListingSheetDO sheet, Long categoryId) {
    }

    Open open(Long taskId) {
        ListingTaskDO t = lock(taskId);
        if (t.getStatus() != ListingConstants.STATUS_PENDING) {
            throw new BizException("任务不是待发布状态，不能修改发品单");
        }
        ListingSheetLookup.Kind kind = lookup.of(t);
        if (!ListingSheetLookup.READY.equals(kind.mode())) {
            throw new BizException(switch (kind.mode()) {
                case ListingSheetLookup.NO_ATTRIBUTES -> "这个平台类目还没有属性表，先到发品设置补齐";
                default -> "这个品类没有设置平台类目，没有发品单";
            });
        }
        ListingSheetDO s = store.ensure(taskId, kind.categoryId());
        if (s.getStatus() == ListingConstants.SHEET_APPROVED) {
            throw new BizException("发品单已审核，先撤回审核再修改");
        }
        return new Open(t, s, kind.categoryId());
    }

    ListingTaskDO task(Long id) {
        ListingTaskDO t = taskMapper.selectById(id);
        if (t == null || t.getDeletedAt() != null || !Objects.equals(t.getTenantId(), TenantContext.getTenantId())) {
            throw new BizException("发品任务不存在");
        }
        return t;
    }

    ListingTaskDO lock(Long id) {
        if (taskMapper.lock(id, TenantContext.getTenantId()) == null) {
            throw new BizException("发品任务不存在");
        }
        return taskMapper.selectById(id);
    }

    static void changed(int rows) {
        if (rows == 0) {
            throw new BizException("状态已变化，请刷新后再试");
        }
    }

    static String text(String s) {
        return s == null ? "" : s.trim();
    }
}
