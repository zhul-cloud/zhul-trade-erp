"""独立站一句话规格（openspec spec-summary-ai）：不联网，只留输入的商品，含汉字的句子置空"""
import io
import json
import unittest
from unittest import mock

from test_server import TOKEN, FakeClaude, ai, load_server

INPUT = {"products": [
    {"productId": 11, "brand": "Siemens", "model": "6SL3210-1KE23-8AF1", "category": "变频器", "summaryZh": "G120C 18.5kW",
     "specs": [{"label": "额定功率", "value": "18.5 kW", "evidence": "官方确认"}]},
    {"productId": 12, "brand": "Siemens", "model": "1FK7062-2AK71-1QG0", "category": "伺服电机", "summaryZh": "", "specs": []},
    {"productId": 13, "brand": "Baumer", "model": "O500.RR-PV1Z.720", "category": "光电传感器", "summaryZh": "", "specs": []},
]}
RESULT = {"items": [
    {"productId": 11, "en": "  SINAMICS G120C compact inverter,\n 18.5 kW  ", "ru": "Преобразователь SINAMICS G120C, 18,5 кВт", "basis": "规格参数（官方）"},
    {"productId": 12, "en": "伺服电机 Siemens 1FK7 servo motor", "ru": "x" * 400, "basis": "资料没有参数"},
    {"productId": 11, "en": "duplicate", "ru": "duplicate", "basis": ""},
    {"productId": 99, "en": "not requested", "ru": "", "basis": ""},
]}


class SpecSummaryTest(unittest.TestCase):

    def setUp(self):
        FakeClaude.calls = []
        self.server = load_server()

    def test_no_web_and_cleans_result(self):
        FakeClaude.reply = json.dumps(RESULT)
        cfg = self.server.parse_ai_config(ai())
        with mock.patch.object(self.server.anthropic, "Anthropic", FakeClaude):
            result = self.server.call_spec_summary(cfg, INPUT)
        items = result["items"]
        self.assertEqual([i["productId"] for i in items], [11, 12, 13], "按输入逐个返回，不在输入里的丢掉，不重复")
        self.assertEqual(items[2]["en"], "", "AI 漏掉的商品给空句子")
        self.assertEqual(items[0]["en"], "SINAMICS G120C compact inverter, 18.5 kW", "去多余空白")
        self.assertEqual(items[1]["en"], "", "含汉字的句子置空")
        self.assertEqual(len(items[1]["ru"]), 300, "截到 300 字符")
        p = FakeClaude.calls[-1]["params"]
        self.assertFalse(p.get("tools"), "不联网")
        self.assertIn("1FK7062-2AK71-1QG0", p["messages"][0]["content"][-1]["text"])

    def test_process_rejects_bad_count(self):
        sent = []
        with mock.patch.object(self.server, "send_callback", lambda url, status, output=None, error=None:
                               sent.append((status, output, error))):
            self.server.process_spec_summary({"input": {"products": []}, "ai": ai()}, "http://cb")
            self.server.process_spec_summary({"input": {"products": [{"productId": i} for i in range(21)]}, "ai": ai()}, "http://cb")
        self.assertEqual([s[0] for s in sent], ["failed", "failed"])
        self.assertIn("1～20", sent[0][2])

    def test_dispatch(self):
        started = []

        class FakeThread:
            def __init__(self, target, args, daemon):
                started.append(target)

            def start(self):
                pass

        server = self.server
        handler = server.Handler.__new__(server.Handler)
        body = json.dumps({"ai": ai(), "callback_url": "http://cb", "input": INPUT}).encode()
        handler.rfile, handler.wfile = io.BytesIO(body), io.BytesIO()
        handler.headers = {"Content-Length": str(len(body)), "X-AI-Callback-Token": TOKEN}
        handler.path, handler.command = "/skills/spec-summary/run", "POST"
        handler.request_version, handler.requestline = "HTTP/1.1", "POST /skills/spec-summary/run HTTP/1.1"
        handler.close_connection = False
        with mock.patch.object(server.Handler, "log_message"), mock.patch.object(server.threading, "Thread", FakeThread):
            handler.do_POST()
        self.assertEqual(started, [server.process_spec_summary])
        self.assertTrue(server._read_skill("spec-summary").strip())

if __name__ == "__main__":
    unittest.main()
