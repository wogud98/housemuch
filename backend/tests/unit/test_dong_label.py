"""동 이름 표기(domain/regions.dong_label)."""

import pytest

from app.domain.regions import dong_label


@pytest.mark.parametrize(
    ("full", "label"),
    [
        ("서울특별시 서초구 잠원동", "서초구 잠원동"),
        ("경기도 수원시 장안구 파장동", "장안구 파장동"),
        ("경기도 구리시 갈매동", "구리시 갈매동"),
        ("세종특별자치시 조치원읍", "세종특별자치시 조치원읍"),
        ("잠원동", "잠원동"),
    ],
)
def test_dong_label(full: str, label: str) -> None:
    assert dong_label(full) == label
