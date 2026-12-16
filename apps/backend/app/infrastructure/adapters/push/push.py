import json
from datetime import UTC, datetime, timedelta
from urllib.parse import urlsplit

import httpx
import jwt
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from pywebpush import WebPusher

from app.domain.push import WorkoutReminder, encode_push_key, validate_push_endpoint


# nnkienn: dùng khóa công khai đúng định dạng applicationServerKey của PushManager
def public_push_key(key: ec.EllipticCurvePrivateKey) -> str:
    return encode_push_key(key.public_key().public_bytes(Encoding.X962,
                                                         PublicFormat.UncompressedPoint))


# nnkienn: mã hóa payload theo Web Push, ký VAPID và không theo chuyển hướng
async def send_reminder(
    client: httpx.AsyncClient, endpoint: str, p256dh: str, auth: str,
    key: ec.EllipticCurvePrivateKey, subject: str, message: WorkoutReminder, ttl: int,
) -> int:
    endpoint = validate_push_endpoint(endpoint)
    url = urlsplit(endpoint)
    claims = {"aud": f"{url.scheme}://{url.netloc}", "sub": subject,
              "exp": int((datetime.now(UTC) + timedelta(hours=1)).timestamp())}
    token = jwt.encode(claims, key, algorithm="ES256")
    payload = json.dumps({"title": message.title, "body": message.body,
                          "id": str(message.id), "kind": message.kind},
                         ensure_ascii=False).encode()
    encrypted = WebPusher({"endpoint": endpoint, "keys": {"auth": auth, "p256dh": p256dh}})
    topic = "fit-daily-checkin" if message.kind == "daily_checkin" else "fit-workout"
    response = await client.post(
        endpoint, content=encrypted.encode(payload)["body"], follow_redirects=False,
        headers={
            "Authorization": f"vapid t={token}, k={public_push_key(key)}",
            "TTL": str(ttl),
            "Urgency": "normal",
            "Content-Type": "application/octet-stream",
            "Content-Encoding": "aes128gcm",
            "Topic": topic,
        },
    )
    return response.status_code
