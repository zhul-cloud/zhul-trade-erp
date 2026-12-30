"""发品单原型生成脚本（openspec listing-sheet、listing-sheet-refine、listing-sheet-feedback）。
python3 build.py 写出 ../发品单.op（直接写节点，不经编辑器保存，避免丢边框）；
python3 build.py export 再用无界面服务导出 PNG。商品、店铺、人名均为虚构。"""
import copy, json, os, shutil, subprocess, sys, tempfile, time

os.environ.setdefault('OPENPENCIL_DESKTOP_BIN', '/Applications/OpenPencil.app/Contents/MacOS/openpencil-desktop')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.dirname(HERE); OP = os.path.join(OUT, '发品单.op')
LIGHT = dict(page='#F4F6F8', card='#FFFFFF', inset='#F9FAFB', ink='#212B36', body='#3E4750', sub='#637381', mute='#919EAB', line='#E8EAED', border='#D4D6D9', active='#EDEEEF', pri='#FDA92D', priSoft='#FEF5E6', link='#1554AD', onPri='#FFFFFF',
             ok=('#118D57', '#E4F7EC'), warn=('#B76E00', '#FFF5E0'), err=('#C4320A', '#FDECE6'), gray=('#637381', '#ECEEF0'), info=('#006C9C', '#E1F4FA'), mask='#7E848A')
DARK = dict(page='#141A21', card='#1C252E', inset='#232D38', ink='#FFFFFF', body='#D5DBE1', sub='#A3AFBB', mute='#7C8894', line='#2D3843', border='#3B4753', active='#28323D', pri='#FDA92D', priSoft='#3A2F1D', link='#7DB2F5', onPri='#1C252E',
            ok=('#5BD39A', '#1C3A31'), warn=('#FFC46B', '#3D3320'), err=('#FF9A7B', '#432A26'), gray=('#A3AFBB', '#2D3843'), info=('#6CCBEC', '#1B3844'), mask='#0B0F13')
T = LIGHT; CN = 'Noto Sans SC'; NUM = 'Public Sans'


def solid(c): return [{'type': 'solid', 'color': c}]
def box(*ch, w='fill_container', h='fit_content', d='horizontal', gap=0, p=None, al=None, ju=None, bg=None, r=0, bd=None, name=None, clip=False, sh=False):
    n = dict(type='frame', width=w, height=h, layout=d, gap=gap)
    if p is not None: n['padding'] = list(p) if isinstance(p, (list, tuple)) else p
    if al: n['alignItems'] = al
    elif d == 'horizontal': n['alignItems'] = 'center'
    if ju: n['justifyContent'] = ju
    if bg: n['fill'] = solid(bg)
    if r: n['cornerRadius'] = r
    if bd: n['stroke'] = {'thickness': 1, 'fill': solid(bd)}
    if name: n['name'] = name
    if clip: n['clipContent'] = True
    if sh and T is LIGHT: n['effects'] = [dict(type='shadow', offsetX=0, offsetY=1, blur=3, spread=0, color='rgba(145,158,171,0.24)')]
    if sh and T is DARK: n['stroke'] = {'thickness': 1, 'fill': solid(T['line'])}
    n['children'] = [c for c in ch if c]
    return n
def col(*ch, **k): return box(*ch, d='vertical', **k)
def tx(s, sz=14, c=None, b=False, w='fit_content', f=None, a=None):
    c = c or T['ink']
    if f is None: f = NUM if all(ord(x) < 0x2000 for x in s) else CN
    n = dict(type='text', name=f'fill={c}', width=w, height='fit_content', content=s, fontFamily=f, fontSize=sz, fontWeight=600 if b else 400, lineHeight=1.5, fill=solid(c))
    if w != 'fit_content': n['textGrowth'] = 'fixed-width'
    if a: n['textAlign'] = a
    return n
def ic(i, s=16, c=None): c = c or T['body']; return dict(type='icon_font', name=f'fill={c}', iconFontName=i, width=s, height=s, fill=solid(c))
def pill(s, k='gray'): return box(tx(s, 12, T[k][0], True, f=CN), w='fit_content', p=[3, 8], bg=T[k][1], r=4)
def btn(s, i=None, k='', h=36):
    c = {'pri': T['onPri'], 'dis': T['mute'], 'text': T['link']}.get(k, T['body'])
    return box(ic(i, 16, c) if i else None, tx(s, 13 if h < 36 else 14, c, k in ('pri', 'text'), f=CN), w='fit_content', h=h, gap=6, p=[0, 0 if k == 'text' else 14], r=8, bg={'pri': T['pri'], 'dis': T['active']}.get(k), bd=None if k else T['border'])
def fill(): return box(h=1)
def hr(): return box(h=1, bg=T['line'])
def card(*ch, gap=12, p=(16, 20), **k): return col(*ch, gap=gap, p=p, bg=T['card'], r=10, sh=True, **k)
def h16(s): return tx(s, 16, None, True)
def inp(s, w='fill_container', i=None, ph=False, h=40, err=False): return box(tx(s, 14, T['mute'] if ph else T['ink'], w='fill_container'), ic(i, 16, T['sub']) if i else None, w=w, h=h, gap=8, p=[0, 12], r=8, bd=T['err'][0] if err else T['border'])
def field(l, *v, w='fill_container', note=None, nk='sub'): return col(tx(l, 13, T['sub']), *v, tx(note, 12, T[nk][0] if nk in ('warn', 'err') else T[nk], w='fill_container') if note else None, gap=6, w=w)
def chk(on=False, s=18): return box(ic('check', 13, T['onPri']) if on else None, w=s, h=s, r=4, ju='center', bg=T['pri'] if on else None, bd=None if on else T['border'])
def note(k, i, title, *ch): return box(ic(i, 18, T[k][0]), col(tx(title, 14, T['ink'], True, w='fill_container'), *ch, gap=4), gap=10, al='start', p=[12, 16], r=10, bg=T[k][1])
def rows(*rs):
    out = []
    for i, r in enumerate(rs):
        if i: out.append(hr())
        out.append(r)
    return col(*out)


OPS = ['商品候选', '资料任务', '营销任务', '视频任务', '发品任务', '发品设置', '收录任务', '素材管理', '站点管理']
def page(name, w, h, tabs, cur, *body, part=False):
    def m(s, i, on=False, ar='chevron-right'):
        c = T['pri'] if on else T['body']; return box(ic(i, 20, c), tx(s, 16, c, w='fill_container'), ic(ar, 18, c if on else T['sub']) if ar else None, h=40, gap=12, p=[0, 12, 0, 14], r=8, bg=T['active'] if on else None)
    def sm(s): on = s == cur; c = T['pri'] if on else T['body']; return box(ic('circle-dot' if on else 'circle', 12, c if on else T['mute']), tx(s, 16, c, w='fill_container'), h=40, gap=12, p=[0, 12, 0, 16], r=8, bg=T['priSoft'] if on else None)
    logo = box(box(tx('烛', 15, '#FFFFFF', True), w=30, h=30, r=8, ju='center', bg='#FDA92D'), tx('烛龙ERP', 20, '#FDA92D', True, f=CN), w='fit_content', gap=10, p=[0, 6, 14, 6])
    side = col(logo, m('工作台', 'layout-dashboard', ar=None), m('运营管理', 'megaphone', True, 'chevron-down'), *[sm(s) for s in (['发品任务'] if part else OPS)],
               *([] if part else [m('销售管理', 'briefcase'), m('采购管理', 'shopping-cart'), m('商品管理', 'package')]), w=244, h='fill_container', gap=2, p=[16, 14], bg=T['card'], r=10, sh=True)
    def tab(s, on):
        c = T['pri'] if on else T['sub']
        return col(box(ic('house', 16, c) if s == '工作台' else None, tx(s, 14, c, on), None if s == '工作台' else ic('x', 14, c), w='fit_content', h=62, gap=6, p=[0, 16]), box(h=2, bg=T['pri'] if on else T['card']), w='fit_content', h=64)
    top = box(*[tab(s, i == len(tabs) - 1) for i, s in enumerate(tabs)], box(*[ic(i, 20) for i in ('sun', 'languages', 'bell')], box(tx('兼' if part else '林', 14, T['pri'], True), w=36, h=36, r=18, ju='center', bg=T['priSoft']), gap=20, ju='end', h=64), h=64, gap=4, p=[0, 16], bg=T['card'], r=10, sh=True)
    return box(side, col(top, *body, h='fill_container', gap=16), w=w, h=h, gap=16, p=16, al='start', bg=T['page'], name=name, clip=True)
