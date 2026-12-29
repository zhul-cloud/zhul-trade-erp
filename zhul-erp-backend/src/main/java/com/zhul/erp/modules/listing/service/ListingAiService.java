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
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * AI 填写平台属性（spec product/listing-sheet「属性填写」）：只问规则匹配不到的单选、多选，AI 必须给出依据的规格编号；
 * 选项不存在、依据不属于这个商品的一律丢弃，人工填过的不覆盖。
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

    public record Result(int submitted, List<ListingSheetService.BatchResult> skipped) {
    }

    /** 这一批交给一个 AI 任务；没有要填的、不能改的跳过并说明原因 */
    public Result submit(List<Long> taskIds) {
        List<Map<String, Object>> products = new ArrayList<>();
        List<Long> sheetIds = new ArrayList<>();
        List<ListingSheetService.BatchResult> skipped = new ArrayList<>();
        for (Long id : ListingSheetService.batch(taskIds)) {
            try {
                tx.executeWithoutResult(s -> {
                    ListingSheetService.Open o = sheets.open(id);
                    products.add(input(o));
                    sheetIds.add(o.sheet().getId());
                });
            } catch (BizException e) {
                skipped.add(new ListingSheetService.BatchResult(id, false, e.getMessage()));
            }
        }
        if (products.isEmpty()) {
            throw new BizException(skipped.get(0).message());
        }
        AiTaskVO task = aiTasks.createAndSubmit(AI_SKILL, json.write(Map.of("products", products)), currentUser.resolve());
        sheetMapper.update(null, new LambdaUpdateWrapper<ListingSheetDO>().in(ListingSheetDO::getId, sheetIds)
                .set(ListingSheetDO::getAiTaskId, task.getId()));
        return new Result(products.size(), skipped);
    }

    private Map<String, Object> input(ListingSheetService.Open o) {
        ListingTaskDO t = o.task();
        List<ListingSpecs.Spec> specs = assembler.specs(t.getProductId());
        if (specs.isEmpty()) {
            throw new BizException("商品没有可以作依据的规格");
        }
        Map<String, ListingFieldVO> open = assembler.build(t, o.sheet(), o.categoryId()).built().fields().stream()
                .filter(f -> f.getKey().startsWith(ListingSheetBuilder.ATTR) && f.getValues().isEmpty() && !f.isManual())
                .collect(Collectors.toMap(ListingFieldVO::getKey, Function.identity()));
        List<Map<String, Object>> fields = new ArrayList<>();
        for (ListingSheetBuilder.Attribute a : settings.definitions(o.categoryId())) {
            if ("spec".equals(a.source()) && !a.options().isEmpty() && open.containsKey(ListingSheetBuilder.ATTR + a.key())) {
                Map<String, Object> f = new LinkedHashMap<>();
                f.put("key", a.key());
                f.put("label", a.label());
                f.put("multiple", "multiple".equals(a.control()));
                f.put("hint", a.hint());
                f.put("options", a.options());
                fields.add(f);
            }
        }
        if (fields.isEmpty()) {
            throw new BizException("没有需要 AI 填写的属性");
        }
        ProductDO p = assembler.product(t.getProductId());
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("taskId", t.getId());
        m.put("model", p.getMpnRaw());
        m.put("category", settings.findCategory(o.categoryId()).getPath());
        m.put("specs", specs.stream().map(s -> Map.of("id", s.id(), "text", s.full())).toList());
        m.put("fields", fields);
        return m;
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

    private void write(ListingSheetDO s, JsonNode fields) {
        ListingTaskDO t = sheets.task(s.getTaskId());
        Map<Long, String> specs = assembler.specs(t.getProductId()).stream()
                .collect(Collectors.toMap(ListingSpecs.Spec::id, ListingSpecs.Spec::full));
        Map<String, ListingSheetBuilder.Attribute> definitions = settings.definitions(s.getCategoryId()).stream()
                .collect(Collectors.toMap(ListingSheetBuilder.Attribute::key, Function.identity()));
        Map<String, List<String>> manual = json.read(s.getOverrides(), ListingSheetLookup.VALUES, HashMap::new);
        Map<String, AiValue> values = json.read(s.getAiValues(), ListingSheetAssembler.AI_VALUES, HashMap::new);
        int kept = 0;
        for (JsonNode f : fields) {
            ListingSheetBuilder.Attribute a = definitions.get(f.path("key").asText());
            AiValue v = a == null || manual.containsKey(ListingSheetBuilder.ATTR + a.key()) ? null : accept(a, f, specs);
            if (v != null) {
                values.put(ListingSheetBuilder.ATTR + a.key(), v);
                kept++;
            }
        }
        store.update(s, w -> w.set(ListingSheetDO::getAiValues, json.write(values)));
        log.info("AI 填写发品属性，taskId={}，采用 {} / {} 项", s.getTaskId(), kept, fields.size());
    }

    /** 选项都在字典里、单选只有一个、依据都是这个商品的规格才采用 */
    static AiValue accept(ListingSheetBuilder.Attribute a, JsonNode f, Map<Long, String> specs) {
        List<String> options = new ArrayList<>();
        f.path("options").forEach(o -> options.add(o.asText()));
        List<String> basis = new ArrayList<>();
        for (JsonNode id : f.path("specIds")) {
            String text = specs.get(id.asLong());
            if (text == null) {
                return null;
            }
            basis.add(text);
        }
        boolean ok = "spec".equals(a.source()) && !options.isEmpty() && !basis.isEmpty() && a.options().containsAll(options)
                && options.stream().distinct().count() == options.size() && ("multiple".equals(a.control()) || options.size() == 1);
        return ok ? new AiValue(options, basis) : null;
    }
}
