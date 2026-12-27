"""用法：先打开编辑器（OPENPENCIL_DESKTOP_BIN=… op start --file ../业务员的一天.op），再在本目录运行 python3 build.py。
照 12-每日复盘/生成脚本/build.py：另外复用它的组件，以及 30-业务凭证/生成脚本-收付款 的 _kit.js、凭证原型.js、线索第二期原型.js 组件与 fixfill、checkop。
清空画布 → 拼接并生成 → 还原颜色 → 导出 PNG → 保存 → 校验 → 停止。任何一步失败都停下；导出全部成功后才替换目录里的图。"""
import json, os, subprocess, sys, time, shutil

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.dirname(HERE)
OP = os.path.join(D, '业务员的一天.op')
KIT = os.path.join(os.path.dirname(os.path.dirname(D)), '30-业务凭证', '生成脚本-收付款')
TMP = os.path.join(HERE, 'export-tmp')
NAMES = {
    'S1': 'S1-今日待办-今天重点-浅色',
    'S2': 'S2-今日待办-今天重点-深色',
    'S3': 'S3-聊完的结果页-浅色',
    'S4': 'S4-聊完的结果页-点评先给负责人-浅色',
    'S5': 'S5-今天重点的各种状态-浅色',
    'S6': 'S6-电话沟通与今天不联系-浅色',
    'S7': 'S7-每日复盘-负责人-浅色',
    'S8': 'S8-每日复盘-业务员-浅色',
    'S9': 'S9-复盘设置-浅色',
    'S10': 'S10-团队视图-浅色',
}

NAV = "  const nav = [['layout-dashboard', '工作台', 'top'], ['briefcase', '销售管理', 'open'], ['', '客户跟进'], ['', '每日复盘'], ['', '线索管理'], ['', '商机管理'], ['', '客户管理'], ['', '询盘管理'], ['', '报价管理'], ['', '形式发票'], ['', '销售订单'], ['shopping-cart', '采购管理', 'grp'], ['warehouse', '仓库管理', 'grp'], ['wallet', '财务管理', 'grp'], ['settings', '系统管理', 'grp']];"


def op(*args, retries=4):
    for i in range(retries):
        r = subprocess.run(['op', *args], capture_output=True, text=True, encoding='utf-8', cwd=HERE)
        if r.returncode == 0:
            return r.stdout
        time.sleep(2)
    sys.exit(f'op {args[0]} 失败：{r.stderr.strip()[:300]}')


def roots():
    return json.loads(op('get', '--depth', '0'))['nodes']


def connected():
    r = subprocess.run(['op', 'get', '--depth', '0'], capture_output=True, text=True, encoding='utf-8', cwd=HERE)
    return r.returncode == 0 and r.stdout.lstrip().startswith('{')


def main():
    if not connected():
        sys.exit('OpenPencil 没有连上：先用 op start --file ../业务员的一天.op 打开')
    for n in roots():
        op('delete', n['id'])
    src = os.path.join(HERE, '_all.js')
    with open(src, 'w', encoding='utf-8') as f:
        f.write(open(os.path.join(KIT, '_kit.js'), encoding='utf-8').read() + '\n')
        base = open(os.path.join(KIT, '凭证原型.js'), encoding='utf-8').read()
        base = base[:base.index('monthList(LIGHT')]
        f.write(base + '\n')
        # 外壳同 fshell，只换成销售管理的菜单
        sh = base[base.index('function fshell('):base.index('// ———— 表格')]
        a = sh.index('  const nav = ['); b = sh.index('\n', a)
        f.write('let WHO = "张";\n' + sh[:a].replace('function fshell(', 'function sshell(') + NAV + sh[b:].replace("tx(av, '林'", 'tx(av, WHO') + '\n')
        p2 = open(os.path.join(os.path.dirname(D), '10-线索管理', '生成脚本-第二期', '原型.js'), encoding='utf-8').read()
        f.write(p2[:p2.index("settings(LIGHT, 'R1")] + '\n')
        h = open(os.path.join(os.path.dirname(D), '11-聊天上传', '生成脚本', '原型.js'), encoding='utf-8').read()
        f.write(h[:h.index('// ———— 截图缩影')] + '\n')
        r = open(os.path.join(os.path.dirname(D), '12-每日复盘', '生成脚本', '原型.js'), encoding='utf-8').read()
        f.write(r[:r.index("states(LIGHT, 'F6")] + '\n')
        f.write(open(os.path.join(HERE, '原型.js'), encoding='utf-8').read() + '\n')
    op('design', '@_all.js')
    os.remove(src)
    for _ in range(5):
        out = subprocess.run([sys.executable, os.path.join(KIT, 'fixfill.py')], check=True, cwd=HERE, capture_output=True, text=True, encoding='utf-8').stdout
        print(out.strip())
        if out.strip() == 'fixed 0':
            break
    plan = []
    for n in roots():
        key = n['name'].split(' ')[0]
        if key not in NAMES:
            sys.exit(f'未知画板：{n["name"]}')
        plan.append((n['id'], NAMES[key]))
    if len(plan) != len(NAMES):
        sys.exit(f'画板数量不对：{len(plan)} / {len(NAMES)}')
    shutil.rmtree(TMP, ignore_errors=True)
    os.makedirs(TMP)
    for nid, f in plan:
        out = os.path.join(TMP, f + '.png')
        op('export', '--item', nid, '--output', out)
        if os.path.getsize(out) < 5000:
            sys.exit('导出为空：' + f)
    for f in os.listdir(TMP):
        shutil.move(os.path.join(TMP, f), os.path.join(D, f))
    shutil.rmtree(TMP)
    op('save', OP)
    op('stop')
    subprocess.run([sys.executable, os.path.join(KIT, 'checkop.py'), OP], check=True, cwd=HERE)
    print('done', len(plan), 'frames')


main()