def head(title, sub, *act, tag=None): return box(col(box(tx(title, 20, None, True), tag, w='fit_content', gap=8), tx(sub, 13, T['sub']) if sub else None, gap=4), *act, gap=12)
def dialog(name, w, h, dw, title, *body, foot, sub=None):
    d = col(box(col(h16(title), tx(sub, 13, T['sub'], w='fill_container') if sub else None, gap=4), ic('x', 18, T['sub']), gap=12, al='start', p=[20, 24, 12, 24]), col(*body, gap=16, p=[4, 24, 20, 24]), hr(), box(*foot, gap=12, ju='end', p=[14, 24]), w=dw, bg=T['card'], r=12)
    return box(d, w=w, h=h, ju='center', bg=T['mask'], name=name, clip=True)
def tbl(cols, *rs, h=60):
    c0 = lambda c, x: box(x, w=c[1], ju='end' if len(c) > 2 else 'start')
    hd = box(*[c0(c, tx(c[0], 13, T['sub'], f=CN) if c[0] else box(h=1)) for c in cols], h=44, gap=12, p=[0, 20], bg=T['inset'])
    out = [hd]
    for r in rs: out += [box(*[c0(c, x if isinstance(x, dict) else tx(x)) for c, x in zip(cols, r)], h=h, gap=12, p=[0, 20]), hr()]
    return col(*out)
def two(a, b, c=None): return col(tx(a, 14, None, True, w='fill_container'), tx(b, 12, c or T['sub'], w='fill_container', f=CN), gap=2)
def steps(items, cur, part=False):
    out = []
    for i, (s, k) in enumerate(items):
        on = i == cur; c = T['ink'] if on else T['sub']
        tail = ic('circle-check', 16, T['ok'][0]) if k == 'ok' and part else (None if k in ('', 'ok') else box(tx(k.lstrip('!~'), 12, T['err' if k[0] == '!' else 'warn'][0], True), w='fit_content', p=[1, 7], r=9, bg=T['err' if k[0] == '!' else 'warn'][1]))
        out.append(box(box(w=2, h=40, bg=T['pri'] if on else T['line']), box(tx(f'{i+1}  {s}', 14, c, on, w='fill_container', f=CN), tail, h=40, gap=6, p=[0, 8, 0, 12]), h=40))
    return col(*out, w=184)
def plats(cur, st):
    def p(s, k, t): on = s == cur; return box(tx(s, 14, T['ink'] if on else T['sub'], on), pill(t, k), w='fit_content', h=36, gap=8, p=[0, 14], r=8, bg=T['card'] if on else None, sh=on)
    return box(box(*[p(*x) for x in st], w='fit_content', gap=4, p=4, r=10, bg=T['active'] if T is DARK else '#E9ECEF'), fill())


ST = [('基础信息', 'ok'), ('图片与视频', 'ok'), ('平台属性', '!1'), ('自定义属性', 'ok'), ('规格', 'ok'), ('价格与库存', '~1'), ('包装与物流', '~1'), ('详情与问答', 'ok')]
COLS = [('平台字段', 170), ('填写内容', 'fill_container'), ('依据', 270), ('', 44, 'r')]
def fr(l, v, src, need=False, tag=None, act='修改', vk=None, hint=None):
    vv = v if isinstance(v, dict) else tx(v, 14, T[vk][0] if vk in ('err', 'warn') else (T['mute'] if vk == 'mute' else T['ink']), w='fill_container')
    return box(box(tx(l, 14, T['body']), tx('*', 14, T['err'][0]) if need else None, w=170, gap=4), col(vv, tag, gap=6), col(tx(src, 13, T['sub'], w='fill_container', f=CN), tx(hint, 12, T['warn'][0], w='fill_container', f=CN) if hint else None, w=270, gap=2), box(tx(act, 14, T['link'], True), w=44, ju='end'), gap=12, p=[12, 20])
def colhead(): return box(tx('平台字段', 13, T['sub'], w=170), tx('填写内容', 13, T['sub'], w='fill_container'), tx('依据', 13, T['sub'], w=270), box(w=44, h=1), h=40, gap=12, p=[0, 20], bg=T['inset'])
def chips(*s): return box(*[box(tx(x, 13, T['ink'], f=NUM), w='fit_content', p=[3, 10], r=6, bg=T['active']) for x in s], w='fit_content', gap=6)
SUB = '示例品牌 · 通用变频器 7.5 kW · 示例店铺 A'
PL = [('阿里国际站', 'err', '待完善'), ('中国制造网', 'warn', '待审核'), ('独立站', 'ok', '已发布')]


def L1(n):
    s = lambda t, k: pill(t, k)
    r = lambda m, d, c, a, b, img, who, on=False: [chk(on), two(m, d), tx(c, 13, T['body']), a, b, tx(img, 13, T['body'] if img != '缺图' else T['warn'][0], f=CN), tx(who, 13, T['sub'], f=CN), ic('eye', 18)]
    na = lambda: tx('未开始', 13, T['mute'])
    return page(n, 1440, 980, ['工作台', '发品任务'], '发品任务', head('发品任务', None, btn('发品设置', 'settings-2')),
        card(box(inp('型号、名称', 280, 'search', True), inp('状态  全部 · 767', 190, 'chevron-down'), inp('发品单  全部', 190, 'chevron-down'), inp('品类  全部', 170, 'chevron-down'), fill(), btn('重置'), btn('查询', None, 'pri'), gap=12)),
        card(box(tx('已选 3', 14, None, True, f=CN), btn('取消选择', None, 'text', 32), fill(), btn('AI 填写', 'sparkles', h=32), btn('批量审核', 'circle-check', h=32), gap=12, p=[0, 20]),
             tbl([('', 18), ('商品', 'fill_container'), ('品类', 100), ('阿里国际站', 124), ('中国制造网', 124), ('发品图片', 80), ('执行人', 90), ('', 24)],
                 r('DEMO-VFD-075', '示例品牌 · 7.5 kW 变频器', '通用变频器', s('待完善 · 缺 1', 'err'), s('待审核', 'warn'), '6 张', '—', True),
                 r('DEMO-PLC-14T', '示例品牌 · 14 点 PLC 主机', 'PLC 主机', s('待审核 · 确认 2', 'warn'), s('待审核', 'warn'), '6 张', '—', True),
                 r('DEMO-HMI-007', '示例品牌 · 7 英寸触摸屏', '触摸屏', s('已审核 · 待领取', 'info'), s('发布中', 'info'), '5 张', '周兼职'),
                 r('DEMO-VFD-015', '示例品牌 · 1.5 kW 变频器', '通用变频器', s('待核实', 'warn'), s('有问题 · 1', 'err'), '6 张', '吴兼职'),
                 r('DEMO-SVM-040', '示例品牌 · 400 W 伺服电机', '伺服电机', s('类目待补', 'gray'), s('类目待补', 'gray'), '4 张', '—'),
                 r('DEMO-VFD-022', '示例品牌 · 2.2 kW 变频器', '通用变频器', na(), na(), '缺图', '—', True),
                 r('DEMO-HMI-010', '示例品牌 · 10 英寸触摸屏', '触摸屏', s('已发布', 'ok'), s('已发布', 'ok'), '6 张', '周兼职'),
                 r('DEMO-CNT-032', '示例品牌 · 32 A 接触器', '接触器', s('待发布', 'warn'), s('待发布', 'warn'), '3 张', '—'), h=66),
             box(tx('共 767 条', 13, T['sub'], f=CN), fill(), tx('1-20 共 767 条', 13, T['sub'], f=CN), ic('chevron-left'), ic('chevron-right'), gap=16, p=[0, 20]), gap=12, p=(16, 0)))


