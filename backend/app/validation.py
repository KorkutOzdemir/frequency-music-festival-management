import re
import unicodedata


_NAME_SEPARATOR = re.compile(r"[ '\u2019-]")


def validate_person_name(value: str | None) -> str | None:
    if value is None:
        return None

    name = unicodedata.normalize("NFC", value).strip()
    parts = _NAME_SEPARATOR.split(name)
    if not name or any(
        not part
        or not part[0].isalpha()
        or any(not (character.isalpha() or unicodedata.category(character).startswith("M")) for character in part)
        for part in parts
    ):
        raise ValueError("Name may contain letters, spaces, apostrophes, or hyphens only")
    return name
