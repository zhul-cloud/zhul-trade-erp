"""用法：先打开编辑器（OPENPENCIL_DESKTOP_BIN=… op start --file ../暂不采购与分批下单.op），再在本目录运行 python3 build.py。
照 30-业务凭证/生成脚本-收付款/build.py，复用那里的 _kit.js、凭证原型.js 的组件与 fixfill、checkop：清空画布 → 拼接 _kit.js 与 凭证原型.js 并生成 → 还原颜色 → 导出 PNG → 保存 → 校验。
任何一步失败都停下，不删旧图；导出全部成功后才替换目录里的图。"""
import json, os, subprocess, sys, time, shutil

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.dirname(HERE)
OP = os.path.join(D, '暂不采购与分批下单.op')
BASE = os.path.dirname(os.path.dirname(D))
KIT = os.path.join(BASE, '30-业务凭证', '生成脚本-收付款')
TMP = os.path.join(HERE, 'export-tmp')
NAMES = {'H1': 'H1-转成订单选暂不采购-浅色', 'H1b': 'H1b-转成订单选先采购后收款-浅色', 'H2': 'H2-销售订单详情暂不采购-浅色-1440', 'H2d': 'H2d-销售订单详情暂不采购-深色-1440', 'H3': 'H3-通知采购-浅色', 'H4': 'H4-销售订单列表-浅色-1440', 'H5': 'H5-手动创建订单-浅色', 'H6': 'H6-结薪确认-浅色', 'B1': 'B1-草稿采购订单勾选型号-浅色-1440', 'B1d': 'B1d-草稿采购订单勾选型号-深色-1440', 'B2': 'B2-先下这些-浅色'}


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
        sys.exit('OpenPencil 没有连上：先用 op start --file ../暂不采购与分批下单.op 打开')
    for n in roots():
        op('delete', n['id'])
    src = os.path.join(HERE, '_all.js')
    with open(src, 'w', encoding='utf-8') as f:
        f.write(open(os.path.join(KIT, '_kit.js'), encoding='utf-8').read() + '\n')
        base = open(os.path.join(KIT, '凭证原型.js'), encoding='utf-8').read()
        f.write(base[:base.index('monthList(LIGHT')].replace("['', '费用管理']", "['', '费用管理'], ['', '工资管理']") + '\n')
        fund = open(os.path.join(BASE, '37-资金账户', '生成脚本', '原型.js'), encoding='utf-8').read()
        f.write(fund[:fund.index('// ———— A1')] + '\n')
        fx = open(os.path.join(BASE, '40-汇兑差异与成本调整确认', '生成脚本', '原型.js'), encoding='utf-8').read()
        f.write(fx[:fx.index('// ———— H1')] + '\n')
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
    # 不调用 op stop：它可能关掉用户自己开着的编辑器；自己起的服务按进程号结束
    subprocess.run([sys.executable, os.path.join(KIT, 'checkop.py'), OP], check=True, cwd=HERE)
    print('done', len(plan), 'frames')


main()