def sheet(n, cur, banner, body, h=1080, act=None, items=ST, tag=None, pl=PL):
    return page(n, 1440, h, ['工作台', '发品任务', 'DEMO-VFD-075'], '发品任务', head('DEMO-VFD-075', SUB, *(act or [btn('AI 填写', 'sparkles'), btn('更多', 'ellipsis'), btn('审核通过', None, 'dis')]), tag=tag or pill('待完善', 'err')), plats('阿里国际站', pl), banner, box(steps(items, cur), body, gap=16, al='start'))
def L2(n):
    b = note('err', 'circle-alert', '还缺 1 项，补上才能审核', box(tx('原产地', 13, T['link'], True), tx('另有 5 项要确认：标称电压、控制方式、类型、价格、包装', 13, T['sub'], f=CN), gap=12))
    body = card(box(h16('平台属性'), fill(), gap=12, p=[0, 20]), col(colhead(), rows(
        fr('额定功率', chips('7500W'), '资料：额定功率 7.5 kW', True),
        fr('电源相数', chips('Three Phase'), '资料：三相输入', True),
        fr('标称电压', chips('other'), '资料：380–480 V', True, act='确认', hint='范围值，平台只有单一电压'),
        fr('控制方式', chips('V/F Control', 'Sensorless Vector Control'), 'AI 建议 · 资料：V/F、无感矢量', True, act='确认', hint='AI 填写，请核对'),
        fr('原产地', '未填写', '商品档案没有原产地', True, act='填写', vk='err'),
        fr('品牌名称', '不填', '店铺没有这个品牌的授权', vk='mute'),
        fr('型号', 'DEMO-VFD-075', '商品档案'),
        fr('IP 级别', chips('IP20'), '资料：防护等级 IP20'),
        fr('类型', chips('AC Drive', 'VFD'), 'AI 建议 · 资料：交流变频器', act='确认', hint='AI 填写，请核对'),
        fr('尺寸', '—', '没有依据，选填', act='填写', vk='mute'))), gap=12, p=(16, 0))
    return sheet(n, 2, b, body, 1160)
def L3(n):
    items = [(a, '~1' if a == '价格与库存' else 'ok') for a, _ in ST]
    b = note('warn', 'info', '资料已齐，还有 1 项要确认', box(tx('价格', 13, T['link'], True), gap=12))
    pr = lambda q, off, p, m, k: [tx(q), tx(off, f=CN), tx(p, 14, None, True), tx(m, 14, T[k][0])]
    price = card(box(h16('价格'), pill('参考价，非本公司报价', 'warn'), fill(), tx('改基准价', 14, T['link'], True), gap=12, p=[0, 20]),
        box(col(tx('基准价 USD', 13, T['sub'], f=CN), tx('128.00', 24, None, True), gap=2, w=170), col(tx('没有近 180 天售价和成本价，取平台参考价', 14, T['body'], w='fill_container', f=CN), tx('示例平台 · 全新 · 2026-12-10 取价', 13, T['sub'], w='fill_container', f=CN), gap=2), gap=16, p=[0, 20]),
        tbl([('起始数量', 160), ('优惠', 160), ('单价 USD', 160, 'r'), ('毛利率', 'fill_container', 'r')], pr('1', '—', '128.00', '没有成本价，无法计算', 'warn'), pr('5', '2%', '125.44', '—', 'gray'), pr('10', '4%', '122.88', '—', 'gray'), h=48),
        box(chk(), tx('我已核对，按这个价格发布', 14, None, w='fill_container'), gap=10, p=[0, 20]), gap=14, p=(16, 0))
    pk = card(box(h16('包装与物流'), pill('估算', 'warn'), fill(), tx('改包装', 14, T['link'], True), gap=12, p=[0, 20]),
        box(*[col(tx(a, 13, T['sub'], f=CN), tx(v, 16, None, True), gap=2) for a, v in (('毛重 kg', '4.2'), ('长 cm', '36'), ('宽 cm', '26'), ('高 cm', '22'))], gap=16, p=[0, 20]),
        box(chk(True), tx('使用品类默认包装；仓库实测后提醒更新', 14, None, w='fill_container'), gap=10, p=[0, 20]), hr(), rows(fr('运费模板', '示例运费模板', '店铺模板'), fr('发货期', '1–5 件 7 天；6–20 件 12 天', '店铺模板')), gap=14, p=(16, 0))
    stock = card(box(h16('库存'), p=[0, 20]), rows(fr('计量单位', 'Piece', '店铺模板'), fr('可售库存', '999', '默认值')), gap=4, p=(16, 0))
    return sheet(n, 5, b, col(price, stock, pk, gap=16), 1180, [btn('更多', 'ellipsis'), btn('审核通过', None, 'dis')], items, pill('待审核', 'warn'), [('阿里国际站', 'warn', '待审核')] + PL[1:])
def L4(n):
    it = lambda a, v, w: box(ic('circle-check', 18, T['ok'][0]), two(a, w), tx(v, 14, None, True, f=CN), gap=12, p=[12, 0])
    return dialog(n, 820, 640, 560, '审核通过？', rows(it('标称电压', 'other', '资料 380–480 V，平台没有对应选项'), it('控制方式、类型', 'AI 填写', '已核对资料依据'), it('价格', '1 件 USD 128.00', '平台参考价，已核对'), it('包装', '4.2 kg', '估算，实测后提醒更新')),
        box(tx('通过后内容固定，兼职即可领取。资料变化时会退回待审核。', 13, T['sub'], w='fill_container'), p=[12, 14], r=8, bg=T['inset']), foot=[btn('取消'), btn('审核通过', None, 'pri')], sub='DEMO-VFD-075 · 阿里国际站，以下内容你已确认')
