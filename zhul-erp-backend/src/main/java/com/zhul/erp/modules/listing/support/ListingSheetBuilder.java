package com.zhul.erp.modules.listing.support;

import com.zhul.erp.modules.listing.dto.ListingFieldVO;
import com.zhul.erp.modules.listing.support.ListingPrice.Tier;
import com.zhul.erp.modules.product.content.dto.ProductContentVO;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.TreeSet;

/**
 * 按平台页面顺序组装发品单（spec product/listing-sheet「发品单的生成」）。纯计算：资料、模板、人工值都由调用方传入，
 * 每次打开都按最新资料重算，人工值和已确认的项按字段键保留。
 */
public final class ListingSheetBuilder {

    public static final String ALIBABA = "alibaba";
    /** 人工值、确认、AI 建议共用的字段键 */
    public static final String PRICE = "price";
    public static final String PRICE_BASE = "price.base";
    public static final String PRICE_REASON = "price.reason";
    public static final String PACKAGE = "package";
    public static final String IMAGES = "images";
    public static final String GALLERY = "gallery";
    public static final String COMPANY = "company";
    /** 改选的公司介绍模板，存在人工值里 */
    public static final String COMPANY_INTRO = "company.intro";
    public static final String ATTR = "attr.";
    /** 认证没有依据时不参考类似产品 */
    private static final String CERTIFICATION = "certification";
    /** 选 other 时的实际值，键为「字段键@extra」 */
    public static final String EXTRA = "@extra";
    /** 详情正文（中国制造网） */
    public static final String DETAIL = "detail";
    /** 按订单采购，实际库存多为 0，平台上统一填这个数，运营可以改 */
    private static final String DEFAULT_STOCK = "999";

    /** 步骤：键与标题 */
    public record Step(String key, String title) {
    }

    private static final List<Step> ALIBABA_STEPS = List.of(new Step("basic", "基础信息"), new Step("media", "图片与视频"),
            new Step("attrs", "平台属性"), new Step("custom", "自定义属性"), new Step("sku", "规格"), new Step("price", "价格与库存"),
            new Step("pack", "包装与物流"), new Step("detail", "详情与问答"));
    private static final List<Step> MIC_STEPS = List.of(new Step("basic", "目录与基本信息"), new Step("media", "图片与视频"),
            new Step("attrs", "系统属性"), new Step("custom", "自定义属性"), new Step("price", "价格与库存"), new Step("pack", "包裹与运费"),
            new Step("trade", "贸易条件"), new Step("detail", "详情与问答"));

    public static List<Step> steps(String platform) {
        return ALIBABA.equals(platform) ? ALIBABA_STEPS : MIC_STEPS;
    }

    public static int maxTiers(String platform) {
        return ALIBABA.equals(platform) ? 4 : 5;
    }

    /** 平台属性定义；options 只含没停用的 */
    public record Attribute(String key, String label, String control, boolean required, List<String> options, Integer maxLength,
                            String hint, String matchSpecs, String source) {
    }

    /**
     * AI 填写的结果；basis 为依据的规格原文，规格改了就不再采用。
     * model 不为空时依据的是这个类似产品的规格；model、basis 都为空是旧数据里没有资料、填的 Other
     */
    public record AiValue(List<String> values, List<String> basis, String model) {
        /** 不是按商品自己的资料填的，资料补齐后可以换掉 */
        public boolean borrowed() {
            return model != null || basis.isEmpty();
        }
    }

    /** 毛重 kg、长宽高 cm */
    public record Pack(BigDecimal weight, BigDecimal length, BigDecimal width, BigDecimal height) {
        public List<String> texts() {
            return List.of(text(weight), text(length), text(width), text(height));
        }
    }

    /** 图片情况：选中的文件名、是否用参考素材、问题 */
    public record Media(List<String> images, List<String> videos, List<String> gallery, boolean galleryManual, boolean reference, String problem) {
    }

