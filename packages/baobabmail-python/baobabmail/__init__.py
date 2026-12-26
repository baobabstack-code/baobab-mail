"""Official zero-dependency Python SDK for Baobab Mail (https://baobabmail.dev)."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional, Union


class BaobabMailError(Exception):
    def __init__(self, message: str, status: int, body: Any = None) -> None:
        super().__init__(message)
        self.status = status
        self.body = body


class _EmailsClient:
    def __init__(self, client: "BaobabMail") -> None:
        self._client = client

    def send(
        self,
        *,
        from_email: str,
        to: Union[str, List[str]],
        subject: str,
        html: Optional[str] = None,
        text: Optional[str] = None,
        reply_to: Optional[str] = None,
        scheduled_at: Optional[str] = None,
        idempotency_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        payload: Dict[str, Any] = {
            "from": from_email,
            "to": to,
            "subject": subject,
        }
        if html is not None:
            payload["html"] = html
        if text is not None:
            payload["text"] = text
        if reply_to is not None:
            payload["reply_to"] = reply_to
        if scheduled_at is not None:
            payload["scheduled_at"] = scheduled_at
        headers = {"Idempotency-Key": idempotency_key} if idempotency_key else None
        return self._client._request("POST", "/emails", payload, headers=headers)

    def batch(self, emails: List[Dict[str, Any]]) -> Dict[str, Any]:
        return self._client._request("POST", "/emails/batch", {"emails": emails})

    def list(self, limit: Optional[int] = None, offset: Optional[int] = None) -> Dict[str, Any]:
        qs: Dict[str, Any] = {}
        if limit is not None:
            qs["limit"] = limit
        if offset is not None:
            qs["offset"] = offset
        suffix = f"?{urllib.parse.urlencode(qs)}" if qs else ""
        return self._client._request("GET", f"/emails{suffix}")

    def get(self, email_id: str) -> Dict[str, Any]:
        return self._client._request("GET", f"/emails/{urllib.parse.quote(email_id, safe='')}")

    def cancel(self, email_id: str) -> Dict[str, Any]:
        return self._client._request("POST", f"/emails/{urllib.parse.quote(email_id, safe='')}/cancel")


class _DomainsClient:
    def __init__(self, client: "BaobabMail") -> None:
        self._client = client

    def list(self) -> Dict[str, Any]:
        return self._client._request("GET", "/domains")

    def create(self, domain: str) -> Dict[str, Any]:
        return self._client._request("POST", "/domains", {"domain": domain})

    def verify(self, domain_id: str) -> Dict[str, Any]:
        return self._client._request("POST", f"/domains/{urllib.parse.quote(domain_id, safe='')}/verify")


class _TemplatesClient:
    def __init__(self, client: "BaobabMail") -> None:
        self._client = client

    def list(self) -> Dict[str, Any]:
        return self._client._request("GET", "/templates")

    def create(self, *, name: str, subject: str, html: str, text: Optional[str] = None) -> Dict[str, Any]:
        payload: Dict[str, Any] = {"name": name, "subject": subject, "html": html}
        if text is not None:
            payload["text"] = text
        return self._client._request("POST", "/templates", payload)


class _InboxesClient:
    def __init__(self, client: "BaobabMail") -> None:
        self._client = client

    def list(self) -> Dict[str, Any]:
        return self._client._request("GET", "/inboxes")

    def messages(self, inbox_id: Optional[str] = None, folder: Optional[str] = None, limit: Optional[int] = None) -> Dict[str, Any]:
        qs: Dict[str, Any] = {}
        if inbox_id:
            qs["inbox_id"] = inbox_id
        if folder:
            qs["folder"] = folder
        if limit is not None:
            qs["limit"] = limit
        suffix = f"?{urllib.parse.urlencode(qs)}" if qs else ""
        return self._client._request("GET", f"/inboxes/messages{suffix}")


class _EventsClient:
    def __init__(self, client: "BaobabMail") -> None:
        self._client = client

    def track(
        self,
        *,
        email: str,
        event_name: str,
        properties: Optional[Dict[str, Any]] = None,
        attributes: Optional[Dict[str, Any]] = None,
        audience_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        payload: Dict[str, Any] = {"email": email, "event_name": event_name}
        if properties is not None:
            payload["properties"] = properties
        if attributes is not None:
            payload["attributes"] = attributes
        if audience_id is not None:
            payload["audience_id"] = audience_id
        return self._client._request("POST", "/events", payload)

    def list(self, event_name: Optional[str] = None, email: Optional[str] = None) -> Dict[str, Any]:
        qs: Dict[str, Any] = {}
        if event_name:
            qs["event_name"] = event_name
        if email:
            qs["email"] = email
        suffix = f"?{urllib.parse.urlencode(qs)}" if qs else ""
        return self._client._request("GET", f"/events{suffix}")


class _AutomationsClient:
    def __init__(self, client: "BaobabMail") -> None:
        self._client = client

    def list(self) -> Dict[str, Any]:
        return self._client._request("GET", "/automations")

    def get(self, automation_id: str) -> Dict[str, Any]:
        return self._client._request("GET", f"/automations/{urllib.parse.quote(automation_id, safe='')}")

    def create(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        return self._client._request("POST", "/automations", payload)

    def trigger(
        self,
        automation_id: str,
        *,
        email: str,
        properties: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        body: Dict[str, Any] = {"email": email}
        if properties is not None:
            body["properties"] = properties
        return self._client._request(
            "POST", f"/automations/{urllib.parse.quote(automation_id, safe='')}/trigger", body
        )


class _SegmentsClient:
    def __init__(self, client: "BaobabMail") -> None:
        self._client = client

    def list(self, audience_id: Optional[str] = None) -> Dict[str, Any]:
        suffix = f"?{urllib.parse.urlencode({'audience_id': audience_id})}" if audience_id else ""
        return self._client._request("GET", f"/segments{suffix}")

    def get(self, segment_id: str) -> Dict[str, Any]:
        return self._client._request("GET", f"/segments/{urllib.parse.quote(segment_id, safe='')}")

    def create(
        self,
        *,
        audience_id: str,
        name: str,
        rules: List[Dict[str, Any]],
        match_type: str = "all",
        description: Optional[str] = None,
    ) -> Dict[str, Any]:
        payload: Dict[str, Any] = {
            "audience_id": audience_id,
            "name": name,
            "match_type": match_type,
            "rules": rules,
        }
        if description is not None:
            payload["description"] = description
        return self._client._request("POST", "/segments", payload)


class _BroadcastsClient:
    def __init__(self, client: "BaobabMail") -> None:
        self._client = client

    def list(self) -> Dict[str, Any]:
        return self._client._request("GET", "/broadcasts")

    def create(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        return self._client._request("POST", "/broadcasts", payload)

    def send(self, broadcast_id: str) -> Dict[str, Any]:
        return self._client._request("POST", f"/broadcasts/{urllib.parse.quote(broadcast_id, safe='')}/send")

    def select_ab_winner(self, broadcast_id: str, winner: Optional[str] = None) -> Dict[str, Any]:
        body: Dict[str, Any] = {"winner": winner} if winner in ("A", "B") else {}
        return self._client._request(
            "POST", f"/broadcasts/{urllib.parse.quote(broadcast_id, safe='')}/ab-winner", body
        )


def verify_webhook_signature(payload: str, signature_header: str, secret: str) -> bool:
    if not signature_header or not secret:
        return False
    clean_secret = secret[6:] if secret.startswith("whsec_") else secret
    digest = hmac.new(clean_secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).digest()
    expected_hex = digest.hex()
    expected_b64 = base64.b64encode(digest).decode("ascii")
    for part in signature_header.split():
        candidate = part.removeprefix("sha256=").removeprefix("v1,").strip()
        if hmac.compare_digest(candidate, expected_hex) or hmac.compare_digest(candidate, expected_b64):
            return True
    return False


class BaobabMail:
    def __init__(self, api_key: str, base_url: str = "https://baobabmail.dev/api", timeout: float = 15.0) -> None:
        if not api_key or not api_key.strip():
            raise ValueError("BaobabMail requires an API key (bm_...).")
        self.api_key = api_key.strip()
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.emails = _EmailsClient(self)
        self.domains = _DomainsClient(self)
        self.templates = _TemplatesClient(self)
        self.inboxes = _InboxesClient(self)
        self.events = _EventsClient(self)
        self.automations = _AutomationsClient(self)
        self.segments = _SegmentsClient(self)
        self.broadcasts = _BroadcastsClient(self)

    def metrics(self) -> Dict[str, Any]:
        return self._request("GET", "/metrics")

    def analytics_lifecycle(self) -> Dict[str, Any]:
        return self._request("GET", "/analytics/lifecycle")

    def _request(
        self,
        method: str,
        path: str,
        body: Optional[Dict[str, Any]] = None,
        headers: Optional[Dict[str, str]] = None,
    ) -> Dict[str, Any]:
        req_headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "User-Agent": "baobabmail-python/1.1.0",
        }
        if headers:
            req_headers.update(headers)
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(f"{self.base_url}{path}", data=data, headers=req_headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as exc:
            raw = exc.read().decode("utf-8", errors="replace")
            try:
                parsed = json.loads(raw)
            except Exception:
                parsed = {"error": raw or f"HTTP {exc.code}"}
            raise BaobabMailError(str(parsed.get("error", f"HTTP {exc.code}")), exc.code, parsed) from exc


__all__ = ["BaobabMail", "BaobabMailError", "verify_webhook_signature"]
