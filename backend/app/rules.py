from datetime import date, datetime


OPEN_EDITION_SQL = "FE.EditionStatus IN ('PLANNED','ACTIVE') AND FE.EndDate >= CAST(SYSDATETIME() AS DATE)"


def db_today(cursor) -> date:
    cursor.execute("SELECT CAST(SYSDATETIME() AS DATE)")
    return cursor.fetchone()[0]


def db_now(cursor) -> datetime:
    cursor.execute("SELECT SYSDATETIME()")
    return cursor.fetchone()[0]