    public record Source(String platform, String categoryPath, boolean categoryReady, boolean categoryChosen, List<Long> erpCategoryIds, String erpCategoryName, List<Attribute> attributes, String model,
                         String brand, boolean brandAuthorized, String originIso, String hsCode, boolean dangerous,
                         List<ListingSpecs.Spec> specs, ProductContentVO.PlatformContent content, ListingTemplate template, String group,
                         String conditionName, Pack measured, Pack defaults, Media media, ListingPrice.Base price,
                         BigDecimal floorRate, Map<String, List<String>> overrides, Map<String, AiValue> ai, Map<String, String> confirms) {
    }

    /** 组装结果；estimate 为用了品类默认包装。Source 的 erpCategoryIds 为商品的品类和它的上级，近的在前 */
    public record Built(List<ListingFieldVO> fields, List<Tier> tiers, Pack pack, boolean estimate, int missing, int confirm) {
    }

    private final Source s;
    private final boolean alibaba;
    private final List<ListingFieldVO> out = new ArrayList<>();
    private List<Tier> tiers = List.of();
    private Pack pack;
    private boolean estimate;

    private ListingSheetBuilder(Source s) {
        this.s = s;
        this.alibaba = ALIBABA.equals(s.platform());
    }

    public static Built build(Source s) {
        ListingSheetBuilder b = new ListingSheetBuilder(s);
        if (b.alibaba) {
            b.alibaba();
        } else {
            b.mic();
        }
        List<String> order = steps(s.platform()).stream().map(Step::key).toList();
        b.out.sort(java.util.Comparator.comparingInt(f -> order.indexOf(f.getStep())));
        int missing = (int) b.out.stream().filter(f -> ListingFieldVO.MISSING.equals(f.getState()) || ListingFieldVO.ERROR.equals(f.getState())).count();
        int confirm = (int) b.out.stream().filter(f -> ListingFieldVO.CONFIRM.equals(f.getState()) && !f.isConfirmed()).count();
        return new Built(b.out, b.tiers, b.pack, b.estimate, missing, confirm);
    }

    // ================================================================ 阿里国际站

    private void alibaba() {
        ListingTemplate t = s.template();
        category("basic");
        title(128);
        group();
        media("media");
        attributes();
        custom(10, null, null);
        add(text("sku", "sku.spec", "商品规格", s.model(), "商品档案").required());
        price();
        stock(true);
        add(text("price", "sku.code", "商品编码", s.model(), "商品档案").required());
        add(fixed("price", "sku.enabled", "是否启用", "pick", "启用", null));
        add(fixed("pack", "logistics", "物流属性", "check", s.dangerous() ? null : "普货", "商品档案")
                .required().editable("text").warn(s.dangerous() ? "商品是危险品或含电池，按实际货物属性填写" : null));
        packing(null);
        add(template("pack", "ship_from", "发货地", t.getShipFrom(), "verify", "text").required());
        leads("pack");
        sellingPoints();
        gallery();
        company();
        faqs(8, 150, 500);
        add(fixed("detail", "service", "半托管、海外仓", "verify", "保持原设置，不要改", null));
        add(template("detail", "samples", "提供样品", t.getSamples(), "pick", "text").required());
    }

    // ================================================================ 中国制造网

    private void mic() {
        ListingTemplate t = s.template();
        category("basic");
        centerWord(title(160));
        List<String> keywords = s.content() == null ? List.of()
                : s.content().getKeywords().stream().map(ProductContentVO.Keyword::getKeyword).filter(StringUtils::hasText).limit(6).toList();
        list("basic", "keyword", "关键词", keywords, 6, 1, null);
        group();
        add(text("basic", "model", "产品型号", s.model(), "商品档案").required().max(50));
        media("media");
        list("media", "highlight", "产品亮点", s.content() == null ? List.of() : s.content().getSellingPoints(), 10, 0, null);
        attributes();
        custom(20, 40, 50);
        price();
        stock(false);
        add(fixed("pack", "pack.qty", "单个包裹内产品数量", "copy", "1", "按单件包装"));
        packing("包裹");
        leads("trade");
        add(template("trade", "ship_from", "港口", t.getShipFrom(), "pick", "text").required());
        add(template("trade", "samples", "提供样品", t.getSamples(), "pick", "text").required());
        F pay = new F("trade", "payments", "支付方式", "check").values(t.getPayments()).source("店铺模板").required().editable("text");
        add(t.getPayments().isEmpty() ? pay.say("店铺模板没有设置") : pay);
        add(text("trade", "hs_code", "海关编码", s.hsCode(), "商品档案").max(10));
        faqs(10, null, null);
        add(text("detail", DETAIL, "详情正文", s.content() == null ? null : s.content().getDetail(), "营销内容").area());
    }

