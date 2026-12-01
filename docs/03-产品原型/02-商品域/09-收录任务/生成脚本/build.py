"""用法：在本目录运行 python3 build.py。照 界面改造/生成脚本/build.py：清空画布 → 跑生成脚本 → 还原颜色 → 导出 PNG → 保存 → 校验 → 停止。
任何一步失败都停下，不删旧图；导出全部成功后才替换目录里的图。"""
import json, os, subprocess, sys, time, shutil

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.dirname(HERE)
OP = os.path.join(D, '收录任务.op')
TMP = os.path.join(HERE, 'export-tmp')
SCRIPTS = ['收录任务.js']
NAMES = {'R1 ': 'R1-收录任务-Google待提交-浅色-1440', 'R2 ': 'R2-收录任务-Google待提交-深色-1440',
         'R3 ': 'R3-收录任务-待确认收录-浅色-1366', 'R4 ': 'R4-行操作与权限-浅色',
         'R5 ': 'R5-站点管理-收录设置-浅色', 'R5d': 'R5d-站点管理-收录设置-自动查询出错-深色',
         'R6a': 'R6a-导入追踪表-选择文件-浅色', 'R6 ': 'R6-导入追踪表-预览-浅色',
         'R7 ': 'R7-发品详情-上线链接收录情况-浅色'}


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
    # 先手动打开编辑器：OPENPENCIL_DESKTOP_BIN=… op start --file 收录任务.op（无界面模式在本机起不来）
    if not connected():
        sys.exit('OpenPencil 没有连上：先用 op start --file 打开 收录任务.op')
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
        if f.endswith('.png') and f.startswith('R'):
            os.remove(os.path.join(D, f))
    for f in os.listdir(TMP):
        shutil.move(os.path.join(TMP, f), os.path.join(D, f))
    shutil.rmtree(TMP)
    op('save', OP)
    op('stop')
    subprocess.run([sys.executable, 'checkop.py', OP], check=True, cwd=HERE)
    print('done', len(plan), 'frames')


main()
