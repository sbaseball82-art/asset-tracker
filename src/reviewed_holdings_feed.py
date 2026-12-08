"""Explicit, repository-reviewed issuer input. No network or implicit permissions."""
import hashlib
import json
from pathlib import Path
from src.portfolio_lookthrough import SOURCE_HOSTS, day, issuer_record, text

def _unique_object(pairs):
    """Reject ambiguous JSON before digest or permission checks."""
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError("duplicate issuer JSON key")
        obj[key] = value
    return obj

def _reject_constant(value):
    raise ValueError("nonfinite issuer JSON constant")

def load_reviewed_feed(path):
    if path is None:
        return None
    raw=Path(path).read_bytes()
    if len(raw)>12_000_000:
        raise ValueError("oversized issuer input")
    manifest=json.loads(raw, object_pairs_hook=_unique_object, parse_constant=_reject_constant)
    if not isinstance(manifest,dict) or set(manifest)!={"schema_version","instruments"} or type(manifest["schema_version"]) is not int or manifest["schema_version"]!=1 or not isinstance(manifest["instruments"],dict):
        raise ValueError("invalid reviewed feed manifest")
    records={}
    for symbol,entry in manifest["instruments"].items():
        if symbol not in SOURCE_HOSTS or not isinstance(entry,dict) or set(entry)!={"record","review","sha256"}:
            raise ValueError("unknown issuer or unexpected fields")
        record,review=entry["record"],entry["review"]
        if not isinstance(review,dict) or set(review)!={"permission_evidence","approved_for_public_derived_output","reviewed_on"} or review["approved_for_public_derived_output"] is not True or not text(review["permission_evidence"]):
            raise ValueError("issuer redistribution permission not reviewed")
        reviewed=day(review["reviewed_on"])
        if not isinstance(record,dict) or set(record)!={"verified","instrument","date_kind","source_url","as_of","items"}:
            raise ValueError("invalid issuer record fields")
        asof=day(record["as_of"])
        if reviewed<asof:
            raise ValueError("review precedes data")
        if not isinstance(record["items"],list) or any(not isinstance(r,dict) or not {"ticker","weight_pct","asset_class"}<=set(r) or not set(r)<={"ticker","weight_pct","asset_class","name","sector"} for r in record["items"]):
            raise ValueError("unexpected constituent fields")
        canonical=json.dumps(record,sort_keys=True,separators=(",",":"),ensure_ascii=False,allow_nan=False).encode()
        if hashlib.sha256(canonical).hexdigest()!=entry["sha256"]:
            raise ValueError("issuer input digest mismatch")
        issuer_record(symbol,record,asof)
        records[symbol]=record
    return {"is_sample":False,"instruments":records}