    // ================================================================ 各项

    private ListingFieldVO title(int max) {
        F f = text("basic", "title", "商品标题", s.content() == null ? null : s.content().getTitle(), "营销内容").required().max(max);
        add(f);
        ListingFieldVO v = f.v;
        if (ListingFieldVO.OK.equals(v.getState()) && !v.getValues().get(0).toLowerCase(Locale.ROOT).contains(s.model().toLowerCase(Locale.ROOT))) {
            error(v, "标题里没有完整型号 " + s.model());
        }
        return v;
    }

    private void centerWord(ListingFieldVO title) {
        add(text("basic", "center_word", "中心词", centerWord(first(title.getValues()), s.model()), "取自标题").action("pick").max(50)
                .hint("平台候选里没有这个词时报问题"));
    }

    /** 核心产品词：去掉型号后，for、with、in、逗号之前那一段里最后一个单词；New 这类成色词不算 */
    static String centerWord(String title, String model) {
        if (!StringUtils.hasText(title)) {
            return null;
        }
        String head = title.replaceAll("(?i)" + java.util.regex.Pattern.quote(model), " ").replaceAll("\\([^)]*\\)", " ").trim()
                .split("(?i)\\s(?:for|with|in)\\s|[,，;|]", 2)[0];
        String[] words = head.trim().split("\\s+");
        for (int i = words.length - 1; i >= 0; i--) {
            if (words[i].matches("[A-Za-z][A-Za-z-]+") && !words[i].matches("(?i)brand|new|original|genuine|used|for|with|in")) {
                return words[i];
            }
        }
        return null;
    }

    /** 产品图集：选填，没有图片不算缺项 */
    private void gallery() {
        Media m = s.media();
        F f = new F("detail", GALLERY, "产品图集", "upload").values(m.gallery())
                .source(m.gallery().isEmpty() ? "没有主图之外的合格图片" : (m.reference() ? "参考素材" : "发品素材") + " · " + m.gallery().size() + " 张");
        f.v.setHint("按类型分别上传");
        add(f);
        f.v.setManual(m.galleryManual());
    }

    /** 公司描述：改选的模板 → 对应品类的模板 → 默认模板 */
    private void company() {
        ListingTemplate.Intro chosen = s.template().intro(first(s.overrides().get(COMPANY_INTRO)));
        ListingTemplate.Intro i = chosen != null ? chosen : s.template().introOf(s.erpCategoryIds());
        F f = template("detail", COMPANY, "公司描述", i == null ? null : i.getText(), "copy", "textarea").max(2000);
        if (i != null) {
            f.source(chosen != null ? "改选「" + i.getName() + "」"
                    : s.erpCategoryIds().stream().anyMatch(i.getCategoryIds()::contains) ? "按品类「" + s.erpCategoryName() + "」匹配" : "默认公司介绍");
        }
        add(f);
    }

    private void group() {
        F f = text("basic", "group", "店内分组", s.group(), "店铺模板").required().action("pick");
        add(StringUtils.hasText(s.group()) ? f : f.say("店铺模板没有给这个品类设置分组"));
    }

    private void category(String step) {
        F f = new F(step, "category", alibaba ? "产品分类" : "产品目录", alibaba ? "verify" : "pick").values(one(s.categoryPath()))
                .source(s.categoryChosen() ? "人工改选" : "品类「" + s.erpCategoryName() + "」的默认类目").required();
        add(f);
        if (!s.categoryReady()) {
            f.v.setState(ListingFieldVO.MISSING);
            f.v.setMessage("这个平台类目还没有属性表");
        }
    }

