#!/usr/bin/env python3
"""
本地开发用的 AI 编排服务 stub —— 不是真正的 AI 编排服务实现，只用于让
zhul-erp-backend 能够本地联调"提交任务 -> 异步 webhook 回调"这条链路。

对应 openspec/changes/archive/2026-10-03-add-inquiry-management/design.md 决策3的通用契约：
  POST /skills/{skill_id}/run
    body: {"input": {...}, "callback_url": "http://.../api/v1/ai-tasks/{id}/callback"}
    -> 202 {"job_id": "..."}
  几秒后:
  POST {callback_url}
    header: X-AI-Callback-Token: <与 zhul-erp-backend 配置一致的共享密钥>
    body: {"status": "success", "output": {...}, "error": null}

只依赖 Python 标准库，不需要额外安装依赖。
"""
import hmac
import json
import os
import threading
import time
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, HTTPServer

PORT = int(os.environ.get("AI_STUB_PORT", "8899"))
CALLBACK_TOKEN = os.environ.get("AI_TASK_CALLBACK_TOKEN", "zhul-erp-ai-callback-secret")
CALLBACK_DELAY_SECONDS = float(os.environ.get("AI_STUB_DELAY_SECONDS", "3"))
# 设为 1 时 /status 报告两家订阅都已登录，用于本地走查「平台订阅」模式的租户
SUBSCRIPTION_LOGGED_IN = os.environ.get("AI_STUB_LOGGED_IN") == "1"

# 示例拆单结果，对应本次 UI 原型"客户询盘详情-待确认拆单预览"页展示的数据结构：
# 按品牌+一级品类分组，每组含若干型号明细，每个型号带细分品类编码 categoryCode（取自品类表）；
# 置信度枚举与 inquiry-parser skill 原定义一致
# （1=确认 2=已纠正 3=待核实 4=未识别）。
SAMPLE_OUTPUT = {
    "groups": [
        {
            "brand": "Siemens",
            "category": "PLC 与控制器",
            "inquiryTemplate": "您好，我们有一批 Siemens PLC 型号需要询价：\n1) 6ES7214-1AG40-0XB0 x25pcs\n2) 6ED1052-1MD00-0BA6 x8pcs\n麻烦协助报价，注明含税单价、货期及付款方式，谢谢！",
            "emailTemplateCn": "尊敬的供应商，\n\n您好！我司现就以下 Siemens PLC 型号进行询价：\n1) 6ES7214-1AG40-0XB0，数量 25pcs\n2) 6ED1052-1MD00-0BA6，数量 8pcs\n\n烦请提供最优报价、交货周期及付款条件（FOB上海），谢谢配合！\n\n此致\n敬礼",
            "emailTemplateEn": "Dear Sir/Madam,\n\nRe: Inquiry for Siemens PLC — 6ES7214-1AG40-0XB0 x25pcs, 6ED1052-1MD00-0BA6 x8pcs.\nPlease kindly quote your best price, lead time and payment terms (FOB Shanghai).\n\nBest regards",
            "items": [
                {
                    "categoryCode": "plc_cpu",
                    "originalModel": "6ES7214-1AG40-0XB0",
                    "confirmedModel": "6ES7214-1AG40-0XB0",
                    "confidence": 1,
                    "correctionNote": "",
                    "description": "S7-1200 CPU 1214C，24VDC，14DI/10DO",
                    "descriptionEn": "Siemens S7-1200 CPU 1214C, 24VDC, 14DI/10DO",
                    "quantity": 20,
                    "unit": "台",
                },
                {
                    "categoryCode": "plc_cpu",
                    "originalModel": "6ES7214-1AG400XB0",
                    "confirmedModel": "6ES7214-1AG40-0XB0",
                    "confidence": 2,
                    "correctionNote": "同上型号，客户原文缺少连字符",
                    "description": "S7-1200 CPU 1214C，24VDC，14DI/10DO",
                    "descriptionEn": "Siemens S7-1200 CPU 1214C, 24VDC, 14DI/10DO",
                    "quantity": 5,
                    "unit": "台",
                },
                {
                    "categoryCode": "plc_cpu",
                    "originalModel": "6ED1052-1MD00-0BA6",
                    "confirmedModel": "6ED1052-1MD00-0BA6",
                    "confidence": 1,
                    "correctionNote": "",
                    "description": "LOGO! 12/24RCE 逻辑控制模块",
                    "descriptionEn": "Siemens LOGO! 12/24RCE logic module",
                    "quantity": 8,
                    "unit": "台",
                },
            ],
        },
        {
            "brand": "Schneider",
            "category": "变频器与驱动",
            "inquiryTemplate": "您好，我们有一批 Schneider 变频器型号需要询价：\n1) ATV320U15N4C x10pcs\n麻烦协助报价，注明含税单价、货期及付款方式，谢谢！",
            "emailTemplateCn": "尊敬的供应商，\n\n您好！我司现就以下 Schneider 变频器型号进行询价：\n1) ATV320U15N4C，数量 10pcs\n\n烦请提供最优报价、交货周期及付款条件（FOB上海），谢谢配合！\n\n此致\n敬礼",
            "emailTemplateEn": "Dear Sir/Madam,\n\nRe: Inquiry for Schneider ATV320U15N4C x10pcs.\nPlease kindly quote your best price and lead time.\n\nBest regards",
            "items": [
                {
                    "categoryCode": "vfd",
                    "originalModel": "ATV320U15N4C",
                    "confirmedModel": "ATV320U15N4C",
                    "confidence": 1,
                    "correctionNote": "",
                    "description": "Altivar 320，1.5kW，三相380-480V",
                    "descriptionEn": "Schneider Altivar 320 drive, 1.5kW, 3-phase 380-480V",
                    "quantity": 10,
                    "unit": "台",
                },
                {
                    "categoryCode": "vfd",
                    "originalModel": "ATV310HU75N4E",
                    "confirmedModel": "",
                    "confidence": 4,
                    "correctionNote": "",
                    "description": "联网搜索无匹配结果，需人工核实型号",
                    "descriptionEn": "",
                    "quantity": 3,
                    "unit": "台",
                },
            ],
        },
        {
            "brand": "未识别品牌",
            "category": "传感器",
            "inquiryTemplate": "该组含待核实型号，暂不生成询价话术，建议先核实型号后再联系供应商。",
            "emailTemplateCn": "",
            "emailTemplateEn": "",
            "items": [
                {
                    "categoryCode": "photoelectric_sensor",
                    "originalModel": "光电传感器 E3F-DS30",
                    "confirmedModel": "E3F-DS30C4",
                    "confidence": 3,
                    "correctionNote": "",
                    "description": "疑似 Autonics 光电传感器，型号后缀待核实",
                    "descriptionEn": "Autonics photoelectric sensor",
                    "quantity": 15,
                    "unit": "个",
                },
            ],
        },
    ]
}


