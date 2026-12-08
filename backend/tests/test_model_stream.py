import json
import unittest
from unittest.mock import patch

import httpx

from backend.knowterra.model import ModelError, Settings, complete


class ModelStreamTests(unittest.TestCase):
    settings = Settings(
        url="https://api.modelarts-maas.com/openai/v1",
        model="deepseek-v4.1-flash-1017",
        stream=True,
        disable_thinking=True,
    )

    def request(self, handler):
        client = httpx.Client(transport=httpx.MockTransport(handler))
        with patch("backend.knowterra.model.httpx.Client", return_value=client):
            return complete(self.settings, [{"role": "user", "content": "JSON"}])

    def test_assembles_content_without_reasoning(self):
        def respond(request):
            payload = json.loads(request.content)
            self.assertTrue(payload["stream"])
            self.assertEqual(payload["chat_template_kwargs"], {"thinking": False})
            return httpx.Response(
                200,
                headers={"content-type": "text/event-stream; charset=utf-8"},
                text=(
                    'data: {"choices":[{"delta":{"reasoning_content":"internal"},"finish_reason":null}]}\n\n'
                    'data: {"choices":[{"delta":{"content":"{"},"finish_reason":null}]}\n\n'
                    'data: {"choices":[{"delta":{"content":"}"},"finish_reason":"stop"}]}\n\n'
                    'data: {"choices":[],"usage":{"completion_tokens":10}}\n\n'
                    'data: [DONE]\n\n'
                ),
            )

        self.assertEqual(self.request(respond), "{}")

    def test_rejects_interrupted_or_truncated_stream(self):
        for suffix in (
            "",
            'data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\ndata: [DONE]\n\n',
        ):
            with self.subTest(suffix=suffix), self.assertRaisesRegex(ModelError, "未获得完整内容"):
                self.request(lambda request: httpx.Response(
                    200,
                    headers={"content-type": "text/event-stream"},
                    text='data: {"choices":[{"delta":{"content":"{}"},"finish_reason":null}]}\n\n' + suffix,
                ))

    def test_huawei_frozen_resource_is_distinguished_from_other_forbidden_errors(self):
        with self.assertRaisesRegex(ModelError, "资源已冻结"):
            self.request(lambda request: httpx.Response(403, json={"error": {"code": "ModelArts.81006"}}))
        with self.assertRaisesRegex(ModelError, "鉴权失败"):
            self.request(lambda request: httpx.Response(403, text="unstructured response"))
