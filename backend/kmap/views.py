"""HTTP boundary for K-map practice, tutorials and ranked games."""

from uuid import UUID

from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from . import gameplay, kmap_solver
from .models import TimeAttackResult, User
from .serializers import UserSerializer
from .usernames import validate_username


DIFFICULTIES = {"easy": 1, "medium": 2, "hard": 3, "timed": 4, "progressive": 5}


def payload(data):
    if not isinstance(data, dict):
        raise ValidationError({"error": "Expected a JSON object."})
    return data


def username(data, *, required=True):
    raw = data.get("username")
    name = " ".join(raw.split()) if isinstance(raw, str) else ""
    if not required and (raw is None or (isinstance(raw, str) and not name)):
        return None
    error = validate_username(name)
    if error:
        raise ValidationError({"error": error})
    return name


def session_id(data, key="session_id"):
    value = data.get(key)
    if isinstance(value, str):
        try:
            return UUID(value)
        except ValueError:
            pass
    raise ValidationError({"error": "A valid session ID is required."})


def answer(data):
    value = data.get("answer")
    if not isinstance(value, str) or not value.strip() or len(value) > 2048:
        raise ValidationError({"error": "Enter an expression of up to 2048 characters."})
    return value


class CheckUser(APIView):
    def get(self, request):
        return Response(UserSerializer(User.objects.all(), many=True).data)

    def post(self, request):
        data = payload(request.data)
        mode = data.get("difficulty")
        if not isinstance(mode, str) or mode not in DIFFICULTIES:
            raise ValidationError({"error": "Choose a valid difficulty."})
        name = username(data, required=mode == "timed")
        if mode == "timed":
            resume = session_id(data) if data.get("session_id") else None
            start_id = session_id(data, "start_id") if data.get("start_id") else None
            return Response(gameplay.start_daily(name, resume, start_id))
        allow_x = data.get("allow_dont_cares", True)
        if not isinstance(allow_x, bool):
            raise ValidationError({"error": "Choose whether to allow don't-cares."})
        return Response(gameplay.practice(name, DIFFICULTIES[mode], allow_x))


class CheckAnswer(APIView):
    def post(self, request):
        data = payload(request.data)
        if data.get("type") != 0:
            raise ValidationError({"error": "Submit an answer to advance."})
        user = payload(data.get("user"))
        expression = answer(user)
        if "session_id" in user:
            return Response(gameplay.check_daily(session_id(user), expression))
        token = user.get("practice_token")
        if not isinstance(token, str) or not token.isascii() or len(token) > 16384:
            raise ValidationError({"error": "A practice question is required."})
        return Response(gameplay.check_practice(token, expression))


class FinishTimedChallenge(APIView):
    def post(self, request):
        return Response(gameplay.finish_daily(session_id(payload(request.data))))


class GetDailyChallenge(APIView):
    def get(self, request):
        # The actual puzzle is issued together with a start time by POST /user.
        return Response(gameplay.daily_summary(request.query_params.get("username"), limit=10))


class GetDailyChallengeLeaderboard(APIView):
    def get(self, request):
        return Response(gameplay.daily_summary(request.query_params.get("username")))


class StartTimeAttack(APIView):
    def post(self, request):
        data = payload(request.data)
        difficulty = data.get("difficulty")
        if type(difficulty) is not int or difficulty not in gameplay.TIME_LIMITS:
            raise ValidationError({"error": "Choose a valid Time Attack difficulty."})
        return Response(gameplay.start_attack(username(data), difficulty))


class CheckTimeAttackAnswer(APIView):
    def post(self, request):
        data = payload(request.data)
        question_id = data.get("question_id")
        if type(question_id) is not int or question_id < 1:
            raise ValidationError({"error": "A valid question ID is required."})
        return Response(gameplay.update_attack(session_id(data), question_id, answer(data)))


class FinishTimeAttack(APIView):
    def post(self, request):
        return Response(gameplay.update_attack(session_id(payload(request.data))))


class GetTimeAttackLeaderboard(APIView):
    def get(self, request):
        difficulty = request.query_params.get("difficulty")
        if difficulty not in ("1", "2", "3"):
            raise ValidationError({"error": "Invalid difficulty."})
        rows = TimeAttackResult.objects.filter(difficulty=int(difficulty))
        return Response({
            "difficulty": int(difficulty),
            "leaderboard": gameplay.standings(rows, "questions_solved", 100),
        })


class TutorialSolve(APIView):
    def post(self, request):
        data = payload(request.data)
        try:
            solution = kmap_solver.tutorial_solve(
                num_var=data.get("num_var", 4),
                form_terms=data.get("form_terms", "min"),
                terms=data.get("terms", []),
                dont_cares=data.get("dont_cares", []),
            )
        except ValueError as exc:
            raise ValidationError({"error": str(exc)}) from exc
        return Response(solution)