def translate_output(payload: dict) -> dict:
    """translate-item-descriptions 的假结果：原文前加「EN: 」，只用于联调"""
    items = (payload.get("input") or {}).get("items") or []
    return {"items": [{"key": i.get("key"), "text": "EN: " + (i.get("text") or "")} for i in items]}


def name_output(payload: dict) -> dict:
    """translate-contact-names、translate-company-names 的假结果：原文前加「中文：」，只用于联调"""
    items = (payload.get("input") or {}).get("items") or []
    return {"items": [{"key": i.get("key"), "text": "中文：" + (i.get("text") or "")} for i in items]}


def candidate_output(payload: dict) -> dict:
    """candidate-classify 的假结果，只用于联调：品类给清单里的第一个细分品类；
    品牌按型号前缀猜（6ES7 → Siemens，FX/MR- → Mitsubishi），其余给一个品牌库里没有的名称"""
    data = payload.get("input") or {}
    items = data.get("items") or []
    if data.get("mode") == "brand":
        def guess(model: str) -> str:
            m = (model or "").upper()
            if m.startswith("6ES7"):
                return "Siemens"
            if m.startswith(("FX", "MR-")):
                return "Mitsubishi"
            return "Stub Brand"
        return {"items": [{"key": i.get("key"), "categoryId": 0, "brand": guess(i.get("model"))} for i in items]}
    cats = data.get("categories") or []
    pick = next((c for c in cats if " / " in str(c.get("name"))), cats[0] if cats else {"id": 0})
    return {"items": [{"key": i.get("key"), "categoryId": pick.get("id") or 0, "brand": ""} for i in items]}


def unlinked_output(payload: dict) -> dict:
    """unlinked-model-parse 的假结果，只用于联调：含「运费」「freight」的判为费用；6ES7 开头的补成 Siemens 规范写法；其余看不出"""
    out = []
    for i in (payload.get("input") or {}).get("items") or []:
        model = str(i.get("model") or "")
        low = model.lower()
        if "运费" in model or "freight" in low:
            out.append({"key": i.get("key"), "kind": "fee", "brand": "", "model": ""})
        elif low.replace(" ", "").startswith("6es7"):
            out.append({"key": i.get("key"), "kind": "model", "brand": "Siemens", "model": model.upper().replace(" ", "")})
        else:
            out.append({"key": i.get("key"), "kind": "unknown", "brand": "", "model": ""})
    return {"items": out}


