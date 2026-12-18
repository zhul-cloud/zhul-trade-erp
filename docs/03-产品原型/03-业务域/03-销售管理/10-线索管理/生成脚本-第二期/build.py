"""用法：先打开编辑器（OPENPENCIL_DESKTOP_BIN=… op start --file ../线索第二期.op），再在本目录运行 python3 build.py。
照 37-资金账户/生成脚本/build.py：复用 30-业务凭证/生成脚本-收付款 的 _kit.js、凭证原型.js 组件与 fixfill、checkop。
清空画布 → 拼接并生成 → 还原颜色 → 导出 PNG → 保存 → 校验 → 停止。任何一步失败都停下；导出全部成功后才替换目录里的图。"""
import json, os, subprocess, sys, time, shutil

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.dirname(HERE)
OP = os.path.join(D, '线索第二期.op')
KIT = os.path.join(os.path.dirname(os.path.dirname(D)), '30-业务凭证', '生成脚本-收付款')
TMP = os.path.join(HERE, 'export-tmp')
NAMES = {
    'R1': 'R1-收信设置-收件规则-浅色', 'R2': 'R2-收信设置-收件规则-深色', 'R3': 'R3-添加收件规则-浅色',
    'R4': 'R4-从线索设为固定询盘来源-浅色', 'R5': 'R5-线索详情-中文总结与原邮件-浅色', 'R6': 'R6-线索详情-中文总结与原邮件-深色',
    'R7': 'R7-线索详情-更多里的加规则入口-浅色', 'R8': 'R8-看中文-翻译中与失败-浅色', 'R9': 'R9-忽略弹窗-以后不收-浅色', 'R10': 'R10-点邮件链接-确认真实网址-浅色', 'R11': 'R11-原邮件-加载失败与未验证-浅色',
}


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
        sys.exit('OpenPencil 没有连上：先用 op start --file ../线索第二期.op 打开')
    for n in roots():
        op('delete', n['id'])
    src = os.path.join(HERE, '_all.js')
    with open(src, 'w', encoding='utf-8') as f:
        f.write(open(os.path.join(KIT, '_kit.js'), encoding='utf-8').read() + '\n')
        base = open(os.path.join(KIT, '凭证原型.js'), encoding='utf-8').read()
        f.write(base[:base.index('monthList(LIGHT')] + '\n')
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