    private void attributes() {
        for (Attribute a : s.attributes()) {
            String key = ATTR + a.key();
            F f = new F("attrs", key, a.label(), "single".equals(a.control()) ? "pick" : "multiple".equals(a.control()) ? "check" : "copy")
                    .editable(a.control()).max(a.maxLength());
            f.v.setRequired(a.required());
            f.v.setOptions(a.options().isEmpty() ? null : a.options());
            f.v.setHint(StringUtils.hasText(a.hint()) ? a.hint() : null);
            switch (a.source()) {
                case "model" -> f.values(one(s.model())).source("商品档案");
                case "brand" -> brand(f, a);
                case "origin" -> origin(f, a);
                case "condition" -> condition(f, a);
                default -> spec(f, a);
            }
            add(f);
        }
    }

    /** 品牌、商标：店铺模板已授权的填真实品牌；没有授权时国际站填 Original，中国制造网填 Other */
    private void brand(F f, Attribute a) {
        if (s.brandAuthorized()) {
            String option = a.options().stream().filter(o -> o.equalsIgnoreCase(s.brand())).findFirst().orElse(null);
            f.values(one(a.options().isEmpty() ? s.brand() : option)).source("已授权品牌");
            if (option == null && !a.options().isEmpty()) {
                f.warn("平台没有 " + s.brand() + " 这个选项");
            }
            return;
        }
        f.source("没有授权");
        String name = alibaba ? "Original" : "Other";
        List<String> option = a.options().stream().filter(o -> o.equalsIgnoreCase(name)).toList();
        f.values(a.options().isEmpty() ? List.of(name) : option.isEmpty() ? others(a) : option);
    }

    private void origin(F f, Attribute a) {
        String name = ListingSpecs.origin(s.originIso());
        if (name == null) {
            f.source("商品档案").say("商品档案没有原产地");
            return;
        }
        f.source("商品档案");
        if (a.options().isEmpty()) {
            f.values(List.of(name));
            return;
        }
        String option = a.options().stream().filter(o -> o.equalsIgnoreCase(name)).findFirst().orElse(null);
        if (option != null) {
            f.values(List.of(option));
        } else {
            f.values(others(a)).extra(name).warn("平台没有 " + name + " 这个选项");
        }
    }

    private void condition(F f, Attribute a) {
        Integer c = s.template().getItemCondition();
        String want = Objects.equals(c, 1) ? "New" : Objects.equals(c, 4) ? "Used" : null;
        f.source("店铺模板 · " + s.conditionName());
        String option = a.options().stream().filter(o -> o.equalsIgnoreCase(want)).findFirst().orElse(null);
        if (option != null) {
            f.values(List.of(option));
        } else {
            f.values(others(a)).warn("成色为 " + s.conditionName() + "，平台没有对应选项");
        }
    }

    /** 先按规则匹配，匹配不到再用 AI 建议；商品没有这一项的资料时填 other，要人工确认 */
    private void spec(F f, Attribute a) {
        if (a.options().isEmpty()) {
            List<ListingSpecs.Spec> hits = ListingSpecs.pick(s.specs(), a.matchSpecs());
            if (hits.isEmpty()) {
                fillOther(f, List.of(alibaba ? "other" : "Other"));
                return;
            }
            String text = ListingSpecs.english(hits.get(0).text());
            f.source("资料：" + hits.get(0).full()).values(one(text));
            if (text == null) {
                f.say("资料里有中文，请填英文");
            }
            return;
        }
        ListingSpecs.Match m = ListingSpecs.match(s.specs(), a.matchSpecs(), a.options(), "single".equals(a.control()));
        AiValue ai = m.values().isEmpty() ? usable(s.ai().get(f.v.getKey()), a) : null;
        if (ai != null && ai.model() != null) {
            f.values(ai.values()).source(ai.model() + " 的资料").warn("参考类似产品，请核对");
            f.v.setAi(true);
            f.v.setFill(ListingFieldVO.FILL_SIMILAR);
            return;
        }
        if (m.values().isEmpty() && (ai == null || ai.borrowed()) && ListingSpecs.pick(s.specs(), a.matchSpecs()).isEmpty()
                && !others(a).isEmpty()) {
            fillOther(f, others(a));
            return;
        }
        if (ai != null) {
            f.values(ai.values()).source("资料：" + String.join("；", ai.basis())).warn("AI 填写，请核对");
            f.v.setAi(true);
            if (ai.values().stream().anyMatch(ListingSpecs::other)) {
                f.extra(ListingSpecs.english(specText(ai.basis().get(0))));
            }
            return;
        }
        f.values(m.values()).extra(m.real()).source(m.basis() == null ? "没有依据" : "资料：" + m.basis());
        if (m.values().isEmpty()) {
            f.say(m.confirm());
        } else {
            f.warn(m.confirm());
        }
    }

