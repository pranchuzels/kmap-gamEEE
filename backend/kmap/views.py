"""HTTP boundary for K-map practice, tutorials and ranked games."""

from uuid import UUID

from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from . import drills, gameplay, kmap_solver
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


def submission(data):
    if "error_indices" in data or "error_index" in data:
        if (("error_indices" in data and "error_index" in data)
                or any(key in data for key in ("answer", "groups", "term_indices", "map_terms"))):
            raise ValidationError({"error": "Submit only the selected error indices."})
        if "error_index" in data:
            if type(data["error_index"]) is not int:
                raise ValidationError({"error": "Choose a group from the map."})
            return data["error_index"]
        indices = data["error_indices"]
        if not isinstance(indices, list) or not indices or any(type(i) is not int for i in indices):
            raise ValidationError({"error": "Submit a list of group indices."})
        return indices
    if "term_indices" in data and ("groups" not in data or not isinstance(data["term_indices"], list)):
        raise ValidationError({"error": "Term assignments require a list of groups and a list of term indices."})
    if "groups" in data:
        groups = data["groups"]
        if "answer" in data or not isinstance(groups, list) or any(not isinstance(group, list) for group in groups):
            raise ValidationError({"error": "Submit a list of groups or an expression, never both."})
        return groups
    value = data.get("answer")
    if not isinstance(value, str) or not value.strip() or len(value) > 2048:
        raise ValidationError({"error": "Enter an expression of up to 2048 characters."})
    return value


def reverse_mode(data):
    reverse = data.get("reverse", False)
    if not isinstance(reverse, bool):
        raise ValidationError({"error": "Choose whether to play in reverse."})
    return reverse


def practice_forms(data):
    forms = data.get("forms", list(gameplay.FORMS))
    if (
        not isinstance(forms, list) or len(forms) not in (1, 2)
        or any(form not in gameplay.FORMS for form in forms)
        or len(set(forms)) != len(forms)
    ):
        raise ValidationError({"error": "Choose SOP, POS or both."})
    return forms


class CheckUser(APIView):
    def get(self, request):
        return Response(UserSerializer(User.objects.all(), many=True).data)

    def post(self, request):
        data = payload(request.data)
        difficulty = data.get("difficulty")
        if not isinstance(difficulty, str) or difficulty not in DIFFICULTIES:
            raise ValidationError({"error": "Choose a valid difficulty."})
        mode = data.get("mode", "practice")
        reverse = reverse_mode(data)
        if mode != "practice" and (mode not in drills.MODES or difficulty == "timed" or reverse):
            raise ValidationError({"error": "Choose a valid practice mode."})
        name = username(data, required=difficulty == "timed")
        if difficulty == "timed":
            resume = session_id(data) if data.get("session_id") else None
            start_id = session_id(data, "start_id") if data.get("start_id") else None
            return Response(gameplay.start_daily(name, resume, start_id))
        allow_x = data.get("allow_dont_cares", True)
        if not isinstance(allow_x, bool):
            raise ValidationError({"error": "Choose whether to allow don't-cares."})
        return Response(gameplay.practice(
            name, DIFFICULTIES[difficulty], allow_x, forms=practice_forms(data), reverse=reverse, mode=mode,
        ))


class RegeneratePractice(APIView):
    def post(self, request):
        data = payload(request.data)
        return Response(gameplay.regenerate_practice(data.get("practice_token")))


class CheckAnswer(APIView):
    def post(self, request):
        data = payload(request.data)
        if data.get("type") != 0:
            raise ValidationError({"error": "Submit an answer to advance."})
        user = payload(data.get("user"))
        value = submission(user)
        if "session_id" in user:
            if "map_terms" in user:
                raise ValidationError({"error": "The daily challenge requires an expression only."})
            return Response(gameplay.check_daily(session_id(user), value))
        return Response(gameplay.check_practice(
            user.get("practice_token"), value, term_indices=user.get("term_indices"),
            map_terms=user.get("map_terms", drills.NO_MAP),
        ))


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
        return Response(gameplay.start_attack(username(data), difficulty, reverse=reverse_mode(data)))


class CheckTimeAttackAnswer(APIView):
    def post(self, request):
        data = payload(request.data)
        if "map_terms" in data:
            raise ValidationError({"error": "Time Attack does not accept map cells."})
        question_id = data.get("question_id")
        if type(question_id) is not int or question_id < 1:
            raise ValidationError({"error": "A valid question ID is required."})
        return Response(gameplay.update_attack(
            session_id(data), question_id, submission(data), term_indices=data.get("term_indices"),
        ))


class FinishTimeAttack(APIView):
    def post(self, request):
        return Response(gameplay.update_attack(session_id(payload(request.data))))


class GetTimeAttackLeaderboard(APIView):
    def get(self, request):
        difficulty = request.query_params.get("difficulty")
        if difficulty not in ("1", "2", "3"):
            raise ValidationError({"error": "Invalid difficulty."})
        mode = request.query_params.get("reverse", "false").lower()
        if mode not in ("false", "true", "0", "1"):
            raise ValidationError({"error": "Invalid reverse mode."})
        reverse = mode in ("true", "1")
        rows = TimeAttackResult.objects.filter(difficulty=int(difficulty), reverse=reverse)
        return Response({
            "difficulty": int(difficulty), "reverse": reverse,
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