def L5(n):
    r = lambda m, d, p, t, k, a, pri: [two(m, d), tx(p, 14, T['body']), t, tx(k, 13, T['sub'], f=CN), btn(a, None, pri, 32)]
    c = [('商品', 'fill_container'), ('平台', 120), ('状态', 130), ('说明', 190), ('', 96, 'r')]
    return page(n, 1440, 900, ['工作台', '发品任务'], '发品任务', head('发品任务', None),
        card(box(h16('我的任务'), tx('3', 14, T['sub']), gap=8, p=[0, 20]), tbl(c,
            r('DEMO-HMI-007', '示例品牌 · 7 英寸触摸屏', '中国制造网', pill('进行到第 5 步', 'info'), '明天 10:20 前提交', '继续', ''),
            r('DEMO-PLC-32R', '示例品牌 · 32 点 PLC 主机', '阿里国际站', pill('被退回', 'err'), '单价填错，请改原商品', '去修改', ''),
            r('DEMO-VFD-015', '示例品牌 · 1.5 kW 变频器', '阿里国际站', pill('待核实', 'warn'), '今天 09:12 提交', '查看', '')), gap=12, p=(16, 0)),
        card(box(h16('可以领取'), tx('24', 14, T['sub']), fill(), inp('型号、名称', 240, 'search', True), inp('平台  全部', 150, 'chevron-down'), gap=8, p=[0, 20]), tbl(c,
            r('DEMO-VFD-075', '示例品牌 · 7.5 kW 变频器', '阿里国际站', pill('待领取'), '今天 10:05 审核', '领取', ''),
            r('DEMO-PLC-14T', '示例品牌 · 14 点 PLC 主机', '阿里国际站', pill('待领取'), '今天 09:48 审核', '领取', ''),
            r('DEMO-HMI-010', '示例品牌 · 10 英寸触摸屏', '中国制造网', pill('待领取'), '昨天 17:30 审核', '领取', ''),
            r('DEMO-HMI-012', '示例品牌 · 12 英寸触摸屏', '中国制造网', pill('待领取'), '昨天 17:12 审核', '领取', '')), gap=12, p=(16, 0)), part=True)
PST = [('查重', 'ok'), ('基础信息', 'ok'), ('图片与视频', 'ok'), ('平台属性', ''), ('自定义属性', ''), ('规格', ''), ('价格与库存', ''), ('包装与物流', ''), ('详情与问答', ''), ('检查并发布', ''), ('提交链接', '')]
def pr(l, v, how, state='', need=False, tip=None):
    act = {'复制': btn('复制', 'copy', h=32), '已复制': box(ic('check', 16, T['ok'][0]), tx('已复制', 13, T['ok'][0], True), w='fit_content', h=32, gap=6)}.get(state)
    return box(col(box(tx(l, 14, None, True), tx('*', 14, T['err'][0]) if need else None, w='fit_content', gap=4), tx(how, 13, T['sub'], f=CN), w=150, gap=2), col(v if isinstance(v, dict) else tx(v, 16, None, w='fill_container'), tx(tip, 13, T['warn'][0], w='fill_container', f=CN) if tip else None, gap=6), box(act, w=96, ju='end') if act else box(w=96, h=1), gap=16, p=[14, 20])
def pick(*s): return box(*[box(ic('check', 14, T['ok'][0]), tx(x, 16, None, True, f=NUM), w='fit_content', gap=6, p=[4, 12], r=6, bg=T['ok'][1]) for x in s], w='fit_content', gap=8)
def L6(n):
    body = card(box(h16('4  平台属性'), tx('按店小宝页面从上到下填', 13, T['sub']), gap=12, p=[0, 20]), rows(
        pr('控制方式', pick('V/F Control', 'Sensorless Vector Control'), '勾选 2 项', need=True),
        pr('电源相数', pick('Three Phase'), '勾选 1 项', need=True),
        pr('型号', 'DEMO-VFD-075', '粘贴', '已复制'),
        pr('原产地', pick('China'), '点选', need=True),
        pr('标称电压', pick('other'), '勾选 1 项', need=True, tip='出现补充框时填 380-480 V'),
        pr('额定功率', pick('7500W'), '勾选 1 项', need=True),
        pr('品牌名称', tx('留空，不要填写', 16, T['mute']), '不填'),
        pr('尺寸', '130 x 240 x 180 mm', '粘贴', '复制')), hr(),
        box(btn('报问题', 'flag'), fill(), btn('上一步'), btn('填好了，下一步', None, 'pri'), gap=12, p=[0, 20]), gap=12, p=(16, 0))
    return page(n, 1440, 1040, ['工作台', '发品任务', 'DEMO-VFD-075'], '发品任务', head('DEMO-VFD-075', '示例品牌 · 7.5 kW 变频器 · 明天 10:20 前提交', btn('放弃任务'), btn('下载图片', 'download'), tag=pill('阿里国际站 · 示例店铺 A', 'info')), box(steps(PST, 3, True), body, gap=16, al='start'), part=True)
def L7(n): return dialog(n, 820, 640, 520, '报问题', field('哪一项', inp('额定功率', i='chevron-down')), field('什么情况', box(tx('页面选项里没有 7500W，只有 7.5 kW', 14, None, w='fill_container'), h=84, p=[10, 12], al='start', r=8, bd=T['border'])), field('截图（选填）', box(box(ic('image', 20, T['mute']), w=64, h=64, r=8, ju='center', bg=T['active']), box(ic('plus', 20, T['sub']), w=64, h=64, r=8, ju='center', bd=T['border']), gap=8)), tx('提交后任务退回运营处理，已填的内容会保留。', 13, T['sub'], w='fill_container'), foot=[btn('取消'), btn('提交问题', None, 'pri')], sub='DEMO-VFD-075 · 阿里国际站')
def L8(n): return dialog(n, 820, 680, 520, '提交发布结果', field('平台商品编号', inp('1600123456789')), field('平台链接', inp('审核中还没有链接的，可以先不填', ph=True), note='编号和链接至少填一项'), field('平台状态', inp('平台审核中', i='chevron-down')), field('截图（选填）', box(box(ic('plus', 20, T['sub']), w=64, h=64, r=8, ju='center', bd=T['border']), gap=8)), tx('提交后由运营核实，核实通过才算已发布。', 13, T['sub'], w='fill_container'), foot=[btn('取消'), btn('提交', None, 'pri')], sub='DEMO-VFD-075 · 阿里国际站')
def L9(n):
    kv = lambda a, v, act=None: box(tx(a, 14, T['sub'], w=130), tx(v, 14, None, w='fill_container'), tx(act, 14, T['link'], True) if act else None, gap=12, p=[12, 20])
    left = card(box(h16('提交结果'), p=[0, 20]), rows(kv('平台商品编号', '1600123456789', '复制'), kv('平台链接', '还没有链接，核实时要补上', '填写'), kv('平台状态', '平台审核中'), kv('提交', '吴兼职 · 2026-12-30 09:12'), kv('截图', '1 张', '查看')), gap=4, p=(16, 0))
    q = lambda a, v: box(chk(), tx(a, 14, T['sub'], w=100), tx(v, 14, None, True, w='fill_container', f=CN), gap=12, p=[12, 20])
    right = card(box(h16('对照平台页面核对'), p=[0, 20]), rows(q('型号', 'DEMO-VFD-075'), q('类目', '工业控制 / 变频器'), q('价格', 'USD 128.00 / 125.44 / 122.88'), q('额定功率', '7500W'), q('主图', '6 张，顺序一致')), gap=4, p=(16, 0))
    st = [(a, b, c) for a, b, c in PL]; st[0] = ('阿里国际站', 'warn', '待核实')
    return page(n, 1440, 760, ['工作台', '发品任务', 'DEMO-VFD-075'], '发品任务', head('DEMO-VFD-075', SUB, btn('退回'), btn('核实通过', None, 'pri'), tag=pill('待核实', 'warn')), plats('阿里国际站', st), box(left, right, gap=16, al='start'), btn('查看审核时的发品单', 'file-text'))
