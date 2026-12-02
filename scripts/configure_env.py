"""Interactive Textual TUI for configuring KnowTerra .env settings."""

from __future__ import annotations

import sys
from pathlib import Path
from urllib.parse import SplitResult, urlsplit, urlunsplit

from _common import ROOT, reexec_in_venv

reexec_in_venv(__file__)

try:
    import httpx
    from dotenv import dotenv_values
    from textual import on, work
    from textual.app import App, ComposeResult
    from textual.binding import Binding
    from textual.containers import Horizontal, Vertical, VerticalScroll
    from textual.events import Key
    from textual.screen import ModalScreen
    from textual.widgets import Button, Footer, Header, Input, Label, OptionList, Static
    from textual.widgets.option_list import Option
except ImportError as error:
    print(f"缺少依赖 ({error.name})，请先运行: python scripts/setup.py", file=sys.stderr)
    raise SystemExit(1) from error


ENV_PATH = ROOT / ".env"
EXAMPLE_PATH = ROOT / ".env.example"
MANAGED_KEYS = (
    "KNOWTERRA_MODEL_URL",
    "KNOWTERRA_MODEL_NAME",
    "KNOWTERRA_API_KEY",
    "KNOWTERRA_DB_PATH",
)

PROVIDERS: tuple[tuple[str, str, str], ...] = (
    ("ollama", "Ollama 本地", "http://127.0.0.1:11434/v1"),
    ("maas", "华为云 MaaS", "https://api.modelarts-maas.com/v2/chat/completions"),
    ("openai", "OpenAI", "https://api.openai.com/v1"),
    ("deepseek", "DeepSeek", "https://api.deepseek.com/v1"),
)