    private static void fillOther(F f, List<String> values) {
        f.values(values).source("没有资料").warn("没有资料，请核对");
        f.v.setFill(ListingFieldVO.FILL_OTHER);
    }

    /** 选项还在、依据的规格还属于这个商品，才采用 */
    private AiValue usable(AiValue v, Attribute a) {
        boolean ok = v != null && !v.values().isEmpty() && a.options().containsAll(v.values())
                && ("multiple".equals(a.control()) || v.values().size() == 1);
        if (ok && v.borrowed()) {
            return borrows(s.platform(), a, s.specs()) ? v : null;
        }
        ok = ok
                && v.basis().stream().allMatch(b -> s.specs().stream().anyMatch(x -> x.usable() && x.full().equals(b)));
        return ok ? v : null;
    }

    private String specText(String full) {
        return s.specs().stream().filter(x -> x.full().equals(full)).map(ListingSpecs.Spec::text).findFirst().orElse(null);
    }

    /** 能不能参考类似产品：只有中国制造网，且商品自己没有这一项的资料；认证除外 */
    public static boolean borrows(String platform, Attribute a, List<ListingSpecs.Spec> specs) {
        return !ALIBABA.equals(platform) && "spec".equals(a.source()) && !a.options().isEmpty()
                && !CERTIFICATION.equals(a.key()) && !a.label().contains("认证") && ListingSpecs.pick(specs, a.matchSpecs()).isEmpty();
    }

    public static List<String> others(Attribute a) {
        return a.options().stream().filter(ListingSpecs::other).limit(1).toList();
    }

    /** 自定义属性：营销内容的产品属性；品牌、产地另有专栏，不在这里重复 */
    private void custom(int max, Integer nameMax, Integer valueMax) {
        List<ProductContentVO.Attribute> rows = s.content() == null ? List.of() : s.content().getAttributes().stream()
                .filter(a -> StringUtils.hasText(a.getName()) && StringUtils.hasText(a.getValue()))
                .filter(a -> !a.getName().toLowerCase(Locale.ROOT).matches(".*(brand|trademark|origin).*")).limit(max).toList();
        for (int i : indexes("custom", rows.size(), max)) {
            ProductContentVO.Attribute a = i <= rows.size() ? rows.get(i - 1) : null;
            pair(text("custom", "custom." + i + ".name", "属性名 " + i, a == null ? null : a.getName(), "营销内容").max(nameMax),
                    text("custom", "custom." + i + ".value", "属性值 " + i, a == null ? null : a.getValue(), "营销内容").max(valueMax));
        }
    }

    private void faqs(int max, Integer qMax, Integer aMax) {
        List<ProductContentVO.Faq> rows = s.content() == null ? List.of() : s.content().getFaqs().stream().limit(max).toList();
        for (int i : indexes("faq", rows.size(), max)) {
            ProductContentVO.Faq q = i <= rows.size() ? rows.get(i - 1) : null;
            pair(text("detail", "faq." + i + ".q", "问题 " + i, q == null ? null : q.getQuestion(), "营销内容").max(qMax),
                    text("detail", "faq." + i + ".a", "答案 " + i, q == null ? null : q.getAnswer(), "营销内容").max(aMax).area());
        }
    }

    /** 成对的两项：都清空就不发这一组，只填一半是错误 */
    private void pair(F a, F b) {
        add(a);
        add(b);
        boolean x = a.v.getValues().isEmpty();
        boolean y = b.v.getValues().isEmpty();
        if (x && y) {
            out.remove(a.v);
            out.remove(b.v);
        } else if (x || y) {
            error(x ? a.v : b.v, "名称和内容要成对填写");
        }
    }

