import uuid

from django.db import models

class User(models.Model):
    username = models.CharField(max_length=50)
    score = models.IntegerField()
    difficulty = models.IntegerField()

    q_num_var = models.IntegerField()
    q_form = models.CharField(max_length=5)
    q_terms = models.JSONField()
    q_dont_cares = models.JSONField()
    q_groupings = models.JSONField()
    
    time_started = models.DateTimeField(null=True, blank=True)
    time_completed = models.DateTimeField(null=True, blank=True)


class DailyChallenge(models.Model):
    date = models.DateField(unique=True)
    num_var = models.IntegerField()
    form = models.CharField(max_length=5)
    terms = models.JSONField()
    dont_cares = models.JSONField()
    groupings = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-date']

    def __str__(self):
        return f"Daily Challenge - {self.date}"


class DailyChallengeResult(models.Model):
    username = models.CharField(max_length=50)
    daily_challenge = models.ForeignKey(DailyChallenge, on_delete=models.CASCADE, related_name='results')
    completion_time_seconds = models.IntegerField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    score = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['completion_time_seconds']
        unique_together = ('username', 'daily_challenge')

    def __str__(self):
        return f"{self.username} - {self.daily_challenge.date}"


class TimeAttackResult(models.Model):
    DIFFICULTY_CHOICES = [
        (1, 'Easy'),
        (2, 'Medium'),
        (3, 'Hard'),
    ]
    
    username = models.CharField(max_length=50)
    difficulty = models.IntegerField(choices=DIFFICULTY_CHOICES)
    reverse = models.BooleanField(default=False, db_default=False)
    questions_solved = models.IntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-questions_solved', 'created_at']

    def __str__(self):
        return f"{self.username} - {self.get_difficulty_display()} - {self.questions_solved} solved"


class DailyAttempt(models.Model):
    """The UUID is a private resume token. Public leaderboard rows never expose it."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    daily_challenge = models.ForeignKey(DailyChallenge, on_delete=models.CASCADE)
    username = models.CharField(max_length=50)
    username_key = models.CharField(max_length=50)
    start_id = models.UUIDField(null=True)
    time_started = models.DateTimeField()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["daily_challenge", "username_key"], name="one_daily_start_per_name"
            )
        ]


class TimeAttackRun(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    username = models.CharField(max_length=50)
    difficulty = models.IntegerField(choices=TimeAttackResult.DIFFICULTY_CHOICES)
    expires_at = models.DateTimeField()
    question = models.JSONField()
    questions_solved = models.PositiveIntegerField(default=0)
    failed = models.BooleanField(default=False)
    finished_at = models.DateTimeField(null=True)
    result = models.OneToOneField(TimeAttackResult, on_delete=models.SET_NULL, null=True)


class SurvivalRun(models.Model):
    """A finished run is its own leaderboard entry. Only the UUID grants access."""

    session_id = models.UUIDField(default=uuid.uuid4, editable=False, unique=True)
    username = models.CharField(max_length=50)
    questions_solved = models.PositiveIntegerField(default=0)
    lives = models.PositiveSmallIntegerField(default=3)
    question_id = models.PositiveIntegerField(default=0)
    question = models.JSONField()
    modes_left = models.JSONField(default=list)
    expires_at = models.DateTimeField()
    previous = models.JSONField(null=True)

    @property
    def difficulty(self):
        return min(3, 1 + self.questions_solved // 5)

    @property
    def time_limit(self):
        return 60 * self.difficulty

    class Meta:
        indexes = [
            models.Index(fields=["lives", "-questions_solved", "id"], name="survival_standings"),
        ]
