from backend.app.config import Settings


def test_settings_repr_never_contains_api_key() -> None:
    key = "a-very-private-test-key"
    settings = Settings(api_key=key)

    assert key not in repr(settings)
    assert settings.qwen_configured is True


def test_settings_reports_unconfigured_without_key() -> None:
    assert Settings(api_key=None).qwen_configured is False
