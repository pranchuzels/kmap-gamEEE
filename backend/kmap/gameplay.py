"""Question state and scoring. Only ranked modes retain sessions in the database."""

from datetime import timedelta
from math import ceil

from django.core import signing
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import APIException, NotFound, ValidationError

from . import drills, feedback, kmap_solver
from .models import DailyAttempt, DailyChallenge, DailyChallengeResult, TimeAttackResult, TimeAttackRun
from .reverse import grade_groups, restore_board

TIME_LIMITS = {1: 60, 2: 180, 3: 300}
PRACTICE_SALT = "kmap.practice.v1"
FORMS = ("min", "max")


class Conflict(APIException):
    status_code = 409


def question(level, allow_dont_cares=True, *, forms=FORMS, reverse=False):
    options = {"form_override": forms[0]} if len(forms) == 1 else {}
    size, form, terms, xs, groups = kmap_solver.randomizeQuestion(
        difficulty=level, num_dc_override=None if allow_dont_cares else 0, **options
    )
    board = {
        "q_num_var": size, "q_form": form, "q_terms": terms,
        "q_dont_cares": xs, "q_groupings": groups,
    }
    if reverse:
        solution = kmap_solver.tutorial_solve(size, terms, xs, form)
        board.update(reverse=True, expression=solution["expression"], q_groupings=solution["groupings"])
    return board


def prompt(board, *, ranked=False):
    """Expose only the question fields allowed during play."""
    reverse = board.get("reverse", False)
    visible = {
        "reverse": reverse, "q_num_var": board["q_num_var"], "q_form": board["q_form"],
        "q_dont_cares": board["q_dont_cares"], "q_terms": [] if reverse else board["q_terms"],
        "q_groupings": [] if ranked or reverse else board["q_groupings"],
    }
    if reverse:
        visible["expression"] = board["expression"]
    return visible


def grade(board, answer):
    if not isinstance(answer, str):
        raise ValidationError({"error": "This question requires an expression."})
    return kmap_solver.minimizeAndCheck(
        board["q_num_var"], board["q_terms"], board["q_dont_cares"], board["q_form"], answer
    )


def practice(username, difficulty, allow_dont_cares, score=0, *, forms=FORMS, reverse=False, mode="practice"):
    level = difficulty if difficulty != 5 else 1 + (score >= 5) + (score >= 10)
    if mode in drills.MODES:
        visible = drills.public(drills.generate(level, mode, allow_dont_cares, forms))
    else:
        visible = prompt(question(level, allow_dont_cares, forms=forms, reverse=reverse))
    state = {
        "score": score, "difficulty": difficulty,
        "allow_dont_cares": allow_dont_cares, "forms": list(forms),
        **visible,
    }
    if username:
        state["username"] = username
    # Local practice can be replayed. Its token is never accepted by a ranked endpoint.
    state["practice_token"] = signing.dumps(state, salt=PRACTICE_SALT)
    return state


def _practice_state(token):
    if not isinstance(token, str) or not token.isascii() or len(token) > 16384:
        raise ValidationError({"error": "A practice question is required."})
    try:
        return signing.loads(token, salt=PRACTICE_SALT)
    except signing.BadSignature:
        raise ValidationError({"error": "Invalid practice question. Start a new game."})


def _next_practice(state, score):
    return practice(
        state.get("username"), state["difficulty"], state["allow_dont_cares"], score,
        forms=state.get("forms", FORMS), reverse=state.get("reverse", False),
        mode=state.get("mode", "practice"),
    )


def _map_key(state):
    # Reverse prompts hide the target cells. For other modes, reshuffling
    # the terms of the same map would make a poor replacement question.
    target = state["expression"] if state.get("reverse") else frozenset(state["q_terms"])
    return state["q_num_var"], state["q_form"], target, frozenset(state["q_dont_cares"])


def regenerate_practice(token):
    state = _practice_state(token)
    current = _map_key(state)
    for _ in range(8):
        replacement = _next_practice(state, state["score"])
        if _map_key(replacement) != current:
            return replacement
    raise Conflict({"error": "Could not generate a different question. Please try again."})


def check_practice(token, answer, *, term_indices=None, map_terms=drills.NO_MAP):
    state = _practice_state(token)
    reverse = state.get("reverse", False)
    if reverse:
        if map_terms is not drills.NO_MAP:
            raise ValidationError({"error": "Reverse K-map requires groups only."})
        # Signed practice tokens are readable. Recover the key from the trusted
        # expression and Xs instead of sending the solution in the token.
        board = restore_board(state)
        response = grade_groups(board, answer, term_indices=term_indices)
        response.update(
            answers=[board["expression"]], q_terms=board["q_terms"], q_groupings=board["q_groupings"]
        )
    else:
        response = drills.grade(state, answer, map_terms=map_terms)
        if response["result"] < 0:
            return response
    if response["result"] == 0:
        # Keep this exact question, even if a progressive streak just ended.
        response["retry_token"] = signing.dumps({**state, "score": 0}, salt=PRACTICE_SALT)
    score = state["score"] + 1 if response["result"] == 1 else 0
    response["next_user"] = _next_practice(state, score)
    return response


