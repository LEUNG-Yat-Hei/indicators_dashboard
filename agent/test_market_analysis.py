import json
import unittest
from unittest.mock import AsyncMock, patch

from langchain_core.exceptions import OutputParserException
from langchain_core.language_models.fake_chat_models import FakeMessagesListChatModel
from langchain_core.messages import AIMessage, ToolMessage
from pydantic import Field

from agent.market_analysis import aanalyze_market, analyze_market
from agent.tools.fmp_tools import FmpQuote
from agent.tools.web_search import WebSearch


class FakeToolCallingModel(FakeMessagesListChatModel):
    bound_names: list[str] = Field(default_factory=list)
    seen_messages: list = Field(default_factory=list)

    def bind_tools(self, tools, **kwargs):
        self.bound_names = [tool.name for tool in tools]
        return self

    def _generate(self, messages, stop=None, run_manager=None, **kwargs):
        self.seen_messages.append(list(messages))
        return super()._generate(messages, stop=stop, run_manager=run_manager, **kwargs)


class MarketAnalysisTests(unittest.TestCase):
    def setUp(self):
        self.context = {
            "as_of_hsi_date": "2026-01-05",
            "daily_observations_newest_first": [{"date": "2026-01-05", "hsi": {"close": 100}}],
        }
        self.response = {
            "rating": 3,
            "rating_explanation": "近期表现偏强，但仍有不确定性。",
            "executive_summary": "当前市场表现略偏多。",
            "supporting_evidence": ["2026-01-05 恒指收盘 100 点。"],
            "counter_evidence": ["缺少更多反向证据。"],
            "data_limitations": ["历史数据不保证未来表现。"],
        }

    def run_chain(self, response):
        model = FakeToolCallingModel(responses=[AIMessage(content=json.dumps(response, ensure_ascii=False))])
        return analyze_market(model, self.context)

    def test_assesses_current_conditions_with_authoritative_date(self):
        model = FakeToolCallingModel(responses=[AIMessage(content=json.dumps(self.response, ensure_ascii=False))])
        result = analyze_market(model, self.context)
        self.assertEqual(result["as_of_hsi_date"], "2026-01-05")
        self.assertEqual(result["assessment_scope"], "current_market_conditions")
        self.assertNotIn("forecast_horizon", result)
        self.assertEqual(result["analysis"], self.response)
        prompt = model.seen_messages[0][0].content
        self.assertIn("当前市场表现", prompt)
        self.assertIn("不要预测未来交易日走势", prompt)
        self.assertNotIn("next-session outlook", prompt)

    def test_allows_abstention(self):
        result = self.run_chain({**self.response, "rating": None, "rating_explanation": "数据不足。"})
        self.assertIsNone(result["analysis"]["rating"])

    def test_accepts_rating_endpoints(self):
        for rating in (-10, 10):
            with self.subTest(rating=rating):
                self.assertEqual(self.run_chain({**self.response, "rating": rating})["analysis"]["rating"], rating)

    def test_rejects_invalid_ratings_and_missing_fields(self):
        for rating in (-11, 11, 1.5, "5", True):
            with self.subTest(rating=rating), self.assertRaises(OutputParserException):
                self.run_chain({**self.response, "rating": rating})
        incomplete = {key: value for key, value in self.response.items() if key != "data_limitations"}
        with self.assertRaises(OutputParserException):
            self.run_chain(incomplete)


class ToolIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def test_agent_binds_tools_executes_async_fmp_and_uses_result(self):
        response = {
            "rating": 0, "rating_explanation": "资料有限。", "executive_summary": "中性。",
            "supporting_evidence": ["资料有限。"], "counter_evidence": ["资料有限。"],
            "data_limitations": ["资料有限。"],
        }
        model = FakeToolCallingModel(responses=[
            AIMessage(content="", tool_calls=[{
                "name": "fmp_quote", "args": {"symbol": "0700.hk"}, "id": "call-1", "type": "tool_call",
            }]),
            AIMessage(content=json.dumps(response, ensure_ascii=False)),
        ])
        with patch.object(FmpQuote, "_call_fmp", new_callable=AsyncMock, return_value='{"status":"success","data":[]}') as call:
            result = await aanalyze_market(model, {"as_of_hsi_date": "2026-01-05"})

        self.assertEqual(set(model.bound_names), {
            "web_search", "fmp_company_search", "fmp_quote", "fmp_company_profile",
            "fmp_financial_statements", "fmp_analyst_data", "fmp_calendar",
        })
        call.assert_awaited_once_with("quote", {"endpoint": "quote", "symbol": "0700.HK"})
        tool_messages = [message for message in model.seen_messages[-1] if isinstance(message, ToolMessage)]
        self.assertEqual(len(tool_messages), 1)
        self.assertEqual(tool_messages[0].tool_call_id, "call-1")
        self.assertEqual(json.loads(tool_messages[0].content)["status"], "success")
        self.assertEqual(result["analysis"], response)

    async def test_synchronous_entry_point_explains_running_loop(self):
        with self.assertRaisesRegex(RuntimeError, "await aanalyze_market"):
            analyze_market(None, {})

    async def test_web_search_empty_results_are_explicit(self):
        with patch("agent.tools.web_search.DDGS") as client:
            client.return_value.text.return_value = []
            result = await WebSearch().ainvoke({"query": "example", "max_results": 3})
        self.assertEqual(json.loads(result), {"status": "success", "results": []})

    async def test_fmp_error_does_not_expose_exception_details(self):
        with patch.dict("os.environ", {"FMP_API_KEY": "test-secret"}), \
             patch("agent.tools.fmp_tools.StreamableHttpTransport"), \
             patch("agent.tools.fmp_tools.Client", side_effect=RuntimeError("test-secret")), \
             self.assertLogs("agent.tools.fmp_tools", level="ERROR") as logs:
            result = await FmpQuote().ainvoke({"symbol": "TEST"})
        self.assertEqual(json.loads(result)["status"], "error")
        self.assertNotIn("test-secret", result)
        self.assertNotIn("test-secret", " ".join(logs.output))


if __name__ == "__main__":
    unittest.main()
