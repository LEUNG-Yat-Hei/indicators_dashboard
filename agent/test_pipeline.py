import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from agent.pipeline import update_analysis
from agent.test_market_analysis import FakeToolCallingModel
from langchain_core.messages import AIMessage


class AnalysisPipelineTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.data = Path(self.temp.name)
        environment = patch.dict("os.environ", {}, clear=True)
        environment.start()
        self.addCleanup(environment.stop)
        env_file = patch("agent.pipeline.ENV_FILE", self.data / ".env")
        env_file.start()
        self.addCleanup(env_file.stop)
        self.env = {
            "MARKET_ANALYSIS_MODEL": "fake-model",
            "MARKET_ANALYSIS_BASE_URL": "https://example.invalid/v1",
            "MARKET_ANALYSIS_API_KEY": "test-key",
        }

    def snapshot(self):
        return json.loads((self.data / "market_analysis.json").read_text())

    def test_missing_api_key_is_an_error_and_replaces_old_result(self):
        (self.data / "market_analysis.json").write_text('{"old": true}')
        with patch("langchain_openai.ChatOpenAI") as model:
            self.assertFalse(update_analysis(self.data))
        model.assert_not_called()
        self.assertEqual(self.snapshot()["status"], "error")
        self.assertEqual(self.snapshot()["issue"], "missing_configuration")
        self.assertIsNone(self.snapshot()["analysis"])

    def test_analysis_saves_context_dates_and_calls_agent_without_tools(self):
        context = {
            "as_of_hsi_date": "2026-12-30",
            "session_quality": {"missing_sessions": ["2026-12-29"]},
            "source_context": {"breadth": {"latest_on_or_before_hsi_date": "2026-12-29"}},
        }
        analysis = {"executive_summary": "模拟结果"}
        with patch.dict("os.environ", self.env), \
             patch("agent.pipeline.build_market_context", return_value=context), \
             patch("langchain_openai.ChatOpenAI") as model, \
             patch("agent.market_analysis.analyze_market", return_value={"analysis": analysis}) as run:
            self.assertTrue(update_analysis(self.data))
        run.assert_called_once_with(model.return_value, context, tools=[])
        result = self.snapshot()
        self.assertEqual(result["status"], "ok")
        self.assertEqual(result["source_dates"]["breadth"], "2026-12-29")
        self.assertEqual(result["session_quality"]["missing_sessions"], ["2026-12-29"])
        self.assertEqual(result["analysis"], analysis)

    def test_defaults_and_dotenv_key_without_environment(self):
        (self.data / ".env").write_text("HENJIU_LLM_ROUTER_API_KEY=file-key\n")
        context = {
            "as_of_hsi_date": "2026-12-30", "session_quality": {},
            "source_context": {},
        }
        with patch("agent.pipeline.build_market_context", return_value=context), \
             patch("langchain_openai.ChatOpenAI") as model, \
             patch("agent.market_analysis.analyze_market", return_value={"analysis": {}}):
            self.assertTrue(update_analysis(self.data))
        model.assert_called_once_with(model="kimi-k3.1-pro", base_url="https://api.henjiu.com/v1", api_key="file-key")

    def test_environment_overrides_dotenv(self):
        (self.data / ".env").write_text(
            "MARKET_ANALYSIS_API_KEY=file-key\nMARKET_ANALYSIS_MODEL=file-model\n"
            "MARKET_ANALYSIS_BASE_URL=https://file.invalid/v1\n"
        )
        context = {"as_of_hsi_date": "2026-12-30", "session_quality": {}, "source_context": {}}
        with patch.dict("os.environ", self.env), \
             patch("agent.pipeline.build_market_context", return_value=context), \
             patch("langchain_openai.ChatOpenAI") as model, \
             patch("agent.market_analysis.analyze_market", return_value={"analysis": {}}):
            self.assertTrue(update_analysis(self.data))
        model.assert_called_once_with(model="fake-model", base_url="https://example.invalid/v1", api_key="test-key")

    def test_failure_removes_previous_result_without_leaking_error(self):
        (self.data / "market_analysis.json").write_text('{"old": true}')
        with patch.dict("os.environ", self.env), \
             patch("agent.pipeline.build_market_context", side_effect=ValueError("test-key")), \
             patch("sys.stderr") as stderr:
            self.assertFalse(update_analysis(self.data))
        self.assertEqual(self.snapshot()["status"], "error")
        self.assertIsNone(self.snapshot()["analysis"])
        self.assertNotIn("test-key", "".join(str(call) for call in stderr.write.call_args_list))

    def test_invalid_datasets_prevent_provider_call(self):
        with patch.dict("os.environ", self.env), patch("langchain_openai.ChatOpenAI") as model:
            self.assertFalse(update_analysis(self.data, datasets_valid=False))
        model.assert_not_called()
        self.assertEqual(self.snapshot()["status"], "error")
        self.assertEqual(self.snapshot()["issue"], "invalid_datasets")

    def test_fake_model_runs_real_agent_without_network(self):
        context = {
            "as_of_hsi_date": "2026-12-30",
            "session_quality": {"missing_sessions": ["2026-12-29"]},
            "source_context": {"breadth": {"latest_on_or_before_hsi_date": "2026-12-29"}},
        }
        response = {
            "executive_summary": "模拟摘要", "supporting_evidence": ["支持"],
            "counter_evidence": ["反对"], "data_limitations": ["缺日"],
        }
        fake = FakeToolCallingModel(responses=[AIMessage(content=json.dumps(response, ensure_ascii=False))])
        with patch.dict("os.environ", self.env), \
             patch("agent.pipeline.build_market_context", return_value=context), \
             patch("langchain_openai.ChatOpenAI", return_value=fake):
            self.assertTrue(update_analysis(self.data))
        self.assertEqual(self.snapshot()["analysis"], response)
        self.assertEqual(fake.bound_names, [])