    /** 自动内容的序号，加上运营新加的 */
    private List<Integer> indexes(String prefix, int size, int max) {
        TreeSet<Integer> all = new TreeSet<>();
        for (int i = 1; i <= size; i++) {
            all.add(i);
        }
        for (String k : s.overrides().keySet()) {
            String[] p = k.split("\\.");
            if (p.length > 1 && p[0].equals(prefix) && p[1].matches("\\d{1,2}") && Integer.parseInt(p[1]) >= 1 && Integer.parseInt(p[1]) <= max) {
                all.add(Integer.parseInt(p[1]));
            }
        }
        return List.copyOf(all);
    }

    /** 一行一个的多项（关键词、亮点）；至少 min 个 */
    private void list(String step, String prefix, String label, List<String> auto, int max, int min, Integer len) {
        for (int i : indexes(prefix, Math.max(min, Math.min(auto.size(), max)), max)) {
            F f = text(step, prefix + "." + i, label + " " + i, i <= auto.size() ? auto.get(i - 1) : null, "营销内容").max(len);
            f.v.setRequired(i <= min);
            add(f);
            if (f.v.getValues().isEmpty() && i > min) {
                out.remove(f.v);
            }
        }
    }

    private void sellingPoints() {
        String text = s.content() == null ? null : String.join("\n", s.content().getSellingPoints());
        add(text("detail", "selling_points", "商品卖点", text, "营销内容").required().max(2000).area());
    }

    private void price() {
        ListingTemplate t = s.template();
        add(template("price", "unit", "计量单位", t.getUnit(), "pick", "text").required());
        if (alibaba) {
            add(template("price", "sale_mode", "售卖方式", t.getSaleMode(), "pick", "text").required());
            add(fixed("price", "currency", "报价币种", "verify", "USD", null));
        }
        add(fixed("price", "price_mode", alibaba ? "价格设置" : "FOB 价格设置", "pick", alibaba ? "根据数量设置价格" : "按采购数量-阶梯价销售", null));
        tiers = ListingPrice.tiers(s.price(), t.rules(), maxTiers(s.platform()), s.floorRate());
        F f = new F("price", PRICE, "价格", "copy").required();
        f.v.setInternal(true);
        boolean manual = ListingPrice.MANUAL.equals(s.price().source());
        if (!tiers.isEmpty()) {
            f.values(tiers.stream().map(x -> x.minQty() + "@" + x.price().toPlainString()).toList());
        } else {
            f.say("没有售价、成本价和参考价，请填写基准价");
        }
        if (ListingPrice.REFERENCE.equals(s.price().source())) {
            f.warn("参考价，非本公司报价");
        }
        add(f);
        f.v.setManual(manual);
        String reason = first(s.overrides().get(PRICE_REASON));
        if (tiers.stream().anyMatch(Tier::belowFloor) && !StringUtils.hasText(reason)) {
            error(f.v, "低于红线毛利率，填写原因后才能审核");
        }
        int i = 0;
        for (Tier x : tiers) {
            i++;
            add(fixed("price", "price." + i + ".qty", "第 " + i + " 档起始数量", "copy", String.valueOf(x.minQty()), null));
            add(fixed("price", "price." + i + ".usd", "第 " + i + " 档单价 USD", "copy", x.price().toPlainString(), null));
        }
    }

    private void stock(boolean required) {
        F f = text("price", "stock", "可售库存", DEFAULT_STOCK, "默认值").max(9);
        f.v.setRequired(required);
        add(f);
        if (!f.v.getValues().isEmpty() && !f.v.getValues().get(0).matches("[1-9]\\d{0,8}")) {
            error(f.v, "库存要填大于 0 的整数");
        }
    }

