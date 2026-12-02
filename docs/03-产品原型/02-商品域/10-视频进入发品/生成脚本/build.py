"""用法：在本目录运行 python3 build.py。照 界面改造/生成脚本/build.py：清空画布 → 跑生成脚本 → 还原颜色 → 导出 PNG → 保存 → 校验 → 停止。
任何一步失败都停下，不删旧图；导出全部成功后才替换目录里的图。"""
import json, os, subprocess, sys, time, shutil

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.dirname(HERE)
OP = os.path.join(D, '视频进入发品.op')
TMP = os.path.join(HERE, 'export-tmp')
SCRIPTS = ['视频进入发品.js']
NAMES = {'F1 ': 'F1-发品任务-全部-发品方式列-浅色-1440', 'F2 ': 'F2-发品任务-资料待补-实拍发品-深色-1440',
         'F3 ': 'F3-筛选-状态与发品方式-浅色', 'F4 ': 'F4-发品详情-独立站-资料待补-浅色', 'F4d': 'F4d-发品详情-独立站-资料待补-深色',
         'F5 ': 'F5-资料待补-四种状态-浅色', 'F6 ': 'F6-批量发布预览-资料待补为阻断项-浅色'}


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
    # 桌面版连上后 op status 仍可能报 running:false，以能否读画布为准
    r = subprocess.run(['op', 'get', '--depth', '0'], capture_output=True, text=True, encoding='utf-8', cwd=HERE)
    return r.returncode == 0 and r.stdout.lstrip().startswith('{')


def main():
    # 先手动打开编辑器：OPENPENCIL_DESKTOP_BIN=… op start --file 视频进入发品.op（无界面模式在本机起不来）
    if not connected():
        sys.exit('OpenPencil 没有连上：先用 op start --file 打开 视频进入发品.op')
    for n in roots():
        op('delete', n['id'])
    for s in SCRIPTS:
        op('design', '@' + s)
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
        # 无界面模式偶尔导出空图（几 KB 以下）
        if os.path.getsize(out) < 5000:
            sys.exit('导出为空：' + f)
    for f in os.listdir(D):
        if f.endswith('.png') and f.startswith('F'):
            os.remove(os.path.join(D, f))
    for f in os.listdir(TMP):
        shutil.move(os.path.join(TMP, f), os.path.join(D, f))
    shutil.rmtree(TMP)
    op('save', OP)
    op('stop')
    subprocess.run([sys.executable, 'checkop.py', OP], check=True, cwd=HERE)
    print('done', len(plan), 'frames')


main()