def standings(rows, field, limit=None, current_id=None):
    """Assign competition ranks (1, 1, 3). Keep tied rows in submission order."""
    order = "-" + field if field == "questions_solved" else field
    entries = rows.order_by(order, "pk").values("id", "username", field)[:limit]
    previous = None
    rank = 0
    for index, row in enumerate(entries, start=1):
        if row[field] != previous:
            previous = row[field]
            rank = index
        row["rank"] = rank
        row["is_current"] = row.pop("id") == current_id
    return list(entries)


def todays_challenge():
    today = timezone.now().date()
    existing = DailyChallenge.objects.filter(date=today).first()
    if existing and existing.terms:
        return existing

    # Publish a complete puzzle in one insert, even if two requests race at midnight.
    size, form, terms, xs, groups = kmap_solver.randomizeQuestion(difficulty=3)
    fields = dict(num_var=size, form=form, terms=terms, dont_cares=xs, groupings=groups)
    if existing:
        # Repair an empty placeholder left by the old two-step generator.
        DailyChallenge.objects.filter(pk=existing.pk, terms=[]).update(**fields)
        existing.refresh_from_db()
        return existing
    return DailyChallenge.objects.get_or_create(date=today, defaults=fields)[0]


def daily_board(challenge):
    # Old generators could repeat an X or put it in both lists. Honor the visible X.
    xs = set(challenge.dont_cares)
    terms = sorted(set(challenge.terms) - xs)
    return {
        "q_num_var": challenge.num_var, "q_form": challenge.form,
        "q_terms": terms, "q_dont_cares": sorted(xs), "q_groupings": [],
    }


def daily_rows(challenge):
    return challenge.results.filter(completion_time_seconds__isnull=False)


def daily_rank(rows, result):
    return rows.filter(completion_time_seconds__lt=result.completion_time_seconds).count() + 1


def start_daily(username, resume_id, start_id):
    challenge = todays_challenge()
    rows = daily_rows(challenge)
    previous = rows.filter(username__iexact=username).first()
    if previous:
        rank = daily_rank(rows, previous)
        raise Conflict({"error": f"Already completed today in {previous.completion_time_seconds}s (rank #{rank})."})
    attempt, created = DailyAttempt.objects.get_or_create(
        daily_challenge=challenge, username_key=username.casefold(),
        defaults={"username": username, "time_started": timezone.now(), "start_id": start_id},
    )
    # A lost first response can be retried before the browser knows the server UUID.
    retry = start_id is not None and start_id == attempt.start_id
    if not created and attempt.pk != resume_id and not retry:
        raise Conflict({"error": "This name has a daily attempt in progress. Resume in the original browser."})
    return {
        "session_id": str(attempt.pk), "username": attempt.username, "difficulty": 4,
        "score": 0, "time_started": attempt.time_started, "server_time": timezone.now(),
        **daily_board(challenge),
    }


def daily_attempt(session_id, lock=False):
    attempts = DailyAttempt.objects.select_related("daily_challenge")
    if lock:
        attempts = attempts.select_for_update(of=("self",))
    try:
        return attempts.get(pk=session_id)
    except DailyAttempt.DoesNotExist:
        raise NotFound({"error": "Daily attempt not found. Start a new game."})


@transaction.atomic
def check_daily(session_id, answer):
    attempt = daily_attempt(session_id, lock=True)
    now = timezone.now()
    board = daily_board(attempt.daily_challenge)
    result, answers = grade(board, answer)
    if result != 1:
        return {"result": result, "answers": []}

    # The issued challenge remains authoritative if midnight passes. A retry
    # after a dropped response reads the original time without updating it.
    completion, _ = DailyChallengeResult.objects.get_or_create(
        daily_challenge=attempt.daily_challenge, username=attempt.username,
    )
    if completion.completion_time_seconds is None:
        completion.completion_time_seconds = max(1, int((now - attempt.time_started).total_seconds()))
        completion.completed_at = now
        completion.score = 1
        completion.save(update_fields=["completion_time_seconds", "completed_at", "score"])
    solution = kmap_solver.tutorial_solve(
        board["q_num_var"], board["q_terms"], board["q_dont_cares"], board["q_form"]
    )
    return {
        "result": 1, "answers": answers, "score": 1, "q_groupings": solution["groupings"],
        "elapsed_seconds": completion.completion_time_seconds,
    }