def setpage(n, h, cur, *body, gaps=('伺服电机：两个平台的属性表', '伺服驱动器：两个平台的属性表', '中国制造网：运费模板')):
    tb = lambda s: box(tx(s, 14, T['ink'] if s == cur else T['sub'], s == cur), w='fit_content', h=36, p=[0, 16], r=8, bg=T['card'] if s == cur else None, sh=s == cur)
    return page(n, 1440, h, ['工作台', '发品任务', '发品设置'], '发品设置', head('发品设置', None), note('warn', 'info', f'还缺 {len(gaps)} 项设置，相关商品不能审核', box(*[tx(g, 13, T['link'], True) for g in gaps], gap=20)),
        box(box(*[tb(s) for s in ('类目与属性', '店铺模板', '默认包装')], w='fit_content', gap=4, p=4, r=10, bg='#E9ECEF'), fill()), *body)
def L10(n):
    m = lambda a, b, t, k, on=False: col(box(tx(a, 14, None, on, w='fill_container', f=CN), pill(t, k), gap=8), tx(b, 12, T['sub'], w='fill_container', f=CN), gap=4, p=[12, 14], r=8, bg=T['priSoft'] if on else None)
    left = card(box(h16('品类对应'), fill(), inp('阿里国际站', 130, 'chevron-down', h=32), gap=8), col(m('PLC CPU/一体机', '工业控制 / PLC', '8 项', 'gray'), m('触摸屏', '工业控制 / 触摸屏和工业服务器', '8 项', 'gray'), m('通用变频器', '工业控制 / 变频器', '11 项', 'gray', True), m('伺服电机', '还没有选平台类目', '待补', 'warn'), m('伺服驱动器', '还没有选平台类目', '待补', 'warn'), gap=4), btn('添加品类', 'plus', h=32), w=340)
    a = lambda l, nd, k, o, mt: [box(tx(l, 14, None, True), tx('*', 14, T['err'][0]) if nd else None, gap=4), tx(k, 14, T['body']), tx(o, 13, T['body'], w='fill_container', f=NUM if o[0] < '\u2000' else CN), tx(mt, 13, T['sub'], f=CN), tx('修改', 14, T['link'], True)]
    right = card(box(col(h16('通用变频器'), tx('电气设备及用品 / 工业控制 / 变频器', 13, T['sub']), gap=2), btn('改类目', h=32), btn('添加属性', 'plus', h=32), gap=12, p=[0, 20]),
        tbl([('平台属性', 110), ('填法', 50), ('选项', 'fill_container'), ('对应商品规格', 140), ('', 36, 'r')], a('控制方式', 1, '多选', 'V/F Control、Vector Control… 共 12 项', '控制方式'), a('电源相数', 1, '多选', 'Single Phase、Three Phase、other', '输入电源'), a('原产地', 1, '单选', 'China、Japan… 共 257 项', '海关信息'), a('标称电压', 1, '多选', '110 V、220 V、380 V… 共 6 项', '额定电压'), a('额定功率', 1, '多选', '200 W、7500W、11 kW… 共 19 项', '额定功率'), a('IP 级别', 0, '单选', 'IP20、IP21、IP53… 共 6 项', '防护等级'), a('型号', 0, '文本', '—', '型号'), a('尺寸', 0, '文本', '—', '本体尺寸'), h=52), gap=12, p=(16, 0))
    return setpage(n, 900, '类目与属性', box(left, right, gap=16, al='start'))
def L11(n):
    kv = lambda a, v, k=None: box(tx(a, 14, None, w=150), tx(v, 14, T['warn'][0] if k else T['body'], w='fill_container', f=CN), tx('填写' if k else '修改', 14, T['link'], True), gap=12, p=[13, 20])
    a = card(box(h16('交易与物流'), p=[0, 20]), rows(kv('店铺名称', '示例店铺 A'), kv('计量单位、售卖方式', 'Piece · 按件卖'), kv('运费模板', '示例运费模板'), kv('发货地', 'Fuzhou'), kv('发货期', '1–5 件 7 天；6–20 件 12 天'), kv('样品', '不提供'), kv('店内分组', '3 个分组、5 个子组；5 个品类都已对应')), gap=4, p=(16, 0))
    t = lambda q, o: [tx(q), tx(o, f=CN), ic('trash-2', 16, T['sub'])]
    b = card(box(h16('阶梯价'), fill(), btn('添加一档', 'plus', h=32), p=[0, 20]), tbl([('起始数量', 'fill_container'), ('优惠', 'fill_container'), ('', 24, 'r')], t('1', '不优惠'), t('5', '2%'), t('10', '4%'), h=48), gap=12, p=(16, 0))
    c = card(box(h16('内容'), p=[0, 20]), rows(kv('默认成色', '全新原装'), kv('已授权品牌', '没有，品牌栏都留空'), kv('公司介绍', '3 份，默认「通用介绍」'), kv('公司图片', '8 张')), gap=4, p=(16, 0))
    sw = box(tx('店铺', 14, T['sub']), inp('阿里国际站 · 示例店铺 A', 260, 'chevron-down'), gap=10)
    return setpage(n, 940, '店铺模板', sw, box(a, col(b, c, gap=16), gap=16, al='start'))


# ---- openspec listing-sheet-refine
OKS = [(a, 'ok') for a, _ in ST]
MST = [('目录与基本信息', 'ok'), ('图片与视频', 'ok'), ('系统属性', '~10'), ('自定义属性', 'ok'), ('价格与库存', 'ok'), ('包裹与运费', 'ok'), ('贸易条件', 'ok'), ('详情与问答', 'ok')]
READY = lambda s: [btn('AI 填写', 'sparkles'), btn('更多', 'ellipsis'), btn('审核通过', None, s)]
def okbar(): return note('ok', 'circle-check', '资料已齐，可以审核')
def full(title, *rs, extra=None): return card(box(h16(title), fill(), extra, gap=12, p=[0, 20]), col(colhead(), rows(*rs)), gap=12, p=(16, 0))
def para(s): return tx(s, 14, None, w='fill_container')
def msheet(n, cur, banner, body, h, act): return page(n, 1440, h, ['工作台', '发品任务', 'DEMO-VFD-075'], '发品任务', head('DEMO-VFD-075', SUB, *act, tag=pill('待审核', 'warn')), plats('中国制造网', [('阿里国际站', 'warn', '待审核'), ('中国制造网', 'warn', '待审核'), PL[2]]), banner, box(steps(MST, cur), body, gap=16, al='start'))
def L12(n):
    body = full('基础信息',
        fr('产品分类', '电气设备及用品 / 工业控制 / 变频器', '品类「通用变频器」的默认类目', True, act='改类目'),
        fr('商品标题', 'DEMO-VFD-075 7.5kW Three Phase Variable Frequency Drive for AC Motors', '营销内容 · 69 / 128', True),
        fr('店内分组', 'Industrial Control / VFD', '店铺模板', True))
    return sheet(n, 0, okbar(), body, 900, READY('pri'), OKS, pill('待审核', 'warn'), [('阿里国际站', 'warn', '待审核')] + PL[1:])
