import json, subprocess, time
# 生成后部分文字、图标会丢颜色：节点名记着应有的颜色（fill=#xxxxxx），逐个改回。
# 一次读整张画布在无界面模式下输出会被截断，所以按画板逐个读；读失败（连接抖动）时重试。


def get(*args):
    for i in range(12):
        out = subprocess.run(['op', 'get', *args], capture_output=True, text=True, encoding='utf-8').stdout
        try:
            return json.loads(out, strict=False)
        except ValueError:
            if i == 11:
                raise
            time.sleep(5)


todo = []


def walk(n):
    nm = n.get('name') or ''
    if n.get('type') in ('text', 'icon_font') and nm.startswith('fill='):
        want = nm[5:]; f = n.get('fill') or []
        if not f or f[0].get('color', '').upper() != want.upper():
            todo.append((n['id'], want))
    ch = n.get('children')
    if isinstance(ch, list):
        for c in ch:
            walk(c)


for root in get('--depth', '0')['nodes']:
    for n in get('--id', root['id'], '--depth', '30')['nodes']:
        walk(n)
for nid, c in todo:
    subprocess.run(['op', 'update_node', f'node_id={nid}', 'data=' + json.dumps({'fill': [{'type': 'solid', 'color': c}]})], capture_output=True)
print('fixed', len(todo))
