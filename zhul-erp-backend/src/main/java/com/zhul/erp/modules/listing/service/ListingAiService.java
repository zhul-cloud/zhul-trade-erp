package com.zhul.erp.modules.listing.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.aitask.constants.AiTaskStatus;
import com.zhul.erp.modules.aitask.dto.AiTaskVO;
import com.zhul.erp.modules.aitask.entity.AiTaskDO;
import com.zhul.erp.modules.aitask.service.AiTaskResultHandler;
import com.zhul.erp.modules.aitask.service.AiTaskService;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.listing.constants.ListingConstants;
import com.zhul.erp.modules.listing.dto.ListingFieldVO;
import com.zhul.erp.modules.listing.entity.ListingSheetDO;
import com.zhul.erp.modules.listing.entity.ListingTaskDO;
import com.zhul.erp.modules.listing.repository.ListingSheetMapper;
import com.zhul.erp.modules.listing.support.ListingJson;
import com.zhul.erp.modules.listing.support.ListingSheetBuilder;
import com.zhul.erp.modules.listing.support.ListingSheetBuilder.AiValue;
import com.zhul.erp.modules.listing.support.ListingSpecs;
import com.zhul.erp.modules.product.entity.ProductDO;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * AI 填写平台属性（spec product/listing-sheet「属性填写」「参考类似产品填写系统属性」）：只问规则匹配不到的单选、多选，
 * AI 必须给出依据的规格编号；选项不存在、依据不属于送出去的商品的一律丢弃，人工填过的不覆盖。
 * 中国制造网没有自己的资料时参考类似产品，再没有就填 Other，都要人工确认。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ListingAiService implements AiTaskResultHandler {

    public static final String AI_SKILL = "listing-attributes";

    private final ListingSheetService sheets;
    private final ListingSheetAssembler assembler;
    private final ListingSettingService settings;
    private final ListingSheetStore store;
    private final ListingSheetMapper sheetMapper;
    private final AiTaskService aiTasks;
    private final CurrentUserResolver currentUser;
    private final ListingJson json;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate tx;

    /** filled 为没有任何资料、不经过 AI 直接填了 Other 的发品单数 */
    public record Result(int submitted, int filled, List<ListingSheetService.BatchResult> skipped) {
    }

    /** 这一批交给一个 AI 任务；没有要填的、不能改的跳过并说明原因 */
    public Result submit(List<Long> taskIds) {
        List<Map<String, Object>> products = new ArrayList<>();
        List<Long> sheetIds = new ArrayList<>();
        List<ListingSheetService.BatchResult> skipped = new ArrayList<>();
        int[] filled = {0};
        for (Long id : ListingSheetService.batch(taskIds)) {
            try {
                tx.executeWithoutResult(s -> {
                    ListingSheetService.Open o = sheets.open(id);
                    Map<String, Object> input = input(o);
                    if (input == null) {
                        filled[0]++;
                        return;
                    }
                    products.add(input);
                    sheetIds.add(o.sheet().getId());
                });
            } catch (BizException e) {
                skipped.add(new ListingSheetService.BatchResult(id, false, e.getMessage()));
            }
        }
        if (products.isEmpty() && filled[0] > 0) {
            return new Result(0, filled[0], skipped);
        }
        if (products.isEmpty()) {
            throw new BizException(skipped.get(0).message());
        }
        AiTaskVO task = aiTasks.createAndSubmit(AI_SKILL, json.write(Map.of("products", products)), currentUser.resolve());
        sheetMapper.update(null, new LambdaUpdateWrapper<ListingSheetDO>().in(ListingSheetDO::getId, sheetIds)
                .set(ListingSheetDO::getAiTaskId, task.getId()));
        return new Result(products.size(), filled[0], skipped);
    }

    /** 还没有值的，以及上次参考类似产品、填了 Other 的（资料补齐后换成自己的）；人工填过的不动 */
    private List<ListingSheetBuilder.Attribute> open(ListingTaskDO t, ListingSheetDO sheet, Long categoryId) {
        Set<String> keys = assembler.build(t, sheet, categoryId).built().fields().stream()
                .filter(f -> f.getKey().startsWith(ListingSheetBuilder.ATTR) && !f.isManual() && (f.getValues().isEmpty() || f.getFill() != null))
                .map(ListingFieldVO::getKey).collect(Collectors.toSet());
        return settings.definitions(categoryId).stream()
                .filter(a -> "spec".equals(a.source()) && !a.options().isEmpty() && keys.contains(ListingSheetBuilder.ATTR + a.key())).toList();
    }

    /** 交给 AI 的一个商品；自己和类似产品都没有规格时直接填 Other，返回 null */
    private Map<String, Object> input(ListingSheetService.Open o) {
        ListingTaskDO t = o.task();
        ProductDO p = assembler.product(t.getProductId());
        List<ListingSpecs.Spec> specs = assembler.specs(t.getProductId());
        List<ListingSheetBuilder.Attribute> open = open(t, o.sheet(), o.categoryId());
        boolean borrow = open.stream().anyMatch(a -> ListingSheetBuilder.borrows(t.getPlatform(), a, specs));
        if (specs.isEmpty() && !borrow) {
            throw new BizException("商品没有可以作依据的规格");
        }
        if (open.isEmpty()) {
            throw new BizException("没有需要 AI 填写的属性");
        }
        List<ListingSheetAssembler.Similar> similar = borrow ? assembler.similar(p) : List.of();
        if (specs.isEmpty() && similar.isEmpty()) {
            write(o.sheet(), objectMapper.createArrayNode());
            return null;
        }
        List<Map<String, Object>> fields = new ArrayList<>();
        for (ListingSheetBuilder.Attribute a : open) {
            Map<String, Object> f = new LinkedHashMap<>();
            f.put("key", a.key());
            f.put("label", a.label());
            f.put("multiple", "multiple".equals(a.control()));
            f.put("hint", a.hint());
            f.put("ownOnly", !ListingSheetBuilder.borrows(t.getPlatform(), a, specs));
            f.put("options", a.options());
            fields.add(f);
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("taskId", t.getId());
        m.put("model", p.getMpnRaw());
        m.put("category", settings.findCategory(o.categoryId()).getPath());
        m.put("specs", texts(specs));
        m.put("similar", similar.stream().map(x -> Map.of("model", x.model(), "specs", texts(x.specs()))).toList());
        m.put("fields", fields);
        return m;
    }

    private static List<Map<String, Object>> texts(List<ListingSpecs.Spec> specs) {
        return specs.stream().map(s -> Map.<String, Object>of("id", s.id(), "text", s.full())).toList();
    }

    @Override
    public boolean supports(String skillId) {
        return AI_SKILL.equals(skillId);
    }

    /** 回调已在任务所属租户下执行；失败时页面按 AI 任务的状态提示，已填的内容不变 */
    @Override
    public void handle(AiTaskDO task) {
        if (!Objects.equals(task.getStatus(), AiTaskStatus.COMPLETED)) {
            log.info("AI 填写发品属性没有完成，aiTaskId={}", task.getId());
            return;
        }
        JsonNode root;
        try {
            root = objectMapper.readTree(task.getOutput() == null ? "{}" : task.getOutput());
        } catch (JsonProcessingException e) {
            log.warn("AI 填写发品属性的结果不是 JSON，aiTaskId={}", task.getId());
            return;
        }
        Map<Long, JsonNode> byTask = new HashMap<>();
        root.path("items").forEach(n -> byTask.putIfAbsent(n.path("taskId").asLong(), n.path("fields")));
        // 只写这次提交的发品单：别的任务号即使出现在结果里也不处理
        for (ListingSheetDO s : sheetMapper.selectList(new LambdaQueryWrapper<ListingSheetDO>()
                .eq(ListingSheetDO::getAiTaskId, task.getId()).isNull(ListingSheetDO::getDeletedAt))) {
            JsonNode fields = byTask.get(s.getTaskId());
            if (fields != null && s.getStatus() != ListingConstants.SHEET_APPROVED) {
                write(s, fields);
            }
        }
    }

    /** 先用自己的资料，再用类似产品的，都没有时填 Other；国际站和认证只用自己的 */
    private void write(ListingSheetDO s, JsonNode fields) {
        ListingTaskDO t = sheets.task(s.getTaskId());
        List<ListingSpecs.Spec> specs = assembler.specs(t.getProductId());
        List<ListingSheetBuilder.Attribute> open = open(t, s, s.getCategoryId());
        boolean borrow = open.stream().anyMatch(a -> ListingSheetBuilder.borrows(t.getPlatform(), a, specs));
        List<ListingSheetAssembler.Similar> similar = borrow ? assembler.similar(assembler.product(t.getProductId())) : List.of();
        Map<String, JsonNode> byKey = new HashMap<>();
        fields.forEach(f -> byKey.putIfAbsent(f.path("key").asText(), f));
        Map<String, AiValue> values = json.read(s.getAiValues(), ListingSheetAssembler.AI_VALUES, HashMap::new);
        int own = 0;
        int borrowed = 0;
        for (ListingSheetBuilder.Attribute a : open) {
            boolean may = ListingSheetBuilder.borrows(t.getPlatform(), a, specs);
            JsonNode f = byKey.get(a.key());
            AiValue v = f == null ? null : accept(a, f, specs, may ? similar : List.of());
            if (v == null && may && !ListingSheetBuilder.others(a).isEmpty()) {
                v = new AiValue(ListingSheetBuilder.others(a), List.of(), null);
            }
            String key = ListingSheetBuilder.ATTR + a.key();
            if (v == null) {
                values.remove(key);
                continue;
            }
            values.put(key, v);
            if (v.borrowed()) {
                borrowed++;
            } else {
                own++;
            }
        }
        store.update(s, w -> w.set(ListingSheetDO::getAiValues, json.write(values)));
        log.info("AI 填写发品属性，taskId={}，AI 返回 {} 项，按自己资料 {} 项，参考类似产品或填 Other {} 项", s.getTaskId(), fields.size(), own, borrowed);
    }

    /** 选项都在字典里、单选只有一个才采用；依据要么全是这个商品的规格，要么全是送出去的类似产品的规格 */
    static AiValue accept(ListingSheetBuilder.Attribute a, JsonNode f, List<ListingSpecs.Spec> specs, List<ListingSheetAssembler.Similar> similar) {
        List<String> options = new ArrayList<>();
        f.path("options").forEach(o -> options.add(o.asText()));
        Set<Long> ids = new LinkedHashSet<>();
        f.path("specIds").forEach(i -> ids.add(i.asLong()));
        boolean ok = "spec".equals(a.source()) && !options.isEmpty() && !ids.isEmpty() && a.options().containsAll(options)
                && options.stream().distinct().count() == options.size() && ("multiple".equals(a.control()) || options.size() == 1);
        if (!ok) {
            return null;
        }
        List<String> basis = basis(ids, specs);
        if (basis.size() == ids.size()) {
            return new AiValue(options, basis, null);
        }
        // 依据是类似产品时，平台的 Other 说明不了什么，按「没有资料」处理
        if (options.stream().anyMatch(ListingSpecs::other)) {
            return null;
        }
        List<ListingSheetAssembler.Similar> from = similar.stream().filter(x -> !basis(ids, x.specs()).isEmpty()).toList();
        List<String> borrowed = from.stream().flatMap(x -> basis(ids, x.specs()).stream()).toList();
        return borrowed.size() == ids.size()
                ? new AiValue(options, borrowed, String.join("、", from.stream().map(ListingSheetAssembler.Similar::model).toList())) : null;
    }

    private static List<String> basis(Set<Long> ids, List<ListingSpecs.Spec> specs) {
        return specs.stream().filter(x -> ids.contains(x.id())).map(ListingSpecs.Spec::full).toList();
    }
}