def thumb(k, no=None, on=None, bad=None, s=104):
    pic = box(ic('image', 26, T['mute']), w=s, h=s, r=8, ju='center', bg=T['active'], bd=T['pri'] if on else None)
    return col(pic, box(chk(on, 16) if on is not None and not bad else None, tx(bad or k, 12, T['warn'][0] if bad else T['sub'], f=CN), w='fit_content', gap=6), gap=6, w=s)
def L13(n):
    gal = box(thumb('产品规格', s=84), thumb('细节实拍', s=84), thumb('细节实拍', s=84), thumb('场景图', s=84), w='fit_content', gap=12, al='start')
    body = full('详情与问答',
        fr('商品卖点', para('7.5 kW output for pumps, fans and conveyors\nBuilt-in EMC filter\nRemovable keypad'), '营销内容', True),
        fr('产品图集', gal, '发品素材 · 4 张，主图之外的图片', act='选图'),
        fr('公司描述', col(box(inp('变频器介绍', 220, 'chevron-down', h=36), w='fit_content'), para('We supply industrial drives and spare parts to distributors and machine builders. Every unit is checked before shipping…'), gap=8), '按品类「通用变频器」匹配'),
        fr('问题 1', 'Is this drive brand new?', '营销内容'),
        fr('答案 1', para('Yes. It ships in the original packaging.'), '营销内容'),
        fr('提供样品', chips('否'), '店铺模板', True))
    return sheet(n, 7, okbar(), body, 1080, READY('pri'), OKS, pill('待审核', 'warn'), [('阿里国际站', 'warn', '待审核')] + PL[1:])
def L14(n):
    kind = lambda s: box(tx(s, 13, T['ink'], w='fill_container', f=CN), ic('chevron-down', 14, T['sub']), w=112, h=30, p=[0, 8], r=6, bd=T['border'])
    g = lambda no, k: col(box(ic('image', 28, T['mute']), tx(no, 12, T['sub']), w=112, h=112, r=8, ju='center', gap=6, bg=T['active']), kind(k), gap=6, w=112)
    more = box(thumb('正面', on=False), thumb('铭牌', on=False), thumb('', bad='尺寸不够'), w='fit_content', gap=12, al='start')
    return dialog(n, 880, 680, 680, '选产品图集', box(tx('已选 4 / 30，拖动调整顺序', 13, T['sub'], f=CN), fill()), box(g('01', '产品规格'), g('02', '细节实拍'), g('03', '细节实拍'), g('04', '场景图'), w='fit_content', gap=12), hr(), tx('其他素材', 14, None, True), more, foot=[btn('取消'), btn('保存', None, 'pri')], sub='每张至少 600×600')
def L15(n):
    body = full('目录与基本信息',
        fr('产品目录', 'Variable-Frequency Drive', '品类「通用变频器」的默认类目', True, act='改类目'),
        fr('商品标题', 'DEMO-VFD-075 7.5kW Three Phase Frequency Inverter for Pumps', '营销内容 · 59 / 160', True),
        fr('中心词', chips('Inverter'), '取自标题'),
        fr('关键词 1', 'Frequency Inverter', '营销内容', True), fr('关键词 2', '7.5kW VFD', '营销内容'), fr('关键词 3', 'AC Drive', '营销内容'),
        fr('店内分组', 'With VFD / Others', '店铺模板', True), fr('产品型号', 'DEMO-VFD-075', '商品档案', True))
    b = note('warn', 'info', '资料已齐，还有 10 项要确认', box(tx('系统属性', 13, T['link'], True), gap=12))
    return msheet(n, 0, b, body, 940, READY('dis'))
def L16(n):
    grp = lambda t, d, a: box(col(tx(t, 14, None, True, f=CN), tx(d, 13, T['sub'], f=CN), gap=2), btn(a, 'check', h=32), gap=12, p=[12, 20], bg=T['warn'][1])
    b = note('warn', 'info', '资料已齐，还有 10 项要确认', tx('参考类似产品 4 项、没有资料填 Other 6 项', 13, T['sub'], f=CN))
    sim = 'DEMO-VFD-055 的资料'
    body = col(card(box(h16('系统属性'), fill(), p=[0, 20]),
        grp('参考类似产品填写 4 项', 'DEMO-VFD-055，同品牌同系列', '确认这 4 项'),
        rows(fr('输出类型', chips('Triple'), sim, act='修改'), fr('工作原理', chips('V/F Control Transducer'), sim, act='修改'), fr('供电电压', chips('Low Voltage Variable-Frequency Drive'), sim, act='修改'), fr('变换环节', chips('AC-DC-AC Variable-Frequency Drive'), sim, act='修改')), gap=8, p=(16, 0)),
        card(grp('没有资料，填了 Other 6 项', '资料补齐后点「AI 填写」会换掉', '确认这 6 项'),
        rows(*[fr(x, chips('Other'), '没有资料', act='修改') for x in ('开关方式', '主电路工作方式', '直流电源性质', '功能', '认证', '运输包装')]), gap=8, p=(0, 0)),
        card(rows(fr('应用', chips('General Transducer'), '资料：通用变频器'), fr('规格', '130 x 240 x 180 mm', '资料：本体尺寸'), fr('品牌', chips('Other'), '没有授权'), fr('商标', 'Other', '没有授权'), fr('原产地', 'China', '商品档案')), gap=8, p=(8, 0)), gap=16)
    return msheet(n, 2, b, body, 1340, READY('dis'))
def L17(n):
    top = lambda s: box(ic('chevron-down', 16, T['sub']), tx(s, 14, None, True, w='fill_container'), tx('添加子组', 13, T['link'], True), ic('pencil', 15, T['sub']), ic('trash-2', 15, T['sub']), h=42, gap=10, p=[0, 12], bg=T['inset'], r=6)
    sub = lambda s: box(tx(s, 14, None, w='fill_container'), ic('pencil', 15, T['sub']), ic('trash-2', 15, T['sub']), h=38, gap=10, p=[0, 12, 0, 38])
    edit = box(inp('Servo System', h=34), btn('保存', None, 'pri', 32), btn('取消', None, 'text', 32), gap=8, p=[4, 12, 4, 38])
    left = col(box(tx('分组', 14, None, True), fill(), btn('添加分组', 'plus', h=32)), top('Industrial Control'), sub('PLC'), sub('HMI'), sub('VFD'), edit, top('Spare Parts'), sub('Others'), top('New Arrivals'), gap=2, w='fill_container')
    mp = lambda a, v, ph=False: col(tx(a, 13, T['sub'], f=CN), inp(v, i='chevron-down', ph=ph, h=36), gap=6)
    right = col(box(tx('品类对应', 14, None, True), h=32), mp('PLC CPU/一体机', 'Industrial Control / PLC'), mp('触摸屏', 'Industrial Control / HMI'), mp('通用变频器', 'Industrial Control / VFD'), mp('伺服电机', '请选择', True), mp('伺服驱动器', '请选择', True), gap=12, w=300)
    return dialog(n, 1000, 700, 820, '阿里国际站 · 店内分组', box(left, right, gap=28, al='start'), foot=[btn('取消'), btn('保存', None, 'pri')], sub='名称和店铺后台保持一致')
