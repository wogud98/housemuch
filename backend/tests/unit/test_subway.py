"""지하철 노선 변환 규칙 테스트."""

from typing import Any

from app.domain.subway import DEFAULT_COLOUR, line_colour, line_name, relations_to_features


def test_direction_is_removed_from_line_name() -> None:
    assert line_name({"name": "서울 지하철 3호선: 대화 → 오금"}) == "서울 지하철 3호선"
    assert line_name({"name": "부산 도시철도 3호선 (대저방향)"}) == "부산 도시철도 3호선"
    assert line_name({"name": "x", "name:ko": "서울 지하철 2호선: 외선순환"}) == "서울 지하철 2호선"


def test_colour_is_validated() -> None:
    assert line_colour({"colour": "#00a23f"}) == "#00A23F"
    assert line_colour({"colour": "green"}) == DEFAULT_COLOUR  # 색 이름은 쓰지 않는다
    assert line_colour({}) == DEFAULT_COLOUR


def way(ref: int, role: str = "") -> dict[str, Any]:
    return {
        "type": "way",
        "ref": ref,
        "role": role,
        "geometry": [{"lat": 37.5, "lon": 127.0}, {"lat": 37.6, "lon": 127.1}],
    }


def test_both_directions_of_a_line_share_tracks_once() -> None:
    up: dict[str, Any] = {
        "tags": {"name": "서울 지하철 3호선: 대화 → 오금", "colour": "#ED6C00"},
        "members": [way(1), way(2)],
    }
    down: dict[str, Any] = {
        "tags": {"name": "서울 지하철 3호선: 오금 → 대화", "colour": "#ED6C00"},
        "members": [way(2), way(1), way(3)],
    }
    stop = {"type": "node", "ref": 9, "role": "stop"}
    up["members"].append(stop)

    features = relations_to_features([up, down])

    assert len(features) == 3  # 선로 1, 2, 3을 한 번씩만
    assert {f["properties"]["line"] for f in features} == {"서울 지하철 3호선"}
    assert features[0]["geometry"]["coordinates"] == [[127.0, 37.5], [127.1, 37.6]]
    assert features[0]["tippecanoe"]["layer"] == "subway"


def test_platform_ways_and_short_geometry_are_skipped() -> None:
    rel = {
        "tags": {"name": "A선"},
        "members": [
            way(1, "platform"),
            {"type": "way", "ref": 2, "role": "", "geometry": [{"lat": 1, "lon": 1}]},
        ],
    }
    assert relations_to_features([rel]) == []
