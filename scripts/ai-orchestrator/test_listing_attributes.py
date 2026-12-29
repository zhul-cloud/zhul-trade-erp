"""发品单属性（openspec listing-sheet）：不联网，只留输入里的属性、选项和本商品的规格依据"""
import io
import json
import unittest
from unittest import mock

from test_server import TOKEN, FakeClaude, ai, load_server

FIELDS = [{"key": "voltage", "label": "工作电压", "multiple": True, "hint": "", "options": ["AC100-240V", "DC24V", "other"]},
          {"key": "ip", "label": "IP 级别", "multiple": False, "hint": "", "options": ["IP20", "IP65"]},
          {"key": "memory", "label": "记忆", "multiple": True, "hint": "", "options": ["EEPROM", "RAM"]}]
INPUT = {"products": [
    {"taskId": 1, "model": "A-1", "category": "PLC", "specs": [{"id": 11, "text": "工作电压 DC24V"}, {"id": 12, "text": "防护等级 IP20"}], "fields": FIELDS},
    {"taskId": 2, "model": "A-2", "category": "PLC", "specs": [{"id": 21, "text": "工作电压 AC100-240V"}], "fields": FIELDS},
]}
RESULT = {"items": [
    {"taskId": 1, "fields": [
        {"key": "voltage", "options": ["DC24V", "DC24V"], "specIds": [11]},
        {"key": "ip", "options": ["IP20", "IP65"], "specIds": [12]},
        {"key": "memory", "options": ["Flash"], "specIds": [11]},
        {"key": "unknown", "options": ["x"], "specIds": [11]}]},
    {"taskId": 9, "fields": []},
]}


class ListingAttributesTest(unittest.TestCase):

    def setUp(self):
        FakeClaude.calls = []
        self.server = load_server()

    def test_no_web_and_keeps_only_supported(self):
        FakeClaude.reply = json.dumps(RESULT)
        cfg = self.server.parse_ai_config(ai())
        with mock.patch.object(self.server.anthropic, "Anthropic", FakeClaude):
            result = self.server.call_listing_attributes(cfg, INPUT)
        self.assertEqual(result["items"], [
            {"taskId": 1, "fields": [{"key": "voltage", "options": ["DC24V"], "specIds": [11]}]},
            {"taskId": 2, "fields": []}], "单选多选、选项不存在、属性不存在的丢掉；漏掉的任务给空")
        self.assertFalse(FakeClaude.calls[-1]["params"].get("tools"), "不联网")

    def test_basis_must_belong_to_product(self):
        def one(ids):
            return self.server.sanitize_listing_attributes(
                {"items": [{"taskId": 2, "fields": [{"key": "voltage", "options": ["AC100-240V"], "specIds": ids}]}]}, INPUT)["items"][1]["fields"]
        self.assertEqual(one([11]), [], "别的商品的规格不能作依据")
        self.assertEqual(one([]), [], "没有依据的丢掉")
        self.assertEqual(len(one([21])), 1)

    def test_similar_products(self):
        data = {"products": [{"taskId": 1, "model": "A-1", "category": "VFD", "specs": [{"id": 11, "text": "x"}],
                              "similar": [{"model": "A-0", "specs": [{"id": 91, "text": "输出 三相"}]}],
                              "fields": [{**FIELDS[1], "ownOnly": False}, {**FIELDS[0], "ownOnly": True}]}]}

        def one(key, option, ids):
            return self.server.sanitize_listing_attributes(
                {"items": [{"taskId": 1, "fields": [{"key": key, "options": [option], "specIds": ids}]}]}, data)["items"][0]["fields"]
        self.assertEqual(len(one("ip", "IP20", [91])), 1, "可以依据类似产品")
        self.assertEqual(one("ip", "IP20", [11, 91]), [], "自己的和类似产品的不能混用")
        self.assertEqual(one("ip", "IP20", [92]), [], "没有送进去的编号丢掉")
        self.assertEqual(one("voltage", "DC24V", [91]), [], "只能用自己规格的属性不能参考")

    def test_process_rejects_bad_count(self):
        sent = []
        with mock.patch.object(self.server, "send_callback", lambda url, status, output=None, error=None:
                               sent.append((status, output, error))):
            self.server.process_listing_attributes({"input": {"products": []}, "ai": ai()}, "http://cb")
            self.server.process_listing_attributes({"input": {"products": [{"taskId": i} for i in range(21)]}, "ai": ai()}, "http://cb")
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
        handler.path, handler.command = "/skills/listing-attributes/run", "POST"
        handler.request_version, handler.requestline = "HTTP/1.1", "POST /skills/listing-attributes/run HTTP/1.1"
        handler.close_connection = False
        with mock.patch.object(server.Handler, "log_message"), mock.patch.object(server.threading, "Thread", FakeThread):
            handler.do_POST()
        self.assertEqual(started, [server.process_listing_attributes])
        self.assertTrue(server._read_skill("listing-attributes").strip())

if __name__ == "__main__":
    unittest.main()