def L18(n):
    it = lambda a, d, on=False, df=False: col(box(tx(a, 14, None, True, f=CN), pill('默认') if df else None, w='fit_content', gap=8), tx(d, 12, T['sub'], w='fill_container', f=CN), gap=4, p=[10, 12], r=8, bg=T['priSoft'] if on else None)
    left = col(it('通用介绍', '其他品类', df=True), it('变频器介绍', '通用变频器', True), it('PLC 与触摸屏介绍', 'PLC CPU/一体机、触摸屏'), btn('添加介绍', 'plus', h=32), gap=6, w=220)
    right = col(field('名称', inp('变频器介绍')), field('适用品类', box(*[box(tx(x, 13, None, f=CN), ic('x', 12, T['sub']), w='fit_content', gap=6, p=[3, 8], r=6, bg=T['active']) for x in ('通用变频器',)], fill(), ic('chevron-down', 16, T['sub']), h=40, gap=8, p=[0, 12], r=8, bd=T['border'])),
        field('英文正文', box(para('We supply industrial drives and spare parts to distributors and machine builders. Every unit is checked before shipping, and our team answers technical questions within one working day.'), h=170, p=[10, 12], al='start', r=8, bd=T['border']), note='186 / 2000'),
        box(btn('设为默认', None, 'text', 32), btn('删除', None, 'text', 32), gap=20, w='fit_content'), gap=14)
    return dialog(n, 1000, 640, 820, '阿里国际站 · 公司介绍', box(left, right, gap=28, al='start'), foot=[btn('取消'), btn('保存', None, 'pri')])


# ---- openspec listing-sheet-feedback
def L19(n):
    grp = box(col(tx('没有资料，填了 Other 3 项', 14, None, True, f=CN), tx('资料补齐后点「AI 填写」会换掉', 13, T['sub'], f=CN), gap=2), btn('确认这 3 项', 'check', h=32), gap=12, p=[12, 20], bg=T['warn'][1])
    b = note('warn', 'info', '资料已齐，还有 3 项要确认', tx('没有资料填 Other 3 项', 13, T['link'], True, f=CN))
    body = col(card(box(h16('平台属性'), fill(), p=[0, 20]), grp, rows(fr('控制方式', chips('other'), '没有资料', True), fr('IP 级别', chips('other'), '没有资料'), fr('应用程序', chips('other'), '没有资料')), gap=8, p=(16, 0)),
        card(rows(fr('额定功率', chips('7500W'), '资料：额定功率 7.5 kW', True), fr('电源相数', chips('Three Phase'), '资料：三相输入', True), fr('标称电压', chips('380 V'), '资料：额定电压 380 V', True), fr('原产地', chips('China'), '商品档案', True), fr('品牌名称', 'Original', '没有授权'), fr('型号', 'DEMO-VFD-075', '商品档案'), fr('类型', chips('AC Drive', 'VFD'), '资料：交流变频器'), fr('尺寸', '130 x 240 x 180 mm', '资料：本体尺寸')), gap=8, p=(8, 0)), gap=16)
    return sheet(n, 2, b, body, 1060, READY('dis'), [(a, '~3' if a == '平台属性' else 'ok') for a, _ in ST], pill('待审核', 'warn'), [('阿里国际站', 'warn', '待审核')] + PL[1:])
def guide(title, *s):
    q = lambda i, x: box(box(tx(str(i), 12, T['ink'], True), w=22, h=22, r=11, ju='center', bg=T['active']), x if isinstance(x, dict) else tx(x, 14, T['ink'], w='fill_container', f=CN), gap=10)
    return box(box(w=150, h=1), col(tx(title, 14, None, True, f=CN), *[q(i + 1, x) for i, x in enumerate(s)], gap=10, p=[14, 16], r=8, bg=T['inset'], bd=T['line']), gap=16, p=[0, 20, 16, 20], al='start')
def pwork(n, h, plat, sub, items, *rs):
    body = card(box(h16('9  详情与问答'), tx(sub, 13, T['sub']), gap=12, p=[0, 20]), col(*rs), hr(), box(btn('报问题', 'flag'), fill(), btn('上一步'), btn('填好了，下一步', None, 'pri'), gap=12, p=[0, 20]), gap=12, p=(16, 0))
    return page(n, 1440, h, ['工作台', '发品任务', 'DEMO-VFD-075'], '发品任务', head('DEMO-VFD-075', '示例品牌 · 7.5 kW 变频器 · 明天 10:20 前提交', btn('放弃任务'), btn('下载图片', 'download'), tag=pill(plat + ' · 示例店铺 A', 'info')), box(steps(items, 8, True), body, gap=16, al='start'), part=True)
def L20(n):
    it = [(a, 'ok' if i < 8 else '') for i, (a, _) in enumerate(PST)]
    return pwork(n, 980, '阿里国际站', '按店小宝页面从上到下填', it,
        pr('商品卖点', para('7.5 kW output for pumps, fans and conveyors'), '粘贴', '已复制', True), hr(),
        pr('公司描述', para('We supply industrial drives and spare parts to distributors and machine builders. Every unit is checked before shipping…'), '粘贴', '复制'),
        guide('再套上详情模板', '点页面右上角「保存商品」', '点左侧导航「待发布」，选中刚保存的商品', '点商品链接上方的「结构化详情」', '商品介绍：商品图片点「原商品主图」', '公司介绍：模板选「变频器介绍」，点「确认」'), hr(),
        pr('问题 1', 'Is this drive brand new?', '粘贴', '复制'), hr(), pr('答案 1', para('Yes. It ships in the original packaging.'), '粘贴', '复制'), hr(), pr('提供样品', pick('否'), '点选', need=True))
def L21(n):
    it = [('查重', 'ok')] + [(a, 'ok') for a, _ in MST[:-1]] + [('详情与问答', ''), ('检查并发布', ''), ('提交链接', '')]
    return pwork(n, 900, '中国制造网', '按中国制造网页面从上到下填', it,
        pr('问题 1', 'Is this drive brand new?', '粘贴', '已复制'), hr(), pr('答案 1', para('Yes. It ships in the original packaging.'), '粘贴', '已复制'), hr(),
        pr('详情正文', para('DEMO-VFD-075 is a 7.5 kW three phase frequency inverter for pumps, fans and conveyors…'), '粘贴', '复制'),
        guide('详情正文这样排版', '编辑器选「编辑器 Pro」，点「立即编辑」', '点左侧导航「模板」，选「模板 1」', '点「编辑完成」'))