    private void packing(String prefix) {
        List<String> manual = s.overrides().get(PACKAGE);
        F f = new F("pack", PACKAGE, "包装", "copy").required();
        f.v.setInternal(true);
        if (manual != null && manual.size() == 4) {
            pack = new Pack(number(manual.get(0)), number(manual.get(1)), number(manual.get(2)), number(manual.get(3)));
            f.source("人工填写");
        } else if (s.measured() != null) {
            pack = s.measured();
            f.source("商品档案");
        } else if (s.defaults() != null) {
            pack = s.defaults();
            estimate = true;
            f.source("品类默认包装");
        } else {
            f.say("没有实测包装，也没有设置品类默认包装");
        }
        if (pack != null) {
            f.values(pack.texts());
        }
        add(f);
        f.v.setManual(manual != null && manual.size() == 4);
        if (pack != null) {
            String p = prefix == null ? "" : prefix;
            List<String> v = pack.texts();
            // 国际站先填毛重，中国制造网先填长宽高
            List<ListingFieldVO> dims = List.of(packField("pack.length", p + "长 cm", v.get(1)), packField("pack.width", p + "宽 cm", v.get(2)),
                    packField("pack.height", p + "高 cm", v.get(3)));
            ListingFieldVO weight = packField("pack.weight", p + "毛重 kg", v.get(0));
            if (alibaba) {
                out.add(weight);
            }
            out.addAll(dims);
            if (!alibaba) {
                out.add(weight);
            }
        }
        add(template("pack", "freight", "运费模板", s.template().getFreightTemplate(), "pick", "text").required());
    }

    private ListingFieldVO packField(String key, String label, String value) {
        F f = fixed("pack", key, label, "copy", value, null);
        f.v.setState(ListingFieldVO.OK);
        return f.v;
    }

    private void leads(String step) {
        List<ListingTemplate.Lead> leads = s.template().getLeads();
        if (leads.isEmpty()) {
            add(new F(step, "lead", "发货期", "copy").source("店铺模板").required().say("店铺模板没有设置"));
        }
        int i = 0;
        for (ListingTemplate.Lead l : leads) {
            i++;
            add(text(step, "lead." + i + ".qty", "发货期 " + i + " 数量上限", String.valueOf(l.getMaxQty()), "店铺模板").required());
            add(text(step, "lead." + i + ".days", "发货期 " + i + " 天数", String.valueOf(l.getDays()), "店铺模板").required());
        }
    }

    private void media(String step) {
        Media m = s.media();
        F f = new F(step, IMAGES, "商品主图", "upload").values(m.images()).source(m.reference() ? "参考素材" : "发品素材").required();
        if (m.images().isEmpty()) {
            f.say(m.problem() == null ? "没有符合尺寸要求的图片" : m.problem());
        } else if (m.reference()) {
            f.warn("图片不是本型号实拍");
        }
        f.v.setHint("按编号顺序上传，01 为首图");
        add(f);
        if (!m.videos().isEmpty()) {
            add(new F(step, "videos", "商品视频", "upload").values(m.videos()).source("发品素材"));
        }
    }

    // ================================================================ 字段

    private F text(String step, String key, String label, String value, String source) {
        return new F(step, key, label, "copy").values(one(plain(value))).source(source).editable("text");
    }

    /** 营销内容用 ** 标加粗，平台的输入框不认，复制过去会露出星号 */
    static String plain(String value) {
        return value == null ? null : value.replaceAll("\\*\\*(.+?)\\*\\*", "$1");
    }

    private F fixed(String step, String key, String label, String action, String value, String source) {
        return new F(step, key, label, action).values(one(value)).source(source);
    }

    private F template(String step, String key, String label, String value, String action, String control) {
        F f = new F(step, key, label, action).values(one(value)).source("店铺模板").editable(control);
        return StringUtils.hasText(value) ? f : f.say("店铺模板没有设置");
    }

    /** 套上人工值、算状态，放进结果 */
    private void add(F f) {
        ListingFieldVO v = f.v;
        List<String> manual = v.getControl() == null ? null : s.overrides().get(v.getKey());
        if (manual != null) {
            v.setValues(manual.stream().filter(StringUtils::hasText).toList());
            v.setExtra(first(s.overrides().get(v.getKey() + EXTRA)));
            v.setManual(true);
            v.setAi(false);
            v.setFill(null);
            v.setSource("人工填写");
            f.warning = null;
            v.setMessage(null);
        }
        if (f.warning != null) {
            v.setMessage(f.warning);
            v.setState(ListingFieldVO.CONFIRM);
            v.setSignature(signature(v));
            v.setConfirmed(v.getSignature().equals(s.confirms().get(v.getKey())));
        } else if (v.getValues().isEmpty()) {
            v.setState(v.isRequired() ? ListingFieldVO.MISSING : ListingFieldVO.EMPTY);
        } else {
            v.setState(ListingFieldVO.OK);
        }
        if (v.getValues().isEmpty() && v.isRequired()) {
            v.setState(ListingFieldVO.MISSING);
        }
        validate(v);
        if (StringUtils.hasText(v.getExtra())) {
            v.setHint("出现补充框时填 " + v.getExtra());
        }
        out.add(v);
    }