def refine_output(payload: dict) -> dict:
    """product-category-refine 的假结果，只用于联调：型号以 6ES7 开头的给清单里第一个细分品类，
    型号含 UNKNOWN 的判断不出（0），其余给清单里第二个（没有则第一个）"""
    data = payload.get("input") or {}
    cats = data.get("categories") or []
    first = cats[0].get("id") if cats else 0
    second = cats[1].get("id") if len(cats) > 1 else first

    def pick(model: str) -> int:
        m = (model or "").upper()
        if "UNKNOWN" in m:
            return 0
        return first if m.startswith("6ES7") else second
    return {"items": [{"key": i.get("key"), "categoryId": pick(i.get("model")), "brand": ""} for i in data.get("items") or []]}


def send_callback(callback_url: str, output=None):
    time.sleep(CALLBACK_DELAY_SECONDS)
    body = json.dumps({"status": "success", "output": output or SAMPLE_OUTPUT, "error": None}).encode("utf-8")
    req = urllib.request.Request(
        callback_url,
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-AI-Callback-Token": CALLBACK_TOKEN,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            print(f"[ai-orchestrator-stub] callback -> {callback_url} status={resp.status}")
    except Exception as e:
        print(f"[ai-orchestrator-stub] callback FAILED -> {callback_url}: {e}")


def listing_output(payload):
    """发品属性：每个属性取第一个选项，依据取第一条规格；能参考类似产品的，一半用类似产品、一半不填（由后端填 Other）"""
    def fields(p):
        out, similar = [], p.get("similar") or []
        for i, f in enumerate(p["fields"]):
            if f.get("ownOnly", True) or not similar:
                specs = p["specs"]
            else:
                specs = similar[0]["specs"] if i % 2 == 0 else []
            if specs:
                out.append({"key": f["key"], "options": f["options"][:1], "specIds": [specs[0]["id"]]})
        return out
    return {"items": [{"taskId": p["taskId"], "fields": fields(p)} for p in (payload.get("input") or {}).get("products") or []]}


class Handler(BaseHTTPRequestHandler):
    def _authorized(self) -> bool:
        """与真实服务一致：所有接口校验共享令牌"""
        token = self.headers.get("X-AI-Callback-Token") or ""
        if hmac.compare_digest(token.encode("utf-8"), CALLBACK_TOKEN.encode("utf-8")):
            return True
        self._send_json(401, {"error": "unauthorized"})
        return False

    def _send_json(self, status, body):
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if not self._authorized():
            return
        if self.path != "/status":
            self._send_json(404, {"error": "not found"})
            return
        logged_in = {"logged_in": SUBSCRIPTION_LOGGED_IN}
        self._send_json(200, {"codex": logged_in, "claude": logged_in})

    def do_POST(self):
        if not self._authorized():
            return
        if self.path == "/test":
            self._send_json(200, {"ok": True, "items": [{"name": "假数据模式", "ok": True, "message": "未调用任何服务商"}]})
            return
        if self.path == "/models":
            self._send_json(200, {"models": [], "source": "defaults", "error": None})
            return
        if not self.path.startswith("/skills/") or not self.path.endswith("/run"):
            self.send_response(404)
            self.end_headers()
            return

        length = int(self.headers.get("Content-Length", 0))
        raw = self.rfile.read(length) if length else b"{}"
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            payload = {}

        callback_url = payload.get("callback_url")
        job_id = str(uuid.uuid4())
        print(f"[ai-orchestrator-stub] received {self.path}, will callback {callback_url} in {CALLBACK_DELAY_SECONDS}s (job_id={job_id})")

        self.send_response(202)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps({"job_id": job_id}).encode("utf-8"))

        if callback_url:
            output = None
            if self.path == "/skills/translate-item-descriptions/run":
                output = translate_output(payload)
            elif self.path in ("/skills/translate-contact-names/run", "/skills/translate-company-names/run"):
                output = name_output(payload)
            elif self.path == "/skills/candidate-classify/run":
                output = candidate_output(payload)
            elif self.path == "/skills/product-category-refine/run":
                output = refine_output(payload)
            elif self.path == "/skills/unlinked-model-parse/run":
                output = unlinked_output(payload)
            elif self.path == "/skills/listing-attributes/run":
                output = listing_output(payload)
            threading.Thread(target=send_callback, args=(callback_url, output), daemon=True).start()

    def log_message(self, format, *args):
        print(f"[ai-orchestrator-stub] {self.address_string()} - {format % args}")


if __name__ == "__main__":
    server = HTTPServer(("0.0.0.0", PORT), Handler)
    print(f"[ai-orchestrator-stub] listening on :{PORT}, callback token={'*' * len(CALLBACK_TOKEN)} (len={len(CALLBACK_TOKEN)}), delay={CALLBACK_DELAY_SECONDS}s")
    server.serve_forever()