def finish_daily(session_id):
    attempt = daily_attempt(session_id)
    rows = daily_rows(attempt.daily_challenge)
    result = rows.filter(username=attempt.username).first()
    if not result:
        raise Conflict({"error": "Solve the daily map before finishing."})
    return {
        "username": attempt.username, "score": result.score,
        "elapsed_seconds": result.completion_time_seconds, "rank": daily_rank(rows, result),
        "leaderboard": standings(rows, "completion_time_seconds", 5, result.pk),
    }


def daily_summary(username, limit=None):
    challenge = todays_challenge()
    rows = daily_rows(challenge)
    mine = rows.filter(username__iexact=username).first() if username else None
    summary = {
        "date": challenge.date, "total_participants": rows.count(), "user_completed": bool(mine),
        "leaderboard": standings(rows, "completion_time_seconds", limit, mine.pk if mine else None),
    }
    if mine:
        summary.update(user_time=mine.completion_time_seconds, user_rank=daily_rank(rows, mine))
    return summary


def active_attack(run):
    now = timezone.now()
    return {
        "session_id": str(run.pk), "question_id": run.questions_solved + 1,
        "username": run.username, "difficulty": run.difficulty,
        "questions_solved": run.questions_solved, "game_over": False,
        "server_time": now, "expires_at": run.expires_at,
        "time_remaining": max(0, ceil((run.expires_at - now).total_seconds())),
        **prompt(run.question, ranked=True),
    }


def start_attack(username, difficulty, *, reverse=False):
    board = question(difficulty, reverse=reverse)
    run = TimeAttackRun.objects.create(
        username=username, difficulty=difficulty, question=board,
        expires_at=timezone.now() + timedelta(seconds=TIME_LIMITS[difficulty]),
    )
    return active_attack(run)


def close_attack(run, now):
    board = run.question or {}
    reverse = board.get("reverse", False)
    if not run.finished_at:
        # Turn the last issued question into a review only once the run ends.
        # A retry or a resumed timeout must return the same map and colors.
        if not reverse:
            solution = kmap_solver.tutorial_solve(
                board["q_num_var"], board["q_terms"], board["q_dont_cares"], board["q_form"]
            )
            board.update(q_groupings=solution["groupings"], expression=solution["expression"])
        if not run.failed and run.questions_solved:
            run.result = TimeAttackResult.objects.create(
                username=run.username, difficulty=run.difficulty, reverse=reverse,
                questions_solved=run.questions_solved,
            )
        run.finished_at = now
        run.save()

    rows = TimeAttackResult.objects.filter(difficulty=run.difficulty, reverse=reverse)
    rank = rows.filter(questions_solved__gt=run.questions_solved).count() + 1 if run.result_id else None
    return {
        "game_over": True, "is_valid": not run.failed, "reverse": reverse,
        "username": run.username, "difficulty": run.difficulty,
        "questions_solved": run.questions_solved, "rank": rank,
        "last_map": run.question or None,  # Older completed runs discarded their question.
        "leaderboard": standings(rows, "questions_solved", 10, run.result_id),
    }


@transaction.atomic
def update_attack(session_id, question_id=None, answer=None, *, term_indices=None):
    """Serialize checking, expiration and repeated finish requests on the same run."""
    try:
        run = TimeAttackRun.objects.select_for_update().get(pk=session_id)
    except TimeAttackRun.DoesNotExist:
        raise NotFound({"error": "Time Attack session not found. Start a new game."})
    now = timezone.now()
    if run.finished_at or now >= run.expires_at:
        return close_attack(run, now)
    if question_id != run.questions_solved + 1:
        # Early finish or a retry for an already graded question. Resync the client.
        return active_attack(run)

    reverse = run.question.get("reverse", False)
    if reverse:
        submission = grade_groups(run.question, answer, term_indices=term_indices)
        result = submission["result"]
        answer = submission["submitted_answer"]
        explanation = submission["feedback"]
    else:
        result, answers = grade(run.question, answer)
        if result != 1:
            explanation, _ = feedback.explain(run.question, answer, result, answers)
    if result != 1:
        # Save only the submission that ended the run. A later finish request
        # can recover the same feedback without grading a retry or a late answer.
        run.question.update(submitted_answer=answer, feedback=explanation)
        if reverse and term_indices is not None:
            run.question["term_indices"] = term_indices
        run.failed = True
        return close_attack(run, now)
    run.questions_solved += 1
    next_question = question(run.difficulty, reverse=reverse)
    # Count a timely submission, but don't review a map the player never saw.
    now = timezone.now()
    if now >= run.expires_at:
        return close_attack(run, now)
    run.question = next_question
    run.save(update_fields=["questions_solved", "question"])
    return {**active_attack(run), "result": 1}
