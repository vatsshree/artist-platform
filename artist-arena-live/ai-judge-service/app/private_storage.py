import os
from urllib.parse import parse_qs, unquote, urlsplit

import httpx


ARTWORK_BUCKET = "live-arena-submissions"
MAX_ARTWORK_BYTES = 10 * 1024 * 1024
SIGNED_OBJECT_PATH = f"/storage/v1/object/sign/{ARTWORK_BUCKET}/"


class StorageAccessError(Exception):
    pass


class InvalidArtworkReference(Exception):
    pass


def _validate_signed_url(signed_url: str) -> None:
    storage_url = os.getenv("SUPABASE_URL", "").rstrip("/")
    if not storage_url:
        raise StorageAccessError("Supabase URL is not configured")

    expected = urlsplit(storage_url)
    candidate = urlsplit(signed_url)
    if not expected.hostname or not candidate.hostname:
        raise InvalidArtworkReference("Artwork reference has no valid host")

    local_http_allowed = expected.hostname in {"localhost", "127.0.0.1"}
    if (
        candidate.scheme != expected.scheme
        or candidate.hostname.lower() != expected.hostname.lower()
        or candidate.port != expected.port
        or (candidate.scheme != "https" and not local_http_allowed)
        or candidate.username is not None
        or candidate.password is not None
    ):
        raise InvalidArtworkReference(
            "Artwork reference is not from the configured private storage"
        )

    if not unquote(candidate.path).startswith(SIGNED_OBJECT_PATH):
        raise InvalidArtworkReference(
            "Artwork reference does not point to the private submission bucket"
        )
    if not parse_qs(candidate.query).get("token"):
        raise InvalidArtworkReference("Artwork reference has no signed access token")


async def download_private_png(signed_url: str) -> bytes:
    _validate_signed_url(signed_url)
    timeout = httpx.Timeout(30.0, connect=5.0)
    try:
        async with httpx.AsyncClient(
            timeout=timeout,
            follow_redirects=False,
            trust_env=False,
        ) as client:
            async with client.stream(
                "GET",
                signed_url,
                headers={"Accept": "image/png"},
            ) as response:
                if response.status_code != 200:
                    raise StorageAccessError(
                        f"Supabase Storage returned HTTP {response.status_code}"
                    )

                content_type = response.headers.get("content-type", "")
                if content_type.split(";", 1)[0].strip().lower() != "image/png":
                    raise InvalidArtworkReference(
                        "The stored artwork is not served as a PNG image"
                    )

                content_length = response.headers.get("content-length")
                if content_length is not None:
                    try:
                        if int(content_length) > MAX_ARTWORK_BYTES:
                            raise InvalidArtworkReference(
                                "Artwork exceeds the 10 MiB processing limit"
                            )
                    except ValueError as error:
                        raise StorageAccessError(
                            "Supabase Storage returned an invalid content length"
                        ) from error

                contents = bytearray()
                async for chunk in response.aiter_bytes():
                    contents.extend(chunk)
                    if len(contents) > MAX_ARTWORK_BYTES:
                        raise InvalidArtworkReference(
                            "Artwork exceeds the 10 MiB processing limit"
                        )
                if not contents:
                    raise InvalidArtworkReference("Artwork file is empty")
                return bytes(contents)
    except (httpx.TimeoutException, httpx.RequestError) as error:
        raise StorageAccessError("Could not retrieve artwork from Supabase Storage") from error
