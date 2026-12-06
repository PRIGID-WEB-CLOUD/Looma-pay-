"""Official Looma Pay Python Core SDK (Programme 12). Zero external dependencies."""

from __future__ import annotations

import hashlib
import hmac
import json
import time
import urllib.error
import urllib.request
from typing import Any, Dict, Optional


class LoomaPayApiError(Exception):
    def __init__(self, message: str, status: int, code: Optional[str] = None) -> None:
        super().__init__(message)
        self.status = status
        self.code = code


class LoomaPayClient:
    def __init__(
        self,
        api_key: str,
        base_url: str = "https://api.loomapay.com",
        looma_account: Optional[str] = None,
        timeout: int = 20,
    ) -> None:
        if not api_key or not api_key.strip():
            raise ValueError("LoomaPayClient requires a non-empty api_key.")
        self.api_key = api_key.strip()
        self.base_url = base_url.rstrip("/")
        self.looma_account = looma_account
        self.timeout = timeout

    def request(
        self,
        method: str,
        path: str,
        payload: Optional[Dict[str, Any]] = None,
        idempotency_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "User-Agent": "looma-pay-python-sdk/1.0.0",
        }
        if idempotency_key:
            headers["Idempotency-Key"] = idempotency_key
        if self.looma_account:
            headers["Looma-Account"] = self.looma_account

        data = json.dumps(payload).encode("utf-8") if payload is not None else None
        req = urllib.request.Request(
            f"{self.base_url}{path}", data=data, headers=headers, method=method.upper()
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            raw = exc.read().decode("utf-8", errors="ignore")
            try:
                parsed = json.loads(raw)
                raise LoomaPayApiError(parsed.get("error", raw), exc.code, parsed.get("code"))
            except json.JSONDecodeError:
                raise LoomaPayApiError(raw or f"HTTP {exc.code}", exc.code)

    def create_checkout_session(self, payload: Dict[str, Any], idempotency_key: Optional[str] = None) -> Dict[str, Any]:
        return self.request("POST", "/v1/checkout/sessions", payload, idempotency_key)

    def create_invoice(self, payload: Dict[str, Any], idempotency_key: Optional[str] = None) -> Dict[str, Any]:
        return self.request("POST", "/v1/invoices", payload, idempotency_key)

    def create_fx_quote(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        return self.request("POST", "/v1/fx/quotes", payload)

    def create_split_payment(self, payload: Dict[str, Any], idempotency_key: Optional[str] = None) -> Dict[str, Any]:
        return self.request("POST", "/v1/marketplace/splits", payload, idempotency_key)

    @staticmethod
    def verify_webhook_signature(
        raw_body: str, signature_header: str, secret: str, tolerance_seconds: int = 300
    ) -> bool:
        parts: Dict[str, str] = {}
        for segment in signature_header.split(","):
            if "=" in segment:
                k, v = segment.split("=", 1)
                parts[k.strip()] = v.strip()
        if "t" not in parts or "v1" not in parts:
            return False
        ts = int(parts["t"])
        if abs(int(time.time()) - ts) > tolerance_seconds:
            return False
        expected = hmac.new(
            secret.encode("utf-8"), f"{ts}.{raw_body}".encode("utf-8"), hashlib.sha256
        ).hexdigest()
        return hmac.compare_digest(parts["v1"], expected)
