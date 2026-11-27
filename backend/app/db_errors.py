import re


def db_message(error: Exception) -> str:
    match = re.search(r"\[SQL Server\](.+?) \(\d+\)", str(error), re.S)
    if match:
        return match.group(1).strip()
    return "The operation could not be completed."
