"""用法：先打开编辑器（OPENPENCIL_DESKTOP_BIN=… op start --file ../工资管理.op），再在本目录运行 python3 build.py。
照 30-业务凭证/生成脚本-收付款/build.py，复用那里的 _kit.js、凭证原型.js 的组件与 fixfill、checkop：清空画布 → 拼接 _kit.js 与 凭证原型.js 并生成 → 还原颜色 → 导出 PNG → 保存 → 校验。
任何一步失败都停下，不删旧图；导出全部成功后才替换目录里的图。"""
import json, os, subprocess, sys, time, shutil

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.dirname(HERE)
OP = os.path.join(D, '工资管理.op')
BASE = os.path.dirname(os.path.dirname(D))
KIT = os.path.join(BASE, '30-业务凭证', '生成脚本-收付款')
TMP = os.path.join(HERE, 'export-tmp')
NAMES = {'G1': 'G1-工资表列表-浅色-1440', 'G2': 'G2-工资表草稿-浅色-1440', 'G2d': 'G2d-工资表草稿-深色-1440', 'G3': 'G3-修改单人工资-浅色', 'G3b': 'G3b-绩效未达标-浅色', 'G4': 'G4-结薪确认-浅色', 'G4b': 'G4b-结薪拦截重复登记-浅色', 'G5': 'G5-部分发放-浅色-1440', 'G6': 'G6-登记发放-浅色', 'G7': 'G7-导出-浅色', 'G8': 'G8-个人工资条版式', 'G9': 'G9-薪资档案-浅色-1440', 'G10': 'G10-职级与提成-浅色-1440', 'G11': 'G11-修改员工-浅色', 'G12': 'G12-提成详情-浅色', 'G12b': 'G12b-提成详情手工改过-浅色', 'G13': 'G13-按人设目标-浅色'}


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
        sys.exit('OpenPencil 没有连上：先用 op start --file ../工资管理.op 打开')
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
