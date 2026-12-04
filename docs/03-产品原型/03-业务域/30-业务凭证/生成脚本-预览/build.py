"""用法：先打开编辑器（OPENPENCIL_DESKTOP_BIN=… op start --file ../业务凭证-预览.op），再在本目录运行 python3 build.py。
照 ../生成脚本-收付款/build.py，复用那里的 _kit.js、凭证原型.js 的组件与 fixfill、checkop：清空画布 → 拼接 _kit.js 与 凭证原型.js 并生成 → 还原颜色 → 导出 PNG → 保存 → 校验 → 停止。
任何一步失败都停下，不删旧图；导出全部成功后才替换目录里的图。"""
import json, os, subprocess, sys, time, shutil

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.dirname(HERE)
OP = os.path.join(D, '业务凭证-预览.op')
KIT = os.path.join(os.path.dirname(HERE), '生成脚本-收付款')
TMP = os.path.join(HERE, 'export-tmp')
NAMES = {'V11': 'V11-业务凭证-含未结账月份-浅色-1440', 'V12': 'V12-未结账预览-有问题-浅色-1440', 'V12b': 'V12b-未结账预览-没有问题-浅色-1440', 'V12d': 'V12d-未结账预览-有问题-深色-1440'}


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
        sys.exit('OpenPencil 没有连上：先用 op start --file ../业务凭证-预览.op 打开')
    for n in roots():
        op('delete', n['id'])
    src = os.path.join(HERE, '_all.js')
    with open(src, 'w', encoding='utf-8') as f:
        f.write(open(os.path.join(KIT, '_kit.js'), encoding='utf-8').read() + '\n')
        base = open(os.path.join(KIT, '凭证原型.js'), encoding='utf-8').read()
        f.write(base[:base.index('monthList(LIGHT')] + '\n')
        f.write(open(os.path.join(HERE, '预览原型.js'), encoding='utf-8').read() + '\n')
    op('design', '@_all.js')
    os.remove(src)
    for _ in range(5):
        out = subprocess.run([sys.executable, os.path.join(KIT, 'fixfill.py')], check=True, cwd=HERE, capture_output=True, text=True, encoding='utf-8').stdout
        print(out.strip())
        if out.strip() == 'fixed 0':
            break
    plan = []
    for n in roots():
        key = n['name'].split(' ')[0][:4].rstrip('未')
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
