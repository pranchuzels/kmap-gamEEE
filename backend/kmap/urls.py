from django.urls import path
from .survival import CheckSurvival, NextSurvival, ResumeSurvival, StartSurvival, SurvivalLeaderboard
from .views import (
    CheckUser, CheckAnswer, FinishTimedChallenge, GetDailyChallenge, 
    GetDailyChallengeLeaderboard, StartTimeAttack, CheckTimeAttackAnswer, 
    FinishTimeAttack, GetTimeAttackLeaderboard, RegeneratePractice, TutorialSolve
)

urlpatterns = [
    path('user', CheckUser.as_view(), name='check-user'),
    path('regenerate-practice', RegeneratePractice.as_view(), name='regenerate-practice'),
    path('game', CheckAnswer.as_view(), name='check-answer'),
    path('finish-timed', FinishTimedChallenge.as_view(), name='finish-timed'),
    path('daily-challenge', GetDailyChallenge.as_view(), name='get-daily-challenge'),
    path('daily-leaderboard', GetDailyChallengeLeaderboard.as_view(), name='get-daily-leaderboard'),
    path('start-time-attack', StartTimeAttack.as_view(), name='start-time-attack'),
    path('check-time-attack', CheckTimeAttackAnswer.as_view(), name='check-time-attack'),
    path('finish-time-attack', FinishTimeAttack.as_view(), name='finish-time-attack'),
    path('time-attack-leaderboard', GetTimeAttackLeaderboard.as_view(), name='get-time-attack-leaderboard'),
    path('start-survival', StartSurvival.as_view(), name='start-survival'),
    path('check-survival', CheckSurvival.as_view(), name='check-survival'),
    path('resume-survival', ResumeSurvival.as_view(), name='resume-survival'),
    path('next-survival', NextSurvival.as_view(), name='next-survival'),
    path('survival-leaderboard', SurvivalLeaderboard.as_view(), name='survival-leaderboard'),
    path('tutorial-solve', TutorialSolve.as_view(), name='tutorial-solve'),
]