def _parse_valid_url(address: str) -> tuple[SplitResult, str]:
    parsed = urlsplit(address.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username or parsed.password:
        raise ValueError("URL 必须为有效的 http/https 地址，且不能包含用户名或密码。")
    return parsed, parsed.path.rstrip("/")


def normalize_completion_url(address: str) -> str:
    """Validate and normalize an OpenAI-compatible URL to /chat/completions."""
    parsed, path = _parse_valid_url(address)
    if not path.endswith("/chat/completions"):
        path += "/chat/completions"
    return urlunsplit(parsed._replace(path=path, query="", fragment=""))


def normalize_models_url(address: str) -> str:
    """Derive the OpenAI-compatible /models endpoint URL from KNOWTERRA_MODEL_URL."""
    parsed, path = _parse_valid_url(address)
    if path.endswith("/chat/completions"):
        path = path.removesuffix("/chat/completions") + "/models"
    elif not path.endswith("/models"):
        path += "/models"
    return urlunsplit(parsed._replace(path=path, query="", fragment=""))


def extract_model_ids(payload: object) -> list[str]:
    """Extract sorted, deduplicated model IDs from /models or Ollama /api/tags JSON."""
    if not isinstance(payload, dict):
        return []
    candidates: list[str] = []
    items = payload.get("data")
    if not isinstance(items, list):
        items = payload.get("models")
    if not isinstance(items, list):
        return []

    for item in items:
        if isinstance(item, str) and item.strip():
            candidates.append(item.strip())
        elif isinstance(item, dict):
            raw_id = item.get("id") or item.get("name") or item.get("model")
            if isinstance(raw_id, str) and raw_id.strip():
                candidates.append(raw_id.strip())

    seen: set[str] = set()
    unique: list[str] = []
    for model_id in sorted(candidates, key=str.casefold):
        if model_id not in seen:
            seen.add(model_id)
            unique.append(model_id)
    return unique


def load_initial_values() -> dict[str, str]:
    """Load values from .env if present, falling back to .env.example."""
    source = ENV_PATH if ENV_PATH.is_file() else EXAMPLE_PATH
    if not source.is_file():
        return {key: "" for key in MANAGED_KEYS}
    raw = dotenv_values(source)
    return {key: (raw.get(key) or "").strip() for key in MANAGED_KEYS}


def format_env_value(value: str) -> str:
    """Quote values containing spaces, #, or quotes for clean .env parsing."""
    if not value:
        return ""
    if any(ch in value for ch in (" ", "\t", "#", '"', "'")):
        escaped = value.replace("\\", "\\\\").replace('"', '\\"')
        return f'"{escaped}"'
    return value


def save_env_file(values: dict[str, str], target: Path = ENV_PATH) -> None:
    """Write managed keys to target .env while preserving any extra user variables."""
    extra_lines: list[str] = []
    if target.is_file():
        for line in target.read_text(encoding="utf-8").splitlines():
            stripped = line.strip()
            if not stripped or stripped.startswith("#") or "=" not in stripped:
                continue
            key = stripped.split("=", 1)[0].strip()
            if key not in MANAGED_KEYS:
                extra_lines.append(line)

    lines = [
        f"KNOWTERRA_MODEL_URL={format_env_value(values['KNOWTERRA_MODEL_URL'])}",
        f"KNOWTERRA_MODEL_NAME={format_env_value(values['KNOWTERRA_MODEL_NAME'])}",
        f"KNOWTERRA_API_KEY={format_env_value(values['KNOWTERRA_API_KEY'])}",
        "# For a compatible local server that does not require authentication, leave the key empty.",
        (
            f"KNOWTERRA_DB_PATH={format_env_value(values['KNOWTERRA_DB_PATH'])}"
            if values["KNOWTERRA_DB_PATH"]
            else "# KNOWTERRA_DB_PATH=.data/knowterra.sqlite3"
        ),
        *extra_lines,
        "",
    ]
    target.write_text("\n".join(lines), encoding="utf-8")


class ModelPickerScreen(ModalScreen[str | None]):
    """Modal dialog for filtering and selecting a model from the provider list."""

    BINDINGS = [Binding("escape", "cancel", "取消")]

    CSS = """
    ModelPickerScreen {
        align: center middle;
    }
    #picker-dialog {
        width: 74;
        max-width: 92%;
        height: 24;
        max-height: 85%;
        padding: 1 2;
        border: round $accent;
        background: $surface;
    }
    #picker-title {
        text-style: bold;
        color: $accent;
        margin-bottom: 1;
    }
    #model-filter {
        margin-bottom: 1;
    }
    #model-options {
        height: 1fr;
    }
    #picker-actions {
        height: auto;
        margin-top: 1;
        align: right middle;
    }
    #picker-actions Button {
        margin-left: 1;
    }
    """

    def __init__(self, models: list[str], current_model: str = "") -> None:
        super().__init__()
        self.models = models
        self.current_model = current_model.strip()

    def compose(self) -> ComposeResult:
        with Vertical(id="picker-dialog"):
            yield Label(f"选择模型（共 {len(self.models)} 个）", id="picker-title")
            yield Input(placeholder="输入关键词过滤模型...", id="model-filter")
            yield OptionList(id="model-options")
            with Horizontal(id="picker-actions"):
                yield Button("取消 (Esc)", id="cancel-model")
                yield Button("确定", variant="primary", id="confirm-model")

    def on_mount(self) -> None:
        self._refresh_options("")
        self.query_one("#model-filter", Input).focus()

    def _refresh_options(self, keyword: str) -> None:
        needle = keyword.strip().casefold()
        filtered = [m for m in self.models if needle in m.casefold()] if needle else self.models
        option_list = self.query_one("#model-options", OptionList)
        option_list.clear_options()
        option_list.add_options([Option(model_id, id=model_id) for model_id in filtered])
        if not filtered:
            return
        if self.current_model in filtered:
            option_list.highlighted = filtered.index(self.current_model)
        else:
            option_list.highlighted = 0

    @on(Input.Changed, "#model-filter")
    def on_filter_changed(self, event: Input.Changed) -> None:
        self._refresh_options(event.value)

    def on_key(self, event: Key) -> None:
        if event.key == "down" and self.focused is self.query_one("#model-filter", Input):
            self.query_one("#model-options", OptionList).focus()
            event.stop()

    @on(OptionList.OptionSelected, "#model-options")
    def on_option_selected(self, event: OptionList.OptionSelected) -> None:
        self.dismiss(event.option.id)

    @on(Button.Pressed, "#confirm-model")
    def on_confirm(self) -> None:
        option_list = self.query_one("#model-options", OptionList)
        if option_list.highlighted is None or option_list.option_count == 0:
            self.dismiss(None)
            return
        chosen = option_list.get_option_at_index(option_list.highlighted)
        self.dismiss(chosen.id)

    @on(Button.Pressed, "#cancel-model")
    def action_cancel(self) -> None:
        self.dismiss(None)


class ConfigureEnvApp(App[None]):
    """Full-screen TUI for editing and testing KnowTerra .env settings."""

    TITLE = "KnowTerra 环境配置 (.env)"
    BINDINGS = [
        Binding("ctrl+l", "fetch_models", "获取模型"),
        Binding("ctrl+s", "save", "保存配置"),
        Binding("ctrl+t", "test_connection", "测试连接"),
        Binding("escape", "quit", "退出"),
    ]

    CSS = """
    Screen {
        align: center top;
    }
    #container {
        width: 100%;
        max-width: 88;
        padding: 0 2;
    }
    .section-title {
        margin-top: 1;
        text-style: bold;
        color: $accent;
    }
    .field-label {
        margin-top: 1;
        color: $text-muted;
    }
    #presets {
        height: auto;
    }
    #presets Button {
        margin-right: 1;
    }
    #key-row, #model-row {
        height: auto;
    }
    #api-key, #model-name {
        width: 1fr;
    }
    #toggle-key {
        margin-left: 1;
        min-width: 10;
    }
    #fetch-models-btn {
        margin-left: 1;
        min-width: 14;
    }
    #actions {
        height: auto;
        margin-top: 1;
    }
    #actions Button {
        margin-right: 1;
    }
    #status {
        margin-top: 1;
        padding: 1 2;
        border: round $surface-lighten-2;
        background: $panel;
        min-height: 3;
    }
    #status.ok {
        border: round $success;
        color: $success;
    }
    #status.error {
        border: round $error;
        color: $error;
    }
    """

    def __init__(self) -> None:
        super().__init__()
        self.initial = load_initial_values()

    def compose(self) -> ComposeResult:
        yield Header(show_clock=False)
        with VerticalScroll(id="container"):
            yield Static(f"目标文件: {ENV_PATH}", classes="field-label")
            yield Label("服务商预设（点击快速填充 URL）", classes="section-title")
            with Horizontal(id="presets"):
                for provider_id, label, _ in PROVIDERS:
                    yield Button(label, id=f"preset-{provider_id}")

            yield Label("KNOWTERRA_MODEL_URL（OpenAI 兼容基础地址或完整 /chat/completions）", classes="field-label")
            yield Input(
                value=self.initial["KNOWTERRA_MODEL_URL"],
                placeholder="例如 http://127.0.0.1:11434/v1",
                id="model-url",
            )

            yield Label("KNOWTERRA_API_KEY（本地无鉴权模型可留空）", classes="field-label")
            with Horizontal(id="key-row"):
                yield Input(
                    value=self.initial["KNOWTERRA_API_KEY"],
                    placeholder="sk-...",
                    password=True,
                    id="api-key",
                )
                yield Button("显示", id="toggle-key")

            yield Label("KNOWTERRA_MODEL_NAME（可手动输入或点击右侧获取模型列表）", classes="field-label")
            with Horizontal(id="model-row"):
                yield Input(
                    value=self.initial["KNOWTERRA_MODEL_NAME"],
                    placeholder="例如 gpt-4o-mini / qwen2.5:7b",
                    id="model-name",
                )
                yield Button("获取模型", id="fetch-models-btn")

            yield Label("KNOWTERRA_DB_PATH（可选，默认 .data/knowterra.sqlite3）", classes="field-label")
            yield Input(
                value=self.initial["KNOWTERRA_DB_PATH"],
                placeholder=".data/knowterra.sqlite3",
                id="db-path",
            )

            with Horizontal(id="actions"):
                yield Button("测试连接 (Ctrl+T)", id="test-btn")
                yield Button("保存配置 (Ctrl+S)", variant="primary", id="save-btn")
                yield Button("退出 (Esc)", id="quit-btn")

            initial_hint = (
                "已载入现有 .env 配置。"
                if ENV_PATH.is_file()
                else "当前尚无 .env，已从 .env.example 载入默认模板；留空模型名也可直接使用内置课程。"
            )
            yield Static(initial_hint, id="status")
        yield Footer()

    def current_values(self) -> dict[str, str]:
        return {
            "KNOWTERRA_MODEL_URL": self.query_one("#model-url", Input).value.strip(),
            "KNOWTERRA_MODEL_NAME": self.query_one("#model-name", Input).value.strip(),
            "KNOWTERRA_API_KEY": self.query_one("#api-key", Input).value.strip(),
            "KNOWTERRA_DB_PATH": self.query_one("#db-path", Input).value.strip(),
        }

    def set_status(self, message: str, tone: str = "neutral") -> None:
        status = self.query_one("#status", Static)
        status.remove_class("ok", "error")
        if tone in {"ok", "error"}:
            status.add_class(tone)
        status.update(message)

    @on(Button.Pressed)
    def handle_buttons(self, event: Button.Pressed) -> None:
        button_id = event.button.id or ""
        if button_id.startswith("preset-"):
            target_id = button_id.removeprefix("preset-")
            for provider_id, label, url in PROVIDERS:
                if provider_id == target_id:
                    self.query_one("#model-url", Input).value = url
                    self.set_status(f"已填入 {label} 地址，请填写密钥或直接点击「获取模型」。")
                    return
        elif button_id == "toggle-key":
            key_input = self.query_one("#api-key", Input)
            key_input.password = not key_input.password
            event.button.label = "隐藏" if not key_input.password else "显示"
        elif button_id == "fetch-models-btn":
            self.action_fetch_models()
        elif button_id == "test-btn":
            self.action_test_connection()
        elif button_id == "save-btn":
            self.action_save()
        elif button_id == "quit-btn":
            self.exit()

    def action_save(self) -> None:
        values = self.current_values()
        if values["KNOWTERRA_MODEL_URL"]:
            try:
                normalize_completion_url(values["KNOWTERRA_MODEL_URL"])
            except ValueError as error:
                self.set_status(f"保存失败: {error}", tone="error")
                return
        save_env_file(values)
        self.set_status(f"已保存到 {ENV_PATH}。如后端正在运行，请重启以应用新配置。", tone="ok")

    def action_fetch_models(self) -> None:
        values = self.current_values()
        if not values["KNOWTERRA_MODEL_URL"]:
            self.set_status("请先填写 KNOWTERRA_MODEL_URL。", tone="error")
            return
        try:
            url = normalize_models_url(values["KNOWTERRA_MODEL_URL"])
        except ValueError as error:
            self.set_status(str(error), tone="error")
            return
        self.set_status(f"正在从 {url} 获取模型列表...")
        self._load_models(url, values["KNOWTERRA_API_KEY"], values["KNOWTERRA_MODEL_NAME"])

    @work(exclusive=True)
    async def _load_models(self, url: str, api_key: str, current_model: str) -> None:
        headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(15, connect=8)) as client:
                response = await client.get(url, headers=headers)
                if response.status_code == 404:
                    parsed = urlsplit(url)
                    if not parsed.path.startswith("/v1/"):
                        fallback = urlunsplit(parsed._replace(path="/api/tags", query="", fragment=""))
                        response = await client.get(fallback, headers=headers)
        except httpx.TimeoutException:
            self.set_status("获取模型列表超时，请检查模型服务或网络。", tone="error")
            return
        except httpx.RequestError as error:
            self.set_status(f"无法连接模型服务: {error}", tone="error")
            return

        if response.status_code in (401, 403):
            self.set_status("鉴权失败 (401/403)，请检查 KNOWTERRA_API_KEY。", tone="error")
            return
        if not response.is_success:
            self.set_status(
                f"模型列表接口返回 HTTP {response.status_code}（部分服务商不开放 /models，可直接手动填写模型名）。",
                tone="error",
            )
            return

        try:
            models = extract_model_ids(response.json())
        except ValueError:
            self.set_status("模型列表接口未返回有效 JSON，请手动填写模型名。", tone="error")
            return

        if not models:
            self.set_status("未从接口获取到可用模型，请确认服务中已部署或拉取模型。", tone="error")
            return

        self.set_status(f"已获取 {len(models)} 个模型，请在弹窗中选择。")
        self.push_screen(
            ModelPickerScreen(models, current_model),
            self._apply_selected_model,
        )

    def _apply_selected_model(self, selected: str | None) -> None:
        if not selected:
            self.set_status("已取消模型选择。")
            return
        self.query_one("#model-name", Input).value = selected
        self.set_status(f"已选择模型 `{selected}`，点击「保存配置」生效。", tone="ok")

    def action_test_connection(self) -> None:
        values = self.current_values()
        if not values["KNOWTERRA_MODEL_URL"] or not values["KNOWTERRA_MODEL_NAME"]:
            self.set_status("请先填写 KNOWTERRA_MODEL_URL 和 KNOWTERRA_MODEL_NAME。", tone="error")
            return
        try:
            url = normalize_completion_url(values["KNOWTERRA_MODEL_URL"])
        except ValueError as error:
            self.set_status(str(error), tone="error")
            return
        self.set_status(f"正在测试连接 {url} ...")
        self._probe_model(url, values["KNOWTERRA_MODEL_NAME"], values["KNOWTERRA_API_KEY"])

    @work(exclusive=True)
    async def _probe_model(self, url: str, model: str, api_key: str) -> None:
        headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        payload = {
            "model": model,
            "messages": [{"role": "user", "content": "ping"}],
            "max_tokens": 8,
            "stream": False,
        }
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(15, connect=8)) as client:
                response = await client.post(url, json=payload, headers=headers)
        except httpx.TimeoutException:
            self.set_status("连接超时，请检查模型服务或网络。", tone="error")
            return
        except httpx.RequestError as error:
            self.set_status(f"无法连接模型服务: {error}", tone="error")
            return

        if response.status_code in (401, 403):
            self.set_status("鉴权失败 (401/403)，请检查 KNOWTERRA_API_KEY。", tone="error")
            return
        if not response.is_success:
            self.set_status(f"模型服务返回 HTTP {response.status_code}，请核对 URL 与模型名。", tone="error")
            return
        self.set_status(f"连接成功！模型 `{model}` 可正常响应。", tone="ok")


def main() -> int:
    ConfigureEnvApp().run()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