def L22(n):
    m = lambda a, b, t, k, on=False, sub=False: col(box(tx(a, 14, None, on or not sub, w='fill_container', f=CN), pill(t, k), gap=8), tx(b, 12, T['sub'], w='fill_container', f=CN), gap=4, p=[10, 14, 10, 32 if sub else 14], r=8, bg=T['priSoft'] if on else None)
    left = card(box(h16('品类对应'), fill(), inp('阿里国际站', 130, 'chevron-down', h=32), gap=8), col(m('PLC 与控制器', '工业控制 / PLC', '8 项', 'gray', True), m('I/O 模块', '工业控制 / 输入输出模块', '9 项', 'gray', sub=True), m('变频器与驱动', '工业控制 / 变频器', '11 项', 'gray'), m('伺服与运动', '还没有选平台类目', '待补', 'warn'), gap=4), btn('添加品类', 'plus', h=32), w=340)
    a = lambda l, nd, k, o, mt: [box(tx(l, 14, None, True), tx('*', 14, T['err'][0]) if nd else None, gap=4), tx(k, 14, T['body']), tx(o, 13, T['body'], w='fill_container', f=NUM if o[0] < '\u2000' else CN), tx(mt, 13, T['sub'], f=CN), tx('修改', 14, T['link'], True)]
    right = card(box(col(h16('PLC 与控制器'), tx('用于这个一级品类下的全部商品，单独设置的「I/O 模块」除外', 13, T['sub'], w='fill_container', f=CN), gap=2), btn('改类目', h=32), btn('添加属性', 'plus', h=32), gap=12, p=[0, 20]),
        tbl([('平台属性', 110), ('填法', 50), ('选项', 'fill_container'), ('内容来源', 140), ('', 36, 'r')], a('I/O 编号', 1, '多选', '14、20、32、40… 共 8 项', 'I/O 点数'), a('工作电压', 1, '多选', '110 V、220 V、240 V、other', '工作电压'), a('原产地', 1, '单选', 'China、Japan… 共 257 项', '原产地'), a('通信接口', 0, '多选', 'RS485、RS232… 共 12 项', '通信接口'), a('品牌名称', 0, '文本', '—', '品牌'), h=52), gap=12, p=(16, 0))
    return setpage(n, 800, '类目与属性', box(left, right, gap=16, al='start'), gaps=('伺服与运动：两个平台的属性表', '中国制造网：运费模板'))
def L22b(n):
    op = lambda s, on=False, lv=0: box(tx(s, 14, None, on, w='fill_container', f=CN), ic('check', 16, T['pri']) if on else None, h=38, p=[0, 12, 0, 12 + lv * 20], bg=T['priSoft'] if on else None, r=6)
    lst = col(op('PLC 与控制器', True), op('PLC CPU/一体机', lv=1), op('I/O 模块', lv=1), op('通讯模块', lv=1), op('低压电器'), p=6, r=8, bd=T['border'], gap=2)
    return dialog(n, 820, 620, 520, '添加品类', field('公司品类', inp('PLC 与控制器', i='chevron-down'), lst, note='选一级品类时，下面没有单独设置的二级品类都用它'), field('平台类目', inp('电气设备及用品 / 工业控制 / PLC', i='chevron-down')), foot=[btn('取消'), btn('保存', None, 'pri')], sub='阿里国际站')
def L23(n):
    kv = lambda a, v, act=None: box(tx(a, 14, T['sub'], w=130), tx(v, 14, None, w='fill_container', f=CN), tx(act, 14, T['link'], True) if act else None, gap=12, p=[8, 0])
    res = col(box(tx('发布结果', 14, None, True), p=[0, 0, 4, 0]), kv('平台链接', 'https://www.example.com/product/1600123456789'), kv('平台商品编号', '1600123456789'), kv('发布', '吴兼职 · 2026-12-30 09:12'), kv('核实', '林运营 · 2026-12-30 10:05'), p=[14, 16], r=10, bg=T['inset'])
    med = col(box(tx('发品素材', 16, None, True), tx('6 张图片', 13, T['sub'], f=CN), fill(), btn('全部下载', 'download', h=32), gap=8), box(*[thumb('', s=104) for _ in range(6)], w='fit_content', gap=12), gap=12)
    body = card(box(tx('阿里国际站', 16, None, True), pill('已发布', 'ok'), fill(), btn('查看审核时的发品单', 'file-text'), btn('修改发布记录', 'pencil'), gap=8), res, med, box(tx('复制助手', 16, None, True)), box(tx('推荐标题', 14, None, True, w='fill_container'), btn('复制', 'copy', h=32), p=[10, 12], r=10, bg=T['inset']), gap=16)
    return page(n, 1440, 880, ['工作台', '发品任务', 'DEMO-VFD-075'], '发品任务', head('DEMO-VFD-075', SUB, tag=pill('已发布', 'ok')), plats('阿里国际站', [('阿里国际站', 'ok', '已发布')] + PL[1:]), body)


BOARDS = [('L1-发品任务-列表-浅色-1440', L1, LIGHT), ('L2-运营发品单-缺项-浅色-1440', L2, LIGHT), ('L3-运营发品单-价格与包装确认-浅色-1440', L3, LIGHT), ('L4-审核确认-浅色', L4, LIGHT), ('L5-兼职-我的任务与领取-浅色-1440', L5, LIGHT), ('L6-兼职-照单发品-浅色-1440', L6, LIGHT), ('L6d-兼职-照单发品-深色-1440', L6, DARK), ('L7-兼职-报问题-浅色', L7, LIGHT), ('L8-兼职-提交结果-浅色', L8, LIGHT), ('L9-运营核实-浅色-1440', L9, LIGHT), ('L10-发品设置-类目与属性-浅色-1440', L10, LIGHT), ('L11-发品设置-店铺模板-浅色-1440', L11, LIGHT),
          ('L12-国际站-基础信息-浅色-1440', L12, LIGHT), ('L13-国际站-详情与产品图集-浅色-1440', L13, LIGHT), ('L14-选产品图集-浅色', L14, LIGHT), ('L15-制造网-基本信息与中心词-浅色-1440', L15, LIGHT), ('L16-制造网-系统属性-浅色-1440', L16, LIGHT), ('L16d-制造网-系统属性-深色-1440', L16, DARK), ('L17-店内分组-浅色', L17, LIGHT), ('L18-公司介绍-浅色', L18, LIGHT),
          ('L19-国际站-平台属性-浅色-1440', L19, LIGHT), ('L20-兼职-国际站套模板指引-浅色-1440', L20, LIGHT), ('L20d-兼职-国际站套模板指引-深色-1440', L20, DARK), ('L21-兼职-制造网套模板指引-浅色-1440', L21, LIGHT), ('L22-发品设置-一级品类-浅色-1440', L22, LIGHT), ('L22b-添加一级品类-浅色', L22b, LIGHT), ('L23-已发布-查看发品单-浅色-1440', L23, LIGHT)]


def main():
    global T
    ids, roots, x = 0, [], 0
    def num(n):
        nonlocal ids
        ids += 1; n['id'] = f'n{ids}'
        for c in n.get('children', []): num(c)
    for name, fn, th in BOARDS:
        T = th; n = copy.deepcopy(fn(name)); num(n); n['x'] = x; n['y'] = 0; x += n['width'] + 80; roots.append(n)
    json.dump({'version': '0.8.2', 'name': '发品单', 'children': roots}, open(OP, 'w', encoding='utf-8'), ensure_ascii=False)
    print('nodes', ids)
    if 'export' not in sys.argv: return
    tmp = os.path.join(tempfile.mkdtemp(), 'sheet.op'); shutil.copy(OP, tmp)  # 服务只开副本，原文件不会被改写
    run = lambda *a: subprocess.run(['op', *a], capture_output=True, text=True)
    r = run('start', '--headless', '--file', tmp); time.sleep(3)
    try:
        for n in roots:
            dst = os.path.join(OUT, n['name'] + '.png'); r = run('export', '--item', n['id'], '--output', dst)
            if r.returncode or os.path.getsize(dst) < 8000: sys.exit(f"导出失败 {n['name']}：{r.stderr[:300]}")
            print(n['name'], os.path.getsize(dst))
    finally:
        run('stop')


main()
