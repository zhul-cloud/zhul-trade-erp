"""用法：先打开编辑器（OPENPENCIL_DESKTOP_BIN=… op start --file ../聊天上传.op），再在本目录运行 python3 build.py。
照 10-线索管理/生成脚本-自动处理/build.py：复用 30-业务凭证/生成脚本-收付款 的 _kit.js、凭证原型.js、线索第二期原型.js 组件与 fixfill、checkop。
清空画布 → 拼接并生成 → 还原颜色 → 导出 PNG → 保存 → 校验 → 停止。任何一步失败都停下；导出全部成功后才替换目录里的图。"""
import json, os, subprocess, sys, time, shutil

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.dirname(HERE)
OP = os.path.join(D, '聊天上传.op')
KIT = os.path.join(os.path.dirname(os.path.dirname(D)), '30-业务凭证', '生成脚本-收付款')
TMP = os.path.join(HERE, 'export-tmp')
NAMES = {
    'H1': 'H1-上传聊天-截图-浅色',
    'H2': 'H2-上传聊天-导出文件-浅色',
    'H3': 'H3-上传与识别的各种状态-浅色',
    'H4': 'H4-核对聊天-浅色',
    'H5': 'H5-核对聊天-深色',
    'H6': 'H6-核对时的提醒与修改-浅色',
    'H7': 'H7-保存后带出记一次跟进-浅色',
    'H8': 'H8-客户详情-聊天记录-浅色',
    'H9': 'H9-客户详情-聊天记录-深色',
    'H10': 'H10-入口与撤销-浅色',
    'H11': 'H11-团队视图-待补聊天-浅色',
    'H12': 'H12-上传聊天-阿里国际站文件-浅色',
    'H13': 'H13-今日待办-自己的待补聊天-浅色',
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
        sys.exit('OpenPencil 没有连上：先用 op start --file ../聊天上传.op 打开')
    for n in roots():
        op('delete', n['id'])
    src = os.path.join(HERE, '_all.js')
    with open(src, 'w', encoding='utf-8') as f:
        f.write(open(os.path.join(KIT, '_kit.js'), encoding='utf-8').read() + '\n')
        base = open(os.path.join(KIT, '凭证原型.js'), encoding='utf-8').read()
        f.write(base[:base.index('monthList(LIGHT')] + '\n')
        p2 = open(os.path.join(os.path.dirname(D), '10-线索管理', '生成脚本-第二期', '原型.js'), encoding='utf-8').read()
        f.write(p2[:p2.index("settings(LIGHT, 'R1")] + '\n')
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
