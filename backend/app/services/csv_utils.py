import csv
import io
from collections.abc import Iterable, Sequence

from fastapi import UploadFile
from fastapi.responses import Response

from app.core.exceptions import BadRequestError

MAX_CSV_BYTES = 5 * 1024 * 1024
MAX_CSV_ROWS = 20_000


async def read_csv(
    file: UploadFile, required: Sequence[str], aliases: dict[str, str] | None = None
) -> list[dict[str, str]]:
    """Rows keyed by normalized header ("SAP ID" -> "sap_id"), values stripped."""
    raw = await file.read(MAX_CSV_BYTES + 1)
    if len(raw) > MAX_CSV_BYTES:
        raise BadRequestError("The file is too large. The limit is 5 MB.")
    try:
        content = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise BadRequestError(
            "Could not read the file. In Excel, save it as 'CSV UTF-8 (Comma delimited)'."
        ) from None

    try:
        table = list(csv.reader(io.StringIO(content)))
    except csv.Error as exc:
        raise BadRequestError(f"This is not a valid CSV file: {exc}") from None
    if not table:
        raise BadRequestError("The file is empty.")

    aliases = aliases or {}
    headers = []
    for cell in table[0]:
        name = "_".join(cell.strip().lower().replace("-", " ").replace("_", " ").split())
        headers.append(aliases.get(name, name))
    missing = [c for c in required if c not in headers]
    if missing:
        raise BadRequestError(f"Missing column(s): {', '.join(missing)}")
    if len(table) - 1 > MAX_CSV_ROWS:
        raise BadRequestError(f"Too many rows. The limit is {MAX_CSV_ROWS:,}.")

    return [
        {h: (row[i].strip() if i < len(row) else "") for i, h in enumerate(headers)}
        for row in table[1:]
    ]


def _safe_cell(value: object) -> str:
    """Stop spreadsheets from running user-entered text as a formula."""
    cell = "" if value is None else str(value)
    if cell[:1] in ("=", "+", "-", "@", "\t", "\r") and not cell[1:].isdigit():
        return f"'{cell}"
    return cell


def csv_response(filename: str, headers: Sequence[str], rows: Iterable[Sequence]) -> Response:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(headers)
    writer.writerows([_safe_cell(c) for c in row] for row in rows)
    # The BOM makes Excel read Marathi and Hindi text correctly.
    return Response(
        content="\ufeff" + buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
