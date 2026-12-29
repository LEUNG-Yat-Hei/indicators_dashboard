import inspect
import logging
import sys
from functools import wraps
from typing import Any
import time

class _Ansi:
    """Minimal ANSI color codes."""
    RESET = " [0m"
    YELLOW = " [33m"
    GREEN = " [32m"
    RED = " [31m"
    GRAY = " [90m"

def _color(text: Any, code: str) -> str:
    return f"{code}{text}{_Ansi.RESET}"

def setup_logger(name: str) -> logging.Logger:
    logger = logging.getLogger(name)
    logger.setLevel(logging.INFO)
    if not logger.handlers:
        handler = logging.StreamHandler(stream=sys.stdout)
        handler.setFormatter(logging.Formatter("%(asctime)s %(message)s", datefmt="%H:%M:%S"))
        logger.addHandler(handler)
    logger.propagate = False
    return logger

class ToolLogger:
    def __init__(self):
        self.logger = setup_logger("tool")
        self.preview_len = 300

    def __call__(self, func):
        if inspect.iscoroutinefunction(func):
            @wraps(func)
            async def async_wrapper(tool_instance, *args, **kwargs):
                shown = {**{f"arg{i}": a for i, a in enumerate(args)}, **kwargs}
                self.logger.info(f"{_color('▶', _Ansi.YELLOW)} {_color(tool_instance.name, _Ansi.YELLOW)} {self._preview(shown)}")
                start = time.perf_counter()
                try:
                    result = await func(tool_instance, *args, **kwargs)
                except Exception as error:
                    elapsed = time.perf_counter() - start
                    self.logger.error(f"{_color('✗', _Ansi.RED)} {_color(tool_instance.name, _Ansi.RED)} {elapsed:.2f}s {type(error).__name__}: {error}")
                    raise

                elapsed = time.perf_counter() - start
                self.logger.info(f"{_color('✓', _Ansi.GREEN)} {tool_instance.name} {_color(f'{elapsed:.2f}s', _Ansi.GRAY)} {self._preview(result)}")
                return result

            return async_wrapper

        @wraps(func)
        def wrapper(tool_instance, *args, **kwargs):
            shown = {**{f"arg{i}": a for i, a in enumerate(args)}, **kwargs}
            self.logger.info(f"{_color('▶', _Ansi.YELLOW)} {_color(tool_instance.name, _Ansi.YELLOW)} {self._preview(shown)}")
            start = time.perf_counter()
            try:
                result = func(tool_instance, *args, **kwargs)
            except Exception as error:
                elapsed = time.perf_counter() - start
                self.logger.error(f"{_color('✗', _Ansi.RED)} {_color(tool_instance.name, _Ansi.RED)} {elapsed:.2f}s {type(error).__name__}: {error}")
                raise
            elapsed = time.perf_counter() - start
            self.logger.info(f"{_color('✓', _Ansi.GREEN)} {tool_instance.name} {_color(f'{elapsed:.2f}s', _Ansi.GRAY)} {self._preview(result)}")
            return result
        
        return wrapper

    def _preview(self, value: Any) -> str:
        text = repr(value)  # repr escapes newlines, so each log entry stays on one line
        if len(text) > self.preview_len:
            text = text[: self.preview_len] + f"… (+{len(text) - self.preview_len} chars)"
        return text


tool_logger = ToolLogger()