    private static void validate(ListingFieldVO v) {
        if (v.getValues().isEmpty()) {
            return;
        }
        if (v.getMaxLength() != null) {
            int over = v.getValues().stream().mapToInt(String::length).max().orElse(0) - v.getMaxLength();
            if (over > 0) {
                error(v, "超出 " + over + " 个字符，最多 " + v.getMaxLength() + " 个");
            }
        }
        if (v.getOptions() != null) {
            List<String> bad = v.getValues().stream().filter(x -> !v.getOptions().contains(x)).toList();
            if (!bad.isEmpty()) {
                error(v, "平台没有这个选项：" + String.join("、", bad));
            } else if ("single".equals(v.getControl()) && v.getValues().size() > 1) {
                error(v, "只能选一项");
            } else if (v.isManual() && v.getValues().stream().anyMatch(ListingSpecs::other) && !StringUtils.hasText(v.getExtra())) {
                error(v, "选了 other，要填写实际值");
            }
        }
    }

    private static void error(ListingFieldVO v, String message) {
        v.setSignature(null);
        v.setState(ListingFieldVO.ERROR);
        v.setConfirmed(false);
        v.setMessage(message);
    }

    /** 确认时的内容：值或提示变了，之前的确认就不算 */
    private static String signature(ListingFieldVO v) {
        return Integer.toHexString(Objects.hash(v.getValues(), v.getExtra(), v.getMessage(), v.getSource()));
    }

    private static List<String> one(String v) {
        return StringUtils.hasText(v) ? List.of(v.trim()) : List.of();
    }

    private static String first(List<String> v) {
        return v == null || v.isEmpty() ? null : v.get(0);
    }

    private static BigDecimal number(String v) {
        return new BigDecimal(v);
    }

    /** 毛重 3 位小数、尺寸 2 位（毫米换算厘米），去掉末尾的 0 */
    private static String text(BigDecimal v) {
        return v.setScale(3, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString();
    }

    private static final class F {
        private final ListingFieldVO v = new ListingFieldVO();
        private String warning;

        F(String step, String key, String label, String action) {
            v.setStep(step);
            v.setKey(key);
            v.setLabel(label);
            v.setAction(action);
        }

        F values(List<String> values) {
            v.setValues(values == null ? List.of() : values);
            return this;
        }

        F source(String source) {
            v.setSource(source);
            return this;
        }

        F action(String action) {
            v.setAction(action);
            return this;
        }

        F editable(String control) {
            v.setControl(control);
            return this;
        }

        F area() {
            return editable("textarea");
        }

        F required() {
            v.setRequired(true);
            return this;
        }

        F max(Integer max) {
            v.setMaxLength(max);
            return this;
        }

        F hint(String hint) {
            v.setHint(hint);
            return this;
        }

        F extra(String extra) {
            v.setExtra(extra);
            return this;
        }

        /** 只说明原因，不要求确认 */
        F say(String message) {
            v.setMessage(message);
            return this;
        }

        /** 要人工确认 */
        F warn(String message) {
            warning = message;
            return this;
        }
    }

    /** 审核时固定的内容里，执行单要显示的步骤 */
    public static Map<String, List<ListingFieldVO>> executeSteps(String platform, List<ListingFieldVO> fields) {
        Map<String, List<ListingFieldVO>> steps = new LinkedHashMap<>();
        steps(platform).forEach(x -> steps.put(x.key(), new ArrayList<>()));
        // 公司描述、详情正文为空时也列出来：下面有在平台上套模板的步骤
        fields.stream().filter(f -> !f.isInternal() && (!ListingFieldVO.EMPTY.equals(f.getState()) || f.getKey().startsWith(ATTR)
                        || COMPANY.equals(f.getKey()) || DETAIL.equals(f.getKey())))
                .forEach(f -> steps.get(f.getStep()).add(f));
        steps.values().removeIf(List::isEmpty);
        return steps;
    }
}
