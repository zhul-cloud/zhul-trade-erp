"""用法：先打开编辑器（OPENPENCIL_DESKTOP_BIN=… op start --file ../业务凭证-收付款.op），再在本目录运行 python3 build.py。
照 11-拍摄进入视频任务/生成脚本/build.py：清空画布 → 拼接 _kit.js 与 凭证原型.js 并生成 → 还原颜色 → 导出 PNG → 保存 → 校验 → 停止。
任何一步失败都停下，不删旧图；导出全部成功后才替换目录里的图。"""
import json, os, subprocess, sys, time, shutil

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.dirname(HERE)
OP = os.path.join(D, '业务凭证-收付款.op')
TMP = os.path.join(HERE, 'export-tmp')
NAMES = {'V6 ': 'V6-业务凭证-月份列表-浅色-1440', 'V7 ': 'V7-月份详情-收付款凭证-浅色-1440', 'V7d': 'V7d-月份详情-收付款凭证-深色-1440', 'V7b': 'V7b-核对不相符-浅色',
         'V8 ': 'V8-科目设置-业务科目-浅色', 'V8b': 'V8b-科目设置-公司账户-浅色', 'V8c': 'V8c-科目设置-客户往来单位-浅色',
         'V9 ': 'V9-导出确认-浅色', 'V9b': 'V9b-导出被拦-缺科目-浅色', 'V10': 'V10-退款-退款账户-浅色'}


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
        sys.exit('OpenPencil 没有连上：先用 op start --file ../业务凭证-收付款.op 打开')
    for n in roots():
        op('delete', n['id'])
    src = os.path.join(HERE, '_all.js')
    with open(src, 'w', encoding='utf-8') as f:
        for part in ('_kit.js', '凭证原型.js'):
            f.write(open(os.path.join(HERE, part), encoding='utf-8').read() + '\n')
    op('design', '@_all.js')
    os.remove(src)
    for _ in range(5):
        out = subprocess.run([sys.executable, 'fixfill.py'], check=True, cwd=HERE, capture_output=True, text=True, encoding='utf-8').stdout
        print(out.strip())
        if out.strip() == 'fixed 0':
            break
    plan = []
    for n in roots():
        key = n['name'][:3]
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
    subprocess.run([sys.executable, 'checkop.py', OP], check=True, cwd=HERE)
    print('done', len(plan), 'frames')


main()
