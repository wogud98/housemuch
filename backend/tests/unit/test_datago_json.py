"""JSON 목록형 공공데이터 응답 해석 테스트 (app/clients/datago.parse_json_items)."""

import json

import pytest

from app.clients.datago import DatagoError, parse_json_items


def test_response_wrapper_with_item_list() -> None:
    text = json.dumps(
        {
            "response": {
                "header": {"resultCode": "00", "resultMsg": "NORMAL SERVICE."},
                "body": {"items": {"item": [{"a": 1}, {"a": 2}]}, "totalCount": "12"},
            }
        }
    )
    page = parse_json_items(text, page=3)
    assert page.items == [{"a": 1}, {"a": 2}]
    assert (page.total_count, page.page) == (12, 3)


def test_plain_body_with_list_and_single_item_object() -> None:
    plain = json.dumps(
        {"header": {"resultCode": "00"}, "body": {"items": [{"a": 1}], "totalCount": 1}}
    )
    assert parse_json_items(plain, page=1).items == [{"a": 1}]
    single = json.dumps({"response": {"body": {"items": {"item": {"a": 9}}, "totalCount": 1}}})
    assert parse_json_items(single, page=1).items == [{"a": 9}]  # 1건이면 객체로 온다


def test_empty_page() -> None:
    text = json.dumps(
        {"response": {"header": {"resultCode": "00"}, "body": {"items": "", "totalCount": 0}}}
    )
    page = parse_json_items(text, page=1)
    assert (page.items, page.total_count) == ([], 0)


def test_nodata_code_means_empty_page() -> None:
    # 실제 응답(2026-11-19, 학교 API): 조건에 맞는 자료가 없으면 resultCode "03" + body null
    text = json.dumps({"header": {"resultCode": "03", "resultMsg": "NODATA_ERROR"}, "body": None})
    page = parse_json_items(text, page=1)
    assert (page.items, page.total_count) == ([], 0)


def test_errors_are_raised_without_details_leaking() -> None:
    key_error = json.dumps(
        {
            "OpenAPI_ServiceResponse": {
                "cmmMsgHeader": {"errMsg": "SERVICE_KEY_IS_NOT_REGISTERED_ERROR"}
            }
        }
    )
    with pytest.raises(DatagoError, match="SERVICE_KEY_IS_NOT_REGISTERED_ERROR"):
        parse_json_items(key_error, page=1)
    with pytest.raises(DatagoError, match="resultCode 30"):
        parse_json_items(
            json.dumps({"header": {"resultCode": "30", "resultMsg": "KEY ERROR"}}), page=1
        )
    with pytest.raises(DatagoError, match="JSON이 아닌"):
        parse_json_items("<html>", page=1)
