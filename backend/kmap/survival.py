"""Three-life ranked sessions with one authoritative clock per issued question."""

from datetime import timedelta
from random import sample

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from . import drills, gameplay, views
from .models import SurvivalRun
from .reverse import grade_groups


MODES = ("practice", "reverse", *drills.MODES)


def issue(run):
    # The bag survives resuming the session, including across difficulty changes.
    if not run.modes_left:
        run.modes_left = sample(MODES, len(MODES))
        if run.previous and run.modes_left[0] == run.previous["mode"]:
            run.modes_left.reverse()
    mode = run.modes_left.pop(0)
    if mode in drills.MODES:
        board = drills.generate(run.difficulty, mode)
    else:
        board = gameplay.question(run.difficulty, reverse=mode == "reverse")
    run.question = {**board, "mode": mode}
    run.question_id += 1
    # Generation time should never reduce the player's allowance.
    run.expires_at = timezone.now() + timedelta(seconds=run.time_limit)


def grade(board, data):
    mode = board["mode"]
    answer = views.submission(data)
    if mode == "optimize":
        if "map_terms" not in data:
            raise ValidationError({"error": "Submit your completed map and expression together."})
        return {**drills.grade(board, answer, map_terms=data["map_terms"]), "submitted_answer": answer}
    if "map_terms" in data:
        raise ValidationError({"error": "Only Optimize it accepts a completed map."})
    if mode == "reverse":
        return grade_groups(board, answer, term_indices=data.get("term_indices"))
    if mode == "error":
        selected = answer if isinstance(answer, list) else [answer]
        return {**drills.grade(board, selected), "submitted_error_indices": selected}
    return {**drills.grade(board, answer), "submitted_answer": answer}


def review(board, graded):
    """Save the lost problem and its solution, even on a timeout."""
    last = board.copy()
    if board["mode"] in drills.MODES:
        last = drills.public(board)
        last["prompt_expression"] = last["expression"]
    if board["mode"] != "reverse":
        last.update(drills.solution(board))
    if graded:
        for key in (
            "feedback", "submitted_answer", "term_indices", "submitted_error_indices",
            "submitted_map_terms", "map_feedback",
        ):
            if key in graded:
                last[key] = graded[key]
    return last


def completed_runs():
    return SurvivalRun.objects.filter(lives=0)


def reviewing(run):
    # Only issue() increments the ID. A loss leaves the answered problem
    # current until the player explicitly requests the next one.
    return bool(run.lives and run.previous and run.previous["question_id"] == run.question_id)


def state(run):
    common = {
        "username": run.username, "difficulty": run.difficulty, "questions_solved": run.questions_solved,
        "lives": run.lives, "game_over": run.lives == 0, "previous": run.previous,
    }
    if not run.lives:
        rows = completed_runs()
        return {
            **common, "last_map": run.question,
            "rank": rows.filter(questions_solved__gt=run.questions_solved).count() + 1,
            "leaderboard": gameplay.standings(rows, "questions_solved", 10, run.pk),
        }
    ids = {"session_id": str(run.session_id), "question_id": run.question_id}
    if reviewing(run):
        return {**common, **ids, "reviewing": True, "last_map": run.question}
    board = run.question
    prompt = drills.public(board) if board["mode"] in drills.MODES else gameplay.prompt(board, ranked=True)
    return {
        **common, **ids, **prompt, "mode": board["mode"],
        "server_time": timezone.now(), "expires_at": run.expires_at, "time_limit": run.time_limit,
    }


def late_submission(board, data):
    """A draft arriving at expiry can explain the attempt but cannot earn points."""
    fields = ("answer", "groups", "error_indices", "error_index")
    if "question_id" not in data or not any(key in data for key in fields):
        return None
    try:
        graded = grade(board, data)
    except ValidationError:
        # An incomplete drawing or empty input must not block the timeout.
        return None
    if graded["result"] == 1:
        graded["feedback"]["message"] = "Your answer was correct. It arrived after time ran out."
        if board["mode"] == "reverse" and "term_indices" in data:
            graded["term_indices"] = data["term_indices"]
    return graded


@transaction.atomic
def update(data, *, action):
    question_id = data.get("question_id")
    if action != "resume" or "question_id" in data:
        if type(question_id) is not int or question_id < 1:
            raise ValidationError({"error": "A valid question ID is required."})
    try:
        run = SurvivalRun.objects.select_for_update().get(session_id=views.session_id(data))
    except SurvivalRun.DoesNotExist:
        raise NotFound({"error": "Survival session not found. Start a new game."})

    # An old check or timeout notification can never spend another life or
    # solve the next question, even if the previous response was lost.
    if not run.lives or (question_id is not None and question_id != run.question_id):
        return state(run)
    if reviewing(run):
        if action == "next":
            issue(run)
            run.save()
        return state(run)
    if action == "next":
        return state(run)
    expired = timezone.now() >= run.expires_at
    if action == "resume" and not expired:
        return state(run)

    graded = late_submission(run.question, data) if expired else grade(run.question, data)
    correct = not expired and graded["result"] == 1
    if correct:
        run.questions_solved += 1
        message = "Correct!"
    else:
        run.lives -= 1
        message = "Time ran out. You lost a life." if expired else "Incorrect. You lost a life."
    run.previous = {
        "question_id": run.question_id, "mode": run.question["mode"],
        "correct": correct, "timed_out": expired, "message": message,
    }
    if correct:
        issue(run)
    else:
        run.question = review(run.question, graded)
        if not run.lives:
            run.modes_left = []
    run.save()
    return state(run)


class StartSurvival(APIView):
    def post(self, request):
        run = SurvivalRun(username=views.username(views.payload(request.data)))
        issue(run)
        run.save()
        return Response(state(run))


class CheckSurvival(APIView):
    def post(self, request):
        return Response(update(views.payload(request.data), action="check"))


class ResumeSurvival(APIView):
    def post(self, request):
        return Response(update(views.payload(request.data), action="resume"))


class NextSurvival(APIView):
    def post(self, request):
        return Response(update(views.payload(request.data), action="next"))


class SurvivalLeaderboard(APIView):
    def get(self, request):
        return Response({"leaderboard": gameplay.standings(completed_runs(), "questions_solved", 100)})
