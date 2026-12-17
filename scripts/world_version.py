"""Shared by template manifests and fresh world metadata only."""
BASE_GAME_VERSION = [1, 13, 0]
BASE_GAME_TEXT = ".".join(map(str, BASE_GAME_VERSION))


def enable_test_settings(data):
    """Both blank Bedrock fixtures contain these three disabled byte tags."""
    for setting in (b"commandsEnabled", b"cheatsEnabled", b"showcoordinates"):
        tag = b"\x01" + len(setting).to_bytes(2, "little") + setting
        assert data.count(tag) == data.count(tag + b"\0") == 1, setting
        data = data.replace(tag + b"\0", tag + b"\1")
    # Keep AlwaysUnlocked pack recipes available without vanilla discovery.
    unlock = b"\x01\x0d\x00recipesunlock"
    assert data.count(unlock + b"\1") == 1
    return data.replace(unlock + b"\1", unlock + b"\0")
