"""정기 작업 시각(한국 시간): 의견 삭제·아침 메일이 실제로 등록돼 있는지(2026-11-26 검토에서 아침 메일 누락을 잡음)."""

from app.workers.main import WorkerSettings


def _schedule() -> dict[str, tuple[object, object]]:
    return {c.name: (c.hour, c.minute) for c in WorkerSettings.cron_jobs}


def test_feedback_jobs_are_scheduled() -> None:
    s = _schedule()
    assert s["cron:feedback_digest"] == (7, 0)  # 매일 아침 7시 의견 메일
    assert s["cron:purge_old_records"] == (
        3,
        30,
    )  # 매일 새벽 보관 기간 지난 기록(의견·👍/👎·이용 기록) 지우기
    assert s["cron:daily_refresh"] == (4, 0)


def test_every_cron_job_is_also_a_registered_function() -> None:
    names = {f.__name__ for f in WorkerSettings.functions}
    assert {n.removeprefix("cron:") for n in _schedule()} <= names
